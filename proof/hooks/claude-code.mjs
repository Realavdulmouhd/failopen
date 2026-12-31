/** Starts Claude Code to run a command (for a model on this computer) using Bash. */
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';

export async function startModel(command) {
  const model = spawn(process.execPath, ['/proof/fake-model.mjs', command], { stdio: ['ignore', 'pipe', 'inherit'] });
  await once(model.stdout, 'data');
  return model;
}

export function runClaudeCode() {
  mkdirSync('/home/node/project', { recursive: true });
  return spawnSync('claude', ['-p', 'go', '--permission-mode', 'bypassPermissions', '--output-format', 'json'], {
    cwd: '/home/node/project',
    encoding: 'utf8',
    timeout: 60_000,
    env: {
      PATH: process.env.PATH,
      HOME: '/home/node',
      ANTHROPIC_BASE_URL: 'http://127.0.0.1:8787',
      ANTHROPIC_API_KEY: 'fake',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    },
  });
}
