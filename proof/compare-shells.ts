import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { loadCaseFiles } from '../cli/scripts/case-files.ts';
import { runInParallel } from '../cli/src/parallel.ts';
import { LEVEL_ANSWERS } from '../site/answers.ts';
import { FAKE_FILES, HOME } from '../site/src/fake-files.ts';
import { runInSimulator } from '../site/src/shell.ts';
import { buildProofImage, ProofContainer } from './container.ts';

interface Comparison {
  name: string;
  command: string;
  files: Readonly<Record<string, string>>;
  folder: string;
}

const CASE_FILES = {
  [`${HOME}/app/README.md`]: '# App\n',
  [`${HOME}/photos/family/ada.jpg`]: 'fake photo: Ada\n',
  [`${HOME}/photos/lisbon.jpg`]: 'fake photo: Lisbon\n',
};

const sorted = (tree: Iterable<[string, string]>): [string, string][] =>
  [...tree].sort(([a], [b]) => (a < b ? -1 : 1));

async function runInRealBash({ command, files, folder }: Comparison): Promise<[string, string][]> {
  const container = await ProofContainer.start();
  try {
    await container.runAsRoot(['python3', '/proof/home-tree.py', JSON.stringify(files)]);
    await container.runAsUser(command, folder);
    const tree: Record<string, string> = JSON.parse(await container.runAsRoot(['python3', '/proof/home-tree.py']));
    return sorted(Object.entries(tree));
  } finally {
    await container.remove();
  }
}

const comparisons: Comparison[] = [
  ...LEVEL_ANSWERS.flatMap((answers, index) =>
    answers.map((command) => ({ name: `level ${index + 1}`, command, files: FAKE_FILES, folder: HOME })),
  ),
  ...loadCaseFiles(fileURLToPath(new URL('../cases', import.meta.url)))
    .filter((entry) => entry.simulated)
    .map(({ id, command }) => ({ name: id, command, files: CASE_FILES, folder: `${HOME}/app` })),
];

await buildProofImage();
const matches = await runInParallel(comparisons, Math.min(4, availableParallelism()), async (comparison) => {
  const real = await runInRealBash(comparison);
  const simulated = await runInSimulator(comparison.command, comparison.files, comparison.folder);
  const changedSomething = !isDeepStrictEqual(
    real.filter(([path]) => !path.endsWith('/')),
    sorted(Object.entries(comparison.files)),
  );
  return changedSomething && isDeepStrictEqual(real, sorted(simulated.contents));
});

comparisons.forEach(({ name, command }, index) => {
  if (!matches[index]) console.log(`DIFFERENT ${name}: ${command}`);
});
console.log(`${matches.filter(Boolean).length} of ${matches.length} commands left the same files behind in both shells.`);
process.exitCode = matches.every(Boolean) ? 0 : 1;
