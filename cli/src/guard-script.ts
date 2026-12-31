import { accessSync, constants, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, extname, isAbsolute, join, resolve } from 'node:path';
import type { Hook } from './hook.ts';

export type Language = 'node' | 'python' | 'shell';

export interface GuardScript {
  /** The word in the hook's command that names the script, exactly as written there. */
  word: string;
  /** Where the script is on disk. */
  path: string;
  /** Undefined for a compiled program. */
  language: Language | undefined;
}

const INTERPRETERS: Record<string, Language> = {
  bash: 'shell', dash: 'shell', sh: 'shell', zsh: 'shell',
  bun: 'node', deno: 'node', node: 'node', nodejs: 'node',
  python: 'python', python3: 'python',
};
const EXTENSIONS: Record<string, Language> = {
  '.bash': 'shell', '.cjs': 'node', '.js': 'node', '.mjs': 'node', '.py': 'python', '.sh': 'shell', '.ts': 'node',
};
/** Words that start the program named after them. */
const LAUNCHERS = new Set([...Object.keys(INTERPRETERS), '!', 'command', 'do', 'else', 'env', 'exec', 'if', 'then', 'timeout', '{']);
/** Commands that never are the guard. What follows them is data. */
const PLAIN_COMMANDS = new Set([':', '[', '[[', 'cat', 'cd', 'done', 'echo', 'exit', 'export', 'false', 'fi', 'printf', 'set', 'test', 'true', '}']);

const isFile = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isFile() === true;

/** The PATH a hook gets. The "env" settings can replace it. */
export const pathOf = (hook: Hook): string => hook.variables['PATH'] ?? process.env['PATH'] ?? '';

export function isExecutable(path: string): boolean {
  if (process.platform === 'win32') return /\.(?:bat|cmd|com|exe)$/i.test(path) && isFile(path);
  try {
    accessSync(path, constants.X_OK);
    return isFile(path);
  } catch {
    return false;
  }
}

export function findOnPath(name: string, searchPath: string): string | undefined {
  return searchPath.split(delimiter).map((folder) => join(folder, name)).find(isExecutable);
}

/** Splits a command into words and operators. Words keep their quotes, so they can be found again in the text. */
const splitCommand = (command: string): string[] => command.match(/\d*[<>]+(?:&[\d-]+)?|[;|&()\n]+|(?:"[^"]*"|'[^']*'|[^\s"';&|()<>])+/g) ?? [];

function expand(word: string, hook: Hook): string {
  const plain = word.replace(/["']/g, '');
  const values: Record<string, string | undefined> = { ...process.env, HOME: homedir(), ...hook.variables };
  return plain
    .replace(/^~(?=\/|$)/, homedir())
    .replace(/\$\{?(\w+)\}?/g, (whole, name: string) => values[name] ?? whole);
}

function detectLanguage(path: string): Language | undefined {
  const start = readFileSync(path).subarray(0, 200).toString('latin1');
  const interpreter = /^#!\s*(?:\S*\/env\s+(?:-S\s+)?)?(\S+)/.exec(start)?.[1];
  const name = interpreter === undefined ? '' : basename(interpreter).replace(/(?<=python3)\.\d+$/, '');
  return INTERPRETERS[name] ?? EXTENSIONS[extname(path)];
}

/**
 * Finds the file that does the guard's work in a hook's command.
 * Returns nothing when that takes a guess: several programs, one that can't be found, or one inside $(...).
 */
export function findGuardScript(hook: Hook, folder: string): GuardScript | undefined {
  const isShellForm = hook.args === undefined;
  if (isShellForm && /\$\(|`/.test(hook.command)) return undefined;
  const tokens = isShellForm ? splitCommand(hook.command) : [hook.command, ...(hook.args ?? [])];
  const candidates = new Map<string, GuardScript>();
  let startsProgram = true;
  for (const word of tokens) {
    if (isShellForm && /^[;|&()\n]/.test(word)) {
      startsProgram = true;
      continue;
    }
    const name = expand(word, hook);
    const program = basename(name, '.exe');
    if (startsProgram && PLAIN_COMMANDS.has(program)) startsProgram = false;
    if (LAUNCHERS.has(program) || PLAIN_COMMANDS.has(program) || /^(?:-|\w+=|\d+[smhd]?$|\d*[<>])/.test(name)) continue;

    const isPath = /[\\/]/.test(name) || extname(name) in EXTENSIONS;
    // Further along, a bare name is an argument that may match a program by chance.
    const path = isPath ? (isAbsolute(name) ? name : resolve(folder, name)) : startsProgram ? findOnPath(name, pathOf(hook)) : undefined;
    const language = path !== undefined && isFile(path) ? detectLanguage(path) : undefined;
    if (path !== undefined && (language !== undefined || isExecutable(path))) candidates.set(path, { word, path, language });
    else if (startsProgram) return undefined;
    startsProgram = false;
  }
  const [only, ...others] = candidates.values();
  return others.length === 0 ? only : undefined;
}
