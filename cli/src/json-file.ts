import { existsSync, readFileSync } from 'node:fs';
import { isRecord } from './test-case.ts';

/** Node.js quotes the file (which may contain a secret) if the file contains invalid JSON. */
function describeReadError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (!(error instanceof SyntaxError)) return message;
  return `It isn't valid JSON${/ \(line \d+ column \d+\)/.exec(message)?.[0] ?? ''}`;
}

/** A JSON object is read from the file. If the file does not exist then nothing is returned. A faulty file also contributes an entry to ‘problems’. */
export function readJsonFile(path: string, problems: string[]): Record<string, unknown> | undefined {
  if (!existsSync(path)) return undefined;
  try {
    const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
    // Claude Code treats an empty settings file as having no settings.
    const value: unknown = text.trim() === '' ? {} : JSON.parse(text);
    if (isRecord(value)) return value;
    problems.push(`${path}: must contain a JSON object. Hooks in this file were not tested.`);
  } catch (error) {
    problems.push(`${path}: could not be read. ${describeReadError(error)}. Hooks in this file were not tested.`);
  }
  return undefined;
}
