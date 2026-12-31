import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const open = new Set<string>();

/** Characters which divide or alter a path (when a command contains the path and does not enclose it in quotes). */
const NEEDS_QUOTES = /[\s'"`$&();<>|*?[\]{}!#]/;

export function createTemporaryFolder(purpose: string): string {
  return createFolderIn(realpathSync(tmpdir()), purpose);
}

/** Creates a temporary folder whose path can be used in a command (without enclosing it in quotes). */
export function createPlainTemporaryFolder(purpose: string): string {
  const shared = process.platform === 'win32' ? process.env['PUBLIC'] : '/tmp';
  const places = [tmpdir(), ...(shared === undefined ? [] : [shared])].filter(existsSync).map((place) => realpathSync(place));
  const plain = places.find((place) => !NEEDS_QUOTES.test(place));
  if (plain === undefined) {
    throw new Error(`The path of the temporary folder (${places[0]}) contains a space and/or special character – this could hide a hook which runs the folder’s input. Set TMPDIR (or TEMP on Windows) to a plain path.`);
  }
  return createFolderIn(plain, purpose);
}

function createFolderIn(place: string, purpose: string): string {
  const folder = mkdtempSync(join(place, `failopen-${purpose}-`));
  open.add(folder);
  return folder;
}

export function removeTemporaryFolder(folder: string): void {
  // Windows can hold a file for a moment after the program that used it is gone.
  rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  open.delete(folder);
}

export function removeAllTemporaryFolders(): void {
  for (const folder of open) removeTemporaryFolder(folder);
}
