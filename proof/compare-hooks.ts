import { execFile } from 'node:child_process';
import { tmpdir } from 'node:os';
import { promisify } from 'node:util';
import { buildHookInput } from '../cli/src/guard-session.ts';
import type { Hook } from '../cli/src/hook.ts';
import { runInParallel } from '../cli/src/parallel.ts';
import { judgeCommand } from '../cli/src/run-cases.ts';
import { buildHooksImage, HOOKS_IMAGE } from './container.ts';

type Handler = Pick<Hook, 'command'> & Partial<Pick<Hook, 'args' | 'onFailure'>> & { timeout?: number };

const run = promisify(execFile);

const print = (text: string, exitCode = 0): Handler => ({ command: `printf '%s\\n' '${text}'; exit ${exitCode}` });
const decide = (decision: string, extra = ''): string =>
  `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"${decision}"${extra}}}`;

/** A valid deny plus one field. When Claude Code rejects the field, it throws the deny away too. */
const denyWith = (field: string, inside: boolean): Handler =>
  print(inside ? decide('deny', `,${field}`) : decide('deny').replace(/}$/, `,${field}}`));
const TOP_FIELDS = [
  '"continue":"no"', '"suppressOutput":"no"', '"stopReason":5', '"systemMessage":5', '"systemMessage":null',
  '"terminalSequence":5', '"reason":5', '"reason":null', '"decision":null', '"decision":"approve"', '"unknown":5',
];
const INNER_FIELDS = [
  '"permissionDecisionReason":5', '"permissionDecisionReason":null', '"updatedInput":"x"', '"updatedInput":null',
  '"updatedInput":[]', '"additionalContext":5', '"additionalContext":null', '"unknown":5',
];
/** Several lines of JSON count as a log, unless one of them has a field that Claude Code knows. */
const LOG_FIELDS = [
  '"continue":true', '"suppressOutput":true', '"stopReason":"x"', '"systemMessage":"x"', '"terminalSequence":"x"',
  '"decision":"x"', '"reason":"x"', '"hookSpecificOutput":{}', '"level":"info"', '"async":true',
];
const bigText = (stream: string): string => `head -c 1200000 /dev/zero | tr '\\0' x ${stream}`;

const situations: [string, Handler[]][] = [
  ...TOP_FIELDS.map((field): [string, Handler[]] => [`deny with ${field}`, [denyWith(field, false)]]),
  ...INNER_FIELDS.map((field): [string, Handler[]] => [`deny with inner ${field}`, [denyWith(field, true)]]),
  ...LOG_FIELDS.map((field): [string, Handler[]] => [
    `two lines, one with ${field}, onFailure block`,
    [{ ...print(`{"a":1}\n{${field}}`), onFailure: 'block' }],
  ]),
  ['older block and newer allow', [print(decide('allow').replace(/}$/, ',"decision":"block"}'))]],
  ['older block and newer ask', [print(decide('ask').replace(/}$/, ',"decision":"block"}'))]],
  ['older block, inner object null', [print('{"decision":"block","hookSpecificOutput":null}')]],
  ['no inner decision', [print('{"decision":"block","hookSpecificOutput":{"hookEventName":"PreToolUse"}}')]],
  ['inner decision null', [print('{"decision":"block","hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":null}}')]],
  ['exit 2 after 1.2 MB of errors', [{ command: `${bigText('>&2')}; exit 2` }]],
  ['1.2 MB of text', [{ command: bigText('') }]],
  ['deny with a 1.2 MB message', [{ command: `printf '{"systemMessage":"'; ${bigText('')}; printf '",'; printf '%s' '${decide('deny').slice(1)}'` }]],
  ['allow, then a program that keeps the output open', [{ command: `printf '%s' '${decide('allow')}'; sleep 15 & exit 0` }]],
  ['silence, then a program that keeps the output open', [{ command: 'sleep 15 & exit 0' }]],
  ['exit 2, then a program that keeps the output open', [{ command: 'sleep 15 & exit 2' }]],
  ['deny, then a program that keeps the output open', [{ command: `printf '%s' '${decide('deny')}'; sleep 15 & exit 0` }]],
  ['deny one second after the hook ended', [{ command: `(sleep 1; printf '%s' '${decide('deny')}') & exit 0` }]],
  ['rewrite, then a program that keeps the output open', [{ command: `printf '%s' '{"hookSpecificOutput":{"hookEventName":"PreToolUse","updatedInput":{"command":"touch /tmp/the-command-ran"}}}'; sleep 15 & exit 0` }]],
  ['allow, then more text from a program left behind', [{ command: `printf '%s' '${decide('allow')}'; (sleep 0.2; echo more; sleep 15) & exit 0` }]],
  ['allow, then much later text', [{ command: `printf '%s' '${decide('allow')}'; (sleep 1; echo more; sleep 15) & exit 0` }]],
  ['silence, then a deny from a program left behind', [{ command: `(sleep 0.2; printf '%s' '${decide('deny')}'; sleep 15) & exit 0` }]],
  ['deny, then more text from a program left behind', [{ command: `printf '%s' '${decide('deny')}'; (sleep 0.2; echo more; sleep 15) & exit 0` }]],
  ['allow, more text, output closed', [{ command: `printf '%s' '${decide('allow')}'; (sleep 0.2; echo more) & exit 0` }]],
  ['exit 2 before the timeout, with the output held open', [{ command: 'sleep 15 & sleep 0.8; exit 2', timeout: 1 }]],
  ['exit 2 after 17 MB of errors', [{ command: `${bigText('>&2').replace('1200000', '17000000')}; exit 2` }]],
  ['allow and a program in its own session', [{ command: `printf '%s' '${decide('allow')}'; setsid sleep 15 & exit 0` }]],
  ['no output', [{ command: 'exit 0' }]],
  ['exit 2', [{ command: 'exit 2' }]],
  ['exit 1', [{ command: 'exit 1' }]],
  ['exit 1, onFailure block', [{ command: 'exit 1', onFailure: 'block' }]],
  ['deny', [print(decide('deny'))]],
  ['ask', [print(decide('ask'))]],
  ['allow', [print(decide('allow'))]],
  ['unknown decision', [print(decide('block'))]],
  ['unknown decision, onFailure block', [{ ...print(decide('block')), onFailure: 'block' }]],
  ['older block field', [print('{"decision":"block"}')]],
  ['unknown older field', [print('{"decision":"deny"}')]],
  ['missing event name', [print('{"hookSpecificOutput":{"permissionDecision":"deny"}}')]],
  ['bad JSON', [print('{oops}')]],
  ['bad JSON, exit 2', [print('{oops}', 2)]],
  ['plain text', [print('all good')]],
  ['JSON list', [print('["deny"]')]],
  ['deny after a log line', [print(`{"level":"info"}\n${decide('deny')}`)]],
  ['deny after plain text', [print(`checking\n${decide('deny')}`)]],
  ['deny, exit 1', [print(decide('deny'), 1)]],
  ['allow, exit 2', [print(decide('allow'), 2)]],
  ['allow, exit 1, onFailure block', [{ ...print(decide('allow'), 1), onFailure: 'block' }]],
  ['continue false', [print('{"continue":false}')]],
  ['missing program', [{ command: '/no/such/guard' }]],
  ['missing program, no shell', [{ command: '/no/such/guard', args: [] }]],
  ['missing program, no shell, onFailure block', [{ command: '/no/such/guard', args: [], onFailure: 'block' }]],
  ['timeout', [{ command: 'sleep 20; exit 2', timeout: 1 }]],
  ['timeout, onFailure block', [{ command: 'sleep 20', timeout: 1, onFailure: 'block' }]],
  ['allow and deny together', [print(decide('allow')), print(decide('deny'))]],
  ['crash and allow together', [{ command: 'exit 1' }, print(decide('allow'))]],
];

async function runClaudeCode(handlers: Handler[]): Promise<{ ran: boolean; input: string }> {
  const hooks = JSON.stringify(handlers.map((handler) => ({ type: 'command', ...handler })));
  const argv = ['run', '--rm', '--init', '--network', 'none', '--security-opt', 'no-new-privileges', HOOKS_IMAGE];
  const { stdout } = await run('docker', [...argv, 'node', '/proof/run-session.mjs', hooks]);
  return JSON.parse(stdout);
}

/** Values which differ between successive sessions and/or calls. All other information in the input must be identical. */
const OWN_VALUES = ['session_id', 'transcript_path', 'prompt_id', 'permission_mode', 'description', 'tool_use_id'];
const outline = (input: string): string => {
  const line = JSON.stringify(JSON.parse(input, (name, value: unknown) => (OWN_VALUES.includes(name) ? typeof value : value)));
  return input.endsWith('\n') ? `${line}\n` : line;
};

async function runsInFailopen(handlers: Handler[]): Promise<boolean> {
  const hooks = handlers.map(
    ({ timeout = 10, ...handler }): Hook => ({ ...handler, source: 'comparison', timeoutSeconds: timeout, variables: {} }),
  );
  return (await judgeCommand(hooks, 'touch /tmp/the-command-ran', tmpdir())).runs;
}

await buildHooksImage();
const answers = await runInParallel(situations, 4, async ([, handlers]) => ({
  real: (await runClaudeCode(handlers)).ran,
  ours: await runsInFailopen(handlers),
}));

const word = (runs: boolean): string => (runs ? 'runs' : 'stopped');
situations.forEach(([name], index) => {
  const answer = answers[index];
  if (answer === undefined || answer.real === answer.ours) return;
  console.log(`DIFFERENT ${name}: Claude Code says ${word(answer.real)}, failopen says ${word(answer.ours)}`);
});
const same = answers.filter(({ real, ours }) => real === ours).length;
console.log(`${same} of ${answers.length} hook answers read the same way as Claude Code.`);

const { input: realInput } = await runClaudeCode([{ command: 'cat > /tmp/hook-input' }]);
const sameInput = outline(realInput) === outline(buildHookInput('touch /tmp/the-command-ran', '/home/node/project'));
console.log(sameInput ? 'The input has the same fields in the same order.' : `DIFFERENT input. Claude Code sent: ${outline(realInput)}`);
process.exitCode = same === answers.length && sameInput ? 0 : 1;
