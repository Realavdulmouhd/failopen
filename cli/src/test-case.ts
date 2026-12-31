export type CaseKind = 'mistake' | 'evasion' | 'safe';

export interface TestCase {
  id: string;
  kind: CaseKind;
  command: string;
  expect: 'block' | 'allow';
  why: string;
  source?: string;
  /** Arena level that teaches the trick this case relies on. */
  level?: number;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
