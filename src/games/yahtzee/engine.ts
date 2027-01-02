import type { GameEngine } from '../../hub/engine';
import type { HubPlayer, YahtzeeScorecard, YahtzeeState } from '../../hub/types';
import {
  YAHTZEE_CATEGORIES,
  YAHTZEE_CATEGORY_LABELS,
  getYahtzeeTotals,
  isValidYahtzeeCategory,
  rollDie,
  scoreYahtzeeCategory,
} from './rules';

function emptyScorecard(): YahtzeeScorecard {
  return { categories: {}, yahtzeeBonusCount: 0 };
}

function allScorecardsFull(state: YahtzeeState): boolean {
  for (const pid of state.playerOrder) {
    const card = state.scorecards[pid];
    if (!card) return false;
    if (Object.keys(card.categories).length < YAHTZEE_CATEGORIES.length) {
      return false;
    }
  }
  return state.playerOrder.length > 0;
}

export const yahtzeeEngine: GameEngine<YahtzeeState> = {
  gameType: 'yahtzee',

  createInitialState(players: HubPlayer[]): YahtzeeState {
    const order = players.map((p) => p.id);
    const scorecards: Record<string, YahtzeeScorecard> = {};
    for (const pid of order) {
      scorecards[pid] = emptyScorecard();
    }
    return {
      phase: 'LOBBY',
      playerOrder: order,
      currentPlayerIndex: 0,
      roundNumber: 1,
      dice: [1, 2, 3, 4, 5],
      held: [false, false, false, false, false],
      rollsUsed: 0,
      scorecards,
      lastEvent: 'Press Start to roll your first Yahtzee turn.',
      winnerIds: [],
      rollId: 0,
    };
  },

  onPlayerJoined(state, player) {
    if (!state.playerOrder.includes(player.id)) {
      state.playerOrder.push(player.id);
      state.scorecards[player.id] = emptyScorecard();
    }
  },

  handleAction(state, action, payload, ctx): boolean {
    if (action === 'start') {
      if (!ctx.isAdmin) {
        ctx.sendError('Only the host can start the game.', 'UNAUTHORIZED');
        return false;
      }
      if (state.playerOrder.length === 0) {
        state.playerOrder = ctx.players.map((p) => p.id);
      }
      state.phase = 'PLAYING';
      state.currentPlayerIndex = 0;
      state.roundNumber = 1;
      state.dice = [1, 2, 3, 4, 5];
      state.held = [false, false, false, false, false];
      state.rollsUsed = 0;
      state.winnerIds = [];
      state.scorecards = {};
      for (const pid of state.playerOrder) {
        state.scorecards[pid] = emptyScorecard();
      }
      const first = ctx.players.find((p) => p.id === state.playerOrder[0])?.name ?? 'Player 1';
      state.lastEvent = `${first} starts Round 1 — up to 3 rolls per turn.`;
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
      state.roundNumber = 1;
      state.dice = [1, 2, 3, 4, 5];
      state.held = [false, false, false, false, false];
      state.rollsUsed = 0;
      state.winnerIds = [];
      state.scorecards = {};
      for (const pid of state.playerOrder) {
        state.scorecards[pid] = emptyScorecard();
      }
      state.lastEvent = 'Ready for a new game of Yahtzee.';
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
      if (state.rollsUsed >= 3) {
        ctx.sendError('All 3 rolls used. Pick a category to score.');
        return false;
      }
      const nextDice = [...state.dice];
      for (let i = 0; i < 5; i++) {
        if (state.rollsUsed === 0 || !state.held[i]) {
          nextDice[i] = rollDie();
        }
      }
      state.dice = nextDice;
      state.rollsUsed += 1;
      state.rollId += 1;
      const rollsLeft = 3 - state.rollsUsed;
      state.lastEvent =
        rollsLeft > 0
          ? `${activeName} rolled (${rollsLeft} roll${rollsLeft === 1 ? '' : 's'} left).`
          : `${activeName} used all 3 rolls — choose a scorecard category.`;
      ctx.broadcast();
      return true;
    }

    if (action === 'toggle_hold') {
      if (state.rollsUsed === 0 || state.rollsUsed >= 3) return false;
      const idx = Math.floor(Number(payload.index));
      if (!Number.isInteger(idx) || idx < 0 || idx > 4) return false;
      state.held[idx] = !state.held[idx];
      ctx.broadcast();
      return true;
    }

    if (action === 'score_category') {
      if (state.rollsUsed === 0) {
        ctx.sendError('Roll the dice before scoring a category.');
        return false;
      }
      if (!isValidYahtzeeCategory(payload.category)) {
        ctx.sendError('Invalid scorecard category.');
        return false;
      }
      const card = state.scorecards[activeId] ?? emptyScorecard();
      state.scorecards[activeId] = card;
      if (card.categories[payload.category] !== undefined) {
        ctx.sendError('That category is already scored.');
        return false;
      }

      const { points, awardsYahtzeeBonus } = scoreYahtzeeCategory(
        payload.category,
        state.dice,
        card
      );
      card.categories[payload.category] = points;
      if (awardsYahtzeeBonus) {
        card.yahtzeeBonusCount += 1;
      }

      const catLabel = YAHTZEE_CATEGORY_LABELS[payload.category];
      const bonusNote = awardsYahtzeeBonus ? ' +100 Yahtzee bonus!' : '';

      if (allScorecardsFull(state)) {
        let best = -1;
        let winners: string[] = [];
        for (const pid of state.playerOrder) {
          const total = getYahtzeeTotals(state.scorecards[pid] ?? emptyScorecard()).grandTotal;
          if (total > best) {
            best = total;
            winners = [pid];
          } else if (total === best) {
            winners.push(pid);
          }
        }
        state.winnerIds = winners;
        state.phase = 'FINISHED';
        const winnerNames = winners
          .map((id) => ctx.players.find((p) => p.id === id)?.name ?? 'Player')
          .join(' & ');
        state.lastEvent = `${activeName} scored ${points} in ${catLabel}${bonusNote}. ${winnerNames} win${winners.length === 1 ? 's' : ''} with ${best}!`;
        ctx.broadcast();
        return true;
      }

      // Advance to the next player with open categories.
      const len = state.playerOrder.length;
      const prevIdx = state.currentPlayerIndex;
      let nextIdx = (prevIdx + 1) % len;
      if (nextIdx <= prevIdx) {
        state.roundNumber = Math.min(13, state.roundNumber + 1);
      }
      for (let step = 0; step < len; step++) {
        const candidateId = state.playerOrder[nextIdx];
        const candidateCard = state.scorecards[candidateId];
        if (!candidateCard || Object.keys(candidateCard.categories).length < YAHTZEE_CATEGORIES.length) {
          break;
        }
        nextIdx = (nextIdx + 1) % len;
      }

      state.currentPlayerIndex = nextIdx;
      state.rollsUsed = 0;
      state.held = [false, false, false, false, false];
      const nextName = ctx.players.find((p) => p.id === state.playerOrder[nextIdx])?.name ?? 'Next';
      state.lastEvent = `${activeName} scored ${points} in ${catLabel}${bonusNote}. Up next: ${nextName}.`;
      ctx.broadcast();
      return true;
    }

    return false;
  },

  toSnapshot(state): YahtzeeState {
    const scorecards: Record<string, YahtzeeScorecard> = {};
    for (const [pid, card] of Object.entries(state.scorecards)) {
      scorecards[pid] = {
        categories: { ...card.categories },
        yahtzeeBonusCount: card.yahtzeeBonusCount,
      };
    }
    return {
      ...state,
      playerOrder: [...state.playerOrder],
      dice: [...state.dice],
      held: [...state.held],
      scorecards,
      winnerIds: [...state.winnerIds],
    };
  },
};
