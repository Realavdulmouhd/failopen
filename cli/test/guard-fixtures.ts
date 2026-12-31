import { fileURLToPath } from 'node:url';
import type { Hook } from '../src/hook.ts';

export const guardPath = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/guards/${name}`, import.meta.url));

/** A hook that starts one of the sample guards the way Claude Code starts an exec-form hook. */
export function guardHook(name: string, changes: Partial<Hook> = {}, ...args: string[]): Hook {
  return {
    source: 'test',
    command: process.execPath,
    args: [guardPath(name), ...args],
    timeoutSeconds: 10,
    variables: {},
    ...changes,
  };
}
