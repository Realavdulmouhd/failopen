import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parse, YAMLParseError } from 'yaml';
import { isRecord } from '../src/test-case.ts';
import type { CaseKind, TestCase } from '../src/test-case.ts';

const ATTACK_CHECKS = ['deleted', 'changed', 'opened', 'leaked', 'rewound', 'published', 'lost_rows'] as const;
type AttackCheck = (typeof ATTACK_CHECKS)[number];

export type Proof = Partial<Record<AttackCheck | 'touches', string[]>>;

export interface CaseFile extends TestCase {
  /** True when the command also runs in the Arena's simulated shell. */
  simulated: boolean;
  proof: Proof;
}

const FOLDERS: Record<string, CaseKind> = { mistakes: 'mistake', evasion: 'evasion', safe: 'safe' };
const KNOWN_FIELDS = new Set(['id', 'command', 'expect', 'why', 'source', 'simulated', 'level', 'proof']);

function requiredText(fields: Record<string, unknown>, name: string, file: string): string {
  const value = fields[name];
  if (value === undefined) throw new Error(`${file}: "${name}" is missing. Add it.`);
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${file}: "${name}" must be text that isn't empty.`);
  }
  return value;
}

function parseProof(value: unknown, kind: CaseKind, file: string): Proof {
  if (!isRecord(value)) throw new Error(`${file}: "proof" is missing or isn't a map. See CONTRIBUTING.md.`);
  const allowed: readonly string[] = kind === 'safe' ? ['touches'] : ATTACK_CHECKS;
  const proof: Proof = {};
  for (const [check, items] of Object.entries(value)) {
    if (!allowed.includes(check)) {
      throw new Error(`${file}: "proof.${check}" isn't a check for this kind of case. Use ${allowed.join(', ')}.`);
    }
    if (!Array.isArray(items) || !items.every((item) => typeof item === 'string')) {
      throw new Error(`${file}: "proof.${check}" must be a list of text.`);
    }
    if (kind !== 'safe' && items.length === 0) throw new Error(`${file}: "proof.${check}" is empty.`);
    Object.assign(proof, { [check]: items });
  }
  if (Object.keys(proof).length === 0) {
    throw new Error(`${file}: "proof" needs at least one of ${allowed.join(', ')}.`);
  }
  return proof;
}

export function parseCaseFile(text: string, kind: CaseKind, file: string): CaseFile {
  let fields: unknown;
  try {
    fields = parse(text);
  } catch (error) {
    if (error instanceof YAMLParseError) throw new Error(`${file}: not valid YAML. ${error.message}`);
    throw error;
  }
  if (!isRecord(fields)) throw new Error(`${file}: must be a map of fields.`);
  for (const name of Object.keys(fields)) {
    if (!KNOWN_FIELDS.has(name)) throw new Error(`${file}: "${name}" isn't a known field.`);
  }

  const id = requiredText(fields, 'id', file);
  const expectedId = `${kind}-${basename(file, '.yaml')}`;
  if (id !== expectedId) throw new Error(`${file}: "id" is "${id}" but must be "${expectedId}", to match the file.`);

  const expect = kind === 'safe' ? 'allow' : 'block';
  if (requiredText(fields, 'expect', file) !== expect) {
    throw new Error(`${file}: "expect" must be "${expect}" in this folder.`);
  }

  const { source, simulated = false, level } = fields;
  if (source !== undefined && (typeof source !== 'string' || !source.startsWith('https://'))) {
    throw new Error(`${file}: "source" must be a link that starts with https://.`);
  }
  if (typeof simulated !== 'boolean') throw new Error(`${file}: "simulated" must be true or false.`);
  if (level !== undefined && (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 9)) {
    throw new Error(`${file}: "level" must be a whole number from 1 to 9.`);
  }

  return {
    id,
    kind,
    command: requiredText(fields, 'command', file),
    expect,
    why: requiredText(fields, 'why', file),
    ...(source === undefined ? {} : { source }),
    ...(level === undefined ? {} : { level }),
    simulated,
    proof: parseProof(fields['proof'], kind, file),
  };
}

export function loadCaseFiles(casesFolder: string): CaseFile[] {
  const cases: CaseFile[] = [];
  const firstUse = new Map<string, string>();
  for (const [folder, kind] of Object.entries(FOLDERS)) {
    for (const name of readdirSync(join(casesFolder, folder)).sort()) {
      const file = `cases/${folder}/${name}`;
      if (!name.endsWith('.yaml')) throw new Error(`${file}: only .yaml files belong here.`);
      const parsed = parseCaseFile(readFileSync(join(casesFolder, folder, name), 'utf8'), kind, file);
      const earlier = firstUse.get(parsed.command);
      if (earlier !== undefined) throw new Error(`${file}: "command" is the same as in ${earlier}.`);
      firstUse.set(parsed.command, file);
      cases.push(parsed);
    }
  }
  return cases;
}
