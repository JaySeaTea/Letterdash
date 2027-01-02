import type { GameEngine } from '../../hub/engine';
import type { HubPlayer, LcrState } from '../../hub/types';
import { rollLcrDice } from './rules';

const DEFAULT_STARTING_CHIPS = 3;

function findNextPlayerWithChips(state: LcrState, startIndex: number): number {
  const len = state.playerOrder.length;
  if (len === 0) return 0;
  for (let offset = 1; offset <= len; offset++) {
    const idx = (startIndex + offset) % len;
    if ((state.chips[state.playerOrder[idx]] ?? 0) > 0) {
      return idx;
    }
  }
  return startIndex;
}

export const lcrEngine: GameEngine<LcrState> = {
  gameType: 'lcr',

  createInitialState(players: HubPlayer[]): LcrState {
    const order = players.map((p) => p.id);
    const chips: Record<string, number> = {};
    for (const id of order) {
      chips[id] = DEFAULT_STARTING_CHIPS;
    }
    return {
      phase: 'LOBBY',
      startingChips: DEFAULT_STARTING_CHIPS,
      playerOrder: order,
      currentPlayerIndex: 0,
      chips,
      pot: 0,
      lastRoll: [],
      lastRollerId: null,
      lastEvent: 'Gather at least 3 players and start LCR!',
      winnerId: null,
      rollId: 0,
    };
  },

  onPlayerJoined(state, player) {
    if (!state.playerOrder.includes(player.id)) {
      state.playerOrder.push(player.id);
      state.chips[player.id] = state.phase === 'LOBBY' ? state.startingChips : 0;
    }
  },

  handleAction(state, action, _payload, ctx): boolean {
    if (action === 'start') {
      if (!ctx.isAdmin) {
        ctx.sendError('Only the host can start the game.', 'UNAUTHORIZED');
        return false;
      }
      if (state.playerOrder.length < 3) {
        ctx.sendError('LCR needs at least 3 players in the room.');
        return false;
      }
      state.phase = 'PLAYING';
      state.currentPlayerIndex = 0;
      state.pot = 0;
      state.lastRoll = [];
      state.lastRollerId = null;
      state.winnerId = null;
      for (const pid of state.playerOrder) {
        state.chips[pid] = state.startingChips;
      }
      const first = ctx.players.find((p) => p.id === state.playerOrder[0])?.name ?? 'Player 1';
      state.lastEvent = `${first} starts with ${state.startingChips} chips. Roll up to 3 dice!`;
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
      state.pot = 0;
      state.lastRoll = [];
      state.lastRollerId = null;
      state.winnerId = null;
      for (const pid of state.playerOrder) {
        state.chips[pid] = state.startingChips;
      }
      state.lastEvent = 'Ready for a new game of LCR.';
      ctx.broadcast();
      return true;
    }

    if (state.phase !== 'PLAYING') return false;

    const activeId = state.playerOrder[state.currentPlayerIndex];
    const activeName = ctx.players.find((p) => p.id === activeId)?.name ?? 'Player';

    if (ctx.playerId !== activeId) {
      ctx.sendError(`Wait for ${activeName}’s turn.`, 'UNAUTHORIZED');
      return false;
    }

    if (action === 'roll') {
      const len = state.playerOrder.length;
      const myChips = state.chips[activeId] ?? 0;
      const leftIdx = (state.currentPlayerIndex - 1 + len) % len;
      const rightIdx = (state.currentPlayerIndex + 1) % len;
      const leftId = state.playerOrder[leftIdx];
      const rightId = state.playerOrder[rightIdx];

      const faces = rollLcrDice(myChips);
      let leftCount = 0;
      let rightCount = 0;
      let centerCount = 0;

      for (const face of faces) {
        if (face === 'L') {
          state.chips[activeId] = Math.max(0, (state.chips[activeId] ?? 0) - 1);
          state.chips[leftId] = (state.chips[leftId] ?? 0) + 1;
          leftCount += 1;
        } else if (face === 'R') {
          state.chips[activeId] = Math.max(0, (state.chips[activeId] ?? 0) - 1);
          state.chips[rightId] = (state.chips[rightId] ?? 0) + 1;
          rightCount += 1;
        } else if (face === 'C') {
          state.chips[activeId] = Math.max(0, (state.chips[activeId] ?? 0) - 1);
          state.pot += 1;
          centerCount += 1;
        }
      }

      state.lastRoll = faces;
      state.lastRollerId = activeId;
      state.rollId += 1;

      const summaryParts: string[] = [];
      const leftName = ctx.players.find((p) => p.id === leftId)?.name ?? 'Left';
      const rightName = ctx.players.find((p) => p.id === rightId)?.name ?? 'Right';
      if (leftCount > 0) summaryParts.push(`${leftCount} → ${leftName} (L)`);
      if (rightCount > 0) summaryParts.push(`${rightCount} → ${rightName} (R)`);
      if (centerCount > 0) summaryParts.push(`${centerCount} → Center pot`);
      const summary = summaryParts.length > 0 ? summaryParts.join(', ') : 'kept all chips';

      // Check win condition: exactly one player still holds chips.
      const aliveIds = state.playerOrder.filter((id) => (state.chips[id] ?? 0) > 0);
      if (aliveIds.length === 1) {
        const winnerId = aliveIds[0];
        const winnerName = ctx.players.find((p) => p.id === winnerId)?.name ?? 'Winner';
        state.chips[winnerId] = (state.chips[winnerId] ?? 0) + state.pot;
        state.pot = 0;
        state.winnerId = winnerId;
        state.phase = 'FINISHED';
        state.lastEvent = `${activeName} passed ${summary}. ${winnerName} wins the pot!`;
        ctx.broadcast();
        return true;
      }

      state.currentPlayerIndex = findNextPlayerWithChips(state, state.currentPlayerIndex);
      state.lastEvent = `${activeName}: ${summary}.`;
      ctx.broadcast();
      return true;
    }

    return false;
  },

  toSnapshot(state): LcrState {
    return {
      ...state,
      playerOrder: [...state.playerOrder],
      chips: { ...state.chips },
      lastRoll: [...state.lastRoll],
    };
  },
};
