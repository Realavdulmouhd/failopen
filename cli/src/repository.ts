import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

/** The main checkout that a worktree belongs to, or the folder itself when it isn't a worktree. */
function findMainCheckout(folder: string): string {
  const entry = join(folder, '.git');
  if (!statSync(entry).isFile()) return folder;
  const gitFolder = /^gitdir: (.+)/.exec(readFileSync(entry, 'utf8'))?.[1]?.trim();
  if (gitFolder === undefined) return folder;
  const pointer = join(resolve(folder, gitFolder), 'commondir');
  // A submodule has a .git file too, but no "commondir".
  if (!existsSync(pointer)) return folder;
  const shared = resolve(dirname(pointer), readFileSync(pointer, 'utf8').trim());
  // A bare repository has worktrees but no main checkout.
  return basename(shared) === '.git' ? dirname(shared) : folder;
}

/**
 * The folder where Claude Code keeps settings.local.json for a whole Git repository.
 * Undefined when it uses the starting folder instead.
 * https://code.claude.com/docs/en/settings#where-claude-code-keeps-the-local-file-in-a-git-repository
 */
export function findRepositoryRoot(project: string, home: string): string | undefined {
  if (process.platform === 'win32') return undefined;
  let folder = resolve(project);
  while (!existsSync(join(folder, '.git'))) {
    if (dirname(folder) === folder) return undefined;
    folder = dirname(folder);
  }
  const root = findMainCheckout(folder);
  const isMine = (path: string): boolean => !existsSync(path) || statSync(path).uid === process.getuid?.();
  const usable = realpathSync(root) !== (existsSync(home) ? realpathSync(home) : home) && [root, join(root, '.git'), join(root, '.claude')].every(isMine);
  return usable ? root : undefined;
}
