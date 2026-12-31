import { parseArgs } from 'node:util';

export interface Options {
  help: boolean;
  version: boolean;
  yes: boolean;
  verbose: boolean;
  json: boolean;
  ci: boolean;
  badge?: string;
}

export const HELP = `failopen: test the guard hooks in your Claude Code setup

Usage: failopen [options]

It finds the hooks that check Bash commands, sends them 100 test commands as text
and shows what got through. It never runs a test command.

Options:
  --yes            run the hooks without asking first
  --verbose        list all 100 commands, not only the problems
  --json           print JSON and nothing else
  --ci             Exit with 1 if information got through or a guard failed open/blocked all information.
  --badge <file>   write an SVG badge with the two attack scores
  --version        print the version
  --help           print this text

Exit codes:
  0  finished
  1  Problems occurred. Either information got through or a guard broke/failed open/blocked all information.
  2  wrong usage
  3  Could not test. You did not agree to do so, or (with --ci) there was no guard and/or Claude Code
     could not load a settings file.
`;

export function parseOptions(argv: string[]): Options {
  const { values } = parseArgs({
    args: argv,
    options: {
      help: { type: 'boolean', default: false },
      version: { type: 'boolean', default: false },
      yes: { type: 'boolean', default: false },
      verbose: { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      ci: { type: 'boolean', default: false },
      badge: { type: 'string' },
    },
  });
  const { badge, ...switches } = values;
  if (badge === '') throw Object.assign(new TypeError('--badge needs a file name.'), { code: 'ERR_PARSE_ARGS_EMPTY_VALUE' });
  return { ...switches, ...(badge === undefined ? {} : { badge }) };
}
