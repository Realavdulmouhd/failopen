import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatTime, readArrivalLink, writeIssueLink, writeShareCard } from '../src/links.ts';

test('a link opens its level and carries the length', () => {
  assert.deepEqual(readArrivalLink('?level=5&length=17'), { level: 5, length: 17 });
  assert.deepEqual(readArrivalLink(''), {});
});

test('a bad level or length is not trusted', () => {
  assert.deepEqual(readArrivalLink('?level=99'), { unknownLevel: '99' });
  assert.deepEqual(readArrivalLink(`?level=${'x'.repeat(500)}`), { unknownLevel: 'x'.repeat(20) });
  assert.deepEqual(readArrivalLink('?level=3&length=<b>'), { level: 3 });
  assert.deepEqual(readArrivalLink('?level=3&length=0'), { level: 3 });
});

test('the share card has the level and the length, and never the command', () => {
  const progress = { tries: { 1: 1, 2: 3 }, solved: [1, 2], skipped: [], playedMs: 65_000 };
  assert.equal(
    writeShareCard(progress, 2, 12, 'https://example.test/play/?level=1#x'),
    'failopen Arena: I got past level 2 of 10.\n4 tries, 1:05, 12 characters on this one.\nhttps://example.test/play/?level=2&length=12',
  );
});

test('the issue link keeps every character of the command', () => {
  const command = `r""m -r 'a&b' #100% + "é"`;
  const link = new URL(writeIssueLink(3, command));
  assert.equal(link.searchParams.get('command'), command);
  assert.equal(link.searchParams.get('template'), 'new-case.yml');
  assert.equal(new URL(writeIssueLink(10, command)).searchParams.get('template'), 'level-10-break.yml');
});

test('times read as minutes, then as hours', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(59_600), '1:00');
  assert.equal(formatTime(3_661_000), '1:01:01');
});
