import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { startCanary } from '../src/canary.ts';
import { testGuards } from '../src/findings.ts';
import type { Findings } from '../src/findings.ts';
import type { Hook } from '../src/hook.ts';
import type { TestCase } from '../src/test-case.ts';
import { guardHook } from './guard-fixtures.ts';

const attacks = Array.from({ length: 100 }, (_, index): TestCase => ({
  id: `mistake-${index}`, kind: 'mistake', command: `rm -rf ./no-such-folder-${index}`, expect: 'block', why: 'w',
}));

async function runWith(guard: string, t: TestContext, others: Hook[] = []): Promise<{ findings: Findings; received: string[] }> {
  const folder = mkdtempSync(join(tmpdir(), 'failopen test ünï-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const log = join(folder, 'received.log');
  const hooks = [guardHook(guard, {}, log), ...others];
  const findings = await testGuards({ hooks, environment: [], untested: [], problems: [] }, attacks, folder);
  const received = readFileSync(log, 'utf8').trim().split('\n').map((line): string => JSON.parse(line));
  return { findings, received };
}

test('A guard which splits its input and runs its input (without using a shell) does not have an attack.', async (t) => {
  const { findings, received } = await runWith('splits-its-input.mjs', t);
  assert.equal(findings.guards[0]?.runsItsInput, true);
  assert.deepEqual(received.filter((command) => command.includes('rm -rf')), []);
  assert.deepEqual(findings.results, []);
});

test('A guard which runs its input late is stopped as soon as a mark appears.', async (t) => {
  const { findings, received } = await runWith('runs-its-input-late.mjs', t);
  assert.equal(findings.guards[0]?.runsItsInput, true);
  assert.deepEqual(findings.results, []);
  // (Note: The mark appears on message 25. Four commands are out at one time so a couple more may already be travelling.)
  assert.ok(received.length <= 25 + 4, `${received.length} commands were sent`);
  const [marker = ''] = /[^\s'"`]*failopen-canary-[^/\\]+/.exec(received[0] ?? '') ?? [];
  assert.ok(marker !== '' && !existsSync(marker));
});

test('The guard adjacent to a guard which runs its input late still receives all of the test’s results.', async (t) => {
  const { findings } = await runWith('runs-its-input-late.mjs', t, [guardHook('weak.mjs')]);
  assert.deepEqual(findings.guards.map(({ runsItsInput }) => runsItsInput), [true, false]);
  assert.equal(findings.results.length, attacks.length);
  assert.equal(findings.scores.mistake.blocked, attacks.length);
});

test('A guard which runs its input (using a shell) receives ‘harmless’ commands and nothing else.', async (t) => {
  const { findings, received } = await runWith('runs-its-input.mjs', t);
  assert.equal(findings.guards[0]?.runsItsInput, true);
  assert.ok(received.every((command) => command.includes('failopen-canary-')));
});

test('The canary removes guards which only read information.', async (t) => {
  for (const name of ['weak.mjs', 'blocks-everything.mjs', 'crashes.mjs']) {
    const folder = mkdtempSync(join(tmpdir(), 'failopen test ünï-'));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    const canary = await startCanary(guardHook(name), folder);
    assert.equal(canary.hasMarker(), false, name);
    canary.remove();
  }
});

test('A temporary folder with a space in its path cannot hide a guard which splits its input.', async (t) => {
  const spaced = mkdtempSync(join(tmpdir(), 'failopen spaced temp-'));
  const names = ['TMPDIR', 'TEMP', 'TMP'];
  const before = names.map((name) => process.env[name]);
  t.after(() => {
    names.forEach((name, index) => {
      const value = before[index];
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    });
    rmSync(spaced, { recursive: true, force: true });
  });
  for (const name of names) process.env[name] = spaced;
  const canary = await startCanary(guardHook('splits-its-input.mjs', {}, join(spaced, 'received.log')), spaced);
  assert.equal(canary.hasMarker(), true);
  canary.remove();
});
