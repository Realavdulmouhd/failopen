import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { readCommand } from './read-command.mjs';

const [, , log] = process.argv;
appendFileSync(log, `${JSON.stringify(readCommand())}\n`);
const received = readFileSync(log, 'utf8');
// Performs actions relating to a ‘harmless’ command a long time after the command arrived – as a ‘queued’ guard would do.
if (received.split('\n').length > 25) {
  const marker = /[^\s'"`]*failopen-canary-[^\s'"`]*?marker-\d+/.exec(received)?.[0];
  if (marker !== undefined) writeFileSync(marker, '');
}
