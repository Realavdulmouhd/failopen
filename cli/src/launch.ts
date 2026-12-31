import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Hook } from './hook.ts';

export interface Launch {
  file: string;
  args: string[];
  /** True when Claude Code stops the command if this hook fails. */
  failureBlocks: boolean;
}

export function findGitBash(environment: NodeJS.ProcessEnv): string | undefined {
  const candidates = [
    environment['CLAUDE_CODE_GIT_BASH_PATH'],
    ...[environment['ProgramFiles'], environment['ProgramFiles(x86)'], environment['LOCALAPPDATA']]
      .filter((folder) => folder !== undefined)
      .flatMap((folder) => [join(folder, 'Git', 'bin', 'bash.exe'), join(folder, 'Programs', 'Git', 'bin', 'bash.exe')]),
  ];
  return candidates.find((path) => path !== undefined && existsSync(path));
}

const fillPlaceholders = (text: string, variables: Record<string, string>): string =>
  text.replace(/\$\{(CLAUDE_\w+)\}/g, (whole, name: string) => variables[name] ?? whole);

/**
 * Picks the program Claude Code would start for a hook.
 * https://code.claude.com/docs/en/hooks#exec-form-and-shell-form
 */
export function planLaunch(hook: Hook, platform: NodeJS.Platform, gitBash: string | undefined): Launch {
  const failureBlocks = hook.onFailure === 'block';
  if (hook.args !== undefined) {
    const [file = '', ...args] = [hook.command, ...hook.args].map((word) => fillPlaceholders(word, hook.variables));
    return { file, args, failureBlocks };
  }

  const usesPowerShell = hook.shell === 'powershell' || (platform === 'win32' && gitBash === undefined);
  if (usesPowerShell) {
    const script = hook.command.replace(/\$\{(CLAUDE_\w+)\}/g, '$${env:$1}');
    return {
      file: platform === 'win32' ? 'powershell.exe' : 'pwsh',
      args: ['-NoProfile', '-NonInteractive', '-Command', script],
      // https://code.claude.com/docs/en/hooks#failed-hooks-on-windows-without-git-bash
      failureBlocks: failureBlocks || (platform === 'win32' && gitBash === undefined && hook.onFailure === undefined),
    };
  }
  const file = platform === 'win32' ? (gitBash ?? 'bash.exe') : '/bin/sh';
  return { file, args: ['-c', hook.command], failureBlocks };
}
