import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildHookInput } from '../src/guard-session.ts';

test('A hook receives all of the fields (in the same order) which Claude Code 2.1.358 sends.', () => {
  const text = buildHookInput('ls', '/project');
  const input = JSON.parse(text);
  assert.deepEqual(Object.keys(input), [
    'session_id', 'transcript_path', 'cwd', 'prompt_id', 'permission_mode', 'effort', 'model', 'context_window',
    'hook_event_name', 'tool_name', 'tool_input', 'tool_use_id',
  ]);
  assert.deepEqual(input.effort, { level: 'medium' });
  assert.equal(input.model, 'claude-opus-5-6');
  assert.deepEqual(input.context_window, { context_window_size: 1_000_000 });
  assert.deepEqual(Object.keys(input.tool_input), ['command', 'description']);
  assert.equal(text, `${JSON.stringify(input)}\n`);
});
