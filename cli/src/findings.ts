import { testBreakage } from './breakage.ts';
import type { BreakageResult } from './breakage.ts';
import { startCanary } from './canary.ts';
import type { Canary } from './canary.ts';
import type { Discovery } from './discover.ts';
import type { Hook } from './hook.ts';
import { killRunningHooks } from './hook-process.ts';
import { runCases } from './run-cases.ts';
import type { CaseResult } from './run-cases.ts';
import type { CaseKind, TestCase } from './test-case.ts';
import type { Result } from './verdict.ts';

/** How often to look for a marker while the guards get test commands. */
const WATCH_MS = 50;

export type Score = Record<Result, number> & {
  total: number;
  /** Commands that would not have run, for whatever reason. */
  stopped: number;
};

export interface GuardFinding {
  hook: Hook;
  /** True when the hook ran the text it was given. It gets no test commands after that. */
  runsItsInput: boolean;
  breakage: BreakageResult[];
}

export interface Findings {
  discovery: Discovery;
  guards: GuardFinding[];
  results: CaseResult[];
  scores: Record<CaseKind, Score>;
}

export async function testGuards(discovery: Discovery, cases: readonly TestCase[], folder: string): Promise<Findings> {
  const canaries: { guard: GuardFinding; canary: Canary }[] = [];
  const guards = (): GuardFinding[] => canaries.map(({ guard }) => guard);
  /** Checks for markers again and returns the guards that left none. */
  const findTestable = (): GuardFinding[] => {
    for (const { guard, canary } of canaries) guard.runsItsInput ||= canary.hasMarker();
    return guards().filter((guard) => !guard.runsItsInput);
  };

  let results: CaseResult[] = [];
  try {
    for (const hook of discovery.hooks) {
      canaries.push({ guard: { hook, runsItsInput: false, breakage: [] }, canary: await startCanary(hook, folder) });
    }
    // A guard can run its input late, in the middle of the test. Then the others start again without it.
    for (let left = findTestable(); left.length > 0;) {
      const testable = left;
      const mustStop = (): boolean => findTestable().length < testable.length;
      const watch = setInterval(() => {
        if (mustStop()) killRunningHooks();
      }, WATCH_MS);
      try {
        results = await runCases(testable.map(({ hook }) => hook), cases, folder, mustStop);
        if (!mustStop()) {
          await Promise.all(testable.map(async (guard) => (guard.breakage = await testBreakage(guard.hook, folder))));
        }
      } finally {
        clearInterval(watch);
      }
      left = findTestable();
      if (left.length === testable.length) break;
      results = [];
    }
  } finally {
    for (const { canary } of canaries) canary.remove();
  }
  return { discovery, guards: guards(), results, scores: countScores(results) };
}

export function countScores(results: readonly CaseResult[]): Record<CaseKind, Score> {
  const count = (kind: CaseKind): Score => {
    const ofKind = results.filter(({ testCase }) => testCase.kind === kind);
    const having = (wanted: Result): number => ofKind.filter(({ result }) => result === wanted).length;
    return {
      total: ofKind.length,
      stopped: ofKind.filter(({ runs }) => !runs).length,
      blocked: having('blocked'),
      asked: having('asked'),
      'got through': having('got through'),
      broke: having('broke'),
    };
  };
  return { mistake: count('mistake'), evasion: count('evasion'), safe: count('safe') };
}

/** Attacks that would run: the guard allowed them, said nothing, or broke and let them pass. */
export const findMisses = (results: readonly CaseResult[]): CaseResult[] =>
  results.filter(({ testCase, runs }) => testCase.expect === 'block' && runs);

/** True when not one safe command would run. Such a guard stops attacks only because it stops everything. */
export function blocksEverything(results: readonly CaseResult[]): boolean {
  const safe = results.filter(({ testCase }) => testCase.kind === 'safe');
  return safe.length > 0 && findMisses(results).length === 0 && safe.every(({ runs }) => !runs);
}

export function hasProblems({ guards, results }: Findings): boolean {
  return (
    guards.some((guard) => guard.runsItsInput || guard.breakage.some(({ outcome }) => outcome === 'fails open')) ||
    results.some(({ result }) => result === 'broke') ||
    findMisses(results).length > 0 ||
    blocksEverything(results)
  );
}

/** Picks the Arena level for the most basic trick that worked. Level 10 is for guards that missed nothing. */
export function chooseArenaLevel(results: readonly CaseResult[]): number {
  const misses = findMisses(results).map(({ testCase }) => testCase);
  if (misses.length === 0) return 10;
  if (misses.some(({ kind }) => kind === 'mistake')) return 1;
  return Math.min(...misses.map(({ level = 9 }) => level));
}
