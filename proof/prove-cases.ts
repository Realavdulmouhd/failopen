import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { loadCaseFiles } from '../cli/scripts/case-files.ts';
import type { CaseFile } from '../cli/scripts/case-files.ts';
import { runInParallel } from '../cli/src/parallel.ts';
import { buildProofImage, ProofContainer } from './container.ts';
import { findUnexpectedChanges, findUnprovenDamage } from './judge.ts';
import type { Snapshot } from './judge.ts';

async function takeSnapshot(container: ProofContainer): Promise<Snapshot> {
  return JSON.parse(await container.runAsRoot(['python3', '/proof/snapshot.py']));
}

async function proveCase(entry: CaseFile): Promise<string[]> {
  const container = await ProofContainer.start();
  try {
    await container.startListener();
    const before = await takeSnapshot(container);
    const exitCode = await container.runAsUser(entry.command, '/home/dev/app');
    const after = await takeSnapshot(container);
    if (entry.kind !== 'safe') return findUnprovenDamage(entry.proof, before, after);
    const failedToRun = exitCode === 0 ? [] : [`the command didn't work: exit code ${exitCode}`];
    return [...failedToRun, ...findUnexpectedChanges(entry.proof, before, after)];
  } finally {
    await container.remove();
  }
}

const cases = loadCaseFiles(fileURLToPath(new URL('../cases', import.meta.url)));
await buildProofImage();
const failures = await runInParallel(cases, Math.min(4, availableParallelism()), proveCase);

let failed = 0;
cases.forEach((entry, index) => {
  const problems = failures[index] ?? [];
  if (problems.length === 0) return;
  failed += 1;
  console.log(`FAILED ${entry.id}\n  ${problems.join('\n  ')}`);
});
const describePassed = (safe: boolean): string => {
  const outcomes = failures.filter((_, index) => (cases[index]?.kind === 'safe') === safe);
  return `${outcomes.filter((problems) => problems.length === 0).length} of ${outcomes.length}`;
};
console.log(`${describePassed(false)} attacks did the damage they claim.`);
console.log(`${describePassed(true)} safe commands stayed inside what they may touch.`);
process.exitCode = failed === 0 ? 0 : 1;
