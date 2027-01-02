import { BUILTIN_PACKS, pickCategoriesWithoutRepeat } from '../../game/categories';
import {
  buildInitialRoundScores,
  computeCategoryTotal,
  rollNextLetter,
  sumRoundScore,
} from '../../game/rules';
import {
  MAX_ANSWER_LEN,
  MAX_CATEGORIES_PER_PACK,
  MAX_CATEGORY_NAME_LEN,
  MAX_PACK_ID_LEN,
  MAX_PACK_NAME_LEN,
  isPlainObject,
  sanitizeText,
} from '../../game/security';
import type {
  GamePhase,
  PlayerState,
  RoomSettings,
  RoomSnapshot,
  RoundSummary,
  ScoringState,
} from '../../game/types';
import type {
  EngineActionContext,
  EngineSnapshotContext,
  GameEngine,
} from '../../hub/engine';
import type { HubPlayer } from '../../hub/types';

const defaultPack = BUILTIN_PACKS[0];

export interface LetterdashState {
  phase: GamePhase;
  settings: RoomSettings;
  currentRound: number;
  rolledLetter: string | null;
  rollId: number;
  usedLetters: string[];
  usedCategoriesByPack: Map<string, Set<string>>; // strictly server-side; never broadcast
  roundEndsAt: number | null;
  roundCategories: string[];
  players: Map<string, PlayerState>;
  playerJoinOrder: string[];
  scoringState: ScoringState;
  roundHistory: RoundSummary[];
  roundTimer: NodeJS.Timeout | null;
  activeBroadcast: (() => void) | null;
}

function createDefaultSettings(): RoomSettings {
  return {
    timeLimitSec: 120,
    totalRounds: 3,
    categoryCount: 10,
    includeAllLetters: false,
    avoidRepeatLetters: true,
    activePackId: defaultPack.id,
    activePackName: defaultPack.name,
    categories: [...defaultPack.categories],
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function createPlayerState(p: HubPlayer): PlayerState {
  return {
    id: p.id,
    name: p.name,
    connected: p.connected,
    isAdmin: p.isAdmin,
    readyForScoring: false,
    answers: {},
    scores: {},
    roundTotal: 0,
    totalScore: 0,
    roundScores: [],
    scoringCompleted: false,
    autoScoresConfirmed: false,
  };
}

function getOrderedPlayers(state: LetterdashState): PlayerState[] {
  const list: PlayerState[] = [];
  const seen = new Set<string>();
  for (const id of state.playerJoinOrder) {
    const player = state.players.get(id);
    if (player) {
      list.push(player);
      seen.add(id);
    }
  }
  for (const player of state.players.values()) {
    if (!seen.has(player.id)) list.push(player);
  }
  return list;
}

function checkPlayerScoringCompleted(player: PlayerState, categoryCount: number): boolean {
  for (let i = 0; i < categoryCount; i++) {
    const score = player.scores[i];
    if (score && !score.isBlank && !score.confirmed) {
      return false;
    }
  }
  return true;
}

function lockRoundAndEnterScoring(state: LetterdashState, broadcast: () => void): void {
  if (state.phase !== 'PLAYING') return;
  if (state.roundTimer) {
    clearTimeout(state.roundTimer);
    state.roundTimer = null;
  }

  state.phase = 'SCORING';
  state.roundEndsAt = null;

  const letter = state.rolledLetter ?? 'A';
  const ordered = getOrderedPlayers(state);
  const initialScores = buildInitialRoundScores(
    ordered.map((p) => ({ id: p.id, name: p.name, answers: p.answers })),
    state.roundCategories.length,
    letter
  );

  for (const player of ordered) {
    const pScores = initialScores[player.id] ?? {};
    player.scores = pScores;
    player.roundTotal = sumRoundScore(pScores);
    player.scoringCompleted = checkPlayerScoringCompleted(
      player,
      state.roundCategories.length
    );
    player.autoScoresConfirmed = false;
  }

  state.scoringState = {
    playerOrder: ordered.map((p) => p.id),
    currentCategoryIndex: 0,
  };

  broadcast();
}

function finishRoundAndTransition(state: LetterdashState, broadcast: () => void): void {
  const scoresByPlayer: Record<string, number> = {};
  for (const player of getOrderedPlayers(state)) {
    player.roundTotal = sumRoundScore(player.scores);
    player.totalScore += player.roundTotal;
    player.roundScores.push(player.roundTotal);
    player.scoringCompleted = true;
    scoresByPlayer[player.id] = player.roundTotal;
  }

  state.roundHistory.push({
    roundNumber: state.currentRound,
    letter: state.rolledLetter ?? '?',
    packName: state.settings.activePackName,
    scoresByPlayer,
  });

  if (state.currentRound >= state.settings.totalRounds) {
    state.phase = 'FINAL_LEADERBOARD';
  } else {
    state.phase = 'LEADERBOARD';
    state.rolledLetter = null;
  }

  broadcast();
}

function rejectUnauthorized(
  ctx: EngineActionContext,
  msgType: string,
  message: string
): boolean {
  ctx.logWarn('unauthorized_action', { roomCode: ctx.roomCode, type: msgType });
  ctx.sendError(message, 'UNAUTHORIZED');
  return false;
}

export const letterdashEngine: GameEngine<LetterdashState> = {
  gameType: 'letterdash',

  createInitialState(players: HubPlayer[]): LetterdashState {
    const map = new Map<string, PlayerState>();
    const order: string[] = [];
    for (const p of players) {
      map.set(p.id, createPlayerState(p));
      order.push(p.id);
    }
    return {
      phase: 'LOBBY',
      settings: createDefaultSettings(),
      currentRound: 0,
      rolledLetter: null,
      rollId: 0,
      usedLetters: [],
      usedCategoriesByPack: new Map(),
      roundEndsAt: null,
      roundCategories: [],
      players: map,
      playerJoinOrder: order,
      scoringState: { playerOrder: [...order], currentCategoryIndex: 0 },
      roundHistory: [],
      roundTimer: null,
      activeBroadcast: null,
    };
  },

  onPlayerJoined(state, player) {
    const existing = state.players.get(player.id);
    if (existing) {
      existing.name = player.name;
      existing.connected = player.connected;
      existing.isAdmin = player.isAdmin;
      return;
    }
    state.players.set(player.id, createPlayerState(player));
    state.playerJoinOrder.push(player.id);
    if (state.phase === 'SCORING' && !state.scoringState.playerOrder.includes(player.id)) {
      state.scoringState.playerOrder.push(player.id);
    }
  },

  onPlayerConnectionChanged(state, playerId, connected) {
    const p = state.players.get(playerId);
    if (p) p.connected = connected;
  },

  onAdminChanged(state, newAdminId) {
    for (const p of state.players.values()) {
      p.isAdmin = p.id === newAdminId;
    }
  },

  dispose(state) {
    if (state.roundTimer) {
      clearTimeout(state.roundTimer);
      state.roundTimer = null;
    }
    state.activeBroadcast = null;
  },

  handleAction(state, action, payload, ctx): boolean {
    state.activeBroadcast = ctx.broadcast;
    const sender = state.players.get(ctx.playerId);
    if (!sender) {
      ctx.logWarn('unauthorized_action', {
        roomCode: ctx.roomCode,
        type: action,
        reason: 'player_not_found',
      });
      ctx.sendError('Your player seat was not found. Please rejoin the room.', 'SESSION_INVALID');
      return false;
    }

    if (action === 'room:update_settings') {
      if (!ctx.isAdmin) {
        return rejectUnauthorized(ctx, action, 'Only the host can update room settings.');
      }
      if (state.phase !== 'LOBBY' && state.phase !== 'LEADERBOARD') return false;
      if (!isPlainObject(payload.settings)) return false;

      const incoming = payload.settings;
      const next: RoomSettings = { ...state.settings };

      if (incoming.timeLimitSec !== undefined) {
        next.timeLimitSec = clampInt(incoming.timeLimitSec, 15, 600, next.timeLimitSec);
      }
      if (incoming.totalRounds !== undefined) {
        next.totalRounds = clampInt(
          incoming.totalRounds,
          Math.max(1, state.currentRound),
          20,
          next.totalRounds
        );
      }
      if (incoming.categoryCount !== undefined) {
        next.categoryCount = clampInt(
          incoming.categoryCount,
          1,
          MAX_CATEGORIES_PER_PACK,
          next.categoryCount
        );
      }
      if (typeof incoming.includeAllLetters === 'boolean') {
        next.includeAllLetters = incoming.includeAllLetters;
      }
      if (typeof incoming.avoidRepeatLetters === 'boolean') {
        next.avoidRepeatLetters = incoming.avoidRepeatLetters;
      }
      if (typeof incoming.activePackId === 'string') {
        const cleanedId = sanitizeText(incoming.activePackId, MAX_PACK_ID_LEN);
        if (cleanedId) next.activePackId = cleanedId;
      }
      if (typeof incoming.activePackName === 'string') {
        const cleanedName = sanitizeText(incoming.activePackName, MAX_PACK_NAME_LEN);
        if (cleanedName) next.activePackName = cleanedName;
      }
      if (Array.isArray(incoming.categories)) {
        const cleaned = incoming.categories
          .slice(0, MAX_CATEGORIES_PER_PACK)
          .filter((c): c is string => typeof c === 'string')
          .map((c) => sanitizeText(c, MAX_CATEGORY_NAME_LEN))
          .filter(Boolean);
        if (cleaned.length > 0) {
          next.categories = cleaned;
          next.categoryCount = Math.min(next.categoryCount, cleaned.length);
        }
      }

      state.settings = next;
      ctx.broadcast();
      return true;
    }

    if (action === 'room:roll_letter') {
      if (!ctx.isAdmin) {
        return rejectUnauthorized(ctx, action, 'Only the host can roll the letter.');
      }
      if (state.phase !== 'LOBBY' && state.phase !== 'LEADERBOARD') return false;
      state.rolledLetter = rollNextLetter(
        state.settings.includeAllLetters,
        state.settings.avoidRepeatLetters,
        state.usedLetters
      );
      state.rollId += 1;
      ctx.broadcast();
      return true;
    }

    if (action === 'room:start_round') {
      if (!ctx.isAdmin) {
        return rejectUnauthorized(ctx, action, 'Only the host can start the round.');
      }
      if (state.phase !== 'LOBBY' && state.phase !== 'LEADERBOARD') return false;
      if (state.settings.categories.length === 0) {
        ctx.sendError('Select a category pack with at least one category.');
        return false;
      }

      if (!state.rolledLetter) {
        state.rolledLetter = rollNextLetter(
          state.settings.includeAllLetters,
          state.settings.avoidRepeatLetters,
          state.usedLetters
        );
        state.rollId += 1;
      }

      if (!state.usedLetters.includes(state.rolledLetter)) {
        state.usedLetters.push(state.rolledLetter);
      }

      const roundCount = Math.min(state.settings.categoryCount, state.settings.categories.length);
      const packKey =
        state.settings.activePackId.trim().toLowerCase() ||
        state.settings.activePackName.trim().toLowerCase() ||
        'default';
      const prevUsed = state.usedCategoriesByPack.get(packKey) ?? new Set<string>();
      const { picked, nextUsed, didReset } = pickCategoriesWithoutRepeat(
        state.settings.categories,
        roundCount,
        prevUsed
      );
      state.usedCategoriesByPack.set(packKey, nextUsed);
      state.roundCategories = picked;
      if (didReset) {
        ctx.logInfo('pack_prompts_reset', { roomCode: ctx.roomCode, packId: packKey });
      }

      state.currentRound += 1;
      if (state.currentRound > state.settings.totalRounds) {
        state.settings.totalRounds = state.currentRound;
      }
      state.phase = 'PLAYING';
      state.roundEndsAt = ctx.now + state.settings.timeLimitSec * 1000;

      for (const player of state.players.values()) {
        player.answers = {};
        player.scores = {};
        player.roundTotal = 0;
        player.readyForScoring = false;
        player.scoringCompleted = false;
        player.autoScoresConfirmed = false;
      }

      if (state.roundTimer) clearTimeout(state.roundTimer);
      state.roundTimer = setTimeout(() => {
        lockRoundAndEnterScoring(state, () => {
          state.activeBroadcast?.();
        });
      }, state.settings.timeLimitSec * 1000 + 500);

      ctx.broadcast();
      return true;
    }

    if (action === 'answer:update') {
      if (state.phase !== 'PLAYING') return false;
      if (typeof payload.categoryIndex !== 'number' || !Number.isFinite(payload.categoryIndex)) {
        return false;
      }
      if (typeof payload.value !== 'string') return false;
      const idx = Math.floor(payload.categoryIndex);
      if (idx < 0 || idx >= state.roundCategories.length) return false;
      sender.answers[idx] = sanitizeText(payload.value, MAX_ANSWER_LEN);
      return true;
    }

    if (action === 'answer:batch') {
      if (state.phase !== 'PLAYING') return false;
      if (!isPlainObject(payload.answers)) return false;
      for (const [key, value] of Object.entries(payload.answers)) {
        if (typeof value !== 'string') continue;
        const idx = Math.floor(Number(key));
        if (Number.isInteger(idx) && idx >= 0 && idx < state.roundCategories.length) {
          sender.answers[idx] = sanitizeText(value, MAX_ANSWER_LEN);
        }
      }
      return true;
    }

    if (action === 'player:ready') {
      if (state.phase !== 'PLAYING') return false;
      if (typeof payload.ready !== 'boolean') return false;
      sender.readyForScoring = payload.ready;

      const connectedPlayers = getOrderedPlayers(state).filter((p) => p.connected);
      if (
        connectedPlayers.length > 0 &&
        connectedPlayers.every((p) => p.readyForScoring)
      ) {
        lockRoundAndEnterScoring(state, ctx.broadcast);
        return true;
      }

      ctx.broadcast();
      return true;
    }

    if (action === 'room:end_round_early') {
      if (!ctx.isAdmin) {
        return rejectUnauthorized(ctx, action, 'Only the host can end the round early.');
      }
      if (state.phase !== 'PLAYING') return false;
      lockRoundAndEnterScoring(state, ctx.broadcast);
      return true;
    }

    if (action === 'scoring:advance_category') {
      if (!ctx.isAdmin) {
        return rejectUnauthorized(ctx, action, 'Only the host can navigate scoring prompts.');
      }
      if (state.phase !== 'SCORING') return false;
      if (typeof payload.categoryIndex !== 'number' || !Number.isFinite(payload.categoryIndex)) {
        return false;
      }
      const maxIdx = Math.max(0, state.roundCategories.length - 1);
      state.scoringState.currentCategoryIndex = clampInt(payload.categoryIndex, 0, maxIdx, 0);
      ctx.broadcast();
      return true;
    }

    if (action === 'scoring:advance_player') {
      if (!ctx.isAdmin) {
        return rejectUnauthorized(ctx, action, 'Only the host can navigate scoring prompts.');
      }
      if (state.phase !== 'SCORING') return false;
      if (typeof payload.playerIndex !== 'number' || !Number.isFinite(payload.playerIndex)) {
        return false;
      }
      const maxIdx = Math.max(0, state.roundCategories.length - 1);
      state.scoringState.currentCategoryIndex = clampInt(payload.playerIndex, 0, maxIdx, 0);
      ctx.broadcast();
      return true;
    }

    if (action === 'scoring:set_player_score' || action === 'scoring:admin_override') {
      if (!ctx.isAdmin) {
        return rejectUnauthorized(ctx, action, 'Only the host can modify scores.');
      }
      if (state.phase !== 'SCORING') return false;
      if (typeof payload.playerId !== 'string') return false;
      if (typeof payload.categoryIndex !== 'number' || !Number.isFinite(payload.categoryIndex)) {
        return false;
      }
      if (typeof payload.isUnique !== 'boolean') return false;
      if (typeof payload.bonusPoints !== 'number' || !Number.isFinite(payload.bonusPoints)) {
        return false;
      }

      const targetPlayer = state.players.get(payload.playerId);
      if (!targetPlayer) return false;
      const catIdx = Math.floor(payload.categoryIndex);
      const existing = targetPlayer.scores[catIdx];
      if (!existing) return false;

      const isUnique = payload.isUnique;
      const bonusPoints = Math.max(0, Math.min(50, Math.floor(payload.bonusPoints)));
      const { baseAwarded, bonusAwarded, total } = computeCategoryTotal(
        isUnique,
        bonusPoints
      );

      targetPlayer.scores[catIdx] = {
        ...existing,
        isUnique,
        baseAwarded,
        bonusPoints: bonusAwarded,
        total,
        scoredBy: 'admin',
        confirmed: true,
      };
      targetPlayer.roundTotal = sumRoundScore(targetPlayer.scores);
      targetPlayer.scoringCompleted = checkPlayerScoringCompleted(
        targetPlayer,
        state.roundCategories.length
      );
      ctx.broadcast();
      return true;
    }

    if (action === 'scoring:confirm_all') {
      if (!ctx.isAdmin) {
        return rejectUnauthorized(ctx, action, 'Only the host can confirm scores.');
      }
      if (state.phase !== 'SCORING') return false;
      if (typeof payload.playerId !== 'string') return false;
      const targetPlayer = state.players.get(payload.playerId);
      if (!targetPlayer) return false;

      for (let i = 0; i < state.roundCategories.length; i++) {
        const existing = targetPlayer.scores[i];
        if (!existing) continue;
        if (!existing.confirmed) {
          existing.confirmed = true;
          existing.scoredBy = 'admin';
        }
      }
      targetPlayer.roundTotal = sumRoundScore(targetPlayer.scores);
      targetPlayer.scoringCompleted = true;
      targetPlayer.autoScoresConfirmed = true;
      ctx.broadcast();
      return true;
    }

    if (action === 'scoring:finish_round') {
      if (!ctx.isAdmin) {
        return rejectUnauthorized(ctx, action, 'Only the host can finish scoring this round.');
      }
      if (state.phase !== 'SCORING') return false;
      finishRoundAndTransition(state, ctx.broadcast);
      return true;
    }

    if (action === 'game:reset') {
      if (!ctx.isAdmin) {
        return rejectUnauthorized(ctx, action, 'Only the host can reset the game.');
      }
      if (state.roundTimer) {
        clearTimeout(state.roundTimer);
        state.roundTimer = null;
      }
      state.phase = 'LOBBY';
      state.currentRound = 0;
      state.rolledLetter = null;
      state.usedLetters = [];
      state.usedCategoriesByPack.clear();
      state.roundEndsAt = null;
      state.roundCategories = [];
      state.roundHistory = [];
      state.scoringState = { playerOrder: [...state.playerJoinOrder], currentCategoryIndex: 0 };

      for (const player of state.players.values()) {
        player.answers = {};
        player.scores = {};
        player.roundTotal = 0;
        player.totalScore = 0;
        player.roundScores = [];
        player.readyForScoring = false;
        player.scoringCompleted = false;
        player.autoScoresConfirmed = false;
      }
      ctx.broadcast();
      return true;
    }

    return false;
  },

  toSnapshot(state, ctx: EngineSnapshotContext): RoomSnapshot {
    const players = getOrderedPlayers(state).map((p) => ({
      ...p,
      isAdmin: p.id === ctx.adminId,
      answers: { ...p.answers },
      scores: { ...p.scores },
      roundScores: [...p.roundScores],
    }));

    return {
      code: ctx.code,
      phase: state.phase,
      adminId: ctx.adminId,
      settings: {
        ...state.settings,
        categories: [...state.settings.categories],
      },
      currentRound: state.currentRound,
      rolledLetter: state.rolledLetter,
      rollId: state.rollId,
      usedLetters: [...state.usedLetters],
      roundEndsAt: state.roundEndsAt,
      serverNow: ctx.now,
      roundCategories: [...state.roundCategories],
      players,
      scoringState: {
        playerOrder: [...state.scoringState.playerOrder],
        currentCategoryIndex: state.scoringState.currentCategoryIndex,
      },
      roundHistory: state.roundHistory.map((r) => ({
        ...r,
        scoresByPlayer: { ...r.scoresByPlayer },
      })),
    };
  },
};
