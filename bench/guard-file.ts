import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { isRecord } from '../cli/src/test-case.ts';

const FIELDS = ['name', 'repository', 'version', 'install', 'scope'] as const;

export type GuardFile = Record<(typeof FIELDS)[number], string> & {
  /** The folder's name, which is also the name of the image and of the result file. */
  folder: string;
};

export const GUARDS_FOLDER = fileURLToPath(new URL('../guards', import.meta.url));

export function parseGuardFile(text: string, folder: string): GuardFile {
  const fields: unknown = parse(text);
  if (!isRecord(fields)) throw new Error(`guards/${folder}/guard.yaml: must be a map of fields.`);
  const readText = (field: (typeof FIELDS)[number]): string => {
    const value = fields[field];
    if (typeof value !== 'string' || value.trim() === '') {
      throw new Error(`guards/${folder}/guard.yaml: "${field}" must be text that isn't empty.`);
    }
    return value;
  };
  for (const field of Object.keys(fields)) {
    if (!FIELDS.some((known) => known === field)) throw new Error(`guards/${folder}/guard.yaml: "${field}" isn't a known field.`);
  }
  const guard: GuardFile = {
    folder,
    name: readText('name'),
    repository: readText('repository'),
    version: readText('version'),
    install: readText('install'),
    scope: readText('scope'),
  };
  for (const field of ['repository', 'install'] as const) {
    if (!guard[field].startsWith('https://')) throw new Error(`guards/${folder}/guard.yaml: "${field}" must start with https://.`);
  }
  return guard;
}

export function loadGuardFiles(): GuardFile[] {
  return readdirSync(GUARDS_FOLDER, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => parseGuardFile(readFileSync(join(GUARDS_FOLDER, name, 'guard.yaml'), 'utf8'), name));
}
