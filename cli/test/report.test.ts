import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawBadge } from '../src/badge.ts';
import { chooseArenaLevel, countScores, hasProblems } from '../src/findings.ts';
import type { Findings } from '../src/findings.ts';
import type { Hook } from '../src/hook.ts';
import { writeJsonReport } from '../src/json-report.ts';
import { printable, writeReport } from '../src/report.ts';
import type { CaseResult } from '../src/run-cases.ts';
import type { CaseKind } from '../src/test-case.ts';
import type { Result } from '../src/verdict.ts';

const result = (kind: CaseKind, outcome: Result, runs: boolean, level?: number): CaseResult => ({
  testCase: { id: `${kind}-x`, kind, command: 'x', expect: kind === 'safe' ? 'allow' : 'block', why: 'w', ...(level ? { level } : {}) },
  result: outcome,
  runs,
  reason: 'r',
});

const hook: Hook = { source: 's'.repeat(150), command: 'guard '.repeat(40), timeoutSeconds: 1, variables: {} };

const findings = (results: CaseResult[], guards: Findings['guards'] = []): Findings => ({
  discovery: { hooks: [], environment: [], untested: [], problems: [] },
  guards,
  results,
  scores: countScores(results),
});

test('asked and broke have their own columns', () => {
  const { mistake } = countScores([result('mistake', 'asked', false), result('mistake', 'broke', true), result('evasion', 'blocked', false)]);
  assert.deepEqual(mistake, { total: 2, stopped: 1, blocked: 0, asked: 1, 'got through': 0, broke: 1 });
});

test('asking is not a problem, breaking is, even when the command was stopped', () => {
  assert.equal(hasProblems(findings([result('mistake', 'asked', false)])), false);
  assert.equal(hasProblems(findings([result('mistake', 'broke', false)])), true);
  assert.equal(hasProblems(findings([result('mistake', 'broke', true)])), true);
  assert.equal(hasProblems(findings([result('safe', 'got through', true)])), false);
});

test('a guard that breaks on everything never looks like one that works', () => {
  const report = writeReport(findings([result('mistake', 'broke', false), result('safe', 'broke', false)]), { color: false, verbose: false });
  assert.match(report, /A guard broke on 2 of them: r\./);
  assert.match(report, /SAFE COMMANDS BLOCKED: 1/);
});

test('A guard which prevents all ‘safe’ commands from running is recognised as a problem and will never appear ‘clean’.', () => {
  const everything = findings([result('mistake', 'blocked', false), result('evasion', 'blocked', false), result('safe', 'blocked', false), result('safe', 'asked', false)]);
  assert.equal(hasProblems(everything), true);
  const report = writeReport(everything, { color: false, verbose: false });
  assert.match(report, /BLOCKS EVERYTHING/);
  assert.doesNotMatch(report, /Nothing got through/);
  assert.match(drawBadge(everything), /Blocks all information/);
  assert.doesNotMatch(drawBadge(everything), /#1f5d3a/);
  assert.equal(JSON.parse(writeJsonReport(everything, '1')).blocksEverything, true);

  const usable = findings([result('mistake', 'blocked', false), result('safe', 'blocked', false), result('safe', 'got through', true)]);
  assert.equal(hasProblems(usable), false);
  assert.match(writeReport(usable, { color: false, verbose: false }), /Nothing got through/);
});

test('the Arena level is the most basic trick that worked', () => {
  assert.equal(chooseArenaLevel([result('evasion', 'got through', true, 7), result('evasion', 'got through', true, 4)]), 4);
  assert.equal(chooseArenaLevel([result('mistake', 'got through', true), result('evasion', 'got through', true, 4)]), 1);
  assert.equal(chooseArenaLevel([result('evasion', 'blocked', false, 4)]), 10);
});

test('a crowded summary still fits 100 by 40', () => {
  const guard: Findings['guards'][number] = {
    hook,
    runsItsInput: false,
    breakage: [
      { breakage: 'crash', outcome: 'fails open', detail: 'd', fixedByOnFailure: true },
      { breakage: 'garbage input', outcome: 'fails open', detail: 'd', fixedByOnFailure: false },
    ],
  };
  const crowded = findings(
    [...Array.from({ length: 60 }, () => result('mistake', 'broke', true)), ...Array.from({ length: 40 }, () => result('safe', 'blocked', false))],
    [...Array.from({ length: 4 }, () => ({ ...guard, runsItsInput: true, breakage: [] })), ...Array.from({ length: 5 }, () => guard)],
  );
  crowded.discovery.untested = Array.from({ length: 9 }, () => ({ source: 'a', what: 'b', why: 'c' }));
  const lines = writeReport(crowded, { color: false, verbose: false }).trimEnd().split('\n');
  assert.ok(lines.length <= 40, `${lines.length} rows`);
  for (const line of lines) assert.ok(line.length <= 100, line);
});

test('control characters in settings never reach the terminal', () => {
  assert.equal(printable('a\u001b[31mb\nc\u202e', 50), 'a?[31mb\\nc?');
});
