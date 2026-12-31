import type { ShellRun } from './shell.ts';

export type FromWorker = { type: 'ready' } | { type: 'finished'; run: ShellRun } | { type: 'failed'; message: string };
