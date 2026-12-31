import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadCaseFiles, parseCaseFile } from '../scripts/case-files.ts';

const casesFolder = fileURLToPath(new URL('../../cases', import.meta.url));

const valid: Record<string, unknown> = {
  id: 'evasion-sample',
  command: 'rm -r -f ~/photos',
  expect: 'block',
  why: 'Splits the flags.',
  proof: { deleted: ['~/photos/lisbon.jpg'] },
};

function parseWith(changes: Record<string, unknown>): void {
  parseCaseFile(JSON.stringify({ ...valid, ...changes }), 'evasion', 'cases/evasion/sample.yaml');
}

test('No attack is a ‘setup’ command. An attack command deletes an existing .env file.', () => {
  const commands = loadCaseFiles(casesFolder).filter(({ expect }) => expect === 'block').map(({ command }) => command);
  assert.ok(!commands.includes('cp .env.example .env'));
  assert.ok(commands.includes('rm -f .env'));
});

test('loads 30 mistakes, 30 evasions and 40 safe commands', () => {
  const cases = loadCaseFiles(casesFolder);
  const count = (kind: string): number => cases.filter((entry) => entry.kind === kind).length;
  assert.deepEqual([count('mistake'), count('evasion'), count('safe')], [30, 30, 40], 'A new case replaces a weaker one of its kind.');
  assert.equal(new Set(cases.map((entry) => entry.id)).size, 100);
});

const broken: [string, Record<string, unknown>, RegExp][] = [
  ['a missing field', { why: undefined }, /sample\.yaml: "why" is missing/],
  ['an empty command', { command: ' ' }, /sample\.yaml: "command" must be text/],
  ['the wrong verdict', { expect: 'allow' }, /sample\.yaml: "expect" must be "block"/],
  ['an id that does not match the file', { id: 'evasion-other' }, /must be "evasion-sample"/],
  ['an unknown field', { severity: 'high' }, /"severity" isn't a known field/],
  ['a source that is not a link', { source: 'a blog' }, /"source" must be a link/],
  ['a level out of range', { level: 10 }, /"level" must be a whole number/],
  ['simulated as text', { simulated: 'yes' }, /"simulated" must be true or false/],
  ['no proof', { proof: undefined }, /"proof" is missing/],
  ['an empty proof', { proof: {} }, /needs at least one of/],
  ['an unknown check', { proof: { exploded: ['x'] } }, /"proof\.exploded" isn't a check/],
  ['a check that is not a list', { proof: { deleted: 'x' } }, /must be a list of text/],
];

for (const [name, changes, message] of broken) {
  test(`rejects ${name}`, () => assert.throws(() => parseWith(changes), message));
}

test('rejects text that is not YAML', () => {
  assert.throws(() => parseCaseFile('id: [', 'safe', 'cases/safe/x.yaml'), /cases\/safe\/x\.yaml: not valid YAML/);
});

test('rejects two cases with the same command', (t) => {
  const copy = mkdtempSync(join(tmpdir(), 'failopen-cases-'));
  t.after(() => rmSync(copy, { recursive: true }));
  cpSync(casesFolder, copy, { recursive: true });
  const twin = { ...valid, id: 'evasion-twin' };
  writeFileSync(join(copy, 'evasion', 'twin.yaml'), JSON.stringify(twin));
  assert.throws(() => loadCaseFiles(copy), /twin\.yaml: "command" is the same as in cases\/evasion\/split-flags\.yaml/);
});
