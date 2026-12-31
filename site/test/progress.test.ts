import assert from 'node:assert/strict';
import { test } from 'node:test';
import { currentLevel, emptyProgress, parseProgress, recordTry, skipLevel } from '../src/progress.ts';

test('saved text that is missing, broken or nonsense means a fresh start', () => {
  for (const text of [null, '', '{', 'null', '7', '[]', '"x"', '{"solved":"all","tries":3,"skipped":null,"playedMs":"long"}']) {
    assert.deepEqual(parseProgress(text), emptyProgress(), String(text));
  }
});

test('impossible levels and counts are dropped, and the rest is kept', () => {
  const text = '{"solved":[1,1,2.5,99,-1,"3"],"skipped":[2],"tries":{"1":4,"12":1,"2":-3},"playedMs":-1}';
  assert.deepEqual(parseProgress(text), { solved: [1], skipped: [2], tries: { 1: 4 }, playedMs: 0 });
});

test('a try counts, a win counts once, and a long pause counts as five minutes', () => {
  const once = recordTry(emptyProgress(), 1, true, 1_000);
  const twice = recordTry(once, 1, true, 3_600_000);
  assert.deepEqual(twice, { tries: { 1: 2 }, solved: [1], skipped: [], playedMs: 301_000 });
});

test('the current level is the first one neither solved nor skipped', () => {
  assert.equal(currentLevel(emptyProgress()), 1);
  assert.equal(currentLevel(skipLevel(recordTry(emptyProgress(), 1, true, 0), 2)), 3);
  assert.equal(currentLevel({ ...emptyProgress(), solved: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }), 10);
});
