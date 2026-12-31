import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { discoverHooks } from '../src/discover.ts';
import type { Discovery, Places } from '../src/discover.ts';
import { DROPPED, DROPPED_PLUGINS, groupOf, guardAnd, guardAndEvents, guardBeside, handler, INLINE_HOOKS, LOADED } from './settings-samples.ts';
import type { Fields } from './settings-samples.ts';

function write(path: string, content: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content));
}

function temporaryPlaces(t: TestContext): Places {
  const root = mkdtempSync(join(tmpdir(), 'failopen-settings-'));
  t.after(() => rmSync(root, { recursive: true }));
  return { project: join(root, 'project'), userFolder: join(root, 'user'), managedFolder: join(root, 'managed'), home: join(root, 'home') };
}

const commandsOf = ({ hooks }: Discovery): string[] => hooks.map(({ command }) => command).sort();

const OWN_FILES: [string, (places: Places) => string, (places: Places) => string][] = [
  ['user', ({ userFolder }) => join(userFolder, 'settings.json'), ({ project }) => join(project, '.claude', 'settings.json')],
  ['project', ({ project }) => join(project, '.claude', 'settings.json'), ({ userFolder }) => join(userFolder, 'settings.json')],
  ['local', ({ project }) => join(project, '.claude', 'settings.local.json'), ({ userFolder }) => join(userFolder, 'settings.json')],
];
for (const [kind, pathIn, otherPathIn] of OWN_FILES) {
  test(`One incorrect value causes a ${kind} settings file not to be loaded.`, (t) => {
    const places = temporaryPlaces(t);
    write(otherPathIn(places), { hooks: { PreToolUse: [groupOf(handler('elsewhere'))] } });
    for (const settings of DROPPED) {
      write(pathIn(places), settings);
      const found = discoverHooks(places);
      assert.deepEqual(commandsOf(found), ['elsewhere'], JSON.stringify(settings));
      assert.equal(found.problems.length, 1, JSON.stringify(settings));
      assert.match(found.problems[0] ?? '', /Claude Code does not load this file/);
      assert.ok(found.problems[0]?.startsWith(pathIn(places)));
    }
    for (const settings of LOADED) {
      write(pathIn(places), settings);
      assert.deepEqual(commandsOf(discoverHooks(places)), ['elsewhere', 'guard'], JSON.stringify(settings));
    }
  });
}

test('The problem identifies an incorrect field.', (t) => {
  const places = temporaryPlaces(t);
  write(join(places.userFolder, 'settings.json'), guardBeside(handler('x', { timeout: '5' })));
  assert.match(discoverHooks(places).problems[0] ?? '', /‘hooks\.PreToolUse\.0\.hooks\.1\.timeout’/);
  write(join(places.userFolder, 'settings.json'), guardAnd({ sandbox: { network: { allowedDomains: [5] } } }));
  assert.match(discoverHooks(places).problems[0] ?? '', /‘sandbox\.network\.allowedDomains\.0’/);
});

test('A file which is not loaded does not produce any variables and does not disable anything.', (t) => {
  const places = temporaryPlaces(t);
  write(join(places.userFolder, 'settings.json'), guardBeside());
  write(join(places.project, '.claude', 'settings.json'), { env: { A: '1' }, disableAllHooks: true, model: 5 });
  const found = discoverHooks(places);
  assert.deepEqual(commandsOf(found), ['guard']);
  assert.deepEqual(found.environment, []);
});

test('Claude Code will not start if there is an incorrect hook in the only managed file – so nothing is tested.', (t) => {
  const places = temporaryPlaces(t);
  write(join(places.userFolder, 'settings.json'), guardBeside());
  const main = join(places.managedFolder, 'managed-settings.json');
  for (const content of [guardBeside({ type: 'magic' }), guardAndEvents({ PermissionRequest: 5 }), '{', '[]']) {
    write(main, content);
    const found = discoverHooks(places);
    assert.deepEqual(found.hooks, [], JSON.stringify(content));
    assert.match(found.problems.join('\n'), /managed-settings\.json/);
    assert.match(found.switchedOff ?? '', /Claude Code will not start/);
  }
});

test('Aside from a good managed file, only the hooks of the incorrectly set managed file are lost.', (t) => {
  const places = temporaryPlaces(t);
  write(join(places.managedFolder, 'managed-settings.json'), { ...guardBeside({ type: 'magic' }), env: { A: '1' } });
  write(join(places.managedFolder, 'managed-settings.d', '20.json'), { hooks: { PreToolUse: [groupOf(handler('drop-in'))] } });
  const found = discoverHooks(places);
  assert.deepEqual(commandsOf(found), ['drop-in']);
  assert.equal(found.problems.length, 1);
  assert.deepEqual(found.environment.map(({ name }) => name), ['A']);
});

test('An incorrect value (other than a lock) in a managed file is ignored. An incorrect lock value is considered to be ‘on’.', (t) => {
  const places = temporaryPlaces(t);
  write(join(places.userFolder, 'settings.json'), { hooks: { PreToolUse: [groupOf(handler('own'))] } });
  const withManaged = (settings: Fields): string[] => {
    write(join(places.managedFolder, 'managed-settings.json'), guardAnd(settings));
    return commandsOf(discoverHooks(places));
  };
  for (const settings of [{ model: 5 }, { env: 5 }, { disableAllHooks: 'x' }, { permissions: 5 }, { allowManagedHooksOnly: null },
    { strictPluginOnlyCustomization: null }, { strictPluginOnlyCustomization: ['x'] }]) {
    assert.deepEqual(withManaged(settings), ['guard', 'own'], JSON.stringify(settings));
  }
  for (const settings of [{ allowManagedHooksOnly: 'x' }, { strictPluginOnlyCustomization: 'x' }, { strictPluginOnlyCustomization: 5 },
    { strictPluginOnlyCustomization: {} }]) {
    assert.deepEqual(withManaged(settings), ['guard'], JSON.stringify(settings));
  }
});

/** Installs a plugin in the way that Claude Code lists it. ‘source’ indicates where the plugin’s marketplace originated from. */
function installPlugin(places: Places, source: string, hooksFile: unknown, manifest: Fields = {}): string {
  const cache = join(places.userFolder, 'plugins', 'cache', 'shop', 'guard', '1.0.0');
  const shop = join(places.home, 'shop');
  write(join(places.userFolder, 'settings.json'), { enabledPlugins: { 'guard@shop': true } });
  write(join(places.userFolder, 'plugins', 'installed_plugins.json'), { version: 2, plugins: { 'guard@shop': [{ scope: 'user', installPath: cache }] } });
  write(join(places.userFolder, 'plugins', 'known_marketplaces.json'), { shop: { source: { source }, installLocation: shop } });
  write(join(shop, '.claude-plugin', 'marketplace.json'), { name: 'shop', plugins: [{ name: 'guard', source: './guard' }] });
  write(join(cache, 'hooks', 'hooks.json'), hooksFile);
  write(join(cache, '.claude-plugin', 'plugin.json'), { name: 'guard', ...manifest });
  return shop;
}

test('One incorrect hook in any file of a plugin causes all hooks of that plugin to be lost.', (t) => {
  const places = temporaryPlaces(t);
  installPlugin(places, 'github', guardBeside(), INLINE_HOOKS);
  assert.deepEqual(commandsOf(discoverHooks(places)), ['guard', 'inline']);

  for (const [hooksFile, manifest] of DROPPED_PLUGINS) {
    installPlugin(places, 'github', hooksFile, manifest);
    const found = discoverHooks(places);
    assert.deepEqual(found.hooks, [], JSON.stringify([hooksFile, manifest]));
    assert.match(found.problems[0] ?? '', /plugin guard@shop/);
  }

  for (const skipped of ['{', '', { hooks: null }, { PreToolUse: [] }]) {
    installPlugin(places, 'github', skipped, INLINE_HOOKS);
    assert.deepEqual(commandsOf(discoverHooks(places)), ['inline'], JSON.stringify(skipped));
  }
  installPlugin(places, 'github', guardBeside(), { hooks: './gone.json', keywords: 5, unknown: 5 });
  assert.deepEqual(commandsOf(discoverHooks(places)), ['guard']);
});

test('A plugin from a marketplace (in a local folder) runs from that folder – not from the cached copy of the plugin which Claude Code installed.', (t) => {
  const places = temporaryPlaces(t);
  for (const source of ['directory', 'file']) {
    const shop = installPlugin(places, source, guardBeside());
    write(join(shop, 'guard', 'hooks', 'hooks.json'), { hooks: { PreToolUse: [groupOf(handler('in-place'))] } });
    const found = discoverHooks(places);
    assert.deepEqual(commandsOf(found), ['in-place']);
    assert.equal(found.hooks[0]?.variables['CLAUDE_PLUGIN_ROOT'], join(shop, 'guard'));
  }
});
