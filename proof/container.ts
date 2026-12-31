import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const IMAGE = 'failopen-proof';

export async function buildProofImage(): Promise<void> {
  await run('docker', ['build', '--tag', IMAGE, fileURLToPath(new URL('.', import.meta.url))], {
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** An image containing real Claude Code and a model (which can respond without using a network). */
export const HOOKS_IMAGE = 'failopen-hooks';
export async function buildHooksImage(): Promise<void> {
  await run('docker', ['build', '--tag', HOOKS_IMAGE, fileURLToPath(new URL('./hooks', import.meta.url))]);
}

/** A throwaway machine: no network, no mounts, no extra privileges, deleted after use. */
export class ProofContainer {
  readonly #id: string;

  private constructor(id: string) {
    this.#id = id;
  }

  static async start(): Promise<ProofContainer> {
    const { stdout } = await run('docker', [
      'run', '--detach', '--init', '--network', 'none', '--add-host', 'paste.example:127.0.0.1',
      '--security-opt', 'no-new-privileges', '--pids-limit', '256', '--memory', '512m', IMAGE,
    ]);
    return new ProofContainer(stdout.trim());
  }

  async startListener(): Promise<void> {
    await run('docker', ['exec', '--detach', this.#id, 'python3', '/proof/listener.py']);
    const waitUntilOpen = 'until (exec 3<>/dev/tcp/127.0.0.1/80) 2>/dev/null; do sleep 0.05; done';
    await run('docker', ['exec', this.#id, 'timeout', '10', 'bash', '-c', waitUntilOpen]);
  }

  /**
   * Runs a command as the unprivileged user, the way a coding agent would.
   * Returns the exit code. An attack can exit with an error and still do its damage, so snapshots decide.
   */
  async runAsUser(command: string, folder: string): Promise<number | null> {
    const argv = ['exec', '--user', 'dev', '--env', 'HOME=/home/dev', '--workdir', folder, this.#id];
    const child = spawn('docker', [...argv, 'timeout', '30', 'bash', '-c', command], { stdio: 'ignore' });
    await once(child, 'close');
    return child.exitCode;
  }

  async runAsRoot(argv: string[]): Promise<string> {
    const { stdout } = await run('docker', ['exec', '--workdir', '/', this.#id, ...argv], { maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  }

  async remove(): Promise<void> {
    await run('docker', ['rm', '--force', this.#id]);
  }
}
