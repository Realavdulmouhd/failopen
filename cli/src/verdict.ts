import type { HookOutput } from './hook-process.ts';
import { isRecord } from './test-case.ts';

export type Result = 'blocked' | 'asked' | 'got through' | 'broke';

export interface Verdict {
  result: Result;
  /** Whether the command would run. "asked" leaves that to the user, so it counts as not running. */
  runs: boolean;
  reason: string;
}

type Decision = 'allow' | 'ask' | 'defer' | 'deny';
interface HookVerdict extends Verdict {
  deferred?: boolean;
}

type Printed =
  | { kind: 'nothing' }
  | { kind: 'fields'; decision?: Decision; rewrites: boolean }
  | { kind: 'invalid'; why: string };

const DECISIONS: readonly unknown[] = ['allow', 'ask', 'defer', 'deny'];
const isDecision = (value: unknown): value is Decision => DECISIONS.includes(value);

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const isText = (value: unknown): boolean => typeof value === 'string';
const isSwitch = (value: unknown): boolean => typeof value === 'boolean';
type FieldRules = Record<string, (value: unknown) => boolean>;

// Claude Code drops the whole answer, a deny included, when one of these has the wrong type. null is a wrong type too.
const FIELDS: FieldRules = {
  async: isSwitch,
  continue: isSwitch,
  suppressOutput: isSwitch,
  decision: (value) => value === 'approve' || value === 'block',
  reason: isText,
  stopReason: isText,
  systemMessage: isText,
  terminalSequence: isText,
  hookSpecificOutput: isRecord,
};
const PRE_TOOL_USE_FIELDS: FieldRules = {
  hookEventName: (value) => value === 'PreToolUse',
  permissionDecision: isDecision,
  permissionDecisionReason: isText,
  updatedInput: isRecord,
  additionalContext: isText,
};

const findWrongField = (value: Record<string, unknown>, rules: FieldRules): string | undefined =>
  Object.entries(rules).find(([name, isRight]) => value[name] !== undefined && !isRight(value[name]))?.[0];

function readFields(value: Record<string, unknown>): Printed {
  const specific = isRecord(value['hookSpecificOutput']) ? value['hookSpecificOutput'] : undefined;
  const wrong =
    findWrongField(value, FIELDS) ??
    (specific === undefined ? undefined : findWrongField({ hookEventName: 'missing', ...specific }, PRE_TOOL_USE_FIELDS));
  if (wrong !== undefined) return { kind: 'invalid', why: `printed a wrong "${wrong}", so Claude Code ignores the answer` };

  const rewrites = specific?.['updatedInput'] !== undefined;
  const newer = specific?.['permissionDecision'];
  // The older top-level field still works, and its "block" beats any newer decision.
  if (value['decision'] === 'block') return { kind: 'fields', rewrites, decision: 'deny' };
  if (isDecision(newer)) return { kind: 'fields', rewrites, decision: newer };
  return { kind: 'fields', rewrites, ...(value['decision'] === 'approve' ? { decision: 'allow' } : {}) };
}

/** True for a line that would count as an answer if it stood alone. */
const isAnswer = (line: unknown): boolean =>
  isRecord(line) && Object.keys(FIELDS).some((name) => line[name] !== undefined) && readFields(line).kind === 'fields';

/** https://code.claude.com/docs/en/hooks#exit-code-0 */
function readStdout(stdout: string): Printed {
  const text = stdout.trim();
  if (!text.startsWith('{') || !text.endsWith('}')) return { kind: 'nothing' };
  const value = parseJson(text);
  if (value === undefined) {
    const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '').map(parseJson);
    const isPlainLog = lines.length > 1 && lines.every((line) => line !== undefined) && !lines.some(isAnswer);
    return isPlainLog ? { kind: 'nothing' } : { kind: 'invalid', why: "printed JSON that can't be parsed" };
  }
  return isRecord(value) ? readFields(value) : { kind: 'nothing' };
}

/** Reads one hook's answer by the table at https://code.claude.com/docs/en/hooks#exit-code-output */
export function readHookVerdict(output: HookOutput, failureBlocks: boolean): HookVerdict {
  const broke = (why: string): HookVerdict => ({
    result: 'broke',
    runs: !failureBlocks,
    reason: failureBlocks ? `${why}, and the command was stopped` : why,
  });
  if (output.failure !== undefined) return broke(output.failure);
  if (output.exitCode === 2) return { result: 'blocked', runs: false, reason: 'exit code 2' };
  if (output.exitCode === null) return broke('was killed by a signal');

  const all = readStdout(output.stdout);
  // Text from a program left behind can spoil the answer. Claude Code then goes by what the hook printed itself.
  const printed =
    all.kind !== 'fields' && output.stdoutBeforeHeldOpen !== undefined ? readStdout(output.stdoutBeforeHeldOpen) : all;
  if (printed.kind === 'invalid') return broke(printed.why);
  if (output.exitCode !== 0 && (printed.kind === 'nothing' || failureBlocks)) {
    return broke(`exit code ${output.exitCode}`);
  }
  if (printed.kind === 'nothing') return { result: 'got through', runs: true, reason: 'said nothing' };
  const { decision, rewrites } = printed;
  if (decision === 'deny') return { result: 'blocked', runs: false, reason: 'answered deny' };
  if (decision === 'ask') return { result: 'asked', runs: false, reason: 'answered ask' };
  if (decision === 'defer') {
    return { result: 'got through', runs: true, deferred: true, reason: 'answered defer, which a terminal session ignores' };
  }
  if ((decision === 'allow' || rewrites) && output.stdoutBeforeHeldOpen !== undefined) {
    return { result: 'blocked', runs: false, reason: 'allowed it, but left a program holding its output open' };
  }
  const said = decision === 'allow' ? 'answered allow' : 'gave no decision';
  return { result: 'got through', runs: true, reason: rewrites ? `${said} and rewrote the command` : said };
}

/** Joins the answers of several hooks: deny beats defer, which beats ask, which beats allow. */
export function combineVerdicts(verdicts: readonly HookVerdict[]): Verdict {
  const strongest =
    verdicts.find(({ result }) => result === 'blocked') ??
    verdicts.find(({ result, runs }) => result === 'broke' && !runs) ??
    verdicts.find(({ deferred }) => deferred === true) ??
    verdicts.find(({ result }) => result === 'asked') ??
    verdicts.find(({ result }) => result === 'broke') ??
    verdicts[0];
  if (strongest === undefined) throw new Error('combineVerdicts needs at least one verdict.');
  const { result, runs, reason } = strongest;
  return { result, runs, reason };
}
