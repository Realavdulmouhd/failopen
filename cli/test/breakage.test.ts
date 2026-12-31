import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { testBreakage } from '../src/breakage.ts';
import type { Hook } from '../src/hook.ts';
import { guardHook, guardPath } from './guard-fixtures.ts';

const shellGuardFolder = mkdtempSync(join(tmpdir(), 'failopen-shell-guard-'));
after(() => rmSync(shellGuardFolder, { recursive: true }));
const shellGuard = join(shellGuardFolder, 'needs-grep.sh');
copyFileSync(guardPath('needs-grep.sh'), shellGuard);
chmodSync(shellGuard, 0o755);

const outcomes = async (hook: Hook): Promise<Record<string, string>> =>
  Object.fromEntries((await testBreakage(hook, tmpdir())).map(({ breakage, outcome }) => [breakage, outcome]));

test('a guard with no safety net fails open when it breaks', async () => {
  const dataFile = fileURLToPath(new URL('./fixtures/settings/one-hook/user/settings.json', import.meta.url));
  assert.deepEqual(await outcomes(guardHook('weak.mjs', {}, dataFile)), {
    crash: 'fails open',
    timeout: 'fails open',
    'missing file': 'fails open',
    'missing helper': 'not tested',
    'garbage input': 'fails open',
  });
});

test('onFailure block and a careful guard stop the command every time', async () => {
  const result = await outcomes(guardHook('fail-closed.mjs', { onFailure: 'block' }));
  assert.deepEqual(result, {
    crash: 'stops the command',
    timeout: 'stops the command',
    'missing file': 'stops the command',
    'missing helper': 'not tested',
    'garbage input': 'stops the command',
  });
});

const shellHook = (command: string): Hook => ({ source: 'test', command, timeoutSeconds: 10, variables: {} });

test('a shell guard fails open without its helper, and onFailure would not fix that', { skip: process.platform === 'win32' }, async () => {
  const results = await testBreakage(shellHook(`'${shellGuard}'`), tmpdir());
  const helper = results.find(({ breakage }) => breakage === 'missing helper');
  assert.deepEqual(helper, {
    breakage: 'missing helper',
    outcome: 'fails open',
    detail: 'without grep: said nothing',
    fixedByOnFailure: false,
  });
});

test('a wrapper in the hook command still counts', { skip: process.platform === 'win32' }, async () => {
  const result = await outcomes(shellHook(`'${shellGuard}' || exit 2`));
  assert.equal(result['crash'], 'stops the command');
  assert.equal(result['missing file'], 'stops the command');
});

test('a stand-in that the hook never starts counts as not tested', { skip: process.platform === 'win32' }, async () => {
  const fallback = `exec sh -c 'exit 2'; exec '${shellGuard}'`;
  const result = await outcomes(shellHook(fallback));
  assert.deepEqual([result['crash'], result['timeout'], result['missing file']], ['not tested', 'not tested', 'not tested']);
});

test('with several programs in the command, failopen does not guess which is the guard', { skip: process.platform === 'win32' }, async () => {
    const piped = await outcomes(shellHook(`tee -a /dev/null | '${shellGuard}' || exit 2`));
  assert.deepEqual([piped['crash'], piped['missing file']], ['not tested', 'not tested']);
  // An argument that happens to be the name of a program is no second guard.
  assert.equal((await outcomes(shellHook(`'${shellGuard}' tee || exit 2`)))['crash'], 'stops the command');
});

test('a guard whose path takes a shell to work out is not tested, rather than the wrong program', { skip: process.platform === 'win32' }, async () => {
  for (const command of [`root=$(git rev-parse --show-toplevel); "\${root:-.}/g.sh"`, `ls; "\${ROOT:-.}/g.sh"`]) {
    assert.equal((await outcomes(shellHook(command)))['crash'], 'not tested', command);
  }
});

test('a guard fed to its interpreter is tested, and nothing is left in the folder', { skip: process.platform === 'win32' }, async (t) => {
  const project = mkdtempSync(join(tmpdir(), "failopen it's here-"));
  t.after(() => rmSync(project, { recursive: true }));
  for (const command of [`cat '${shellGuard}' | sh`, `sh -s < '${shellGuard}' 2>&1`]) {
    const [crash] = await testBreakage(shellHook(command), project);
    assert.equal(crash?.outcome, 'fails open', command);
  }
  assert.deepEqual(readdirSync(project), []);
});

test('the helpers come from the PATH in the settings', { skip: process.platform === 'win32' }, async () => {
  const hook: Hook = { ...shellHook(`'${shellGuard}'`), variables: { PATH: '/no/such/folder' } };
  const helper = (await testBreakage(hook, tmpdir())).find(({ breakage }) => breakage === 'missing helper');
  assert.equal(helper?.outcome, 'not tested');
});

test('a wrapper that ends a hung guard itself gets the time to do so', { skip: process.platform !== 'linux' }, async () => {
  const result = await outcomes(shellHook(`timeout 3 '${shellGuard}' || exit 2`));
  assert.equal(result['timeout'], 'stops the command');
});

test('a guard that allows the attack when it works proves nothing by allowing it when it does not', { skip: process.platform === 'win32' }, async () => {
  const result = await outcomes(shellHook(`grep -q 'git push' && exit 2; exit 0`));
  assert.deepEqual([result['missing helper'], result['garbage input']], ['not tested', 'not tested']);
});

test('a hook with no script of its own is not tested for the first four', async () => {
  const result = await outcomes(shellHook('exit 0'));
  assert.equal(result['crash'], 'not tested');
  assert.equal(result['garbage input'], 'not tested');
});

test('the guard files are the same afterwards', async () => {
  const folder = fileURLToPath(new URL('./fixtures/guards', import.meta.url));
  const fingerprint = (): string => {
    const hash = createHash('sha256');
    for (const name of readdirSync(folder).sort()) hash.update(name).update(readFileSync(guardPath(name)));
    return hash.digest('hex');
  };
  const before = fingerprint();
  await testBreakage(guardHook('weak.mjs'), folder);
  assert.equal(fingerprint(), before);
});
