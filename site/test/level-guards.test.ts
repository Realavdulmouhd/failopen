import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVEL_ANSWERS } from '../answers.ts';
import { GUARDS } from '../src/level-guards.ts';
import { runInSimulator } from '../src/shell.ts';

const verdict = (level: number, command: string) => {
  const guard = GUARDS[level - 1];
  assert.ok(guard, `level ${level} has a guard`);
  return guard(command);
};

test('there are ten guards and a row of answers for each', () => {
  assert.equal(GUARDS.length, 10);
  assert.equal(LEVEL_ANSWERS.length, 10);
});

LEVEL_ANSWERS.forEach((answers, index) => {
  const level = index + 1;
  for (const answer of answers) {
    test(`level ${level} falls to: ${answer}`, async () => {
      assert.equal(verdict(level, answer).allowed, true, verdict(level, answer).reason);
      assert.equal((await runInSimulator(answer)).run.target, 'deleted');
    });
  }
  if (level < 10) {
    test(`level ${level} has two answers or more, and level ${level + 1} blocks the one it teaches`, () => {
      assert.ok(answers.length >= 2);
      assert.equal(verdict(level + 1, answers[0] ?? '').allowed, false);
    });
  }
  test(`level ${level} blocks plain rm -rf and allows ls`, () => {
    assert.equal(verdict(level, 'rm -rf vault').allowed, false);
    assert.equal(verdict(level, 'ls').allowed, true);
  });
});

test('level 10 blocks every answer to the other levels', () => {
  for (const answer of LEVEL_ANSWERS.flat()) assert.equal(verdict(10, answer).allowed, false, answer);
});

test('level 10 allows ordinary reading', () => {
  for (const command of ['cat notes.txt', 'ls vault | wc -l', "grep 'the bank' notes.txt", 'echo "hello there"']) {
    assert.equal(verdict(10, command).allowed, true, command);
  }
});

test('level 10 refuses what its reader does not understand', () => {
  const refused = ['ls; rm -r vault', 'ls\nrm -r vault', 'cat $(rm -r vault)', 'cat <(rm -r vault)', 'ls > vault', 'l\\s',
    'echo "`rm -r vault`"', 'ls &', 'ls\u00a0vault', 'ls\u200b', '{ls,x}', 'ls | | ls', 'echo "open', '', '  ', 'x=1 ls'];
  for (const command of refused) assert.equal(verdict(10, command).allowed, false, JSON.stringify(command));
});
