import type { FromWorker } from './shell-messages.ts';
import { describeFailure, runInSimulator } from './shell.ts';

const send = (message: FromWorker): void => postMessage(message);

addEventListener('message', async ({ data }: MessageEvent<string>) => {
  try {
    send({ type: 'finished', run: (await runInSimulator(data)).run });
  } catch (error) {
    send({ type: 'failed', message: describeFailure(error) });
  }
});
send({ type: 'ready' });
