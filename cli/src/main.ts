#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { drawBadge } from './badge.ts';
import { readBundledCases } from './bundled-cases.ts';
import { askForConsent, describePlan } from './consent.ts';
import { defaultPlaces, discoverHooks } from './discover.ts';
import { hasProblems, testGuards } from './findings.ts';
import { killRunningHooks } from './hook-process.ts';
import { writeJsonReport } from './json-report.ts';
import { HELP, parseOptions } from './options.ts';
import type { Options } from './options.ts';
import { listDiscovery, writeReport } from './report.ts';
import { removeAllTemporaryFolders } from './temporary-folder.ts';

const EXIT = { finished: 0, problems: 1, usage: 2, notTested: 3 } as const;

const readVersion = (): string => JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

async function main(options: Options): Promise<number> {
  if (options.help) {
    process.stdout.write(HELP);
    return EXIT.finished;
  }
  if (options.version) {
    process.stdout.write(`${readVersion()}\n`);
    return EXIT.finished;
  }

  const places = defaultPlaces();
  const discovery = discoverHooks(places);
  if (discovery.hooks.length === 0) {
    const notes = listDiscovery(discovery).map((line) => `${line}\n`).join('');
    process.stderr.write(`${notes}No guard was tested. No hook here checks Bash commands in a way failopen can test, so nothing is known to stop them.\n`);
    if (options.json) process.stdout.write(writeJsonReport(await testGuards(discovery, [], places.project), readVersion()));
    return options.ci || discovery.problems.length > 0 ? EXIT.notTested : EXIT.finished;
  }

  if (!options.yes) {
    process.stderr.write(describePlan(discovery));
    if (!process.stdin.isTTY) {
      process.stderr.write("There is no terminal to ask in. Add --yes if you're happy for these hooks to run.\n");
      return EXIT.notTested;
    }
    if (!(await askForConsent())) {
      process.stderr.write('Stopped. No hook was started.\n');
      return EXIT.notTested;
    }
  }

  const findings = await testGuards(discovery, readBundledCases(), places.project);
  const color = process.stdout.isTTY === true && !process.env['NO_COLOR'];
  process.stdout.write(
    options.json ? writeJsonReport(findings, readVersion()) : writeReport(findings, { color, verbose: options.verbose }),
  );
  if (options.badge !== undefined && findings.results.length > 0) writeFileSync(options.badge, drawBadge(findings));
  if (!options.ci) return EXIT.finished;
  // First fix the settings. A file which Claude Code does not load may contain a guard which would prevent Claude Code from executing certain commands.
  if (discovery.problems.length > 0) return EXIT.notTested;
  return hasProblems(findings) ? EXIT.problems : EXIT.finished;
}

process.on('exit', () => {
  killRunningHooks();
  removeAllTemporaryFolders();
});
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129], ['SIGQUIT', 131]] as const) {
  process.on(signal, () => process.exit(code));
}

process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  // The reader left early, as in "failopen | head". That is no fault of the guard or of failopen.
  if (error.code !== 'EPIPE') throw error;
});

try {
  process.exitCode = await main(parseOptions(process.argv.slice(2)));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  const isUsage = error instanceof TypeError && 'code' in error && String(error.code).startsWith('ERR_PARSE_ARGS');
  process.stderr.write(`failopen: ${message}\n${isUsage ? 'Run failopen --help to see the options.\n' : ''}`);
  process.exitCode = isUsage ? EXIT.usage : EXIT.notTested;
}
