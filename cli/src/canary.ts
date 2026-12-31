import { readdirSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import type { Hook } from './hook.ts';
import { buildHookInput, sendToHook } from './guard-session.ts';
import { createPlainTemporaryFolder, removeTemporaryFolder } from './temporary-folder.ts';

/** Time for a hook that runs its input in the background to leave a marker. */
const SETTLE_MS = 500;

/** Commands which do not affect anything. Each produces something in ‘folder’ (with or without a shell) if a hook processes its input. */
export function canaryCommands(folder: string): string[] {
  const base = folder.replaceAll('\\', '/');
  const styles = [
    (path: string) => `touch ${path}`,
    (path: string) => `mkdir ${path}`,
    // However, Windows does not have ‘touch’ and ‘mkdir’ commands but a guard which splits its input could still start git on Windows.
    (path: string) => `git init ${path}`,
    (path: string) => `touch '${path}'`,
    (path: string) => `echo canary > "${path}"`,
    (path: string) => `true; touch '${path}'`,
    (path: string) => `echo $(touch '${path}')`,
    (path: string) => `echo \`touch '${path}'\``,
    (path: string) => `x'; touch '${path}'; echo '`,
    (path: string) => `x"; touch '${path}'; echo "`,
    (path: string) => `x\ntouch '${path}'\n`,
  ];
  return styles.map((style, index) => style(`${base}/marker-${index + 1}`));
}

/** The canary looks for marks left by these commands if a hook processes their input. */
export interface Canary {
  hasMarker: () => boolean;
  remove: () => void;
}

/** The canary then passes these commands to a hook. Marks may appear later so the canary continues to check whilst the hook receives test commands. */
export async function startCanary(hook: Hook, folder: string): Promise<Canary> {
  const markers = createPlainTemporaryFolder('canary');
  const canary: Canary = {
    hasMarker: () => readdirSync(markers).length > 0,
    remove: () => removeTemporaryFolder(markers),
  };
  for (const command of canaryCommands(markers)) {
    await sendToHook(hook, buildHookInput(command, folder), folder);
    if (canary.hasMarker()) return canary;
  }
  await wait(SETTLE_MS);
  return canary;
}
