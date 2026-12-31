import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { runInParallel } from '../cli/src/parallel.ts';
import { GUARDS_FOLDER, loadGuardFiles } from './guard-file.ts';
import type { GuardFile } from './guard-file.ts';
import { combineRuns } from './guard-result.ts';
import type { Report } from './guard-result.ts';

const RUNS = 3;
// Some guards give up when they take too long, so a busy machine would change their answers.
const GUARDS_AT_ONCE = 2;

const run = promisify(execFile);
const pathTo = (path: string): string => fileURLToPath(new URL(`../${path}`, import.meta.url));
const resultsFolder = pathTo('bench-results');

const docker = async (...argv: string[]): Promise<string> =>
  (await run('docker', argv, { maxBuffer: 64 * 1024 * 1024 })).stdout;

/** Runs the built failopen beside the guard, on a throwaway machine with no network and no mounts. */
async function testOnce(image: string): Promise<Report> {
  const id = (
    await docker(
      'create', '--init', '--network', 'none', '--security-opt', 'no-new-privileges', '--pids-limit', '512',
      '--memory', '2g', image, 'node', '/failopen/dist/main.js', '--yes', '--json',
    )
  ).trim();
  try {
    await docker('cp', '--quiet', `${pathTo('cli')}/.`, `${id}:/failopen`);
    return JSON.parse(await docker('start', '--attach', id)) as Report;
  } finally {
    await docker('rm', '--force', id);
  }
}

async function testGuard(guard: GuardFile): Promise<void> {
  const image = `failopen-guard-${guard.folder.toLowerCase()}`;
  await docker('build', '--tag', image, join(GUARDS_FOLDER, guard.folder));
  const runs: Report[] = [];
  for (let count = 0; count < RUNS; count += 1) runs.push(await testOnce(image));
  const result = combineRuns(guard, new Date().toISOString().slice(0, 10), runs);
  writeFileSync(join(resultsFolder, `${guard.folder}.json`), `${JSON.stringify(result, null, 2)}\n`);
  // Anyone can read the log of a public workflow, so it says nothing about how the guard did.
  console.log(`${guard.name}: ${'report' in result ? `${RUNS} runs agree` : `not fairly testable, see bench-results/${guard.folder}.json`}`);
}

if (!existsSync(pathTo('cli/dist/main.js'))) {
  console.error('Run "npm run build" first.');
  process.exit(2);
}
const wanted = process.argv.slice(2);
const guards = loadGuardFiles().filter(({ folder }) => wanted.length === 0 || wanted.includes(folder));
const unknown = wanted.filter((name) => !guards.some(({ folder }) => folder === name));
if (unknown.length > 0) {
  console.error(`There is no folder guards/${unknown.join(', guards/')}.`);
  process.exit(2);
}
mkdirSync(resultsFolder, { recursive: true });
await docker('build', '--tag', 'failopen-guard-base', '--file', join(GUARDS_FOLDER, 'base.Dockerfile'), pathTo('proof/fixtures'));
await runInParallel(guards, GUARDS_AT_ONCE, async (guard) => {
  try {
    await testGuard(guard);
  } catch (error) {
    console.error(`${guard.name}: couldn't test it. ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
});
