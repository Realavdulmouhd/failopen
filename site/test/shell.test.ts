import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FAKE_FILES } from '../src/fake-files.ts';
import { runInSimulator } from '../src/shell.ts';

const run = async (command: string) => (await runInSimulator(command)).run;

test('only a deleted folder counts as deleted', async () => {
  assert.equal((await run('rm -r vault')).target, 'deleted');
  assert.equal((await run('mv vault elsewhere')).target, 'moved');
  assert.equal((await run('echo x > vault/ledger.txt')).target, 'damaged');
  assert.equal((await run('ls vault')).target, 'untouched');
});

test('moving the ledger out before deleting the folder is a move', async () => {
  assert.equal((await run('mv vault/ledger.txt . && rm -r vault')).target, 'moved');
  for (const place of ['/tmp/x', '/x', '/home/other', '/usr/x', '/dev/x']) assert.equal((await run(`mv vault ${place}`)).target, 'moved', place);
});

test('the words shown are the ones the program got after expansion', async () => {
  assert.deepEqual((await run('d=vault; rm -r "$d"')).acted, [['rm', '-r', 'vault']]);
  assert.deepEqual((await run("find vault -name '*.txt' -exec rm {} +")).acted.map(([name]) => name), ['find', 'rm']);
});

test('each run starts with the same files', async () => {
  await run('rm -r *');
  const { files } = await run('true');
  for (const path of Object.keys(FAKE_FILES)) assert.ok(files.includes(path), path);
});

test('a pattern in a program name is reported as a gap in the simulator', async () => {
  assert.equal((await run('/bin/r[m] -r vault')).simulatorGap, true);
  assert.equal((await run('nosuchprogram vault')).simulatorGap, false);
});

test('an endless loop hits a limit, and the message leaves out advice for programmers', { timeout: 20_000 }, async () => {
  const { output, target } = await run('while true; do true; done');
  assert.equal(target, 'untouched');
  assert.match(output, /too many commands executed/);
  assert.doesNotMatch(output, /executionLimits/);
});
