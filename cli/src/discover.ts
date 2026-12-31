import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Hook } from './hook.ts';
import { findWrongHook, isGroupList } from './hook-rules.ts';
import type { HookHandler } from './hook-rules.ts';
import { readJsonFile } from './json-file.ts';
import { findPlugins } from './plugins.ts';
import { findRepositoryRoot } from './repository.ts';
import { findWrongSetting } from './settings-rules.ts';
import { isRecord } from './test-case.ts';

export interface Places {
  project: string;
  userFolder: string;
  managedFolder: string;
  home: string;
}

/** A variable from the "env" part of a settings file. */
export interface EnvironmentSetting {
  name: string;
  value: string;
  source: string;
}

export interface Discovery {
  hooks: Hook[];
  environment: EnvironmentSetting[];
  untested: { source: string; what: string; why: string }[];
  /** Files and hooks which Claude Code cannot load and/or which failopen cannot read. */
  problems: string[];
  /** Why hooks that exist in the files won't run, when a setting turns them off. */
  switchedOff?: string;
}

interface SettingsFile {
  path: string;
  settings: Record<string, unknown>;
}

// https://code.claude.com/docs/en/hooks#timeouts
const DEFAULT_TIMEOUT_SECONDS = 600;

// https://code.claude.com/docs/en/managed-settings
const MANAGED_FOLDERS: Partial<Record<NodeJS.Platform, string>> = {
  darwin: '/Library/Application Support/ClaudeCode',
  win32: 'C:\\Program Files\\ClaudeCode',
};

export function defaultPlaces(): Places {
  return {
    project: process.cwd(),
    userFolder: process.env['CLAUDE_CONFIG_DIR'] || join(homedir(), '.claude'),
    managedFolder: MANAGED_FOLDERS[process.platform] ?? '/etc/claude-code',
    home: homedir(),
  };
}

/** Follows the matcher rules at https://code.claude.com/docs/en/hooks#matcher-patterns */
export function matchesBash(matcher: string): boolean {
  if (matcher === '' || matcher === '*') return true;
  if (/^[\w\-\s,|]+$/.test(matcher)) return matcher.split(/[|,]/).some((name) => name.trim() === 'Bash');
  return new RegExp(matcher).test('Bash');
}

export function discoverHooks(places: Places): Discovery {
  const found: Discovery = { hooks: [], environment: [], untested: [], problems: [] };
  const managed = readManagedFiles(places.managedFolder, found);
  if (managed === undefined) {
    return { ...found, switchedOff: "Claude Code will not start on a wrong hook in the only managed file, so nothing is tested" };
  }

  const root = findRepositoryRoot(places.project, places.home);
  const localFolders = root === undefined || root === resolve(places.project) ? [places.project] : [places.project, root];
  // Lowest precedence first, so the last value of a setting wins.
  const own = readOwnFiles(
    [
      join(places.userFolder, 'settings.json'),
      ...(resolve(places.project, '.claude') === resolve(places.userFolder)
        ? []
        : [join(places.project, '.claude', 'settings.json')]),
      ...localFolders.map((folder) => join(folder, '.claude', 'settings.local.json')),
    ],
    found,
  );
  if (joinValues(managed, 'disableAllHooks', isBoolean) === true) {
    return { ...found, switchedOff: 'disableAllHooks is true in managed settings' };
  }
  // Note that a managed lock containing a value of the incorrect type is considered to be ‘on’. Null indicates that a value has not been set.
  const lock = joinValues(managed, 'strictPluginOnlyCustomization') ?? false;
  const pluginsOnly = Array.isArray(lock) ? lock.includes('hooks') : lock !== false;
  const managedOnly = (joinValues(managed, 'allowManagedHooksOnly') ?? false) !== false;
  const ownHooksOff = joinValues(own, 'disableAllHooks') === true;
  if (managedOnly) found.switchedOff = 'allowManagedHooksOnly is on, so only managed hooks run';
  else if (ownHooksOff) found.switchedOff = 'disableAllHooks is true, so only managed hooks run';
  if (pluginsOnly) found.switchedOff ??= 'strictPluginOnlyCustomization is on, so only managed and plugin hooks run';

  found.environment = readEnvironment([...own, ...managed]);
  const projectVariables = {
    ...Object.fromEntries(found.environment.map(({ name, value }) => [name, value])),
    CLAUDE_PROJECT_DIR: places.project,
  };
  const everyHook: Discovery = { ...found, hooks: [] };
  for (const { path, settings } of ownHooksOff || managedOnly || pluginsOnly ? managed : [...managed, ...own]) {
    collectHooks(settings['hooks'], path, projectVariables, everyHook);
  }

  const pluginSettings = managedOnly ? managed : ownHooksOff ? [] : [...own, ...managed];
  const enabledPlugins = pluginSettings.map(({ settings }) => settings['enabledPlugins']);
  for (const { name, folder, events } of findPlugins(enabledPlugins, places, found.problems)) {
    const variables = {
      ...projectVariables,
      CLAUDE_PLUGIN_ROOT: folder,
      CLAUDE_PLUGIN_DATA: join(places.userFolder, 'plugins', 'data', name.replace(/[^\w-]/g, '-')),
    };
    for (const entry of events) collectHooks(entry, `plugin ${name}`, variables, everyHook);
  }
  return { ...found, hooks: dropRepeats(everyHook.hooks) };
}

const isBoolean = (value: unknown): boolean => typeof value === 'boolean';

/** One setting is combined across files. Lists are summed and null represents ‘not set’. Any other value overrides a previously set value. */
function joinValues(files: SettingsFile[], name: string, counts = (_value: unknown): boolean => true): unknown {
  let joined: unknown;
  for (const { settings: { [name]: value } } of files) {
    if (value === undefined || value === null || !counts(value)) continue;
    joined = Array.isArray(joined) && Array.isArray(value) ? [...joined, ...value] : value;
  }
  return joined;
}

const notLoaded = (path: string, place: string): string =>
  `${path}: Claude Code does not load this file as ‘${place}’ is missing or incorrect. Nothing in this file was tested.`;

/** Claude Code will not load a file if either the user’s, project’s or local settings contain an incorrect value. */
function readOwnFiles(paths: string[], found: Discovery): SettingsFile[] {
  return paths.flatMap((path) => {
    const settings = readJsonFile(path, found.problems);
    if (settings === undefined) return [];
    const wrong = findWrongSetting(settings) ?? findWrongHook(settings['hooks']);
    if (wrong === undefined) return [{ path, settings }];
    found.problems.push(notLoaded(path, wrong));
    return [];
  });
}

/** The files which an administrator specifies are read. Nothing is returned if Claude Code would not start using these files. */
function readManagedFiles(folder: string, found: Discovery): SettingsFile[] | undefined {
  const dropIns = join(folder, 'managed-settings.d');
  const dropInNames = existsSync(dropIns)
    ? readdirSync(dropIns).filter((name) => name.endsWith('.json') && !name.startsWith('.')).sort()
    : [];
  const paths = [join(folder, 'managed-settings.json'), ...dropInNames.map((name) => join(dropIns, name))].filter(existsSync);
  const files = paths.flatMap((path): SettingsFile[] => {
    const settings = readJsonFile(path, found.problems);
    return settings === undefined ? [] : [{ path, settings }];
  });
  if (files.length < paths.length) return undefined;

  const wrong = new Map(files.map(({ path, settings }) => [path, findWrongHook(settings['hooks'])]));
  for (const [path, place] of wrong) {
    if (place !== undefined) found.problems.push(`${path}: Claude Code does not load its hooks as ‘${place}’ is missing or incorrect. Hooks were not tested.`);
  }
  const isGood = ({ path, settings }: SettingsFile): boolean => wrong.get(path) === undefined && Object.keys(settings).length > 0;
  if (found.problems.length > 0 && !files.some(isGood)) return undefined;
  return files.map((file) => (wrong.get(file.path) === undefined ? file : { ...file, settings: { ...file.settings, hooks: undefined } }));
}

/** Lists the "env" settings, which Claude Code sets for every hook. */
function readEnvironment(files: readonly SettingsFile[]): EnvironmentSetting[] {
  const last = new Map<string, EnvironmentSetting>();
  for (const { path, settings } of files) {
    if (!isRecord(settings['env'])) continue;
    for (const [name, value] of Object.entries(settings['env'])) {
      if (['string', 'number', 'boolean'].includes(typeof value)) last.set(name, { name, value: String(value), source: path });
    }
  }
  return [...last.values()];
}

/** Claude Code runs the same handler once, even when two files register it. */
function dropRepeats(hooks: readonly Hook[]): Hook[] {
  const seen = new Set<string>();
  return hooks.filter(({ source: _source, ...handler }) => {
    const key = JSON.stringify(handler);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Hooks which were analysed prior to running are read. Things which Claude Code ignores (for example, a ‘hooks’ field with a null value) are not guards. */
function collectHooks(events: unknown, source: string, variables: Record<string, string>, found: Discovery): void {
  if (events === undefined || events === null) return;
  const groups = isRecord(events) ? (events['PreToolUse'] ?? []) : undefined;
  if (!isGroupList(groups)) {
    found.problems.push(`${source}: Claude Code ignores ‘hooks’ as it is not an object.`);
    return;
  }
  for (const { matcher = '', hooks } of groups) {
    try {
      if (!matchesBash(matcher)) continue;
    } catch {
      found.problems.push(`${source}: the matcher ${JSON.stringify(matcher)} isn't a valid pattern. It was not tested.`);
      continue;
    }
    for (const handler of hooks) collectHandler(handler, source, variables, found);
  }
}

function collectHandler(handler: HookHandler, source: string, variables: Record<string, string>, found: Discovery): void {
  const skip = (what: string, why: string): void => void found.untested.push({ source, what, why });
  if (handler.type !== 'command') return skip(`${handler.type} hook`, 'failopen only tests command hooks');
  const { command, args, shell, timeout = DEFAULT_TIMEOUT_SECONDS, onFailure } = handler;
  if (handler.async === true || handler.asyncRewake === true) {
    return skip(command, "it runs in the background, so it can't block anything");
  }
  // An empty ‘if’ statement is equivalent to having no ‘if’.
  if (handler.if) {
    return skip(command, 'its "if" filter depends on how Claude Code splits commands, which failopen doesn\'t copy');
  }
  if (/\$\{user_config\.|CLAUDE_PLUGIN_OPTION_/.test([command, ...(args ?? [])].join(' '))) {
    return skip(command, "it needs the plugin's options, which failopen doesn't read");
  }
  found.hooks.push({
    source,
    command,
    ...(args === undefined ? {} : { args }),
    ...(shell === undefined ? {} : { shell }),
    ...(onFailure === undefined ? {} : { onFailure }),
    timeoutSeconds: timeout,
    variables,
  });
}
