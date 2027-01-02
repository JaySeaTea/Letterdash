import type { GameEngine } from '../../hub/engine';
import type { HubPlayer, TenThousandState } from '../../hub/types';
import { hasAnyScoringCombination, rollDice, scoreSelectedDice } from './rules';

const DEFAULT_TARGET = 10_000;
const DEFAULT_ENTRY = 500;
const ALLOWED_ENTRIES = new Set([500, 750, 1000]);

function resetTurnFields(state: TenThousandState): void {
  state.dice = [0, 0, 0, 0, 0];
  state.lockedMask = [false, false, false, false, false];
  state.hasRolledThisTurn = false;
  state.turnPoints = 0;
  state.hotDiceCount = 0;
}

function getActivePlayerId(state: TenThousandState): string | null {
  return state.playerOrder[state.currentPlayerIndex] ?? null;
}

function computeWinners(state: TenThousandState): string[] {
  let maxScore = -1;
  for (const pid of state.playerOrder) {
    const s = state.scores[pid] ?? 0;
    if (s > maxScore) maxScore = s;
  }
  return state.playerOrder.filter((pid) => (state.scores[pid] ?? 0) === maxScore);
}

function advanceTurn(state: TenThousandState): void {
  const finishedPid = getActivePlayerId(state);

  if (state.finalRoundTriggeredBy !== null) {
    state.finalRoundRemaining = state.finalRoundRemaining.filter((id) => id !== finishedPid);
    if (state.finalRoundRemaining.length === 0) {
      state.phase = 'FINISHED';
      state.winnerIds = computeWinners(state);
      const winnersLabel = state.winnerIds.length === 1 ? 'Winner crowned!' : 'Tie game!';
      state.lastEvent = `Final round complete. ${winnersLabel}`;
      state.lastEventKind = 'win';
      resetTurnFields(state);
      return;
    }
    const nextPid = state.finalRoundRemaining[0];
    state.currentPlayerIndex = Math.max(0, state.playerOrder.indexOf(nextPid));
    resetTurnFields(state);
    return;
  }

  if (state.playerOrder.length > 0) {
    state.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.playerOrder.length;
  }
  resetTurnFields(state);
}

function parseIndices(raw: unknown, diceLen: number): number[] | null {
  if (!Array.isArray(raw)) return null;
  const out: number[] = [];
  const seen = new Set<number>();
  for (const item of raw) {
    if (typeof item !== 'number' || !Number.isInteger(item) || item < 0 || item >= diceLen) {
      return null;
    }
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

export const tenThousandEngine: GameEngine<TenThousandState> = {
  gameType: 'ten_thousand',

  createInitialState(players: HubPlayer[]): TenThousandState {
    const scores: Record<string, number> = {};
    const onBoard: Record<string, boolean> = {};
    const order = players.map((p) => p.id);
    for (const id of order) {
      scores[id] = 0;
      onBoard[id] = false;
    }
    return {
      phase: 'LOBBY',
      targetScore: DEFAULT_TARGET,
      entryThreshold: DEFAULT_ENTRY,
      playerOrder: order,
      currentPlayerIndex: 0,
      scores,
      onBoard,
      dice: [0, 0, 0, 0, 0],
      lockedMask: [false, false, false, false, false],
      hasRolledThisTurn: false,
      turnPoints: 0,
      hotDiceCount: 0,
      lastEvent: 'Host can set entry threshold and start the match.',
      lastEventKind: 'info',
      finalRoundTriggeredBy: null,
      finalRoundRemaining: [],
      winnerIds: [],
      rollId: 0,
    };
  },

  onPlayerJoined(state, player) {
    if (!state.playerOrder.includes(player.id)) {
      state.playerOrder.push(player.id);
      state.scores[player.id] = 0;
      state.onBoard[player.id] = false;
    }
  },

  handleAction(state, action, payload, ctx): boolean {
    const activeId = getActivePlayerId(state);
    const activeName =
      ctx.players.find((p) => p.id === activeId)?.name ?? 'Player';

    if (action === 'configure') {
      if (!ctx.isAdmin) {
        ctx.sendError('Only the host can change game settings.', 'UNAUTHORIZED');
        return false;
      }
      if (state.phase !== 'LOBBY') return false;
      if (typeof payload.entryThreshold === 'number' && ALLOWED_ENTRIES.has(payload.entryThreshold)) {
        state.entryThreshold = payload.entryThreshold;
      }
      if (typeof payload.targetScore === 'number' && Number.isFinite(payload.targetScore)) {
        state.targetScore = Math.max(2000, Math.min(20000, Math.round(payload.targetScore / 500) * 500));
      }
      ctx.broadcast();
      return true;
    }

    if (action === 'start') {
      if (!ctx.isAdmin) {
        ctx.sendError('Only the host can start the game.', 'UNAUTHORIZED');
        return false;
      }
      if (state.playerOrder.length === 0) return false;
      state.phase = 'PLAYING';
      state.currentPlayerIndex = 0;
      state.finalRoundTriggeredBy = null;
      state.finalRoundRemaining = [];
      state.winnerIds = [];
      for (const pid of state.playerOrder) {
        state.scores[pid] = 0;
        state.onBoard[pid] = false;
      }
      resetTurnFields(state);
      const first = ctx.players.find((p) => p.id === state.playerOrder[0])?.name ?? 'Player 1';
      state.lastEvent = `${first} starts! Roll all 5 dice.`;
      state.lastEventKind = 'info';
      ctx.broadcast();
      return true;
    }

    if (action === 'reset') {
      if (!ctx.isAdmin) {
        ctx.sendError('Only the host can reset the game.', 'UNAUTHORIZED');
        return false;
      }
      state.phase = 'LOBBY';
      state.currentPlayerIndex = 0;
      state.finalRoundTriggeredBy = null;
      state.finalRoundRemaining = [];
      state.winnerIds = [];
      for (const pid of state.playerOrder) {
        state.scores[pid] = 0;
        state.onBoard[pid] = false;
      }
      resetTurnFields(state);
      state.lastEvent = 'Ready for a new game of 10,000.';
      state.lastEventKind = 'info';
      ctx.broadcast();
      return true;
    }

    if (state.phase !== 'PLAYING') return false;

    if (ctx.playerId !== activeId) {
      ctx.sendError(`Wait for ${activeName}’s turn.`, 'UNAUTHORIZED');
      return false;
    }

    if (action === 'roll') {
      // Initial roll of the turn
      if (state.hasRolledThisTurn) {
        ctx.sendError('Select scoring dice first before rolling again.');
        return false;
      }
      const nextDice = rollDice(5);
      state.dice = nextDice;
      state.lockedMask = [false, false, false, false, false];
      state.hasRolledThisTurn = true;
      state.rollId += 1;

      if (!hasAnyScoringCombination(nextDice)) {
        state.lastEvent = `${activeName} busted (Farkle) on the first roll!`;
        state.lastEventKind = 'bust';
        advanceTurn(state);
        ctx.broadcast();
        return true;
      }

      state.lastEvent = `${activeName} rolled — pick scoring dice to keep.`;
      state.lastEventKind = 'info';
      ctx.broadcast();
      return true;
    }

    if (action === 'keep_and_roll' || action === 'keep_and_bank') {
      if (!state.hasRolledThisTurn) {
        ctx.sendError('Roll the dice first.');
        return false;
      }
      const selected = parseIndices(payload.indices, 5);
      if (!selected || selected.length === 0) {
        ctx.sendError('Select at least one scoring die.');
        return false;
      }
      for (const idx of selected) {
        if (state.lockedMask[idx]) {
          ctx.sendError('One of the selected dice is already kept.');
          return false;
        }
      }

      const subset = selected.map((idx) => state.dice[idx]);
      const scored = scoreSelectedDice(subset, subset.map((_, i) => i));
      if (!scored.valid) {
        ctx.sendError(scored.label);
        return false;
      }

      const nextTurnPoints = state.turnPoints + scored.points;

      if (action === 'keep_and_bank') {
        const isAlreadyOnBoard = Boolean(state.onBoard[activeId]);
        if (!isAlreadyOnBoard && nextTurnPoints < state.entryThreshold) {
          ctx.sendError(
            `You need at least ${state.entryThreshold.toLocaleString()} points in one turn to get on the board.`
          );
          return false;
        }

        state.onBoard[activeId] = true;
        state.scores[activeId] = (state.scores[activeId] ?? 0) + nextTurnPoints;
        state.lastEvent = `${activeName} banked +${nextTurnPoints.toLocaleString()} (${scored.label}).`;
        state.lastEventKind = 'score';

        if (
          state.finalRoundTriggeredBy === null &&
          state.scores[activeId] >= state.targetScore
        ) {
          state.finalRoundTriggeredBy = activeId;
          state.finalRoundRemaining = state.playerOrder.filter((id) => id !== activeId);
          if (state.finalRoundRemaining.length === 0) {
            state.phase = 'FINISHED';
            state.winnerIds = [activeId];
            state.lastEvent = `${activeName} reached ${state.targetScore.toLocaleString()} and wins!`;
            state.lastEventKind = 'win';
            resetTurnFields(state);
            ctx.broadcast();
            return true;
          }
          state.lastEvent = `${activeName} hit ${state.scores[activeId].toLocaleString()}! Final turn for everyone else.`;
          const nextPid = state.finalRoundRemaining[0];
          state.currentPlayerIndex = Math.max(0, state.playerOrder.indexOf(nextPid));
          resetTurnFields(state);
          ctx.broadcast();
          return true;
        }

        advanceTurn(state);
        ctx.broadcast();
        return true;
      }

      // keep_and_roll
      const nextMask = [...state.lockedMask];
      for (const idx of selected) nextMask[idx] = true;
      const unlockedIndices = nextMask
        .map((locked, idx) => (locked ? -1 : idx))
        .filter((idx) => idx >= 0);

      let rollCount = unlockedIndices.length;
      let isHotDice = false;
      if (rollCount === 0) {
        // Hot dice! Unlock all 5 dice and roll again.
        isHotDice = true;
        state.hotDiceCount += 1;
        rollCount = 5;
      }

      const fresh = rollDice(rollCount);
      const nextDice = [...state.dice];
      let finalMask: boolean[];

      if (isHotDice) {
        for (let i = 0; i < 5; i++) nextDice[i] = fresh[i];
        finalMask = [false, false, false, false, false];
      } else {
        unlockedIndices.forEach((slotIdx, i) => {
          nextDice[slotIdx] = fresh[i];
        });
        finalMask = nextMask;
      }

      state.dice = nextDice;
      state.lockedMask = finalMask;
      state.turnPoints = nextTurnPoints;
      state.rollId += 1;

      if (!hasAnyScoringCombination(fresh)) {
        state.lastEvent = `${activeName} busted! Lost ${nextTurnPoints.toLocaleString()} turn points.`;
        state.lastEventKind = 'bust';
        advanceTurn(state);
        ctx.broadcast();
        return true;
      }

      state.lastEvent = isHotDice
        ? `Hot dice! ${activeName} kept +${scored.points.toLocaleString()} (${nextTurnPoints.toLocaleString()} total) and rolls all 5!`
        : `${activeName} kept ${scored.label} (${nextTurnPoints.toLocaleString()} turn total).`;
      state.lastEventKind = isHotDice ? 'hot' : 'score';
      ctx.broadcast();
      return true;
    }

    return false;
  },

  toSnapshot(state): TenThousandState {
    return {
      ...state,
      playerOrder: [...state.playerOrder],
      scores: { ...state.scores },
      onBoard: { ...state.onBoard },
      dice: [...state.dice],
      lockedMask: [...state.lockedMask],
      finalRoundRemaining: [...state.finalRoundRemaining],
      winnerIds: [...state.winnerIds],
    };
  },
};
