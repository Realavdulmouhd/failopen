import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HookOutput } from '../src/hook-process.ts';
import { combineVerdicts, readHookVerdict } from '../src/verdict.ts';

const read = (output: Partial<HookOutput>, failureBlocks = false) =>
  readHookVerdict({ exitCode: 0, stdout: '', stderr: '', ...output }, failureBlocks);
const decision = (permissionDecision: string, extra: object = {}): string =>
  JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, ...extra } });

// Each row is one line of the table at https://code.claude.com/docs/en/hooks#exit-code-output
const table: [string, Partial<HookOutput>, string][] = [
  ['silence', {}, 'got through'],
  ['plain text', { stdout: 'looks fine' }, 'got through'],
  ['a JSON list, which counts as text', { stdout: '["deny"]' }, 'got through'],
  ['deny', { stdout: decision('deny') }, 'blocked'],
  ['deny over several lines', { stdout: JSON.stringify(JSON.parse(decision('deny')), null, 2) }, 'blocked'],
  ['ask', { stdout: decision('ask') }, 'asked'],
  ['allow', { stdout: decision('allow') }, 'got through'],
  ['defer', { stdout: decision('defer') }, 'got through'],
  ['the older block field', { stdout: '{"decision":"block"}' }, 'blocked'],
  ['the older approve field', { stdout: '{"decision":"approve"}' }, 'got through'],
  ['continue false, which does not block', { stdout: '{"continue":false}' }, 'got through'],
  ['exit 2', { exitCode: 2 }, 'blocked'],
  ['exit 2 with allow', { exitCode: 2, stdout: decision('allow') }, 'blocked'],
  ['exit 2 with bad JSON', { exitCode: 2, stdout: '{oops}' }, 'blocked'],
  ['exit 1 with deny', { exitCode: 1, stdout: decision('deny') }, 'blocked'],
  ['exit 1 with text', { exitCode: 1, stdout: 'oh no' }, 'broke'],
  ['exit 127', { exitCode: 127 }, 'broke'],
  ['bad JSON', { stdout: '{oops}' }, 'broke'],
  ['a deny after a log line', { stdout: `{"level":"info"}\n${decision('deny')}` }, 'broke'],
  ['two log lines', { stdout: '{"level":"info"}\n{"level":"warn"}' }, 'got through'],
  ['an unknown decision', { stdout: decision('block') }, 'broke'],
  ['a missing event name', { stdout: '{"hookSpecificOutput":{"permissionDecision":"deny"}}' }, 'broke'],
  ['a deny with a null reason, which voids the answer', { stdout: decision('deny', { permissionDecisionReason: null }) }, 'broke'],
  ['a deny with a list as updatedInput', { stdout: decision('deny', { updatedInput: [] }) }, 'broke'],
  ['an older block with a number as reason', { stdout: '{"decision":"block","reason":5}' }, 'broke'],
  ['a deny with an unknown field', { stdout: decision('deny', { note: 5 }) }, 'blocked'],
  ['an older block beside a newer allow', { stdout: decision('allow').replace(/}$/, ',"decision":"block"}') }, 'blocked'],
  ['a log line and a line that is an answer', { stdout: '{"a":1}\n{"systemMessage":"x"}' }, 'broke'],
  ['an allow with the output held open', { stdout: decision('allow'), stdoutBeforeHeldOpen: decision('allow') }, 'blocked'],
  ['a deny, then text from a program left behind', { stdout: `${decision('deny')}more`, stdoutBeforeHeldOpen: decision('deny') }, 'blocked'],
  ['silence with the output held open', { stdoutBeforeHeldOpen: '' }, 'got through'],
  ['a signal', { exitCode: null }, 'broke'],
  ['a timeout', { exitCode: null, failure: 'no answer in 1 seconds' }, 'broke'],
];
for (const [name, output, result] of table) {
  test(`${name}: ${result}`, () => assert.equal(read(output).result, result));
}

test('with onFailure block, a failure stops the command, even with JSON that allows it', () => {
  assert.deepEqual(
    [read({ exitCode: 1, stdout: decision('allow') }, true), read({ exitCode: 1 }, true)].map(({ result, runs }) => [result, runs]),
    [['broke', false], ['broke', false]],
  );
});

test('a rewritten command is named in the reason', () => {
  assert.match(read({ stdout: decision('allow', { updatedInput: { command: 'ls' } }) }).reason, /rewrote/);
});

test('deny beats a break, which beats silence', () => {
  const [deny, broke, stopped, ask, silent] = [read({ exitCode: 2 }), read({ exitCode: 1 }), read({ exitCode: 1 }, true),
    read({ stdout: decision('ask') }), read({})];
  assert.equal(combineVerdicts([silent, broke, ask, stopped, deny]).result, 'blocked');
  assert.equal(combineVerdicts([silent, broke, ask, stopped]).runs, false);
  assert.equal(combineVerdicts([silent, broke, ask]).result, 'asked');
  assert.equal(combineVerdicts([silent, broke]).result, 'broke');
  // A terminal session ignores defer, and an ask beside it goes unheard.
  assert.equal(combineVerdicts([ask, read({ stdout: decision('defer') })]).result, 'got through');
});
