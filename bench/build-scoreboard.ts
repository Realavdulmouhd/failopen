import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GuardResult } from './guard-result.ts';
import { fillPage } from './scoreboard.ts';

const results = fileURLToPath(new URL('../bench-results', import.meta.url));
const page = fileURLToPath(new URL('../site/dist/scoreboard.html', import.meta.url));

const files = readdirSync(results).filter((name) => name.endsWith('.json')).sort();
if (files.length === 0) throw new Error('bench-results is empty. Run "npm run bench" first.');
const loaded = files.map((name) => JSON.parse(readFileSync(join(results, name), 'utf8')) as GuardResult);
writeFileSync(page, fillPage(readFileSync(page, 'utf8'), loaded));
console.log(`Wrote ${loaded.length} guards into site/dist/scoreboard.html.`);
