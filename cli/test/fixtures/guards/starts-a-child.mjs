import { spawn } from 'node:child_process';

const beat = "setInterval(() => require('fs').appendFileSync(process.argv[1], '.'), 20)";
spawn(process.execPath, ['-e', beat, process.argv[2]], { stdio: 'inherit' });
setInterval(() => {}, 1000);
