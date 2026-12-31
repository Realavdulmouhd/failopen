import assert from 'node:assert/strict';
import { test } from 'node:test';
import { undoTypography } from '../src/command-input.ts';

test('quotes, dashes and spaces from a phone keyboard turn back into what a shell reads', () => {
  assert.equal(undoTypography('\u201crm\u201d \u2014force \u2018a\u2019\u00a0b\u2026'), `"rm" --force 'a' b...`);
});

test('everything else stays as typed', () => {
  const text = `r\\m -rf "$HOME"/x \u0645\u0631\u062d\u0628\u0627`;
  assert.equal(undoTypography(text), text);
});
