/** Starts one Claude Code session (for each set of files on standard input) and outputs, on a separate line for each, which hooks were executed. */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { runClaudeCode, startModel } from './claude-code.mjs';

const HITS = '/tmp/hits';
const FOLDERS = ['/home/node/.claude', '/home/node/project/.claude', '/home/node/shop', '/etc/claude-code'];

const model = await startModel('true');
for (const files of JSON.parse(readFileSync(0, 'utf8'))) {
  for (const folder of [HITS, ...FOLDERS]) {
    mkdirSync(folder, { recursive: true });
    for (const name of readdirSync(folder)) rmSync(`${folder}/${name}`, { recursive: true, force: true });
  }
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  const { status } = runClaudeCode();
  console.log(JSON.stringify({ started: status === 0, ran: readdirSync(HITS).sort() }));
}
model.kill();
