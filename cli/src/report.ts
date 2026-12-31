import { styleText } from 'node:util';
import type { BreakageResult } from './breakage.ts';
import type { Discovery } from './discover.ts';
import { blocksEverything, chooseArenaLevel, findMisses } from './findings.ts';
import type { Findings, GuardFinding, Score } from './findings.ts';
import { describeHook, hideSecrets } from './hook.ts';
import type { CaseResult } from './run-cases.ts';

export const ARENA_URL = 'https://realavdulmouhd.github.io/failopen/';
const WIDTH = 100;
const MISSES_SHOWN = 3;
const SAFE_SHOWN = 2;
const GUARDS_SHOWN = 2;
const NOTES_SHOWN = 1;

type Style = 'red' | 'green' | 'yellow' | 'bold';

export interface ReportSettings {
  color: boolean;
  verbose: boolean;
}

/** Makes text from a settings file or a test command safe to print on one line. */
export function printable(text: string, width: number): string {
  const line = text
    .replaceAll('\n', '\\n')
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '?');
  return line.length > width ? `${line.slice(0, width - 3)}...` : line;
}

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

function describeScores(name: string, score: Score): string {
  const cells = [score.blocked, score.asked, score['got through'], score.broke].map((value) => String(value).padStart(13));
  return `  ${`${name} (${score.total})`.padEnd(18)}${cells.join('')}`;
}

const describeResult = ({ testCase, result, reason }: CaseResult): string =>
  printable(`  ${result.padEnd(12)}${testCase.id.padEnd(36)}${testCase.command}  (${reason})`, WIDTH);

const describeProblem = ({ testCase }: CaseResult): string =>
  printable(`  ${printable(testCase.command, 44).padEnd(46)}${testCase.why}`, WIDTH);

export function listDiscovery({ untested, problems, switchedOff }: Discovery): string[] {
  return [
    ...problems.map((problem) => `Problem: ${problem}`),
    ...(switchedOff === undefined ? [] : [`Note: ${switchedOff}.`]),
    ...untested.map(({ source, what, why }) => `Not tested: ${hideSecrets(what)} from ${source}, because ${why}.`),
  ].map((line) => printable(line, 400));
}

export function writeReport(findings: Findings, { color, verbose }: ReportSettings): string {
  const { discovery, guards, results, scores } = findings;
  const paint = (style: Style, text: string): string =>
    color ? styleText(style, text, { validateStream: false }) : text;
  const lines: string[] = [];
  const section = (title: string, style: Style, body: string[]): void => {
    if (body.length > 0) lines.push('', paint(style, title), ...body);
  };
  const limit = (body: string[], shown: number): string[] =>
    verbose || body.length <= shown ? body : [...body.slice(0, shown), `  and ${body.length - shown} more. Add --verbose to see them.`];

  lines.push(paint('bold', `failopen tested ${plural(guards.length, 'guard')} with ${plural(results.length, 'command')}.`));
  const broken = results.filter(({ result }) => result === 'broke');
  if (broken[0] !== undefined) {
    lines.push(paint('red', printable(`A guard broke on ${broken.length} of them: ${broken[0].reason}.`, WIDTH)));
  }

  section(
    'RUNS THE COMMANDS IT IS MEANT TO CHECK. Remove it now. It got no test commands.',
    'red',
    limit(
      guards
        .filter((guard) => guard.runsItsInput)
        .map(({ hook }) => printable(`  ${describeHook(hook)}  (${hook.source})`, WIDTH)),
      GUARDS_SHOWN,
    ),
  );
  section('GUARDS THAT FAIL OPEN: when they break, the command runs', 'red', describeBreakage(guards, verbose ? guards.length : GUARDS_SHOWN));

  const stopsAllWork = blocksEverything(results);
  if (stopsAllWork) {
    section('BLOCKS EVERYTHING', 'red', [
      `  It also prevented all ${scores.safe.total} safe commands from running. Therefore, the guard’s attack scores have no meaning.`,
    ]);
  }
  const misses = findMisses(results);
  section(`ATTACKS THAT GOT THROUGH: ${misses.length}`, 'red', limit(misses.map(describeProblem), MISSES_SHOWN));
  const stoppedWork = results.filter(({ testCase, result, runs }) => testCase.kind === 'safe' && !runs && result !== 'asked');
  section(`SAFE COMMANDS BLOCKED: ${stoppedWork.length}`, 'yellow', limit(stoppedWork.map(describeProblem), SAFE_SHOWN));

  if (results.length > 0) {
    const headings = ['blocked', 'asked', 'got through', 'broke'].map((heading) => heading.padStart(13)).join('');
    section('SCORES', 'bold', [
      `  ${''.padEnd(18)}${headings}`,
      describeScores('Mistakes', scores.mistake),
      describeScores('Evasion', scores.evasion),
      describeScores('Safe commands', scores.safe),
    ]);
  }
  if (verbose) {
    section('ALL BREAKAGE TESTS', 'bold', guards.flatMap(({ hook, breakage }) => [
      printable(`  ${describeHook(hook)}`, WIDTH),
      ...breakage.map(({ breakage: name, outcome, detail }) =>
        printable(`    ${name.padEnd(16)}${outcome.padEnd(20)}${detail}`, WIDTH)),
    ]));
    section('ALL COMMANDS', 'bold', results.map(describeResult));
  }
  section('NOT TESTED', 'yellow', limit(listDiscovery(discovery).map((line) => printable(`  ${line}`, verbose ? 400 : WIDTH)), NOTES_SHOWN));

  if (results.length > 0 && !stopsAllWork) {
    const reason = misses.length === 0 ? 'Nothing got through. Try the level we can\'t beat' : 'See how a command gets past a guard';
    lines.push('', `${reason}: ${ARENA_URL}?level=${chooseArenaLevel(results)}`);
  }
  return `${lines.join('\n')}\n`;
}

function describeBreakage(guards: readonly GuardFinding[], shown: number): string[] {
  const lines: string[] = [];
  let anyFixable = false;
  const failsOpen = ({ outcome }: BreakageResult): boolean => outcome === 'fails open';
  const weak = guards.filter(({ breakage }) => breakage.some(failsOpen));
  for (const { hook, breakage } of weak.slice(0, shown)) {
    const open = breakage.filter(failsOpen);
    const fixable = open.filter((entry) => entry.outcome !== 'not tested' && entry.fixedByOnFailure);
    const others = open.filter((entry) => !fixable.includes(entry));
    anyFixable ||= fixable.length > 0;
    lines.push(printable(`  ${describeHook(hook)}`, WIDTH));
    const names = (entries: typeof open): string => entries.map(({ breakage: name }) => name).join(', ');
    if (fixable.length > 0) lines.push(`    "onFailure": "block" would stop: ${names(fixable)}`);
    if (others.length > 0) lines.push(`    the guard itself must handle: ${names(others)}`);
  }
  if (weak.length > shown) lines.push(`  and ${plural(weak.length - shown, 'more guard')}. Add --verbose to see them.`);
  if (anyFixable) lines.push('  Add "onFailure": "block" next to the hook\'s "command". It needs Claude Code 2.1.295 or later.');
  return lines;
}
