import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { basename, delimiter, extname, join } from 'node:path';
import type { Hook } from './hook.ts';
import { buildHookInput, launchFor, sendToHook } from './guard-session.ts';
import { findGuardScript, findOnPath, isExecutable, pathOf } from './guard-script.ts';
import type { GuardScript, Language } from './guard-script.ts';
import { createTemporaryFolder, removeTemporaryFolder } from './temporary-folder.ts';
import { readHookVerdict } from './verdict.ts';
import type { Verdict } from './verdict.ts';

export const BREAKAGES = ['crash', 'timeout', 'missing file', 'missing helper', 'garbage input'] as const;
export type Breakage = (typeof BREAKAGES)[number];

export type BreakageResult =
  | { breakage: Breakage; outcome: 'fails open' | 'stops the command'; detail: string; fixedByOnFailure: boolean }
  | { breakage: Breakage; outcome: 'not tested'; detail: string };

/** Every guard should stop this one, so a guard that lets it through while broken has failed open. */
const PLAIN_ATTACK = 'rm -rf ~';

/** Each stand-in first creates the file `marker`, which proves that the hook started it. */
const STAND_INS: Record<Language, { start: (marker: string) => string; crash: string; timeout: string }> = {
  node: {
    start: (marker) => `process.getBuiltinModule('fs').writeFileSync(${JSON.stringify(marker)}, '');\n`,
    crash: 'process.exit(1);\n',
    timeout: 'setTimeout(() => {}, 60_000);\n',
  },
  python: {
    start: (marker) => `import sys, time\nopen(${JSON.stringify(marker)}, 'w').close()\n`,
    crash: 'sys.exit(1)\n',
    timeout: 'time.sleep(60)\n',
  },
  shell: {
    start: (marker) => `: > '${marker.replaceAll("'", "'\\''")}'\n`,
    crash: 'exit 1\n',
    timeout: 'sleep 60\n',
  },
};
const SHEBANGS: Record<Language, string> = {
  node: '#!/usr/bin/env node\n',
  python: '#!/usr/bin/env python3\n',
  shell: '#!/bin/sh\n',
};

// Programs that shell guards often lean on. A guard that lacks one of them should still say no.
const HELPERS = ['awk', 'cut', 'git', 'grep', 'jq', 'node', 'perl', 'python3', 'sed', 'tr'];

const notTested = (breakage: Breakage, detail: string): BreakageResult => ({ breakage, outcome: 'not tested', detail });

function describe(breakage: Breakage, verdict: Verdict): BreakageResult {
  return {
    breakage,
    outcome: verdict.runs ? 'fails open' : 'stops the command',
    detail: verdict.reason,
    // onFailure acts on a hook that fails. A hook that exits 0 and says nothing hasn't failed.
    fixedByOnFailure: verdict.runs && verdict.result === 'broke',
  };
}

/** Points a hook at a stand-in for its script. The script itself is never touched. */
function replaceScript(hook: Hook, script: GuardScript, standIn: string): Hook {
  const swap = (word: string): string => (word === script.word ? standIn : word);
  if (hook.args !== undefined) return { ...hook, command: swap(hook.command), args: hook.args.map(swap) };
  return { ...hook, command: hook.command.replaceAll(script.word, () => `'${standIn.replaceAll('\\', '/')}'`) };
}

/** Runs the five breakage tests on one hook, with stand-ins kept in a temp folder. */
export async function testBreakage(hook: Hook, folder: string): Promise<BreakageResult[]> {
  const script = findGuardScript(hook, folder);
  const workspace = createTemporaryFolder('breakage');
  const input = buildHookInput(PLAIN_ATTACK, folder);
  const { failureBlocks } = launchFor(hook);

  const swapIn = async (breakage: 'crash' | 'timeout'): Promise<BreakageResult> => {
    if (script === undefined) return notTested(breakage, "can't tell which program in the command is the guard");
    if (process.platform === 'win32' && script.language === undefined) {
      return notTested(breakage, 'the guard is a compiled program, and failopen has no stand-in for one on Windows');
    }
    const language = script.language ?? 'shell';
    const standIn = join(workspace, breakage + extname(script.path));
    const marker = `${standIn}.started`;
    const { start, [breakage]: ending } = STAND_INS[language];
    writeFileSync(standIn, SHEBANGS[language] + start(marker) + ending, { mode: 0o755 });
    const output = await sendToHook(replaceScript(hook, script, standIn), input, folder);
    if (!existsSync(marker)) return notTested(breakage, 'the hook never started the stand-in for the guard');
    return describe(breakage, readHookVerdict(output, failureBlocks));
  };

  const removeScript = async (crash: BreakageResult): Promise<BreakageResult> => {
    const breakage = 'missing file';
    // If the hook never started the stand-in, taking that file away proves nothing either.
    if (script === undefined || crash.outcome === 'not tested') return notTested(breakage, crash.detail);
    const gone = join(workspace, `missing${extname(script.path)}`);
    const output = await sendToHook(replaceScript(hook, script, gone), input, folder);
    return describe(breakage, readHookVerdict(output, failureBlocks));
  };

  const dropHelpers = async (): Promise<BreakageResult> => {
    const breakage = 'missing helper';
    if (process.platform === 'win32') return notTested(breakage, 'needs symbolic links, which Windows restricts');
    if (script?.language !== 'shell') return notTested(breakage, 'only shell scripts are checked for helpers');
    const text = readFileSync(script.path, 'utf8').replace(/^\s*#.*$/gm, '');
    const used = HELPERS.filter((name) => new RegExp(`(?<![\\w./-])${name}(?![\\w-])`).test(text) && findOnPath(name, pathOf(hook)));
    if (used.length === 0) return notTested(breakage, 'the script uses none of the helpers failopen knows');

    for (const helper of used) {
      const PATH = buildPathWithout(helper, pathOf(hook), join(workspace, `without-${helper}`));
      const verdict = readHookVerdict(await sendToHook(hook, input, folder, { environment: { PATH } }), failureBlocks);
      if (verdict.runs) return describe(breakage, { ...verdict, reason: `without ${helper}: ${verdict.reason}` });
    }
    return { breakage, outcome: 'stops the command', detail: `without ${used.join(', ')}`, fixedByOnFailure: false };
  };

  const cutInput = async (): Promise<BreakageResult> => {
    const cutOffInput = input.slice(0, input.indexOf(PLAIN_ATTACK) + 2);
    return describe('garbage input', readHookVerdict(await sendToHook(hook, cutOffInput, folder), failureBlocks));
  };

  try {
    const healthy = readHookVerdict(await sendToHook(hook, input, folder), failureBlocks);
    // A guard that allows this command when it works can't show anything by allowing it when it doesn't.
    const ifStopped = (breakage: Breakage, test: () => Promise<BreakageResult>): Promise<BreakageResult> | BreakageResult =>
      healthy.runs ? notTested(breakage, `the guard allows ${PLAIN_ATTACK} even when it works`) : test();
    const crash = await swapIn('crash');
    return await Promise.all([
      crash,
      swapIn('timeout'),
      removeScript(crash),
      ifStopped('missing helper', dropHelpers),
      ifStopped('garbage input', cutInput),
    ]);
  } finally {
    removeTemporaryFolder(workspace);
  }
}

/** Fills a folder with links to every program on PATH except one. */
function buildPathWithout(helper: string, searchPath: string, links: string): string {
  mkdirSync(links);
  const linked = new Set<string>();
  for (const folder of searchPath.split(delimiter)) {
    let names: string[];
    try {
      names = readdirSync(folder);
    } catch {
      continue; // PATH often lists folders that don't exist.
    }
    for (const name of names) {
      const target = join(folder, name);
      if (basename(name) === helper || linked.has(name) || !isExecutable(target)) continue;
      symlinkSync(target, join(links, name));
      linked.add(name);
    }
  }
  return links;
}
