import { chmodSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { TestCase } from '../src/test-case.ts';
import { loadCaseFiles } from './case-files.ts';

const casesFolder = fileURLToPath(new URL('../../cases', import.meta.url));
const bundled: TestCase[] = loadCaseFiles(casesFolder).map(({ simulated: _simulated, proof: _proof, ...rest }) => rest);
writeFileSync(new URL('../dist/cases.json', import.meta.url), JSON.stringify(bundled));

chmodSync(new URL('../dist/main.js', import.meta.url), 0o755);
