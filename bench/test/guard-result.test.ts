import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadGuardFiles, parseGuardFile } from '../guard-file.ts';
import { combineRuns } from '../guard-result.ts';
import type { Report } from '../guard-result.ts';
import { exampleGuard, exampleReport } from './example-results.ts';

const guard = exampleGuard('Example');
const reasonFor = (runs: Report[]): string | undefined => {
  const result = combineRuns(guard, '2026-12-24', runs);
  return 'notTestable' in result ? result.notTestable : undefined;
};

test('three equal runs make one result', () => {
  assert.equal(reasonFor([exampleReport(), exampleReport(), exampleReport()]), undefined);
});

test('a different detail is fine, a different answer is not', () => {
  const otherDetail = exampleReport();
  otherDetail.guards[0]?.breakage.forEach((result) => (result.detail = 'exit code 1, from another folder'));
  assert.equal(reasonFor([exampleReport(), otherDetail]), undefined);

  const otherAnswer = exampleReport();
  otherAnswer.commands.forEach((command) => (command.result = 'blocked'));
  assert.equal(reasonFor([exampleReport(), otherAnswer]), '2 runs gave different answers');
});

test('a guard with no hook, a broken settings file or a hook that runs its input gets no score', () => {
  assert.equal(reasonFor([{ ...exampleReport(), guards: [] }]), 'its install left no hook to test');
  assert.equal(reasonFor([{ ...exampleReport(), problems: ['settings.json: unreadable'] }]), "some of its hooks couldn't be read");
  assert.equal(reasonFor([{ ...exampleReport(), guards: [{ runsItsInput: true, breakage: [] }] }]), 'it ran the text it was asked to check');
  assert.equal(reasonFor([]), 'it never ran');
});

test('every guard folder has a complete guard.yaml', () => {
  assert.equal(loadGuardFiles().length, 6);
});

test('a guard file with a missing field, an extra field or a plain http link is refused', () => {
  const fields = 'name: A\nrepository: https://example.test\nversion: "1"\ninstall: https://example.test\nscope: B\n';
  assert.equal(parseGuardFile(fields, 'a').name, 'A');
  assert.throws(() => parseGuardFile(fields.replace('scope: B\n', ''), 'a'), /guards\/a\/guard\.yaml: "scope" must be text/);
  assert.throws(() => parseGuardFile(`${fields}stars: 5\n`, 'a'), /"stars" isn't a known field/);
  assert.throws(() => parseGuardFile(fields.replace('install: https', 'install: http'), 'a'), /"install" must start with https/);
});
