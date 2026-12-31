import { spawn, spawnSync } from 'node:child_process';
import type { ChildProcess, ChildProcessWithoutNullStreams } from 'node:child_process';
import type { Launch } from './launch.ts';

export interface HookOutput {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  /** Why the hook gave no usable answer, when it never finished on its own. */
  failure?: string;
  /** Set when the hook ended but a program it started kept its output open: what the hook itself had printed. */
  stdoutBeforeHeldOpen?: string;
}

const MAX_OUTPUT_BYTES = 16 * 1024 * 1024;
/** Claude Code reads on for about this long after a hook ends. */
const READ_ON_MS = 500;
const LAST_TEXT_MS = 50;
/** Time for the output to close once the programs holding it are killed. */
const CLOSE_MS = 250;
const running = new Set<ChildProcess>();

/** Ends a hook and everything it started. */
function killTree(child: ChildProcess): void {
  if (child.pid === undefined) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch (error) {
    // ESRCH means the whole group has already ended. macOS says EPERM when only zombies are left in it.
    if (!(error instanceof Error && 'code' in error && (error.code === 'ESRCH' || error.code === 'EPERM'))) throw error;
  }
}

export function killRunningHooks(): void {
  for (const child of running) killTree(child);
}

/** Starts a hook, writes `input` to its standard input and collects its answer. The input is never an argument. */
export function runHook(
  launch: Launch,
  input: string,
  options: { folder: string; environment: NodeJS.ProcessEnv; timeoutMs: number },
): Promise<HookOutput> {
  return new Promise((resolve) => {
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(launch.file, launch.args, {
        cwd: options.folder,
        env: options.environment,
        // Its own process group on Unix, so killTree reaches the programs it starts.
        detached: process.platform !== 'win32',
        windowsHide: true,
      });
    } catch (error) {
      // An empty name or a NUL character makes spawn throw instead of sending an "error" event.
      const why = error instanceof Error ? error.message : String(error);
      resolve({ exitCode: null, stdout: '', stderr: '', failure: `couldn't start: ${why}` });
      return;
    }
    running.add(child);

    const chunks: Record<'stdout' | 'stderr', Buffer[]> = { stdout: [], stderr: [] };
    let received = 0;
    let failure: string | undefined;
    let printedByHook: string | undefined;
    let heldOpen = false;
    let finished = false;
    const stop = (why: string): void => {
      failure ??= why;
      killTree(child);
    };
    const timer = setTimeout(() => stop(`no answer in ${options.timeoutMs / 1000} seconds`), options.timeoutMs);

    for (const name of ['stdout', 'stderr'] as const) {
      child[name].on('data', (chunk: Buffer) => {
        received += chunk.length;
        // Past the limit, keep reading so the hook can finish, but keep nothing.
        if (received <= MAX_OUTPUT_BYTES) chunks[name].push(chunk);
      });
    }
    // A hook may exit without reading its input, which closes the pipe early.
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);

    const text = (name: 'stdout' | 'stderr'): string => Buffer.concat(chunks[name]).toString('utf8');
    const finish = (exitCode: number | null): void => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (process.platform !== 'win32') killTree(child);
      running.delete(child);
      resolve({ exitCode, stdout: text('stdout'), stderr: text('stderr'), ...(failure === undefined ? {} : { failure }),
        ...(heldOpen ? { stdoutBeforeHeldOpen: printedByHook ?? '' } : {}) });
    };
    child.on('error', (error) => {
      failure ??= `couldn't start: ${error.message}`;
      if (child.pid === undefined) finish(null);
    });
    child.on('exit', () => {
      clearTimeout(timer);
      // The last text can arrive just after the hook ends.
      setTimeout(() => (printedByHook = text('stdout')), LAST_TEXT_MS);
      setTimeout(() => {
        if (finished) return;
        heldOpen = true;
        killTree(child);
        // A program in a session of its own survives killTree, so stop listening to it.
        setTimeout(() => {
          child.stdout.destroy();
          child.stderr.destroy();
          finish(child.exitCode);
        }, CLOSE_MS);
      }, READ_ON_MS);
    });
    child.on('close', (exitCode) => finish(exitCode));
  });
}
