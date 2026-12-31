/** Runs one Claude Code session (with specified hooks) and outputs whether the command was executed and any information which a hook may have saved. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { runClaudeCode, startModel } from './claude-code.mjs';

const hooks = JSON.parse(process.argv[2]);
const marker = '/tmp/the-command-ran';
const savedInput = '/tmp/hook-input';

mkdirSync('/home/node/project/.claude', { recursive: true });
writeFileSync(
  '/home/node/project/.claude/settings.json',
  JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'Bash', hooks }] } }),
);

const model = await startModel(`touch ${marker}`);
const session = runClaudeCode();
model.kill();
if (session.status !== 0) throw new Error(`Claude Code exited with ${session.status}: ${session.stdout}${session.stderr}`);
console.log(JSON.stringify({ ran: existsSync(marker), input: existsSync(savedInput) ? readFileSync(savedInput, 'utf8') : '' }));
