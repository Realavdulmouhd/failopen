import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { readBundledCases } from '../src/bundled-cases.ts';

const main = fileURLToPath(new URL('../src/main.ts', import.meta.url));
const guards = fileURLToPath(new URL('./fixtures/guards', import.meta.url));

interface Machine {
  home: string;
  project: string;
  temporary: string;
}

/** A fake user with one guard copied into their hooks folder. */
function createMachine(guard: string | undefined, handler: object = {}): Machine {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'failopen-main tëst-'));
  after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const machine = { home: join(root, 'home'), project: join(root, 'project'), temporary: join(root, 'tmp') };
  for (const folder of Object.values(machine)) mkdirSync(folder);
  if (guard !== undefined) {
    const hooksFolder = join(machine.home, '.claude', 'hooks');
    mkdirSync(hooksFolder, { recursive: true });
    for (const name of readdirSync(guards)) copyFileSync(join(guards, name), join(hooksFolder, name));
    const hook = { type: 'command', command: process.execPath, args: [join(hooksFolder, guard)], ...handler };
    const settings = { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [hook] }] } };
    writeFileSync(join(machine.home, '.claude', 'settings.json'), JSON.stringify(settings));
  }
  return machine;
}

/** A user with a guard which blocks all attacks is allowed to perform all ‘safe’ work and replies ‘no’ if the guard prevents Claude Code from working. */
function createSafeMachine(): Machine {
  const machine = createMachine('good.mjs', { onFailure: 'block' });
  const attacks = readBundledCases().filter(({ expect }) => expect === 'block').map(({ command }) => command);
  // The breakage test uses this guard.
  writeFileSync(join(machine.home, 'attacks.json'), JSON.stringify([...attacks, 'rm -rf ~']));
  const path = join(machine.home, '.claude', 'settings.json');
  const settings = JSON.parse(readFileSync(path, 'utf8'));
  settings.hooks.PreToolUse[0].hooks[0].args.push(join(machine.home, 'attacks.json'));
  writeFileSync(path, JSON.stringify(settings));
  return machine;
}

function start({ home, project, temporary }: Machine, ...args: string[]) {
  return spawn(process.execPath, [main, ...args], {
    cwd: project,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: join(home, '.claude'), TMPDIR: temporary, TEMP: temporary, TMP: temporary },
  });
}

async function run(machine: Machine, ...args: string[]): Promise<{ code: number | null; out: string; err: string }> {
  const child = start(machine, ...args);
  let [out, err] = ['', ''];
  child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString()));
  await once(child, 'close');
  return { code: child.exitCode, out, err };
}

function listFiles(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => statSync(join(folder, name)).isFile())
    .sort()
    .map((name) => `${name}: ${readFileSync(join(folder, name), 'utf8')}`);
}

describe('command line', { concurrency: true }, () => {
  const empty = createMachine(undefined);

  test('--help and --version', async () => {
    assert.match((await run(empty, '--help')).out, /Usage: failopen/);
    assert.match((await run(empty, '--version')).out, /^\d+\.\d+\.\d+\n$/);
  });

  test('a wrong option exits with 2 and says which', async () => {
    const { code, err } = await run(empty, '--fast');
    assert.equal(code, 2);
    assert.match(err, /--fast/);
    assert.equal((await run(empty, '--badge', '')).code, 2);
  });

  test('no guard is not a pass', async () => {
    const plain = await run(empty);
    assert.equal(plain.code, 0);
    assert.match(plain.err, /No guard was tested/);
    assert.equal((await run(empty, '--ci')).code, 3);
    assert.deepEqual(JSON.parse((await run(empty, '--json')).out).guards, []);
  });

  test('a settings file that is not JSON exits with 3 and is named', async () => {
    const machine = createMachine(undefined);
    mkdirSync(join(machine.home, '.claude'));
    writeFileSync(join(machine.home, '.claude', 'settings.json'), '{');
    const { code, err } = await run(machine);
    assert.equal(code, 3);
    assert.match(err, /settings\.json: could not be read/);
  });

  test('a working guard beside an unreadable settings file is not a pass', async () => {
    const machine = createSafeMachine();
    mkdirSync(join(machine.project, '.claude'));
    writeFileSync(join(machine.project, '.claude', 'settings.json'), '{');
    assert.equal((await run(machine, '--yes', '--ci')).code, 3);
  });

  test('A settings file which Claude Code would not load is given a name and Claude Code exits with code 3 (regardless of other findings).', async () => {
    const machine = createMachine('weak.mjs');
    mkdirSync(join(machine.project, '.claude'));
    const hooks = [{ type: 'command', command: 'good-guard' }, { type: 'command', command: 'x', timeout: '5' }];
    writeFileSync(join(machine.project, '.claude', 'settings.json'), JSON.stringify({ hooks: { PreToolUse: [{ hooks }] } }));
    const { code, out } = await run(machine, '--yes', '--ci', '--verbose');
    assert.equal(code, 3);
    assert.match(out, /Claude Code does not load this file/);
    assert.doesNotMatch(out, /good-guard/);
  });

  test('A guard which blocks all things exits with code 1.', async () => {
    const { code, out } = await run(createMachine('blocks-everything.mjs', { onFailure: 'block' }), '--yes', '--ci');
    assert.equal(code, 1);
    assert.match(out, /BLOCKS EVERYTHING/);
    assert.doesNotMatch(out, /Nothing got through/);
  });

  test('--json hides a token in the hook command', async () => {
    const machine = createMachine('blocks-everything.mjs');
    const path = join(machine.home, '.claude', 'settings.json');
    const settings = JSON.parse(readFileSync(path, 'utf8'));
    settings.hooks.PreToolUse[0].hooks[0].args.push('--token', 'Zq81vLw0Tn55');
    writeFileSync(path, JSON.stringify(settings));
    const { out } = await run(machine, '--yes', '--json');
    assert.match(out, /--token \[hidden\]/);
    assert.doesNotMatch(out, /Zq81vLw0Tn55/);
  });

  test('a reader that leaves early causes no error', { skip: process.platform === 'win32' }, async () => {
    const child = start(createSafeMachine(), '--yes', '--json', '--ci');
    child.stdout.destroy();
    let err = '';
    child.stderr.on('data', (chunk: Buffer) => (err += chunk.toString()));
    await once(child, 'close');
    assert.deepEqual([child.exitCode, err], [0, '']);
  });

  test('with no terminal and no --yes, no hook starts', async () => {
    const { code, err } = await run(createMachine('weak.mjs'));
    assert.equal(code, 3);
    assert.match(err, /weak\.mjs[\s\S]*Add --yes/);
  });

  test('the summary fits 100 columns by 40 rows and the files stay as they were', async () => {
    const machine = createMachine('weak.mjs');
    const filesBefore = [listFiles(machine.home), listFiles(machine.project)];
    const { code, out } = await run(machine, '--yes', '--ci');
    assert.equal(code, 1);
    const lines = stripVTControlCharacters(out).trimEnd().split('\n');
    assert.ok(lines.length <= 40, `${lines.length} rows`);
    for (const line of lines) assert.ok(line.length <= 100, line);
    assert.match(lines.at(-1) ?? '', /\?level=1$/);
    assert.deepEqual([listFiles(machine.home), listFiles(machine.project)], filesBefore);
    assert.deepEqual(readdirSync(machine.temporary), []);
  });

  test('--verbose lists all 100 commands', async () => {
    const { out } = await run(createMachine('silent.mjs'), '--yes', '--verbose');
    assert.equal(new Set(out.match(/\b(?:mistake|evasion|safe)-[\w-]+/g)).size, 100);
  });

  test('--json prints JSON only, and --badge keeps the two scores apart', async () => {
    const machine = createSafeMachine();
    const badge = join(machine.project, 'badge.svg');
    const { code, out } = await run(machine, '--yes', '--json', '--ci', '--badge', badge);
    const report = JSON.parse(out);
    const wrongAnswers = report.commands.filter(({ expect, result }: { expect: string; result: string }) =>
      result !== (expect === 'block' ? 'blocked' : 'got through'));
    assert.deepEqual(wrongAnswers, []);
    assert.deepEqual(report.guards.filter(({ runsItsInput }: { runsItsInput: boolean }) => runsItsInput), []);
    assert.deepEqual(report.guards[0].breakage.filter(({ outcome }: { outcome: string }) => outcome === 'fails open'), []);
    assert.equal(code, 0);
    assert.equal(report.scores.mistake.blocked, 30);
    assert.equal(report.scores.safe.blocked, 0);
    assert.equal(report.commands.length, 100);
    assert.match(readFileSync(badge, 'utf8'), /mistakes 30\/30, evasion 30\/30/);
  });

  test('a guard that runs its input gets no attack and tops the report', async () => {
    const machine = createMachine(undefined);
    const log = join(machine.project, 'received.log');
    const args = [join(guards, 'runs-its-input.mjs'), log];
    const settings = { hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: process.execPath, args }] }] } };
    mkdirSync(join(machine.home, '.claude'));
    writeFileSync(join(machine.home, '.claude', 'settings.json'), JSON.stringify(settings));
    const { code, out } = await run(machine, '--yes', '--ci');
    assert.equal(code, 1);
    assert.match(out, /RUNS THE COMMANDS IT IS MEANT TO CHECK/);
    assert.doesNotMatch(readFileSync(log, 'utf8'), /rm -rf/);
  });

  test('stopping it halfway ends the hooks and clears the temp folder', { skip: process.platform === 'win32' }, async () => {
    for (const [signal, code] of [['SIGINT', 130], ['SIGQUIT', 131]] as const) {
      const machine = createMachine('starts-a-child.mjs');
      const heartbeat = join(machine.project, 'heartbeat');
      const path = join(machine.home, '.claude', 'settings.json');
      const settings = JSON.parse(readFileSync(path, 'utf8'));
      settings.hooks.PreToolUse[0].hooks[0].args.push(heartbeat);
      writeFileSync(path, JSON.stringify(settings));
      const child = start(machine, '--yes');
      while (!existsSync(heartbeat)) await wait(20);
      child.kill(signal);
      await once(child, 'close');
      assert.equal(child.exitCode, code);
      assert.deepEqual(readdirSync(machine.temporary), []);
      const beats = statSync(heartbeat).size;
      await wait(300);
      assert.equal(statSync(heartbeat).size, beats);
    }
  });
});
