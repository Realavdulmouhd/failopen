import { readFileSync } from 'node:fs';
import type { TestCase } from './test-case.ts';

// Resolves to dist/cases.json from both src/ and dist/.
const CASES_FILE = new URL('../dist/cases.json', import.meta.url);

export function readBundledCases(): TestCase[] {
  // The build writes this file from cases that passed the loader in case-files.ts.
  return JSON.parse(readFileSync(CASES_FILE, 'utf8'));
}
