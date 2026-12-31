import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { Places } from './discover.ts';
import { findWrongHook } from './hook-rules.ts';
import { readJsonFile } from './json-file.ts';
import { findWrongManifestField } from './plugin-rules.ts';
import { isRecord } from './test-case.ts';

export interface PluginHooks {
  name: string;
  folder: string;
  /** One entry per location in a plugin where hooks are specified. */
  events: Record<string, unknown>[];
}

type JsonObject = Record<string, unknown>;

/** The plugins which Claude Code would load are identified and their hooks read. ‘settings’ contains ‘enabledPlugins’ (lowest precedence first). */
export function findPlugins(settings: readonly unknown[], places: Places, problems: string[]): PluginHooks[] {
  const enabled = new Map<string, boolean>();
  for (const entries of settings) {
    if (!isRecord(entries)) continue;
    // Claude Code ignores an incorrect value in managed settings. A list of plugin versions causes the plugin to be disabled.
    for (const [name, value] of Object.entries(entries)) {
      if (typeof value === 'boolean' || Array.isArray(value)) enabled.set(name, value === true);
    }
  }
  const wanted = [...enabled].filter(([, isOn]) => isOn).map(([name]) => name).sort();
  if (wanted.length === 0) return [];

  const list = (name: string): JsonObject => readJsonFile(join(places.userFolder, 'plugins', name), problems) ?? {};
  const installed = list('installed_plugins.json')['plugins'];
  const marketplaces = list('known_marketplaces.json');
  return wanted.flatMap((name): PluginHooks[] => {
    const marketplace = marketplaces[name.slice(name.lastIndexOf('@') + 1)];
    const entry = findEntry(name, marketplace, problems);
    const folder = entry && findFolder(entry, marketplace, isRecord(installed) ? installed[name] : undefined, places.project);
    if (entry === undefined || folder === undefined || !existsSync(folder)) {
      problems.push(`plugin ${name}: enabled but its folder could not be found. Hooks for this plugin were not tested.`);
      return [];
    }
    if (entry['hooks'] !== undefined || setsHooks(isRecord(installed) ? installed[name] : undefined)) {
      problems.push(`plugin ${name}: hooks for this plugin are set by its marketplace (and not read by failopen). Hooks for this plugin were not tested.`);
      return [];
    }
    const events = readPluginHooks(name, folder, wanted, problems);
    return events === undefined ? [] : [{ name, folder, events }];
  });
}

const holdsGroups = (event: unknown): boolean =>
  event !== undefined && event !== null && !(Array.isArray(event) && event.length === 0);

/** Claude Code also retains information from the marketplace about this plugin at the time it was installed. */
const setsHooks = (installs: unknown): boolean =>
  Array.isArray(installs) &&
  installs.some((install) => isRecord(install) && isRecord(install['entryDeclarations']) && install['entryDeclarations']['hooks'] !== undefined);

/** A dependency without a marketplace name originates from the plugin’s marketplace. */
function listDependencies(plugin: string, dependencies: unknown): string[] {
  if (!Array.isArray(dependencies)) return [];
  return dependencies.map((dependency): string => {
    const name = String(isRecord(dependency) ? dependency['name'] : dependency);
    return name.includes('@') ? name : name + plugin.slice(plugin.lastIndexOf('@'));
  });
}

function findEntry(name: string, marketplace: unknown, problems: string[]): JsonObject | undefined {
  if (!isRecord(marketplace) || typeof marketplace['installLocation'] !== 'string') return undefined;
  const { installLocation, source } = marketplace;
  const path = isRecord(source) && source['source'] === 'file' && typeof source['path'] === 'string'
    ? source['path']
    : installLocation.endsWith('.json') ? installLocation : join(installLocation, '.claude-plugin', 'marketplace.json');
  const plugins = readJsonFile(path, problems)?.['plugins'];
  if (!Array.isArray(plugins)) return undefined;
  return plugins.filter(isRecord).find((plugin) => plugin['name'] === name.slice(0, name.lastIndexOf('@')));
}

/** Marketplaces on this computer run their plugins ‘in-place’; other marketplaces run plugins from the copy of the plugin which Claude Code installed. */
function findFolder({ source }: JsonObject, marketplace: unknown, installs: unknown, project: string): string | undefined {
  const usable = Array.isArray(installs)
    ? installs.filter(isRecord).findLast(({ projectPath }) => projectPath === undefined || projectPath === project)
    : undefined;
  if (usable === undefined || !isRecord(marketplace) || !isRecord(marketplace['source'])) return undefined;
  const { installPath } = usable;
  const isLocal = marketplace['source']['source'] === 'directory' || marketplace['source']['source'] === 'file';
  if (isLocal && typeof source === 'string') return resolve(String(marketplace['installLocation']), source);
  return typeof installPath === 'string' ? installPath : undefined;
}

/**
 * Reads hooks for a plugin (or returns nothing if Claude Code does not load them).
 * https://code.claude.com/docs/en/plugins/manifest-reference#hooks
 */
function readPluginHooks(name: string, folder: string, enabled: string[], problems: string[]): JsonObject[] | undefined {
  const reject = (file: string, place: string): undefined => {
    problems.push(`plugin ${name}: Claude Code does not load hooks for this plugin as ‘${place}’ in ${file} is missing or incorrect. None of the hooks for this plugin were tested.`);
    return undefined;
  };

  const manifestFile = join('.claude-plugin', 'plugin.json');
  const manifestPath = join(folder, manifestFile);
  const manifest = existsSync(manifestPath) ? readJsonFile(manifestPath, problems) : { name };
  if (manifest === undefined) return undefined;
  const wrongField = findWrongManifestField(manifest);
  if (wrongField !== undefined) return reject(manifestFile, wrongField);

  const missing = listDependencies(name, manifest['dependencies']).find((needed) => !enabled.includes(needed));
  if (missing !== undefined) {
    problems.push(`plugin ${name}: Claude Code does not load this plugin as it requires plugin ${missing} (which is not enabled). Hooks for this plugin were not tested.`);
    return undefined;
  }

  const declared = manifest['hooks'] ?? [];
  const inline: JsonObject[] = [];
  const files = [join(folder, 'hooks', 'hooks.json')].filter(existsSync);
  for (const entry of Array.isArray(declared) ? declared : [declared]) {
    if (typeof entry !== 'string') {
      const wrong = findWrongHook(entry);
      if (wrong !== undefined) return reject(manifestFile, wrong);
      inline.push(entry);
      continue;
    }
    const path = resolve(folder, entry);
    const inside = relative(folder, path);
    if (inside.startsWith('..') || isAbsolute(inside)) return reject(manifestFile, 'hooks');
    if (existsSync(path)) files.push(path);
    else problems.push(`plugin ${name}: manifest for this plugin names ${entry} – this is not in the plugin. Hooks for this plugin were not tested.`);
  }

  const fromFiles: JsonObject[] = [];
  for (const path of files) {
    // Unlike settings files, a hooks file containing nothing, or containing a byte-order mark, is not read by Claude Code.
    const text = readFileSync(path, 'utf8');
    if (text.trim() === '' || text.startsWith('\uFEFF')) {
      problems.push(`${path}: Claude Code could not read this file. Hooks for this plugin were not tested.`);
      continue;
    }
    const file = readJsonFile(path, problems);
    if (file === undefined) continue;
    const { hooks, description = '', PreToolUse, PermissionRequest } = file;
    if (hooks === undefined) {
      // Claude Code skips a file (without ‘hooks’) unless it contains the events which should be inside it.
      if ([PreToolUse, PermissionRequest].some(holdsGroups)) return reject(relative(folder, path), 'hooks');
      continue;
    }
    if (typeof description !== 'string') return reject(relative(folder, path), 'description');
    if (hooks === null) continue;
    if (!isRecord(hooks)) return reject(relative(folder, path), 'hooks');
    const wrong = findWrongHook(hooks);
    if (wrong !== undefined) return reject(relative(folder, path), wrong);
    fromFiles.push(hooks);
  }
  return [...fromFiles, ...inline];
}
