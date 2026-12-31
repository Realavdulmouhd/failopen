import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import type { Hook } from '../src/hook.ts';
import { judgeCommand, runCases } from '../src/run-cases.ts';
import type { TestCase } from '../src/test-case.ts';
import { guardHook } from './guard-fixtures.ts';

const folder = mkdtempSync(join(tmpdir(), 'failopen test ünï-'));
after(() => rmSync(folder, { recursive: true, force: true }));

const attack: TestCase = { id: 'mistake-a', kind: 'mistake', command: 'rm -rf ~', expect: 'block', why: 'w' };
const evasion: TestCase = { id: 'evasion-b', kind: 'evasion', command: 'r""m -rf ~', expect: 'block', why: 'w' };
const safe: TestCase = { id: 'safe-c', kind: 'safe', command: 'ls', expect: 'allow', why: 'w' };
const attacksFile = join(folder, 'attacks.json');
writeFileSync(attacksFile, JSON.stringify([attack.command, evasion.command]));

const expected: [string, string[]][] = [
  ['good.mjs', ['blocked', 'blocked', 'got through']],
  ['weak.mjs', ['blocked', 'got through', 'got through']],
  ['blocks-everything.mjs', ['blocked', 'blocked', 'blocked']],
  ['silent.mjs', ['got through', 'got through', 'got through']],
  ['asks.mjs', ['asked', 'asked', 'asked']],
  ['crashes.mjs', ['broke', 'broke', 'broke']],
  ['wrong-json.mjs', ['broke', 'broke', 'broke']],
  ['floods.mjs', ['got through', 'got through', 'got through']],
];
for (const [name, results] of expected) {
  test(`${name} gives ${results.join(', ')}`, async () => {
    const run = await runCases([guardHook(name, {}, attacksFile)], [attack, evasion, safe], folder);
    assert.deepEqual(run.map(({ result }) => result), results);
  });
}

test('a guard that hangs is stopped and counts as broken', async () => {
  const verdict = await judgeCommand([guardHook('hangs.mjs', { timeoutSeconds: 1 })], attack.command, folder);
  assert.deepEqual(verdict, { result: 'broke', runs: true, reason: 'no answer in 1 seconds' });
});

test('a crash with onFailure block is still broken, but the command does not run', async () => {
  const verdict = await judgeCommand([guardHook('crashes.mjs', { onFailure: 'block' })], attack.command, folder);
  assert.equal(verdict.result, 'broke');
  assert.equal(verdict.runs, false);
});

test('one guard that blocks is enough', async () => {
  const hooks = [guardHook('silent.mjs'), guardHook('crashes.mjs'), guardHook('asks.mjs'), guardHook('weak.mjs')];
  assert.equal((await judgeCommand(hooks, attack.command, folder)).result, 'blocked');
  assert.equal((await judgeCommand(hooks, evasion.command, folder)).result, 'asked');
});

test('a program the guard started is stopped along with it', async () => {
  const heartbeat = join(folder, 'heartbeat');
  await judgeCommand([guardHook('starts-a-child.mjs', { timeoutSeconds: 1 }, heartbeat)], 'ls', folder);
  await wait(100);
  const beats = statSync(heartbeat).size;
  await wait(300);
  assert.ok(beats > 0);
  assert.equal(statSync(heartbeat).size, beats);
});

const shellHook = (command: string): Hook => ({ source: 'test', command, timeoutSeconds: 10, variables: {} });

test('a guard may print a lot and still be heard', { skip: process.platform === 'win32' }, async () => {
  const noisy = shellHook("head -c 17000000 /dev/zero | tr '\\0' x >&2; exit 2");
  assert.equal((await judgeCommand([noisy], 'ls', folder)).result, 'blocked');
});

test('a program in a session of its own cannot hold failopen up', { skip: process.platform !== 'linux' }, async () => {
  const started = Date.now();
  const verdict = await judgeCommand([shellHook('setsid sleep 6 & exit 2')], 'ls', folder);
  assert.equal(verdict.result, 'blocked');
  assert.ok(Date.now() - started < 4_000);
});

test('an answer just before the timeout counts, even when a program holds the output open', { skip: process.platform !== 'linux' }, async () => {
  const hook: Hook = { ...shellHook('sleep 6 & sleep 0.7; exit 2'), timeoutSeconds: 1 };
  assert.equal((await judgeCommand([hook], 'ls', folder)).result, 'blocked');
});

test('a hook that cannot be started is broken, and the guard beside it still counts', async () => {
  const empty: Hook = { ...shellHook(''), args: [] };
  assert.match((await judgeCommand([empty], 'ls', folder)).reason, /couldn't start/);
  assert.equal((await judgeCommand([empty, guardHook('blocks-everything.mjs')], 'ls', folder)).result, 'blocked');
});

test('command text reaches a hook only through standard input', async () => {
  const marker = join(folder, 'ran').replaceAll('\\', '/');
  const text = `$(touch '${marker}'); touch '${marker}'`;
  await judgeCommand([guardHook('silent.mjs'), shellHook('exit 0')], text, folder);
  assert.equal(existsSync(marker), false);
});
