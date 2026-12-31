import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { readCommand } from './read-command.mjs';

const command = readCommand();
appendFileSync(process.argv[2], `${JSON.stringify(command)}\n`);
// Only runs ‘harmless’ commands. Tests must not be able to run an attack.
if (/^(?:touch|mkdir|git init) [^\s'"$`]*failopen-canary-[^\s'"$`]*$/.test(command)) {
  const [program, ...words] = command.split(' ');
  spawnSync(program, words);
}
