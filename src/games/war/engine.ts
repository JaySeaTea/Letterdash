import type { GameEngine } from '../../hub/engine';
import type {
  HubPlayer,
  PlayingCard,
  WarBattleSnapshot,
  WarPhase,
  WarState,
} from '../../hub/types';
import {
  MAX_WAR_SEATS,
  MIN_WAR_SEATS,
  dealWarDecksForPlayers,
  formatCardRank,
  getSuitSymbol,
  shuffleCards,
} from './rules';

export interface WarInternalState {
  phase: WarPhase;
  maxSeats: number;
  seatIds: string[];
  queue: string[];
  decks: Record<string, PlayingCard[]>; // strictly server-only; never broadcast
  pot: PlayingCard[]; // strictly server-only; never broadcast
  ready: Record<string, boolean>;
  eliminatedIds: string[];
  warContenderIds: string[];
  battle: WarBattleSnapshot;
  roundCount: number;
  warCount: number;
  lastEvent: string;
  winnerId: string | null;
  flipId: number;
}

function emptyBattle(): WarBattleSnapshot {
  return {
    cards: {},
    potCount: 0,
    warDepth: 0,
    outcome: 'none',
    roundWinnerId: null,
  };
}

function assignSeatsFromPlayers(state: WarInternalState, players: HubPlayer[]): void {
  const validIds = new Set(players.map((p) => p.id));

  // Keep existing valid seats up to maxSeats
  state.seatIds = state.seatIds
    .filter((id) => validIds.has(id))
    .slice(0, state.maxSeats);
  const seated = new Set(state.seatIds);

  // Keep valid queue entries not currently seated
  state.queue = state.queue.filter((id) => validIds.has(id) && !seated.has(id));
  const queued = new Set(state.queue);

  // Auto-seat newly joined players if seats are open (in LOBBY/FINISHED), otherwise queue
  for (const player of players) {
    if (seated.has(player.id) || queued.has(player.id)) continue;
    if (state.phase !== 'PLAYING' && state.seatIds.length < state.maxSeats) {
      state.seatIds.push(player.id);
      seated.add(player.id);
    } else {
      state.queue.push(player.id);
      queued.add(player.id);
    }
  }
}

function getActiveFlippers(state: WarInternalState): string[] {
  if (state.phase !== 'PLAYING') return [];
  const pool =
    state.warContenderIds.length > 0 ? state.warContenderIds : state.seatIds;
  return pool.filter((id) => (state.decks[id]?.length ?? 0) > 0);
}

function updateEliminations(state: WarInternalState): void {
  state.eliminatedIds = state.seatIds.filter(
    (id) => (state.decks[id]?.length ?? 0) === 0
  );
}

function checkForMatchWinner(
  state: WarInternalState,
  playerName: (id: string | null) => string,
  prefixEvent?: string
): boolean {
  updateEliminations(state);
  const alive = state.seatIds.filter((id) => (state.decks[id]?.length ?? 0) > 0);
  if (alive.length <= 1) {
    const winnerId = alive[0] ?? state.battle.roundWinnerId ?? state.seatIds[0] ?? null;
    if (winnerId && state.pot.length > 0) {
      state.decks[winnerId] = [
        ...(state.decks[winnerId] ?? []),
        ...shuffleCards(state.pot),
      ];
      state.pot = [];
    }
    state.winnerId = winnerId;
    state.warContenderIds = [];
    state.ready = {};
    state.phase = 'FINISHED';
    state.battle = {
      ...state.battle,
      potCount: 0,
      outcome: 'round_win',
      roundWinnerId: winnerId,
    };
    const msg = winnerId
      ? `${playerName(winnerId)} wins War with all 52 cards!`
      : 'Match finished.';
    state.lastEvent = prefixEvent ? `${prefixEvent} ${msg}` : msg;
    return true;
  }
  return false;
}

function cardLabel(card: PlayingCard): string {
  return `${formatCardRank(card.rank)}${getSuitSymbol(card.suit)}`;
}

function resolveWarBattle(
  state: WarInternalState,
  playerName: (id: string | null) => string
): void {
  const isResolvingWar = state.battle.outcome === 'war';
  const contenders = getActiveFlippers(state);

  if (contenders.length <= 1) {
    checkForMatchWinner(state, playerName);
    return;
  }

  if (isResolvingWar) {
    // Each war contender burns up to 3 face-down cards (keeping at least 1 card to flip).
    for (const id of contenders) {
      const deck = state.decks[id] ?? [];
      for (let i = 0; i < 3; i++) {
        if (deck.length > 1) {
          state.pot.push(deck.shift()!);
        }
      }
    }
  }

  const revealed: Record<string, PlayingCard | null> = {};
  const flipEntries: Array<{ id: string; card: PlayingCard }> = [];

  for (const id of contenders) {
    const deck = state.decks[id] ?? [];
    if (deck.length > 0) {
      const card = deck.shift()!;
      state.pot.push(card);
      revealed[id] = card;
      flipEntries.push({ id, card });
    } else {
      revealed[id] = null;
    }
  }

  state.roundCount += 1;
  state.flipId += 1;
  state.ready = {};

  if (flipEntries.length <= 1) {
    const survivor = flipEntries[0]?.id ?? null;
    if (survivor && state.pot.length > 0) {
      state.decks[survivor] = [
        ...(state.decks[survivor] ?? []),
        ...shuffleCards(state.pot),
      ];
      state.pot = [];
    }
    state.battle = {
      cards: revealed,
      potCount: 0,
      warDepth: state.battle.warDepth,
      outcome: 'round_win',
      roundWinnerId: survivor,
    };
    state.warContenderIds = [];
    if (!checkForMatchWinner(state, playerName)) {
      state.lastEvent = `${playerName(survivor)} takes the pot uncontested!`;
    }
    return;
  }

  const highestRank = Math.max(...flipEntries.map((entry) => entry.card.rank));
  const tied = flipEntries.filter((entry) => entry.card.rank === highestRank);
  const summary = flipEntries
    .map((e) => `${playerName(e.id)} ${cardLabel(e.card)}`)
    .join(' · ');

  if (tied.length > 1) {
    const nextDepth = state.battle.warDepth + 1;
    state.warCount += 1;

    // Only tied players who still have cards can continue the war.
    const canContinueWar = tied
      .map((t) => t.id)
      .filter((id) => (state.decks[id]?.length ?? 0) > 0);

    if (canContinueWar.length <= 1) {
      const fallbackWinner = canContinueWar[0] ?? tied[0].id;
      const wonCount = state.pot.length;
      state.decks[fallbackWinner] = [
        ...(state.decks[fallbackWinner] ?? []),
        ...shuffleCards(state.pot),
      ];
      state.pot = [];
      state.warContenderIds = [];
      state.battle = {
        cards: revealed,
        potCount: 0,
        warDepth: nextDepth,
        outcome: 'round_win',
        roundWinnerId: fallbackWinner,
      };
      const prefix = `${playerName(fallbackWinner)} takes ${wonCount} cards after opponents ran out during WAR (${summary}).`;
      if (!checkForMatchWinner(state, playerName, prefix)) {
        state.lastEvent = prefix;
      }
      return;
    }

    state.warContenderIds = canContinueWar;
    state.battle = {
      cards: revealed,
      potCount: state.pot.length,
      warDepth: nextDepth,
      outcome: 'war',
      roundWinnerId: null,
    };
    updateEliminations(state);
    const warNames = canContinueWar.map((id) => playerName(id)).join(' & ');
    state.lastEvent = `WAR! Tie at ${formatCardRank(highestRank)} (${summary}). ${warNames} flip again for ${state.pot.length}+ cards!`;
    return;
  }

  // Single winner takes the entire pot (shuffled to prevent infinite cycles).
  const winnerId = tied[0].id;
  const wonCount = state.pot.length;
  state.decks[winnerId] = [
    ...(state.decks[winnerId] ?? []),
    ...shuffleCards(state.pot),
  ];
  state.pot = [];
  state.warContenderIds = [];
  state.battle = {
    cards: revealed,
    potCount: 0,
    warDepth: 0,
    outcome: 'round_win',
    roundWinnerId: winnerId,
  };

  const prefix = `${playerName(winnerId)} won ${wonCount} cards (${summary}).`;
  if (!checkForMatchWinner(state, playerName, prefix)) {
    state.lastEvent = prefix;
  }
}

export const warEngine: GameEngine<WarInternalState> = {
  gameType: 'war',

  createInitialState(players: HubPlayer[]): WarInternalState {
    const state: WarInternalState = {
      phase: 'LOBBY',
      maxSeats: MAX_WAR_SEATS,
      seatIds: [],
      queue: [],
      decks: {},
      pot: [],
      ready: {},
      eliminatedIds: [],
      warContenderIds: [],
      battle: emptyBattle(),
      roundCount: 0,
      warCount: 0,
      lastEvent: '2 to 4 players take the battle seats; extra guests join the challenger queue.',
      winnerId: null,
      flipId: 0,
    };
    assignSeatsFromPlayers(state, players);
    return state;
  },

  onPlayerJoined(state, _player, players) {
    assignSeatsFromPlayers(state, players);
  },

  handleAction(state, action, _payload, ctx): boolean {
    const playerName = (id: string | null) =>
      ctx.players.find((p) => p.id === id)?.name ?? 'Player';

    if (action === 'join_queue') {
      if (state.seatIds.includes(ctx.playerId)) return false;
      if (!state.queue.includes(ctx.playerId)) {
        state.queue.push(ctx.playerId);
        state.lastEvent = `${playerName(ctx.playerId)} joined the challenger queue.`;
        ctx.broadcast();
        return true;
      }
      return false;
    }

    if (action === 'leave_queue') {
      const idx = state.queue.indexOf(ctx.playerId);
      if (idx >= 0) {
        state.queue.splice(idx, 1);
        ctx.broadcast();
        return true;
      }
      return false;
    }

    if (action === 'take_open_seat') {
      if (state.phase === 'PLAYING') return false;
      if (state.seatIds.includes(ctx.playerId)) return false;
      if (state.seatIds.length >= state.maxSeats) return false;
      state.seatIds.push(ctx.playerId);
      state.queue = state.queue.filter((id) => id !== ctx.playerId);
      state.lastEvent = `${playerName(ctx.playerId)} took Seat ${state.seatIds.length}.`;
      ctx.broadcast();
      return true;
    }

    if (action === 'rotate_challenger') {
      if (!ctx.isAdmin) {
        ctx.sendError('Only the host can rotate the next challenger.', 'UNAUTHORIZED');
        return false;
      }
      if (state.phase === 'PLAYING') return false;
      if (state.queue.length === 0) {
        ctx.sendError('No challengers are waiting in the queue.');
        return false;
      }
      const nextChallenger = state.queue.shift()!;
      if (state.seatIds.length < state.maxSeats) {
        state.seatIds.push(nextChallenger);
      } else {
        // Replace first non-winner seat and push outgoing player to back of queue.
        const outIdx = state.seatIds.findIndex((id) => id !== state.winnerId);
        const replaceIdx = outIdx >= 0 ? outIdx : 0;
        const outgoing = state.seatIds[replaceIdx];
        state.seatIds[replaceIdx] = nextChallenger;
        if (outgoing) state.queue.push(outgoing);
      }
      state.phase = 'LOBBY';
      state.winnerId = null;
      state.ready = {};
      state.eliminatedIds = [];
      state.warContenderIds = [];
      state.battle = emptyBattle();
      state.lastEvent = `${playerName(nextChallenger)} stepped up to the table!`;
      ctx.broadcast();
      return true;
    }

    if (action === 'start') {
      if (!ctx.isAdmin) {
        ctx.sendError('Only the host can start the game.', 'UNAUTHORIZED');
        return false;
      }
      assignSeatsFromPlayers(state, ctx.players);
      if (state.seatIds.length < MIN_WAR_SEATS) {
        ctx.sendError(`War needs at least ${MIN_WAR_SEATS} players seated to start.`);
        return false;
      }
      const hands = dealWarDecksForPlayers(state.seatIds.length);
      state.decks = {};
      state.seatIds.forEach((id, idx) => {
        state.decks[id] = hands[idx] ?? [];
      });
      state.pot = [];
      state.ready = {};
      state.eliminatedIds = [];
      state.warContenderIds = [];
      state.roundCount = 0;
      state.warCount = 0;
      state.winnerId = null;
      state.phase = 'PLAYING';
      state.battle = emptyBattle();
      const seatSummary = state.seatIds.map((id) => playerName(id)).join(' vs ');
      state.lastEvent = `${seatSummary} — everyone flip your top card!`;
      ctx.broadcast();
      return true;
    }

    if (action === 'reset') {
      if (!ctx.isAdmin) {
        ctx.sendError('Only the host can reset the game.', 'UNAUTHORIZED');
        return false;
      }
      state.phase = 'LOBBY';
      state.decks = {};
      state.pot = [];
      state.ready = {};
      state.eliminatedIds = [];
      state.warContenderIds = [];
      state.roundCount = 0;
      state.warCount = 0;
      state.winnerId = null;
      state.battle = emptyBattle();
      state.lastEvent = 'Seats ready for a new War battle.';
      ctx.broadcast();
      return true;
    }

    if (action === 'flip' && state.phase === 'PLAYING') {
      const required = getActiveFlippers(state);
      if (!required.includes(ctx.playerId)) {
        if (state.warContenderIds.length > 0 && state.seatIds.includes(ctx.playerId)) {
          ctx.sendError('Only tied players flip during a WAR tie-breaker.');
        } else if (state.eliminatedIds.includes(ctx.playerId)) {
          ctx.sendError('You are out of cards for this match.');
        } else {
          ctx.sendError('Only seated players can flip cards. Join the queue to play next.', 'UNAUTHORIZED');
        }
        return false;
      }

      state.ready[ctx.playerId] = true;
      const pending = required.filter((id) => !state.ready[id]);

      if (pending.length === 0) {
        resolveWarBattle(state, playerName);
      } else {
        const waitingNames = pending.map((id) => playerName(id)).join(', ');
        state.lastEvent = `${playerName(ctx.playerId)} is ready — waiting for ${waitingNames}.`;
      }
      ctx.broadcast();
      return true;
    }

    return false;
  },

  toSnapshot(state): WarState {
    // Strictly omit decks and pot card arrays so players can never peek ahead.
    const counts: Record<string, number> = {};
    for (const id of state.seatIds) {
      counts[id] = state.decks[id]?.length ?? 0;
    }
    return {
      phase: state.phase,
      maxSeats: state.maxSeats,
      seatIds: [...state.seatIds],
      queue: [...state.queue],
      counts,
      ready: { ...state.ready },
      eliminatedIds: [...state.eliminatedIds],
      warContenderIds: [...state.warContenderIds],
      battle: {
        ...state.battle,
        cards: { ...state.battle.cards },
      },
      roundCount: state.roundCount,
      warCount: state.warCount,
      lastEvent: state.lastEvent,
      winnerId: state.winnerId,
      flipId: state.flipId,
    };
  },
};
