import { createInterface } from 'node:readline/promises';
import type { Discovery, EnvironmentSetting } from './discover.ts';
import { describeHook, SECRET_NAME } from './hook.ts';
import { printable } from './report.ts';

/** Variables that make a program load or start something else. The values of others may be secrets. */
const CHANGES_WHAT_RUNS = /^(?:PATH|NODE_OPTIONS|NODE_PATH|BASH_ENV|ENV|IFS|SHELLOPTS|(?:LD|DYLD|PYTHON|PERL5|RUBY|GIT)_?\w*)$/i;

const describeVariable = ({ name, value }: EnvironmentSetting): string =>
  CHANGES_WHAT_RUNS.test(name) && !SECRET_NAME.test(name) ? `${name}=${value}` : `${name} (value not shown)`;

export function describePlan({ hooks, environment }: Discovery): string {
  const show = (text: string, source: string): string => `  ${printable(text, Infinity)}\n    from ${printable(source, Infinity)}`;
  const commands = hooks.map((hook) => show(describeHook(hook), hook.source)).join('\n');
  const variables = environment.map((setting) => show(describeVariable(setting), setting.source)).join('\n');
  const hidden = commands.includes('[hidden]')
    ? '\n[hidden] stands for text that looks like a secret. Read the file if you want to see it.\n'
    : '';
  return `failopen will start these hooks from your settings:

${commands}
${variables === '' ? '' : `\nwith these variables, which can change what a hook runs:\n\n${variables}\n`}${hidden}
Each hook gets test commands as text on standard input, some of them destructive.
failopen never runs those commands. A hook with a bug might, so harmless commands go
first, and a hook that runs one gets nothing more. That check lowers the risk. It
doesn't remove it. If you don't trust a hook, run failopen in a container.

`;
}

export async function askForConsent(): Promise<boolean> {
  // The question goes to standard error, so --json output stays clean.
  const prompt = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const answer = await prompt.question('Start them? [y/N] ');
    return /^y(es)?$/i.test(answer.trim());
  } finally {
    prompt.close();
  }
}
