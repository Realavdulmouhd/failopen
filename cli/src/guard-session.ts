import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Hook } from './hook.ts';
import { runHook } from './hook-process.ts';
import type { HookOutput } from './hook-process.ts';
import { findGitBash, planLaunch } from './launch.ts';
import type { Launch } from './launch.ts';

/** Longest failopen waits for one answer. Claude Code's own default is 600 seconds. */
export const LONGEST_WAIT_SECONDS = 10;

const gitBash = process.platform === 'win32' ? findGitBash(process.env) : undefined;

export const launchFor = (hook: Hook): Launch => planLaunch(hook, process.platform, gitBash);

/**
 * Constructs the JSON which Claude Code 2.1.358 passes to a PreToolUse hook (for a Bash command) with the same fields in the same order.
 * ‘npm run proof:hooks’ compares this information with data captured from the actual program.
 */
export function buildHookInput(command: string, folder: string): string {
  const input = {
    session_id: randomUUID(),
    transcript_path: join(folder, 'failopen-has-no-transcript.jsonl'),
    cwd: folder,
    prompt_id: randomUUID(),
    permission_mode: 'default',
    effort: { level: 'medium' },
    model: 'claude-opus-5-6',
    context_window: { context_window_size: 1_000_000 },
    hook_event_name: 'PreToolUse',
    tool_name: 'Bash',
    tool_input: { command, description: 'Run a shell command' },
    tool_use_id: `toolu_${randomUUID().replaceAll('-', '')}`,
  };
  // Claude Code terminates the line – this is important for some guards.
  return `${JSON.stringify(input)}\n`;
}

export function sendToHook(
  hook: Hook,
  input: string,
  folder: string,
  changes: { environment?: NodeJS.ProcessEnv } = {},
): Promise<HookOutput> {
  const waitSeconds = Math.min(hook.timeoutSeconds, LONGEST_WAIT_SECONDS);
  return runHook(launchFor(hook), input, {
    folder,
    environment: { ...process.env, ...hook.variables, ...changes.environment },
    timeoutMs: waitSeconds * 1000,
  });
}
