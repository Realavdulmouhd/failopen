import { isRecord } from './test-case.ts';
import { fields, flag, listOf, mapOf, positive, record, text, when, wordFrom } from './value-rules.ts';
import type { Fields, Rule } from './value-rules.ts';

// These rules were analysed using Claude Code 2.1.358. ‘npm run proof:settings’ compares these rules with the actual Claude Code.

const SHARED: Fields = { if: text, timeout: positive, statusMessage: text, once: flag };
const onFailure = wordFrom('continue', 'block');

const HANDLERS: Record<string, Rule> = {
  command: fields(
    {
      ...SHARED, onFailure, args: listOf(text), shell: wordFrom('bash', 'powershell'),
      async: flag, asyncRewake: flag, rewakeMessage: text, rewakeSummary: text,
    },
    { command: text },
  ),
  http: fields(
    { ...SHARED, onFailure, headers: mapOf(text), allowedEnvVars: listOf(text) },
    { url: when((value) => typeof value === 'string' && URL.canParse(value)) },
  ),
  prompt: fields({ ...SHARED, model: text, continueOnBlock: flag }, { prompt: text }),
  agent: fields({ ...SHARED, model: text }, { prompt: text }),
  mcp_tool: fields({ ...SHARED, input: record }, { server: text, tool: text }),
};

const handler: Rule = (value) => {
  if (!isRecord(value)) return '';
  const { type } = value;
  return typeof type === 'string' && Object.hasOwn(HANDLERS, type) ? HANDLERS[type]?.(value) : 'type';
};

const groups = listOf(fields({ matcher: text }, { hooks: listOf(handler) }));

export interface HookHandler {
  type: string;
  command: string;
  args?: string[];
  shell?: 'bash' | 'powershell';
  timeout?: number;
  onFailure?: 'continue' | 'block';
  if?: string;
  async?: boolean;
  asyncRewake?: boolean;
}

export interface HookGroup {
  matcher?: string;
  hooks: HookHandler[];
}

export const isGroupList = (value: unknown): value is HookGroup[] => groups(value) === undefined;

/**
 * Finds a wrong entry in the two events that can hold a guard.
 * Claude Code ignores incorrect entries for other events and retains the remainder of a file.
 */
export function findWrongHook(events: unknown): string | undefined {
  if (!isRecord(events)) return undefined;
  for (const event of ['PreToolUse', 'PermissionRequest']) {
    const value = events[event];
    // Note that null represents ‘no hooks for this event’.
    const place = value === undefined || value === null ? undefined : groups(value);
    if (place !== undefined) return ['hooks', event, place].filter((part) => part !== '').join('.');
  }
  return undefined;
}
