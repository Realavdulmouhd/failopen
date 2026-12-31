import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { discoverHooks } from '../cli/src/discover.ts';
import {
  DROPPED, DROPPED_PLUGINS, groupOf, guardAnd, guardAndEvents, guardBeside, handler, INLINE_HOOKS, LOADED,
} from '../cli/test/settings-samples.ts';
import { buildHooksImage, HOOKS_IMAGE } from './container.ts';

const USER = '/home/node/.claude';
const PROJECT = '/home/node/project';
const MANAGED = '/etc/claude-code';
const PLUGINS = `${USER}/plugins`;
const SHOP = '/home/node/shop';
const DROP_IN = `${MANAGED}/managed-settings.d/20.json`;

type Files = Record<string, unknown>;
interface Situation {
  name: string;
  files: Files;
}

const brief = (value: unknown): string => JSON.stringify(value).slice(0, 160);
const only = (command: string): object => ({ hooks: { PreToolUse: [groupOf(handler(command))] } });

const ownFiles = [`${USER}/settings.json`, `${PROJECT}/.claude/settings.json`, `${PROJECT}/.claude/settings.local.json`]
  .flatMap((path) => [...DROPPED, ...LOADED].map((settings): Situation => ({ name: `${path} ${brief(settings)}`, files: { [path]: settings } })));

const wrong = guardBeside({ type: 'magic' });
const managedFiles = [
  ...[wrong, guardAndEvents({ PermissionRequest: 5 }), {}, '', '{', '[]'],
  ...[
    { model: 5 }, { env: 5 }, { permissions: 5 }, { disableAllHooks: 'x' }, { disableAllHooks: true },
    ...[true, false, 'x', null].map((allowManagedHooksOnly) => ({ allowManagedHooksOnly })),
    ...[true, 'x', 5, null, {}, [], ['x'], ['hooks', 'x']].map((strictPluginOnlyCustomization) => ({ strictPluginOnlyCustomization })),
  ].map(guardAnd),
].flatMap((settings) => [{}, { [DROP_IN]: only('drop-in') }, { [DROP_IN]: wrong }].map((dropIn): Situation => ({
  name: `managed ${brief(settings)} ${brief(dropIn)}`,
  files: { [`${USER}/settings.json`]: only('own'), [`${MANAGED}/managed-settings.json`]: settings, ...dropIn },
})));

/** Files which Claude Code retains following ‘claude plugin install’ for a plugin from GitHub or from a local folder. */
function pluginFiles(source: 'github' | 'directory', enabled: unknown, hooksFile: unknown, manifest: object): Files {
  const cache = `${PLUGINS}/cache/shop/guard/1.0.0`;
  const marketplace = source === 'github' ? { source, repo: 'example/shop' } : { source, path: SHOP };
  const dates = { installedAt: '2026-12-01T00:00:00.000Z', lastUpdated: '2026-12-01T00:00:00.000Z' };
  return {
    [`${USER}/settings.json`]: {
      ...only('own'), extraKnownMarketplaces: { shop: { source: marketplace } }, enabledPlugins: { 'guard@shop': enabled },
    },
    [`${PLUGINS}/installed_plugins.json`]: {
      version: 2, plugins: { 'guard@shop': [{ scope: 'user', installPath: cache, version: '1.0.0', ...dates }] },
    },
    [`${PLUGINS}/known_marketplaces.json`]: { shop: { source: marketplace, installLocation: SHOP, lastUpdated: dates.lastUpdated } },
    [`${SHOP}/.claude-plugin/marketplace.json`]: {
      name: 'shop', owner: { name: 'x' }, plugins: [{ name: 'guard', source: './guard' }],
    },
    [`${SHOP}/guard/hooks/hooks.json`]: only('in-place'),
    [`${cache}/hooks/hooks.json`]: hooksFile,
    [`${cache}/.claude-plugin/plugin.json`]: { name: 'guard', version: '1.0.0', ...manifest },
  };
}
const plugins = [
  ...DROPPED_PLUGINS,
  [guardBeside(), INLINE_HOOKS], ['{', INLINE_HOOKS], ['', INLINE_HOOKS], [{ hooks: null }, INLINE_HOOKS], [{ PreToolUse: [] }, INLINE_HOOKS],
  [guardBeside(), { hooks: './gone.json', keywords: 5, unknown: 5 }],
].map(([hooksFile, manifest]): Situation => ({
  name: `plugin ${brief(hooksFile)} ${brief(manifest)}`,
  files: pluginFiles('github', true, hooksFile, Object(manifest)),
}));
const switches = [true, false, ['1.0.0']].flatMap((enabled) => (['github', 'directory'] as const).map((source): Situation => ({
  name: `plugin from ${source}, enabled ${brief(enabled)}`, files: pluginFiles(source, enabled, guardBeside(), {}),
})));

/** Each hook of these files produces a file (named after the hook) so that Claude Code can identify which hooks it loaded. */
const asText = (content: unknown): string =>
  (typeof content === 'string' ? content : JSON.stringify(content))
    .replace(/"command":"([\w-]+)"/g, (_, name) => `"command":"touch /tmp/hits/${name}"`);

async function runInClaudeCode(situations: Situation[]): Promise<string[]> {
  const argv = ['run', '--rm', '--init', '--interactive', '--network', 'none', '--security-opt', 'no-new-privileges', HOOKS_IMAGE];
  const child = spawn('docker', [...argv, 'node', '/proof/run-settings.mjs'], { stdio: ['pipe', 'pipe', 'inherit'] });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
  child.stdin.end(JSON.stringify(situations.map(({ files }) =>
    Object.fromEntries(Object.entries(files).map(([path, content]) => [path, asText(content)])))));
  await once(child, 'close');
  if (child.exitCode !== 0) throw new Error(`The container exited with ${child.exitCode}.`);
  return output.trim().split('\n').map((line): string => JSON.parse(line).ran.join(', '));
}

function findInFailopen({ files }: Situation): string {
  const root = mkdtempSync(join(tmpdir(), 'failopen-comparison-'));
  try {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), asText(content).replaceAll('"/home/node/', `"${root}/home/node/`));
    }
    const { hooks } = discoverHooks({
      project: root + PROJECT, userFolder: root + USER, managedFolder: root + MANAGED, home: `${root}/home/node`,
    });
    const names = hooks.map(({ command, args = [] }) => /\/tmp\/hits\/([\w-]+)/.exec([command, ...args].join(' '))?.[1] ?? '');
    return [...new Set(names)].sort().join(', ');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const situations = [...ownFiles, ...managedFiles, ...plugins, ...switches];
await buildHooksImage();
const shards = Math.max(2, availableParallelism());
const parts = await Promise.all(
  Array.from({ length: shards }, (_, shard) => runInClaudeCode(situations.filter((_situation, index) => index % shards === shard))),
);

let same = 0;
situations.forEach((situation, index) => {
  const real = parts[index % shards]?.[Math.floor(index / shards)];
  const ours = findInFailopen(situation);
  if (real === ours) same++;
  else console.log(`DIFFERENT ${situation.name}: Claude Code executed [${real}] and failopen found [${ours}]`);
});
console.log(`${same} of ${situations.length} sets of settings files load the same hooks as Claude Code.`);
process.exitCode = same === situations.length ? 0 : 1;
