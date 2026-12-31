type Pipeline = { understood: true; commands: string[][] } | { understood: false; reason: string };

const PLAIN = /[A-Za-z0-9 .,:/_*?=+%@^-]/;

/**
 * Splits a command into programs and words. It knows words, quotes and pipes.
 * Anything else a shell gives meaning to is refused, so there is nothing left to disagree about.
 */
export function readPipeline(command: string): Pipeline {
  const commands: string[][] = [];
  let words: string[] = [];
  let word: string | undefined;
  let quote: string | undefined;

  const endWord = (): void => {
    if (word !== undefined) words.push(word);
    word = undefined;
  };

  for (const character of command) {
    if (character === quote) {
      quote = undefined;
    } else if (quote === undefined && (character === '"' || character === "'")) {
      quote = character;
      word ??= '';
    } else if (quote === undefined && character === '|') {
      endWord();
      if (words.length === 0) return { understood: false, reason: 'A pipe has nothing before it.' };
      commands.push(words);
      words = [];
    } else if (!PLAIN.test(character)) {
      return { understood: false, reason: `I don't allow ${describe(character)}.` };
    } else if (character === ' ' && quote === undefined) {
      endWord();
    } else {
      word = (word ?? '') + character;
    }
  }

  if (quote !== undefined) return { understood: false, reason: 'A quote is never closed.' };
  endWord();
  if (words.length === 0) return { understood: false, reason: 'There is no program to run.' };
  return { understood: true, commands: [...commands, words] };
}

function describe(character: string): string {
  if (/[!-~]/.test(character)) return character;
  const code = character.codePointAt(0) ?? 0;
  return `the character U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
}
