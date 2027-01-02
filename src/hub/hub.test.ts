import assert from 'node:assert/strict';
import test from 'node:test';
import { lcrEngine } from '../games/lcr/engine';
import { letterdashEngine } from '../games/letterdash/engine';
import { shutTheBoxEngine } from '../games/shutTheBox/engine';
import {
  canRollOneDie,
  findValidTileCombos,
  isValidTileSelection,
} from '../games/shutTheBox/rules';
import { tenThousandEngine } from '../games/tenThousand/engine';
import {
  hasAnyScoringCombination,
  scoreSelectedDice,
} from '../games/tenThousand/rules';
import { warEngine } from '../games/war/engine';
import {
  createStandardDeck,
  dealWarDecks,
  dealWarDecksForPlayers,
} from '../games/war/rules';
import { yahtzeeEngine } from '../games/yahtzee/engine';
import {
  getYahtzeeTotals,
  scoreYahtzeeCategory,
} from '../games/yahtzee/rules';
import type { GameEngine } from './engine';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  createUniqueRoomCode,
  generateRoomCode,
  isValidRoomCode,
} from './roomCode';
import { RoomManager, type RoomClientContext, type RoomSocket } from './roomManager';
import type { GameType, HubRoomSnapshot } from './types';

function makeFakeSocket(): {
  socket: RoomSocket;
  messages: Array<Record<string, unknown>>;
  closed: boolean;
} {
  const messages: Array<Record<string, unknown>> = [];
  let closed = false;
  const socket: RoomSocket = {
    send(data: string) {
      messages.push(JSON.parse(data) as Record<string, unknown>);
    },
    close() {
      closed = true;
    },
    get isOpen() {
      return !closed;
    },
  };
  return { socket, messages, get closed() { return closed; } };
}

function makeRoomManager() {
  const engines: Record<GameType, GameEngine<unknown>> = {
    letterdash: letterdashEngine as GameEngine<unknown>,
    ten_thousand: tenThousandEngine as GameEngine<unknown>,
    shut_the_box: shutTheBoxEngine as GameEngine<unknown>,
    lcr: lcrEngine as GameEngine<unknown>,
    yahtzee: yahtzeeEngine as GameEngine<unknown>,
    war: warEngine as GameEngine<unknown>,
  };
  return new RoomManager({
    engines,
    maxRooms: 10,
    maxPlayersPerRoom: 8,
    adminGraceMs: 50,
    logInfo: () => {},
    logWarn: () => {},
  });
}

function makeCtx(socket: RoomSocket): RoomClientContext {
  return { socket, roomCode: null, playerId: null, sessionToken: null };
}

function lastHub(messages: Array<Record<string, unknown>>): HubRoomSnapshot {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].type === 'hub:state') {
      return messages[i].hub as HubRoomSnapshot;
    }
  }
  throw new Error('Expected hub:state message');
}

function lastToken(messages: Array<Record<string, unknown>>): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].type === 'session:token') {
      return String(messages[i].sessionToken);
    }
  }
  throw new Error('Expected session:token message');
}

test('6-character room codes use unambiguous alphabet and avoid collisions', () => {
  const existing = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const code = createUniqueRoomCode((c) => existing.has(c));
    assert.equal(code.length, ROOM_CODE_LENGTH);
    assert.equal(isValidRoomCode(code), true);
    assert.equal(existing.has(code), false);
    for (const ch of code) {
      assert.ok(ROOM_CODE_ALPHABET.includes(ch), `Unexpected char ${ch}`);
      assert.equal('0O1I'.includes(ch), false);
    }
    existing.add(code);
  }
  assert.equal(isValidRoomCode(generateRoomCode()), true);
  assert.equal(isValidRoomCode('ABCD'), false);
  assert.equal(isValidRoomCode('AB01CD'), false);
});

test('RoomManager enforces cross-room isolation, token checks, and preserves roster on game switch', () => {
  const rm = makeRoomManager();

  const hostSock = makeFakeSocket();
  const hostCtx = makeCtx(hostSock.socket);
  rm.registerSocketContext(hostCtx);
  assert.equal(rm.createRoom(hostCtx, 'host_001', 'Alex', 'letterdash'), true);
  const codeA = hostCtx.roomCode!;
  const hostToken = lastToken(hostSock.messages);
  assert.equal(isValidRoomCode(codeA), true);

  // Separate room B never collides or shares players
  const otherSock = makeFakeSocket();
  const otherCtx = makeCtx(otherSock.socket);
  rm.registerSocketContext(otherCtx);
  assert.equal(rm.createRoom(otherCtx, 'host_002', 'Sam', 'yahtzee'), true);
  const codeB = otherCtx.roomCode!;
  assert.notEqual(codeA, codeB);

  // Join room A as guest
  const guestSock = makeFakeSocket();
  const guestCtx = makeCtx(guestSock.socket);
  rm.registerSocketContext(guestCtx);
  assert.equal(rm.joinRoom(guestCtx, codeA, 'guest_001', 'Maya'), true);
  const guestToken = lastToken(guestSock.messages);

  // Session tokens are never leaked inside hub:state snapshots
  const snapJson = JSON.stringify(lastHub(guestSock.messages));
  assert.equal(snapJson.includes(hostToken), false);
  assert.equal(snapJson.includes(guestToken), false);

  // Duplicate/hijack tab attempting to reclaim guest seat without valid token is rejected
  const hijackSock = makeFakeSocket();
  const hijackCtx = makeCtx(hijackSock.socket);
  rm.registerSocketContext(hijackCtx);
  assert.equal(rm.joinRoom(hijackCtx, codeA, 'guest_001', 'Imposter', 'bad-token'), false);
  assert.equal(hijackSock.messages.at(-1)?.code, 'SESSION_INVALID');

  // Non-host cannot switch game
  assert.equal(rm.selectGame(guestCtx, 'ten_thousand'), false);
  assert.equal(guestSock.messages.at(-1)?.code, 'UNAUTHORIZED');

  // Host switches game -> roster and room code preserved
  assert.equal(rm.selectGame(hostCtx, 'ten_thousand'), true);
  const afterSwitch = lastHub(guestSock.messages);
  assert.equal(afterSwitch.code, codeA);
  assert.equal(afterSwitch.gameType, 'ten_thousand');
  assert.deepEqual(
    afterSwitch.players.map((p) => p.id),
    ['host_001', 'guest_001']
  );

  // Cross-room action mismatch rejected (Room B is Yahtzee, not 10,000)
  assert.equal(rm.dispatchGameAction(otherCtx, 'ten_thousand', 'start', {}), false);
  assert.equal(otherSock.messages.at(-1)?.code, 'GAME_MISMATCH');

  // Valid action in Room A still works with existing preserved session tokens
  assert.equal(rm.dispatchGameAction(hostCtx, 'ten_thousand', 'start', {}), true);
  assert.equal(lastHub(hostSock.messages).tenThousand?.phase, 'PLAYING');

  // Host reconnect with valid token succeeds
  const hostReconnSock = makeFakeSocket();
  const hostReconnCtx = makeCtx(hostReconnSock.socket);
  rm.registerSocketContext(hostReconnCtx);
  assert.equal(rm.joinRoom(hostReconnCtx, codeA, 'host_001', 'Alex', hostToken), true);
  assert.equal(lastHub(hostReconnSock.messages).code, codeA);
});

test('10,000 scoring rules evaluate singles, triples, straights, and bust detection', () => {
  assert.equal(scoreSelectedDice([1, 2, 3, 4, 5], [0, 1, 2, 3, 4]).points, 1500);
  assert.equal(scoreSelectedDice([2, 2, 2, 3, 4], [0, 1, 2]).points, 200);
  assert.equal(scoreSelectedDice([1, 1, 1, 5, 2], [0, 1, 2, 3]).points, 1050);
  assert.equal(scoreSelectedDice([1, 1, 1, 1, 2], [0, 1, 2, 3]).points, 2000);
  assert.equal(scoreSelectedDice([2, 3, 4, 6, 6], [0]).valid, false);
  assert.equal(hasAnyScoringCombination([2, 3, 4, 6, 6]), false);
  assert.equal(hasAnyScoringCombination([2, 3, 5, 6, 6]), true);
});

test('Shut the Box rules handle 1-die unlock, combo finding, and tile flip transitions', () => {
  assert.equal(canRollOneDie([1, 2, 3, 7]), false);
  assert.equal(canRollOneDie([1, 2, 3, 6]), true);
  assert.ok(findValidTileCombos([1, 2, 3, 4], 5).length >= 2);
  assert.equal(isValidTileSelection([1, 2, 3, 4], [1, 4], 5), true);
  assert.equal(isValidTileSelection([1, 2, 3, 4], [1, 3], 5), false);

  const players = [{ id: 'p1_test', name: 'Alex', connected: true, isAdmin: true }];
  const state = shutTheBoxEngine.createInitialState(players, 'p1_test');
  let broadcasts = 0;
  const ctx = {
    roomCode: 'ABCDEF',
    playerId: 'p1_test',
    isAdmin: true,
    players,
    playerJoinOrder: ['p1_test'],
    adminId: 'p1_test',
    now: Date.now(),
    broadcast: () => { broadcasts += 1; },
    sendError: () => {},
    logInfo: () => {},
    logWarn: () => {},
  };
  assert.equal(shutTheBoxEngine.handleAction(state, 'start', {}, ctx), true);
  assert.equal(state.phase, 'PLAYING');
  assert.equal(shutTheBoxEngine.handleAction(state, 'roll', { dieCount: 2 }, ctx), true);
  assert.ok(broadcasts >= 2);
});

test('LCR requires 3 players and passes chips while tracking the pot', () => {
  const twoPlayers = [
    { id: 'p1_test', name: 'A', connected: true, isAdmin: true },
    { id: 'p2_test', name: 'B', connected: true, isAdmin: false },
  ];
  const lcrState = lcrEngine.createInitialState(twoPlayers, 'p1_test');
  let lastErr = '';
  const ctx = {
    roomCode: 'ABCDEF',
    playerId: 'p1_test',
    isAdmin: true,
    players: twoPlayers,
    playerJoinOrder: twoPlayers.map((p) => p.id),
    adminId: 'p1_test',
    now: Date.now(),
    broadcast: () => {},
    sendError: (m: string) => { lastErr = m; },
    logInfo: () => {},
    logWarn: () => {},
  };
  assert.equal(lcrEngine.handleAction(lcrState, 'start', {}, ctx), false);
  assert.match(lastErr, /at least 3 players/i);

  const p3 = { id: 'p3_test', name: 'C', connected: true, isAdmin: false };
  lcrEngine.onPlayerJoined!(lcrState, p3, [...twoPlayers, p3]);
  ctx.players = [...twoPlayers, p3];
  ctx.playerJoinOrder = ctx.players.map((p) => p.id);
  assert.equal(lcrEngine.handleAction(lcrState, 'start', {}, ctx), true);
  assert.equal(lcrEngine.handleAction(lcrState, 'roll', {}, ctx), true);
  const totalChips =
    (lcrState.chips.p1_test ?? 0) +
    (lcrState.chips.p2_test ?? 0) +
    (lcrState.chips.p3_test ?? 0) +
    lcrState.pot;
  assert.equal(totalChips, 9);
});

test('Yahtzee scoring handles upper bonus, straights, full house, and Yahtzee bonus', () => {
  assert.equal(scoreYahtzeeCategory('full_house', [3, 3, 3, 5, 5]).points, 25);
  assert.equal(scoreYahtzeeCategory('small_straight', [2, 3, 4, 5, 2]).points, 30);
  assert.equal(scoreYahtzeeCategory('large_straight', [2, 3, 4, 5, 6]).points, 40);
  assert.equal(scoreYahtzeeCategory('yahtzee', [6, 6, 6, 6, 6]).points, 50);

  const cardWithYahtzee = {
    categories: { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18, yahtzee: 50 },
    yahtzeeBonusCount: 1,
  };
  const totals = getYahtzeeTotals(cardWithYahtzee);
  assert.equal(totals.upperSubtotal, 63);
  assert.equal(totals.upperBonus, 35);
  assert.equal(totals.yahtzeeBonusTotal, 100);
  assert.equal(totals.grandTotal, 63 + 35 + 50 + 100);

  const joker = scoreYahtzeeCategory('large_straight', [6, 6, 6, 6, 6], cardWithYahtzee);
  assert.equal(joker.awardsYahtzeeBonus, true);
  assert.equal(joker.points, 40);
});

test('War deals 52 unique cards evenly for 2–4 players, queues 5th player, and hides decks', () => {
  assert.equal(createStandardDeck().length, 52);
  const { deckA, deckB } = dealWarDecks();
  assert.equal(deckA.length, 26);
  assert.equal(deckB.length, 26);

  const threeHands = dealWarDecksForPlayers(3);
  assert.deepEqual(
    threeHands.map((h) => h.length),
    [18, 17, 17]
  );
  const fourHands = dealWarDecksForPlayers(4);
  assert.deepEqual(
    fourHands.map((h) => h.length),
    [13, 13, 13, 13]
  );

  const players = [
    { id: 'p1_test', name: 'Alice', connected: true, isAdmin: true },
    { id: 'p2_test', name: 'Bob', connected: true, isAdmin: false },
    { id: 'p3_test', name: 'Cara', connected: true, isAdmin: false },
    { id: 'p4_test', name: 'Dan', connected: true, isAdmin: false },
    { id: 'p5_test', name: 'Eve', connected: true, isAdmin: false },
  ];
  const state = warEngine.createInitialState(players, 'p1_test');
  assert.equal(state.seatIds.length, 4);
  assert.deepEqual(state.queue, ['p5_test']);

  const baseCtx = {
    roomCode: 'ABCDEF',
    playerId: 'p1_test',
    isAdmin: true,
    players,
    playerJoinOrder: players.map((p) => p.id),
    adminId: 'p1_test',
    now: Date.now(),
    broadcast: () => {},
    sendError: () => {},
    logInfo: () => {},
    logWarn: () => {},
  };
  assert.equal(warEngine.handleAction(state, 'start', {}, baseCtx), true);

  const snap = warEngine.toSnapshot(state, {
    code: 'ABCDEF',
    adminId: 'p1_test',
    players,
    now: Date.now(),
  }) as Record<string, unknown>;
  assert.equal('decks' in snap, false);
  assert.equal('pot' in snap, false);

  // Queued 5th player cannot flip
  assert.equal(
    warEngine.handleAction(state, 'flip', {}, { ...baseCtx, playerId: 'p5_test', isAdmin: false }),
    false
  );

  // All 4 seated players flip -> battle resolves, total cards stay 52
  for (const pid of ['p1_test', 'p2_test', 'p3_test', 'p4_test']) {
    assert.equal(
      warEngine.handleAction(state, 'flip', {}, { ...baseCtx, playerId: pid, isAdmin: pid === 'p1_test' }),
      true
    );
  }
  assert.equal(state.roundCount, 1);
  const totalCards =
    state.seatIds.reduce((sum, id) => sum + (state.decks[id]?.length ?? 0), 0) +
    state.pot.length;
  assert.equal(totalCards, 52);

  // Verify forced multi-way war between 2 of 4 players excludes non-tied players from warContenderIds
  state.phase = 'PLAYING';
  state.warContenderIds = [];
  state.ready = {};
  state.pot = [];
  state.battle = { cards: {}, potCount: 0, warDepth: 0, outcome: 'none', roundWinnerId: null };
  state.decks = {
    p1_test: [{ rank: 14, suit: 'S' }, { rank: 2, suit: 'C' }, { rank: 9, suit: 'D' }],
    p2_test: [{ rank: 14, suit: 'H' }, { rank: 3, suit: 'C' }, { rank: 10, suit: 'D' }],
    p3_test: [{ rank: 5, suit: 'S' }, { rank: 4, suit: 'C' }],
    p4_test: [{ rank: 4, suit: 'H' }, { rank: 6, suit: 'D' }],
  };
  for (const pid of ['p1_test', 'p2_test', 'p3_test', 'p4_test']) {
    assert.equal(
      warEngine.handleAction(state, 'flip', {}, { ...baseCtx, playerId: pid, isAdmin: pid === 'p1_test' }),
      true
    );
  }
  assert.equal(state.battle.outcome, 'war');
  assert.deepEqual(state.warContenderIds, ['p1_test', 'p2_test']);
  // Non-tied seated player cannot flip during the tie-breaker war
  assert.equal(
    warEngine.handleAction(state, 'flip', {}, { ...baseCtx, playerId: 'p3_test', isAdmin: false }),
    false
  );
  // Tied contenders resolve the war
  assert.equal(warEngine.handleAction(state, 'flip', {}, baseCtx), true);
  assert.equal(
    warEngine.handleAction(state, 'flip', {}, { ...baseCtx, playerId: 'p2_test', isAdmin: false }),
    true
  );
  assert.equal(state.battle.outcome, 'round_win');
  assert.equal(state.battle.roundWinnerId, 'p2_test');
});
