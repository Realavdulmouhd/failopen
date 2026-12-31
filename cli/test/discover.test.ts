import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { discoverHooks, matchesBash } from '../src/discover.ts';
import type { Places } from '../src/discover.ts';

const fixtures = fileURLToPath(new URL('./fixtures/settings', import.meta.url));

const places = (root: string): Places => ({
  project: join(root, 'project'),
  userFolder: join(root, 'user'),
  managedFolder: join(root, 'managed'),
  home: join(root, 'home'),
});

function temporaryPlaces(t: TestContext): Places {
  const root = mkdtempSync(join(tmpdir(), 'failopen-settings-'));
  t.after(() => rmSync(root, { recursive: true }));
  for (const folder of ['user', 'managed', 'project/.claude']) mkdirSync(join(root, folder), { recursive: true });
  return places(root);
}

/** Lists a plugin (from a GitHub marketplace) in the same way as Claude Code does. */
function registerPlugin(setup: Places, root: string): void {
  const shop = join(setup.userFolder, 'plugins', 'marketplaces', 'shop');
  mkdirSync(join(shop, '.claude-plugin'), { recursive: true });
  const files: [string, object][] = [
    [join(shop, '.claude-plugin', 'marketplace.json'), { name: 'shop', plugins: [{ name: 'guard', source: './guard' }] }],
    [join(setup.userFolder, 'plugins', 'known_marketplaces.json'), { shop: { source: { source: 'github' }, installLocation: shop } }],
    [join(setup.userFolder, 'plugins', 'installed_plugins.json'), { version: 2, plugins: { 'guard@shop': [{ scope: 'user', installPath: root }] } }],
  ];
  for (const [path, content] of files) writeFileSync(path, JSON.stringify(content));
}

const bashHook = (command: string): object => ({
  PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command }] }],
});

test('no settings files means no hooks and no problems', () => {
  assert.deepEqual(discoverHooks(places(join(fixtures, 'no-such-setup'))), { hooks: [], environment: [], untested: [], problems: [] });
});

test('one hook, with its timeout and onFailure', () => {
  const { hooks } = discoverHooks(places(join(fixtures, 'one-hook')));
  assert.equal(hooks.length, 1);
  assert.equal(hooks[0]?.command, 'guard.sh');
  assert.equal(hooks[0]?.timeoutSeconds, 5);
  assert.equal(hooks[0]?.onFailure, 'block');
});

test('several files: joins them, drops the repeat, lists what it cannot test', () => {
  const { hooks, untested } = discoverHooks(places(join(fixtures, 'several-files')));
  assert.deepEqual(hooks.map(({ command }) => command), ['managed.sh', 'shared.sh', 'node']);
  assert.equal(hooks[1]?.timeoutSeconds, 600);
  assert.deepEqual(untested.map(({ what }) => what), ['http hook', 'rm-only.sh', 'log.sh']);
});

test('a broken file is reported and the others still count', () => {
  const { hooks, problems } = discoverHooks(places(join(fixtures, 'broken-file')));
  assert.deepEqual(hooks.map(({ command }) => command), ['works.sh']);
  assert.equal(problems.length, 1);
  assert.match(problems[0] ?? '', /settings\.json: could not be read/);
});

test('an enabled plugin: hooks.json and the manifest both count', (t) => {
  const setup = temporaryPlaces(t);
  const root = join(setup.userFolder, 'plugins', 'cache', 'guard');
  cpSync(join(fixtures, 'plugin-files'), root, { recursive: true });
  writeFileSync(join(setup.userFolder, 'settings.json'), JSON.stringify({ enabledPlugins: { 'guard@shop': true, 'off@shop': false } }));
  registerPlugin(setup, root);

  const { hooks, problems } = discoverHooks(setup);
  assert.deepEqual(problems, []);
  assert.deepEqual(hooks.map(({ command }) => command), ['"${CLAUDE_PLUGIN_ROOT}"/guard.sh', 'inline.sh']);
  assert.equal(hooks[0]?.variables['CLAUDE_PLUGIN_ROOT'], root);
});

test('a plugin that registers the same hook in two files gets one test', (t) => {
  const setup = temporaryPlaces(t);
  const root = join(setup.userFolder, 'plugins', 'cache', 'guard');
  for (const folder of ['hooks', '.claude-plugin']) mkdirSync(join(root, folder), { recursive: true });
  writeFileSync(join(root, 'hooks', 'hooks.json'), JSON.stringify({ hooks: bashHook('guard.sh') }));
  writeFileSync(join(root, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'guard', hooks: bashHook('guard.sh') }));
  writeFileSync(join(setup.userFolder, 'settings.json'), JSON.stringify({ enabledPlugins: { 'guard@shop': true } }));
  registerPlugin(setup, root);
  assert.deepEqual(discoverHooks(setup).hooks.map(({ command }) => command), ['guard.sh']);
});

test('in a subfolder of a repository, the local settings at its top count and the shared ones do not', { skip: process.platform === 'win32' }, (t) => {
  const setup = temporaryPlaces(t);
  const write = (name: string, command: string): void =>
    writeFileSync(join(setup.project, '.claude', name), JSON.stringify({ hooks: bashHook(command) }));
  write('settings.json', 'shared.sh');
  write('settings.local.json', 'local.sh');
  const project = join(setup.project, 'deep', 'folder');
  mkdirSync(project, { recursive: true });
  assert.deepEqual(discoverHooks({ ...setup, project }).hooks, []);
  mkdirSync(join(setup.project, '.git'));
  assert.deepEqual(discoverHooks({ ...setup, project }).hooks.map(({ command }) => command), ['local.sh']);
});

test('a home folder that is a repository does not lend its local settings to projects', (t) => {
  const setup = temporaryPlaces(t);
  writeFileSync(join(setup.project, '.claude', 'settings.local.json'), JSON.stringify({ hooks: bashHook('local.sh') }));
  const project = join(setup.project, 'work');
  for (const folder of [project, join(setup.project, '.git')]) mkdirSync(folder);
  assert.deepEqual(discoverHooks({ ...setup, project, home: setup.project }).hooks, []);
  if (process.platform === 'win32') return;
  const linkedHome = join(setup.userFolder, 'home-link');
  symlinkSync(setup.project, linkedHome);
  assert.deepEqual(discoverHooks({ ...setup, project, home: linkedHome }).hooks, []);
});

test('a worktree of a bare repository has no main checkout to borrow settings from', { skip: process.platform === 'win32' }, (t) => {
  const setup = temporaryPlaces(t);
  writeFileSync(join(setup.project, '.claude', 'settings.local.json'), JSON.stringify({ hooks: bashHook('main.sh') }));
  const gitFolder = join(setup.project, '.bare', 'worktrees', 'side');
  const worktree = join(setup.project, 'side');
  for (const folder of [gitFolder, worktree]) mkdirSync(folder, { recursive: true });
  writeFileSync(join(gitFolder, 'commondir'), '../..\n');
  writeFileSync(join(worktree, '.git'), `gitdir: ${gitFolder}\n`);
  assert.deepEqual(discoverHooks({ ...setup, project: worktree }).hooks, []);
});

test('a worktree uses the local settings of the main checkout', { skip: process.platform === 'win32' }, (t) => {
  const setup = temporaryPlaces(t);
  writeFileSync(join(setup.project, '.claude', 'settings.local.json'), JSON.stringify({ hooks: bashHook('main.sh') }));
  const gitFolder = join(setup.project, '.git', 'worktrees', 'side');
  mkdirSync(gitFolder, { recursive: true });
  writeFileSync(join(gitFolder, 'commondir'), '../..\n');
  const worktree = join(setup.home, 'side');
  mkdirSync(worktree, { recursive: true });
  writeFileSync(join(worktree, '.git'), `gitdir: ${gitFolder}\n`);
  assert.deepEqual(discoverHooks({ ...setup, project: worktree }).hooks.map(({ command }) => command), ['main.sh']);
});

test('"env" in the settings reaches the hooks, and the more specific file wins', (t) => {
  const setup = temporaryPlaces(t);
  writeFileSync(join(setup.userFolder, 'settings.json'), JSON.stringify({ env: { MODE: 'loose', LEVEL: 1 } }));
  writeFileSync(join(setup.project, '.claude', 'settings.json'), JSON.stringify({ env: { MODE: 'strict' }, hooks: bashHook('g.sh') }));
  const { MODE, LEVEL } = discoverHooks(setup).hooks[0]?.variables ?? {};
  assert.deepEqual([MODE, LEVEL], ['strict', '1']);
});

test('hooks that an administrator switched off are not tested', (t) => {
  const setup = temporaryPlaces(t);
  writeFileSync(join(setup.userFolder, 'settings.json'), JSON.stringify({ hooks: bashHook('own.sh') }));
  for (const lock of [{ allowManagedHooksOnly: true }, { strictPluginOnlyCustomization: true }, { strictPluginOnlyCustomization: ['hooks'] }]) {
    writeFileSync(join(setup.managedFolder, 'managed-settings.json'), JSON.stringify({ ...lock, hooks: bashHook('managed.sh') }));
    const { hooks, switchedOff } = discoverHooks(setup);
    assert.deepEqual(hooks.map(({ command }) => command), ['managed.sh']);
    assert.ok(switchedOff);
  }
});

test('a broken settings file is reported without quoting what is in it', (t) => {
  const setup = temporaryPlaces(t);
  writeFileSync(join(setup.userFolder, 'settings.json'), '{"env":{"A":"b"},"x":hunter2SecretValue}');
  const [problem = ''] = discoverHooks(setup).problems;
  assert.match(problem, /isn't valid JSON/);
  assert.doesNotMatch(problem, /hunter2/);
});

test('a hook that needs plugin options is listed as not tested', (t) => {
  const setup = temporaryPlaces(t);
  writeFileSync(join(setup.userFolder, 'settings.json'), JSON.stringify({ hooks: bashHook('guard ${user_config.mode}') }));
  const { hooks, untested } = discoverHooks(setup);
  assert.equal(hooks.length, 0);
  assert.match(untested[0]?.why ?? '', /plugin's options/);
});

test('an enabled plugin with no folder is a problem', (t) => {
  const setup = temporaryPlaces(t);
  writeFileSync(join(setup.userFolder, 'settings.json'), JSON.stringify({ enabledPlugins: { 'gone@shop': true } }));
  assert.match(discoverHooks(setup).problems[0] ?? '', /plugin gone@shop: enabled but its folder could not be found/);
});

test('disableAllHooks leaves managed hooks running', (t) => {
  const setup = temporaryPlaces(t);
  writeFileSync(join(setup.managedFolder, 'managed-settings.json'), JSON.stringify({ hooks: bashHook('managed.sh') }));
  writeFileSync(join(setup.userFolder, 'settings.json'), JSON.stringify({ disableAllHooks: true, hooks: bashHook('mine.sh') }));
  const off = discoverHooks(setup);
  assert.deepEqual(off.hooks.map(({ command }) => command), ['managed.sh']);
  assert.match(off.switchedOff ?? '', /disableAllHooks/);

  writeFileSync(join(setup.project, '.claude', 'settings.json'), JSON.stringify({ disableAllHooks: false }));
  assert.equal(discoverHooks(setup).hooks.length, 2);
});

test('odd shapes are reported, never thrown', (t) => {
  const setup = temporaryPlaces(t);
  const odd = [[], { hooks: 5 }, { hooks: { PreToolUse: [{}] } }, { hooks: { PreToolUse: [{ matcher: '(', hooks: [] }] } },
    { hooks: { PreToolUse: [{ hooks: [7, { type: 'command' }] }] } }];
  for (const settings of odd) {
    writeFileSync(join(setup.userFolder, 'settings.json'), JSON.stringify(settings));
    assert.ok(discoverHooks(setup).problems.length > 0, JSON.stringify(settings));
  }
});

test('matchers follow the documented rules', () => {
  for (const matcher of ['', '*', 'Bash', 'Edit|Bash', 'Edit, Bash', '^Bash$', 'Ba.*', '.*']) {
    assert.equal(matchesBash(matcher), true, matcher);
  }
  for (const matcher of ['Edit', 'Bas', 'bash', 'BashOutput', '^Edit', 'mcp__.*']) assert.equal(matchesBash(matcher), false, matcher);
});
