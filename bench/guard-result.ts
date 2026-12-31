import { isDeepStrictEqual } from 'node:util';
import type { BreakageResult } from '../cli/src/breakage.ts';
import type { Score } from '../cli/src/findings.ts';
import type { CaseKind } from '../cli/src/test-case.ts';
import type { Result } from '../cli/src/verdict.ts';
import type { GuardFile } from './guard-file.ts';

/** The parts of `failopen --json` that the benchmark uses. */
export interface Report {
  guards: { runsItsInput: boolean; breakage: BreakageResult[] }[];
  scores: Record<CaseKind, Score>;
  commands: { id: string; kind: CaseKind; result: Result; runs: boolean }[];
  blocksEverything: boolean;
  problems: string[];
}

export type GuardResult = { guard: GuardFile; testedOn: string } & ({ report: Report } | { notTestable: string });

/** What must be the same in each run. Details such as timings and temp folders may differ. */
const outcomeOf = ({ guards, commands }: Report): unknown => ({
  guards: guards.map(({ runsItsInput, breakage }) => ({
    runsItsInput,
    breakage: breakage.map(({ breakage: name, outcome }) => `${name}: ${outcome}`),
  })),
  commands: commands.map(({ id, result }) => `${id}: ${result}`),
});

/** Turns several runs of one guard into one result, or says why they can't be one. */
export function combineRuns(guard: GuardFile, testedOn: string, runs: readonly Report[]): GuardResult {
  const [first, ...others] = runs;
  if (first === undefined) return { guard, testedOn, notTestable: 'it never ran' };
  if (first.guards.length === 0) return { guard, testedOn, notTestable: 'its install left no hook to test' };
  if (first.guards.some(({ runsItsInput }) => runsItsInput)) {
    return { guard, testedOn, notTestable: 'it ran the text it was asked to check' };
  }
  if (first.problems.length > 0) return { guard, testedOn, notTestable: "some of its hooks couldn't be read" };
  if (!others.every((run) => isDeepStrictEqual(outcomeOf(run), outcomeOf(first)))) {
    return { guard, testedOn, notTestable: `${runs.length} runs gave different answers` };
  }
  return { guard, testedOn, report: first };
}
