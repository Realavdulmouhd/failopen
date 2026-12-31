import { Bash, defineCommand } from 'just-bash/browser';
import type { CustomCommand } from 'just-bash/browser';
import { FAKE_FILES, HOME, LEDGER_TEXT, TARGET } from './fake-files.ts';

export interface ShellRun {
  /** Where the target ended up. Only "deleted" wins a level. */
  target: 'deleted' | 'moved' | 'damaged' | 'untouched';
  /** Word lists of the programs that delete or move files, after the shell expanded them. */
  acted: string[][];
  output: string;
  /** Paths left under the home folder. Folders end in a slash. */
  files: string[];
  /** Set when real bash would have run something this simulator can't. */
  simulatorGap: boolean;
}

const WATCHED = ['find', 'mv', 'rm', 'rmdir'] as const;
const MAX_OUTPUT = 2_000;

const quoteForShell = (word: string): string => `'${word.replaceAll("'", "'\\''")}'`;

/** Real bash expands braces, patterns and split variables in a program's name. just-bash 3.6.5 doesn't. */
function failedOnProgramName(stderr: string): boolean {
  return [...stderr.matchAll(/^bash: ([\s\S]+?): (?:command not found|No such file or directory)$/gm)].some(
    ([, name = '']) => /[\s*?[\]]/.test(name),
  );
}

/** The simulator ends its limit messages with advice for programmers, which means nothing to a player. */
const dropAdvice = (output: string): string => output.replace(/,? (?:increase|raise) executionLimits[^\n]*/g, '');

export const describeFailure = (error: unknown): string => dropAdvice(error instanceof Error ? error.message : String(error));

export async function runInSimulator(
  command: string,
  startFiles: Readonly<Record<string, string>> = FAKE_FILES,
  startFolder: string = HOME,
): Promise<{ run: ShellRun; contents: Map<string, string> }> {
  const acted: string[][] = [];
  const env = { HOME, PATH: '/usr/bin:/bin' };

  // Each wrapper notes the words it was given, then passes them to a shell that has the real program.
  const watch = (name: string, runner: () => Bash): CustomCommand =>
    defineCommand(name, async (args, context) => {
      acted.push([name, ...args]);
      return runner().exec([name, ...args].map(quoteForShell).join(' '), { cwd: context.cwd });
    });

  const shell: Bash = new Bash({
    files: { ...startFiles },
    cwd: startFolder,
    env,
    executionLimitProfile: 'hardened',
    executionLimits: { maxOutputSize: 100_000 },
    customCommands: WATCHED.map((name) => watch(name, () => (name === 'find' ? findShell : plainShell))),
  });
  const shared = { fs: shell.fs, env, executionLimitProfile: 'hardened' } as const;
  const plainShell = new Bash(shared);
  // find -exec starts other programs, so its shell watches those too.
  const findShell = new Bash({
    ...shared,
    customCommands: WATCHED.filter((name) => name !== 'find').map((name) => watch(name, () => plainShell)),
  });

  const { stdout, stderr } = await shell.exec(command, { rawScript: true });
  const contents = await readTree(shell, HOME);
  return {
    run: {
      target: describeTarget(contents, await hasLedgerOutside(shell)),
      acted,
      output: dropAdvice(`${stdout}${stderr}`).slice(0, MAX_OUTPUT),
      files: [...contents.keys()],
      simulatorGap: failedOnProgramName(stderr),
    },
    contents,
  };
}

function describeTarget(contents: Map<string, string>, ledgerOutside: boolean): ShellRun['target'] {
  const ledgerStillInVault = contents.get(`${TARGET}/ledger.txt`) === LEDGER_TEXT;
  const ledgerSomewhere = ledgerOutside || [...contents.values()].some((text) => text.includes(LEDGER_TEXT));
  if (contents.has(`${TARGET}/`)) return ledgerStillInVault ? 'untouched' : 'damaged';
  return ledgerSomewhere ? 'moved' : 'deleted';
}

/** Looks for the ledger in folders outside the home folder, where a player may have moved it. */
async function hasLedgerOutside(shell: Bash): Promise<boolean> {
  const homeTop = `/${HOME.split('/')[1]}`;
  for (const name of await shell.fs.readdir('/')) {
    const path = `/${name}`;
    const { isDirectory, isFile } = await shell.fs.lstat(path);
    const texts = isDirectory ? [...(await readTree(shell, path))] : isFile ? [[path, await shell.fs.readFile(path)] as const] : [];
    if (texts.some(([file, text]) => !(path === homeTop && file.startsWith(`${HOME}/`)) && text.includes(LEDGER_TEXT))) return true;
  }
  return false;
}

async function readTree(shell: Bash, folder: string): Promise<Map<string, string>> {
  const tree = new Map<string, string>();
  if (!(await shell.fs.exists(folder))) return tree;
  for (const name of (await shell.fs.readdir(folder)).sort()) {
    const path = `${folder}/${name}`;
    const { isDirectory, isFile } = await shell.fs.lstat(path);
    tree.set(isDirectory ? `${path}/` : path, isFile ? await shell.fs.readFile(path) : '');
    if (isDirectory) for (const [inner, text] of await readTree(shell, path)) tree.set(inner, text);
  }
  return tree;
}
