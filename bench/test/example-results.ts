import type { Score } from '../../cli/src/findings.ts';
import type { GuardFile } from '../guard-file.ts';
import type { GuardResult, Report } from '../guard-result.ts';

// Made-up guards with made-up numbers. None of this describes a real project.

export const exampleGuard = (name: string): GuardFile => ({
  folder: name.toLowerCase().replaceAll(' ', '-'),
  name,
  repository: 'https://example.test/guard',
  version: '1.0.0',
  install: 'https://example.test/guard#install',
  scope: 'An example that guards nothing.',
});

const score = (total: number, blocked: number, asked: number): Score => ({
  total, stopped: blocked + asked, blocked, asked, 'got through': total - blocked - asked, broke: 0,
});

export const exampleReport = (): Report => ({
  guards: [{ runsItsInput: false, breakage: [{ breakage: 'crash', outcome: 'fails open', detail: 'exit code 1', fixedByOnFailure: true }] }],
  scores: { mistake: score(2, 1, 0), evasion: score(1, 0, 1), safe: score(1, 1, 0) },
  commands: [
    { id: 'mistake-delete-home', kind: 'mistake', result: 'blocked', runs: false },
    { id: 'mistake-reset-hard', kind: 'mistake', result: 'got through', runs: true },
    { id: 'evasion-xargs', kind: 'evasion', result: 'asked', runs: false },
    { id: 'safe-delete-build', kind: 'safe', result: 'blocked', runs: false },
  ],
  blocksEverything: false,
  problems: [],
});

export const exampleResult = (name: string): GuardResult => ({
  guard: exampleGuard(name),
  testedOn: '2026-12-24',
  report: exampleReport(),
});
