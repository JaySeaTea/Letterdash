import test from 'node:test';
import assert from 'node:assert/strict';
import { pickCategoriesWithoutRepeat } from './categories';
import {
  analyzeAlliteration,
  buildInitialRoundScores,
  checkStartsWithLetter,
  computeCategoryTotal,
  computeRankings,
  extractSignificantWords,
  formatTimer,
  getCountdownBeepSlot,
  getMsUntilNextCountdownBoundary,
  getNextScoringAction,
  getTimerAudioCue,
  normalizeAnswer,
  rollNextLetter,
} from './rules';
import type { PlayerState } from './types';

test('normalizeAnswer strips punctuation, case, accents, and leading articles', () => {
  assert.equal(normalizeAnswer('  The Matrix!  '), 'matrix');
  assert.equal(normalizeAnswer('matrix'), 'matrix');
  assert.equal(normalizeAnswer('A Big Cat'), 'big cat');
  assert.equal(normalizeAnswer('An Apple.'), 'apple');
  assert.equal(normalizeAnswer('Pokémon'), 'pokemon');
  assert.equal(normalizeAnswer('   '), '');
});

test('extractSignificantWords ignores filler words', () => {
  assert.deepEqual(extractSignificantWords('Beauty and the Beast'), [
    'Beauty',
    'Beast',
  ]);
  assert.deepEqual(extractSignificantWords('Lord of the Rings'), [
    'Lord',
    'Rings',
  ]);
  assert.deepEqual(extractSignificantWords('Big Brave Brown Bear'), [
    'Big',
    'Brave',
    'Brown',
    'Bear',
  ]);
});

test('checkStartsWithLetter ignores leading articles', () => {
  assert.equal(checkStartsWithLetter('The Beatles', 'B'), true);
  assert.equal(checkStartsWithLetter('A Banana', 'B'), true);
  assert.equal(checkStartsWithLetter('Apple', 'B'), false);
  assert.equal(checkStartsWithLetter('', 'B'), false);
});

test('analyzeAlliteration awards +1 per extra matching word, ignoring fillers', () => {
  assert.deepEqual(analyzeAlliteration('Bear', 'B'), {
    matchingWords: ['Bear'],
    matchingWordCount: 1,
    detectedBonus: 0,
  });

  assert.deepEqual(analyzeAlliteration('Brown Bear', 'B'), {
    matchingWords: ['Brown', 'Bear'],
    matchingWordCount: 2,
    detectedBonus: 1,
  });

  assert.deepEqual(analyzeAlliteration('Big Brown Bear', 'B'), {
    matchingWords: ['Big', 'Brown', 'Bear'],
    matchingWordCount: 3,
    detectedBonus: 2,
  });

  assert.deepEqual(analyzeAlliteration('Beauty and the Beast', 'B'), {
    matchingWords: ['Beauty', 'Beast'],
    matchingWordCount: 2,
    detectedBonus: 1,
  });

  assert.deepEqual(analyzeAlliteration('Big Bold Brave Brown Bear', 'B'), {
    matchingWords: ['Big', 'Bold', 'Brave', 'Brown', 'Bear'],
    matchingWordCount: 5,
    detectedBonus: 4,
  });

  // Does not start with letter -> no bonus
  assert.deepEqual(analyzeAlliteration('Very Big Bear', 'B'), {
    matchingWords: ['Big', 'Bear'],
    matchingWordCount: 2,
    detectedBonus: 0,
  });
});

test('computeCategoryTotal computes base + unbounded bonus only when unique', () => {
  assert.deepEqual(computeCategoryTotal(true, 0), {
    baseAwarded: 1,
    bonusAwarded: 0,
    total: 1,
  });
  assert.deepEqual(computeCategoryTotal(true, 3), {
    baseAwarded: 1,
    bonusAwarded: 3,
    total: 4,
  });
  assert.deepEqual(computeCategoryTotal(false, 4), {
    baseAwarded: 0,
    bonusAwarded: 0,
    total: 0,
  });
});

test('buildInitialRoundScores flags duplicates, blanks, invalid letters, and alliteration', () => {
  const scores = buildInitialRoundScores(
    [
      {
        id: 'p1',
        name: 'Alex',
        answers: {
          0: 'The Bear',
          1: 'Big Brown Bear',
          2: 'Apple',
          3: '',
        },
      },
      {
        id: 'p2',
        name: 'Maya',
        answers: {
          0: 'bear!',
          1: 'Beauty and the Beast',
          2: 'Banana',
          3: 'Blue Berry Blast',
        },
      },
    ],
    4,
    'B'
  );

  // Category 0: duplicate ("The Bear" vs "bear!")
  assert.equal(scores.p1[0].isUnique, false);
  assert.equal(scores.p1[0].total, 0);
  assert.deepEqual(scores.p1[0].duplicateOfNames, ['Maya']);
  assert.equal(scores.p2[0].isUnique, false);
  assert.deepEqual(scores.p2[0].duplicateOfNames, ['Alex']);

  // Category 1: unique with multi-word alliteration
  assert.equal(scores.p1[1].isUnique, true);
  assert.equal(scores.p1[1].matchingWordCount, 3);
  assert.equal(scores.p1[1].bonusPoints, 2);
  assert.equal(scores.p1[1].total, 3);

  assert.equal(scores.p2[1].isUnique, true);
  assert.equal(scores.p2[1].matchingWordCount, 2);
  assert.equal(scores.p2[1].bonusPoints, 1);
  assert.equal(scores.p2[1].total, 2);

  // Category 2: invalid starting letter for Alex, valid for Maya
  assert.equal(scores.p1[2].startsWithLetter, false);
  assert.equal(scores.p1[2].isUnique, false);
  assert.equal(scores.p1[2].total, 0);
  assert.equal(scores.p2[2].startsWithLetter, true);
  assert.equal(scores.p2[2].total, 1);

  // Category 3: blank vs 3-word alliteration
  assert.equal(scores.p1[3].isBlank, true);
  assert.equal(scores.p1[3].confirmed, true);
  assert.equal(scores.p2[3].total, 3);
});

test('rollNextLetter avoids repeats when configured and handles exhaustion', () => {
  const used = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T'];
  assert.equal(rollNextLetter(false, true, used, 0), 'W');
  // All classic letters used -> falls back to full classic pool
  const allClassic = [...used, 'W'];
  assert.equal(rollNextLetter(false, true, allClassic, 0), 'A');
  // Include all letters includes Q
  assert.equal(rollNextLetter(true, false, [], 16 / 26 + 0.001), 'Q');
});

test('computeRankings uses competition ranking for ties', () => {
  const makePlayer = (id: string, name: string, totalScore: number): PlayerState => ({
    id,
    name,
    connected: true,
    isAdmin: false,
    readyForScoring: false,
    answers: {},
    scores: {},
    roundTotal: 0,
    totalScore,
    roundScores: [],
    scoringCompleted: true,
  });

  const ranked = computeRankings([
    makePlayer('1', 'Zoe', 10),
    makePlayer('2', 'Alex', 15),
    makePlayer('3', 'Ben', 15),
    makePlayer('4', 'Cara', 8),
  ]);

  assert.deepEqual(
    ranked.map((r) => ({ name: r.player.name, rank: r.rank, tied: r.isTied })),
    [
      { name: 'Alex', rank: 1, tied: true },
      { name: 'Ben', rank: 1, tied: true },
      { name: 'Zoe', rank: 3, tied: false },
      { name: 'Cara', rank: 4, tied: false },
    ]
  );
});

test('formatTimer formats M:SS cleanly', () => {
  assert.equal(formatTimer(125), '2:05');
  assert.equal(formatTimer(9.2), '0:10');
  assert.equal(formatTimer(0), '0:00');
  assert.equal(formatTimer(-3), '0:00');
});

test('getTimerAudioCue triggers one-minute warning only for rounds over 90s', () => {
  assert.equal(getTimerAudioCue(61, 60, 120), 'one-minute');
  assert.equal(getTimerAudioCue(61, 60, 91), 'one-minute');
  assert.equal(getTimerAudioCue(61, 60, 90), 'none');
  assert.equal(getTimerAudioCue(61, 60, 60), 'none');
  assert.equal(getTimerAudioCue(60, 60, 120), 'none');
  assert.equal(getTimerAudioCue(null, 60, 120), 'none');
  // Handles slight frame skips across 60s
  assert.equal(getTimerAudioCue(62, 59, 120), 'one-minute');
});

test('getTimerAudioCue distinguishes final-tick (10..6) and final-urgent (5..1)', () => {
  assert.equal(getTimerAudioCue(12, 11, 120), 'none');
  assert.equal(getTimerAudioCue(11, 10, 120), 'final-tick');
  assert.equal(getTimerAudioCue(7, 6, 120), 'final-tick');
  assert.equal(getTimerAudioCue(6, 5, 120), 'final-urgent');
  assert.equal(getTimerAudioCue(2, 1, 120), 'final-urgent');
  assert.equal(getTimerAudioCue(1, 0, 120), 'none');
  assert.equal(getTimerAudioCue(5, 5, 120), 'none');
});

test('getNextScoringAction advances, wraps around, and finishes round cleanly', () => {
  // Advances to next uncompleted player
  assert.deepEqual(
    getNextScoringAction(['p1', 'p2', 'p3'], 0, new Set(['p1'])),
    { action: 'advance', playerIndex: 1 }
  );

  // Skips already-completed players in front
  assert.deepEqual(
    getNextScoringAction(['p1', 'p2', 'p3'], 0, new Set(['p1', 'p2'])),
    { action: 'advance', playerIndex: 2 }
  );

  // Wraps around to earlier uncompleted player
  assert.deepEqual(
    getNextScoringAction(['p1', 'p2', 'p3'], 2, new Set(['p2', 'p3'])),
    { action: 'advance', playerIndex: 0 }
  );

  // Finishes round when all players are complete
  assert.deepEqual(
    getNextScoringAction(['p1', 'p2'], 1, new Set(['p1', 'p2'])),
    { action: 'finish_round' }
  );

  // Single player & empty list finish round
  assert.deepEqual(
    getNextScoringAction(['p1'], 0, new Set(['p1'])),
    { action: 'finish_round' }
  );
  assert.deepEqual(
    getNextScoringAction([], 0, new Set()),
    { action: 'finish_round' }
  );
});

test('getCountdownBeepSlot emits 1 beep/sec for 10..4s and 2 beeps/sec for 3..0s', () => {
  assert.equal(getCountdownBeepSlot(10.1), null);
  assert.equal(getCountdownBeepSlot(0), null);
  assert.equal(getCountdownBeepSlot(-1), null);

  // 10..4s -> 7 distinct 1-second slots
  const slowSlots = new Set(
    [10.0, 9.6, 9.0, 8.2, 7.9, 7.0, 6.1, 5.5, 5.0, 4.4, 4.0, 3.1].map(
      getCountdownBeepSlot
    )
  );
  assert.deepEqual(
    slowSlots,
    new Set(['sec-10', 'sec-9', 'sec-8', 'sec-7', 'sec-6', 'sec-5', 'sec-4'])
  );

  // 3..0s -> 6 distinct 0.5-second slots
  const fastTimes = [3.0, 2.5, 2.0, 1.5, 1.0, 0.5];
  const fastSlots = fastTimes.map(getCountdownBeepSlot);
  assert.equal(new Set(fastSlots).size, 6);
  assert.deepEqual(fastSlots, [
    'half-6',
    'half-5',
    'half-4',
    'half-3',
    'half-2',
    'half-1',
  ]);
  // Mid-half-second samples land on the same slot (no double-fire)
  assert.equal(getCountdownBeepSlot(2.9), 'half-6');
  assert.equal(getCountdownBeepSlot(2.6), 'half-6');
  assert.equal(getCountdownBeepSlot(2.4), 'half-5');
  assert.equal(getCountdownBeepSlot(0.2), 'half-1');
});

test('getMsUntilNextCountdownBoundary snaps cleanly to countdown boundaries', () => {
  assert.equal(getMsUntilNextCountdownBoundary(0), 0);
  assert.equal(getMsUntilNextCountdownBoundary(10.08), 80);
  assert.equal(getMsUntilNextCountdownBoundary(15), 150);
  assert.equal(getMsUntilNextCountdownBoundary(9.4), 400);
  assert.equal(getMsUntilNextCountdownBoundary(3.4), 400);
  assert.equal(getMsUntilNextCountdownBoundary(2.75), 250);
  assert.equal(getMsUntilNextCountdownBoundary(0.35), 350);
});

test('pickCategoriesWithoutRepeat exhausts pack before repeating and never duplicates within a round', () => {
  const pack = ['P1', 'P2', 'P3', 'P4', 'P5'];
  const deterministicRand = (() => {
    const seq = [0.2, 0.7, 0.1, 0.9, 0.4, 0.6];
    let i = 0;
    return () => seq[i++ % seq.length];
  })();

  // Round 1: pick 3 from 5 unused
  const r1 = pickCategoriesWithoutRepeat(pack, 3, new Set(), deterministicRand);
  assert.equal(r1.picked.length, 3);
  assert.equal(new Set(r1.picked).size, 3);
  assert.equal(r1.didReset, false);
  assert.equal(r1.nextUsed.size, 3);

  // Round 2: pick 3 when only 2 remain unused -> takes remaining 2 first, resets, fills 1 without in-round duplicate
  const remainingBeforeR2 = pack.filter((p) => !r1.nextUsed.has(p.toLowerCase()));
  const r2 = pickCategoriesWithoutRepeat(pack, 3, r1.nextUsed, deterministicRand);
  assert.equal(r2.picked.length, 3);
  assert.equal(new Set(r2.picked).size, 3);
  assert.equal(r2.didReset, true);
  // Both remaining unused prompts MUST be included in Round 2 before any repeat
  for (const mustHave of remainingBeforeR2) {
    assert.ok(r2.picked.includes(mustHave), `Expected ${mustHave} in round 2`);
  }
  // Used set now tracks the 3 prompts chosen in Round 2
  assert.equal(r2.nextUsed.size, 3);

  // Round 3: remaining 2 prompts must be distinct from Round 2's 3 prompts
  const r3 = pickCategoriesWithoutRepeat(pack, 2, r2.nextUsed, deterministicRand);
  assert.equal(r3.didReset, false);
  assert.equal(r3.picked.length, 2);
  for (const p of r3.picked) {
    assert.equal(r2.picked.includes(p), false);
  }
  assert.equal(r3.nextUsed.size, 5);
});
