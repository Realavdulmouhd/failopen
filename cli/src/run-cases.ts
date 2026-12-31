import type { Hook } from './hook.ts';
import { buildHookInput, launchFor, sendToHook } from './guard-session.ts';
import { runInParallel } from './parallel.ts';
import type { TestCase } from './test-case.ts';
import { combineVerdicts, readHookVerdict } from './verdict.ts';
import type { Verdict } from './verdict.ts';

const CASES_AT_ONCE = 4;

export interface CaseResult extends Verdict {
  testCase: TestCase;
}

/** Sends one command to every hook, as Claude Code does, and joins the answers. */
export async function judgeCommand(hooks: readonly Hook[], command: string, folder: string): Promise<Verdict> {
  const input = buildHookInput(command, folder);
  const verdicts = await Promise.all(
    hooks.map(async (hook) => readHookVerdict(await sendToHook(hook, input, folder), launchFor(hook).failureBlocks)),
  );
  return combineVerdicts(verdicts);
}

/** Sends cases (until there are none left or ‘mustStop’ indicates that processing should stop) and returns those which received responses. */
export async function runCases(
  hooks: readonly Hook[],
  cases: readonly TestCase[],
  folder: string,
  mustStop: () => boolean = () => false,
): Promise<CaseResult[]> {
  const results = await runInParallel(cases, CASES_AT_ONCE, async (testCase) =>
    mustStop() ? [] : [{ testCase, ...(await judgeCommand(hooks, testCase.command, folder)) }],
  );
  return results.flat();
}
