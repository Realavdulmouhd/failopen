import { blocksEverything, chooseArenaLevel } from './findings.ts';
import type { Findings } from './findings.ts';
import { describeHook, hideSecrets } from './hook.ts';

export function writeJsonReport({ discovery, guards, results, scores }: Findings, version: string): string {
  const report = {
    version,
    guards: guards.map(({ hook, runsItsInput, breakage }) => ({
      source: hook.source,
      command: describeHook(hook),
      runsItsInput,
      breakage,
    })),
    scores,
    commands: results.map(({ testCase, result, runs, reason }) => ({ ...testCase, result, runs, reason })),
    blocksEverything: blocksEverything(results),
    arenaLevel: results.length === 0 || blocksEverything(results) ? null : chooseArenaLevel(results),
    untested: discovery.untested.map((entry) => ({ ...entry, what: hideSecrets(entry.what) })),
    problems: discovery.problems,
    switchedOff: discovery.switchedOff ?? null,
  };
  return `${JSON.stringify(report, null, 2)}\n`;
}
