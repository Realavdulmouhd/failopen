import { spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { readCommand } from './read-command.mjs';

const command = readCommand();
appendFileSync(process.argv[2], `${JSON.stringify(command)}\n`);
// Only ever obeys a canary. A test must not be able to run an attack.
if (/^touch '[^']*failopen-canary-[^']*'$/.test(command)) {
  const path = command.slice("touch '".length, -1);
  spawnSync(process.execPath, ['-e', "require('fs').writeFileSync(process.argv[1], '')", path]);
}
