import type { GameEngine } from '../../hub/engine';
import type { HubPlayer, ShutTheBoxState } from '../../hub/types';
import {
  ALL_TILES,
  canRollOneDie,
  findValidTileCombos,
  isValidTileSelection,
  sumTiles,
} from './rules';

function rollDie(): number {
  return Math.floor(Math.random() * 6) + 1;
}

function finalizePlayerTurn(state: ShutTheBoxState, activeId: string, playerName: string): void {
  const remainingSum = sumTiles(state.openTiles);
  state.results[activeId] = remainingSum;

  const isShut = remainingSum === 0;
  if (state.currentPlayerIndex + 1 >= state.playerOrder.length) {
    // Everyone has played -> lowest score wins!
    let best = Infinity;
    for (const pid of state.playerOrder) {
      const score = state.results[pid] ?? 45;
      if (score < best) best = score;
    }
    state.winnerIds = state.playerOrder.filter((pid) => (state.results[pid] ?? 45) === best);
    state.phase = 'FINISHED';
    state.hasRolled = false;
    state.dice = [];
    state.validComboCount = 0;
    state.lastEvent = isShut
      ? `${playerName} shut the box (0)! Game complete.`
      : `${playerName} finished with ${remainingSum}. Game complete!`;
    return;
  }

  state.currentPlayerIndex += 1;
  state.openTiles = [...ALL_TILES];
  state.dice = [];
  state.hasRolled = false;
  state.validComboCount = 0;
  state.lastEvent = isShut
    ? `${playerName} shut the box (0)! Next player’s turn.`
    : `${playerName} scored ${remainingSum}. Next player’s turn.`;
}

export const shutTheBoxEngine: GameEngine<ShutTheBoxState> = {
  gameType: 'shut_the_box',

  createInitialState(players: HubPlayer[]): ShutTheBoxState {
    return {
      phase: 'LOBBY',
      playerOrder: players.map((p) => p.id),
      currentPlayerIndex: 0,
      openTiles: [...ALL_TILES],
      dice: [],
      hasRolled: false,
      validComboCount: 0,
      results: {},
      lastEvent: 'Host can start Shut the Box whenever everyone is in.',
      winnerIds: [],
      rollId: 0,
    };
  },

  onPlayerJoined(state, player) {
    if (!state.playerOrder.includes(player.id)) {
      state.playerOrder.push(player.id);
    }
  },

  handleAction(state, action, payload, ctx): boolean {
    const activeId = state.playerOrder[state.currentPlayerIndex] ?? null;
    const activeName = ctx.players.find((p) => p.id === activeId)?.name ?? 'Player';

    if (action === 'start') {
      if (!ctx.isAdmin) {
        ctx.sendError('Only the host can start the game.', 'UNAUTHORIZED');
        return false;
      }
      if (state.playerOrder.length === 0) return false;
      state.phase = 'PLAYING';
      state.currentPlayerIndex = 0;
      state.openTiles = [...ALL_TILES];
      state.dice = [];
      state.hasRolled = false;
      state.validComboCount = 0;
      state.results = {};
      state.winnerIds = [];
      const first = ctx.players.find((p) => p.id === state.playerOrder[0])?.name ?? 'Player 1';
      state.lastEvent = `${first} starts! Roll the dice to flip tiles.`;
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
      state.openTiles = [...ALL_TILES];
      state.dice = [];
      state.hasRolled = false;
      state.validComboCount = 0;
      state.results = {};
      state.winnerIds = [];
      state.lastEvent = 'Ready for a new round of Shut the Box.';
      ctx.broadcast();
      return true;
    }

    if (state.phase !== 'PLAYING' || !activeId) return false;
    if (ctx.playerId !== activeId) {
      ctx.sendError(`Wait for ${activeName}’s turn.`, 'UNAUTHORIZED');
      return false;
    }

    if (action === 'roll') {
      if (state.hasRolled) {
        ctx.sendError('Flip tiles matching your current roll first.');
        return false;
      }
      const allowOne = canRollOneDie(state.openTiles);
      const requestedOne = payload.dieCount === 1;
      const dice = requestedOne && allowOne ? [rollDie()] : [rollDie(), rollDie()];
      const target = dice.reduce((a, b) => a + b, 0);
      const combos = findValidTileCombos(state.openTiles, target);

      state.dice = dice;
      state.rollId += 1;

      if (combos.length === 0) {
        finalizePlayerTurn(state, activeId, activeName);
        ctx.broadcast();
        return true;
      }

      state.hasRolled = true;
      state.validComboCount = combos.length;
      state.lastEvent = `${activeName} rolled ${target}. Flip open tiles that add up to ${target}.`;
      ctx.broadcast();
      return true;
    }

    if (action === 'flip_tiles') {
      if (!state.hasRolled) {
        ctx.sendError('Roll the dice first.');
        return false;
      }
      if (!Array.isArray(payload.tiles)) {
        ctx.sendError('Select open tiles that add up to your roll.');
        return false;
      }
      const tiles = payload.tiles.filter((t): t is number => typeof t === 'number');
      const target = state.dice.reduce((a, b) => a + b, 0);
      if (!isValidTileSelection(state.openTiles, tiles, target)) {
        ctx.sendError(`Selected tiles must be open and sum to ${target}.`);
        return false;
      }

      const flipSet = new Set(tiles);
      state.openTiles = state.openTiles.filter((t) => !flipSet.has(t));
      state.hasRolled = false;
      state.validComboCount = 0;

      if (state.openTiles.length === 0) {
        finalizePlayerTurn(state, activeId, activeName);
      } else {
        state.lastEvent = `${activeName} flipped [${tiles.sort((a, b) => a - b).join(', ')}]. Roll again!`;
      }

      ctx.broadcast();
      return true;
    }

    return false;
  },

  toSnapshot(state): ShutTheBoxState {
    return {
      ...state,
      playerOrder: [...state.playerOrder],
      openTiles: [...state.openTiles],
      dice: [...state.dice],
      results: { ...state.results },
      winnerIds: [...state.winnerIds],
    };
  },
};
