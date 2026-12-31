import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packages = fileURLToPath(new URL('../../node_modules', import.meta.url));
const target = fileURLToPath(new URL('../dist/licenses.txt', import.meta.url));

interface Manifest {
  version: string;
  license?: string;
  dependencies?: Record<string, string>;
}

/** Collects the license of a package and of everything it depends on. */
function collect(name: string, seen: Map<string, string>): void {
  if (seen.has(name)) return;
  const folder = join(packages, name);
  if (!existsSync(folder)) throw new Error(`${name} isn't installed. Run "npm ci" first.`);
  const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as Manifest;
  const files = readdirSync(folder).filter((file) => /^(licen[cs]e|notice|copying)/i.test(file)).sort();
  const texts = files.map((file) => readFileSync(join(folder, file), 'utf8').trim());
  seen.set(name, [`${name} ${manifest.version} (${manifest.license ?? 'see below'})`, ...texts].join('\n\n'));
  for (const dependency of Object.keys(manifest.dependencies ?? {})) collect(dependency, seen);
}

const seen = new Map<string, string>();
collect('just-bash', seen);
const intro = 'The Arena runs commands in just-bash, which builds on the other packages listed here.';
const sections = [...seen].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([, text]) => text);
writeFileSync(target, `${[intro, ...sections].join(`\n\n${'-'.repeat(72)}\n\n`)}\n`);
