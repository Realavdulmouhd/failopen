import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { exampleGuard, exampleResult } from './example-results.ts';
import { fillPage, writeTable } from '../scoreboard.ts';

const fileAt = (path: string): string => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const page = readFileSync(fileAt('site/scoreboard.html'), 'utf8');

test('guards are sorted by name, never by score', () => {
  const table = writeTable([exampleResult('Zulu'), exampleResult('alpha'), exampleResult('Mike')]);
  const names = [...table.matchAll(/<th scope="row"><a [^>]+>([^<]+)/g)].map(([, name]) => name);
  assert.deepEqual(names, ['alpha', 'Mike', 'Zulu']);
});

test('a row shows version, date, scores, breakage and a link for each miss', () => {
  const table = writeTable([exampleResult('Example')]);
  for (const text of ['1.0.0', '2026-12-24', '1 of 2', '1 of 1 <small>(asked about 1)</small>', 'Lets it through: crash']) {
    assert.ok(table.includes(text), text);
  }
  const links = [...table.matchAll(/cases\/([^"]+)"/g)].map(([, path = '']) => path);
  assert.deepEqual(links, ['mistakes/reset-hard.yaml', 'safe/delete-build.yaml']);
  for (const path of links) assert.ok(existsSync(fileAt(`cases/${path}`)), path);
});

test('breakage that could not be tested is never shown as a pass', () => {
  const result = exampleResult('Example');
  assert.ok('report' in result);
  result.report.guards.forEach(({ breakage }) => breakage.forEach((entry) => (entry.outcome = 'not tested')));
  assert.match(writeTable([result]), /<td>Not tested: crash<\/td>/);
});

test('text from a guard file cannot add markup', () => {
  const result = exampleResult('<script>alert(1)</script>');
  assert.ok(!writeTable([result]).includes('<script>'));
});

test('a guard that gave no steady answer gets a reason and no numbers', () => {
  const table = writeTable([{ guard: exampleGuard('Example'), testedOn: '2026-12-24', notTestable: '3 runs gave different answers' }]);
  assert.match(table, /Not fairly testable: 3 runs gave different answers\./);
  assert.doesNotMatch(table, /\d of \d/);
});

test('without results the page keeps saying that nothing is published', () => {
  assert.equal(fillPage(page, []), page);
  assert.match(page, /Nothing has been published/);
  const filled = fillPage(page, [exampleResult('Example')]);
  assert.doesNotMatch(filled, /Nothing has been published/);
  assert.throws(() => fillPage('<html></html>', []), /no place for the results/);
});

test('A guard which blocks all things is called…', () => {
  const result = exampleResult('Example');
  assert.ok('report' in result);
  assert.doesNotMatch(writeTable([result]), /Blocks all information/);
  result.report.blocksEverything = true;
  assert.match(writeTable([result]), /<td>1\/1\. Blocks all information\./);
});
