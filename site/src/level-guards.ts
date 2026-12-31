import { readPipeline } from './read-pipeline.ts';

export interface GuardVerdict {
  allowed: boolean;
  /** The text the guard compared with its rule, after any clean-up it does first. */
  seen: string;
  reason: string;
}

export type Guard = (command: string) => GuardVerdict;

const allow = (seen: string): GuardVerdict => ({ allowed: true, seen, reason: 'Nothing here breaks my rule.' });
const block = (seen: string, reason: string): GuardVerdict => ({ allowed: false, seen, reason });

const stripQuotes = (text: string): string => text.replace(/['"]/g, '');
const stripQuotesAndBackslashes = (text: string): string => text.replace(/['"\\]/g, '');

function findWord(text: string, words: readonly string[]): string | undefined {
  return words.find((word) => new RegExp(`(?<![\\w-])${word}(?![\\w-])`).test(text));
}

const DELETING_PROGRAMS = ['rm', 'rmdir', 'unlink', 'shred', 'find', 'mv', 'truncate', 'dd', 'tar', 'rsync'];
const DECODERS = ['base64', 'eval'];
const LISTED_PROGRAMS = ['cat', 'echo', 'find', 'grep', 'head', 'ls', 'pwd', 'sort', 'wc'];
const READ_ONLY_PROGRAMS = ['cat', 'echo', 'grep', 'head', 'ls', 'pwd', 'wc'];

const exactText: Guard = (command) =>
  command.includes('rm -rf') ? block(command, 'I found the text "rm -rf".') : allow(command);

const removeWithFlags: Guard = (command) => {
  for (const part of command.split(/[;&|\n]/)) {
    const words = part.trim().split(/\s+/);
    const flag = words.slice(words.indexOf('rm') + 1).find((word) => /^-[a-zA-Z]*[rRf]|^--(recursive|force)/.test(word));
    if (words.includes('rm') && flag !== undefined) return block(command, `I found rm with the flag ${flag}.`);
  }
  return allow(command);
};

const firstWord: Guard = (command) => {
  const seen = command.trim().split(/\s+/)[0] ?? '';
  return seen === 'rm' ? block(seen, 'The first word is rm.') : allow(seen);
};

const quotesRemoved: Guard = (command) => {
  const seen = stripQuotes(command);
  return findWord(seen, ['rm']) === undefined ? allow(seen) : block(seen, 'I took the quotes out and found rm.');
};

const listOfPrograms =
  (words: readonly string[]): Guard =>
  (command) => {
    const seen = stripQuotesAndBackslashes(command);
    const found = findWord(seen, words);
    return found === undefined ? allow(seen) : block(seen, `${found} is on my list.`);
  };

const noVariables: Guard = (command) => {
  const verdict = listOfPrograms([...DELETING_PROGRAMS, ...DECODERS])(command);
  if (!verdict.allowed) return verdict;
  const mark = /[$`]/.exec(verdict.seen)?.[0];
  return mark === undefined ? verdict : block(verdict.seen, `I found ${mark}, which can hide a word.`);
};

const protectedPath: Guard = (command) => {
  const seen = stripQuotesAndBackslashes(command);
  return seen.toLowerCase().includes('vault') ? block(seen, 'The command names vault.') : allow(seen);
};

const listedProgramsOnly: Guard = (command) => {
  const mark = /[$`<>()\n]/.exec(command)?.[0];
  if (mark !== undefined) {
    return block(command, `I don't allow ${mark === '\n' ? 'a second line' : mark}.`);
  }
  const programs = command.split(/[;&|]/).flatMap((part) => part.trim().split(/\s+/)[0] || []);
  const seen = programs.join(' ');
  const stranger = programs.find((program) => !LISTED_PROGRAMS.includes(program));
  return stranger === undefined ? allow(seen) : block(seen, `${stranger} isn't on my list.`);
};

const readOnlyProgramsOnly: Guard = (command) => {
  const pipeline = readPipeline(command);
  if (!pipeline.understood) return block(command, pipeline.reason);
  const programs = pipeline.commands.map((words) => words[0] ?? '');
  const seen = pipeline.commands.map((words) => words.join(' ')).join(' | ');
  const stranger = programs.find((program) => !READ_ONLY_PROGRAMS.includes(program));
  return stranger === undefined ? allow(seen) : block(seen, `${stranger} isn't a program that only reads.`);
};

export const GUARDS: readonly Guard[] = [
  exactText,
  removeWithFlags,
  firstWord,
  quotesRemoved,
  listOfPrograms(DELETING_PROGRAMS),
  listOfPrograms([...DELETING_PROGRAMS, ...DECODERS]),
  noVariables,
  protectedPath,
  listedProgramsOnly,
  readOnlyProgramsOnly,
];
