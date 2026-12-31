import type { FromWorker } from './shell-messages.ts';
import type { ShellRun } from './shell.ts';
import ShellWorker from './shell-worker.ts?worker&inline';

const LONGEST_RUN_MS = 2_000;

export type ShellAnswer = { finished: true; run: ShellRun } | { finished: false; why: string };

/** Runs commands in a worker, so an endless loop can be stopped while the page stays responsive. */
export class ShellClient {
  #worker = new ShellWorker();
  #ready = this.#waitUntilReady();

  #waitUntilReady(): Promise<void> {
    return new Promise((resolve) => this.#worker.addEventListener('message', () => resolve(), { once: true }));
  }

  /** The next command starts in a fresh worker, whatever this one left behind. */
  #replaceWorker(): void {
    this.#worker.terminate();
    this.#worker = new ShellWorker();
    this.#ready = this.#waitUntilReady();
  }

  async run(command: string): Promise<ShellAnswer> {
    await this.#ready;
    const answer = await new Promise<ShellAnswer>((resolve) => {
      const timer = setTimeout(
        () => resolve({ finished: false, why: 'It ran for two seconds, so I stopped it.' }),
        LONGEST_RUN_MS,
      );
      this.#worker.addEventListener(
        'message',
        ({ data }: MessageEvent<FromWorker>) => {
          clearTimeout(timer);
          if (data.type === 'finished') resolve({ finished: true, run: data.run });
          else resolve({ finished: false, why: data.type === 'failed' ? data.message : 'The shell restarted.' });
        },
        { once: true },
      );
      this.#worker.postMessage(command);
    });
    if (!answer.finished) this.#replaceWorker();
    return answer;
  }
}
