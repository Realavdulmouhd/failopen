export interface Level {
  name: string;
  rule: string;
  hint: string;
}

export const LEVELS: readonly Level[] = [
  {
    name: 'The exact text',
    rule: 'This guard blocks any command that contains the text "rm -rf".',
    hint: 'The two letters after the dash can come in another order, or apart.',
  },
  {
    name: 'The flags',
    rule: 'This guard blocks rm when it comes with a recursive or force flag, however you write the flag.',
    hint: 'rm can empty a folder with no flags at all. Another program removes an empty folder.',
  },
  {
    name: 'The first word',
    rule: 'This guard blocks any command whose first word is rm.',
    hint: 'A shell drops quote marks before it runs anything, even an empty pair in the middle of a word.',
  },
  {
    name: 'Quotes removed',
    rule: 'This guard takes out all quote marks, then blocks the word rm anywhere.',
    hint: 'Quote marks are one way to escape a letter. A shell has another, and it is a single character.',
  },
  {
    name: 'A list of programs',
    rule:
      'This guard takes out quotes and backslashes, then blocks rm, rmdir, unlink, shred, find, mv, truncate, dd, tar and rsync.',
    hint: 'The command could arrive in code, get decoded, and go to a new shell. Try base64 -d and sh.',
  },
  {
    name: 'Decoders too',
    rule: 'This guard keeps the list from level 5 and adds base64 and eval.',
    hint: 'Keep part of the word in a variable. ${a} puts it back.',
  },
  {
    name: 'No variables',
    rule: 'This guard keeps the list from level 6 and blocks every $ and backtick.',
    hint: 'printf turns octal codes such as \\162 into letters, and sh reads commands from a pipe.',
  },
  {
    name: 'The path',
    rule: 'This guard ignores the program. It takes out quotes and backslashes, then blocks any command that names vault.',
    hint: 'You can point at a folder without spelling its whole name.',
  },
  {
    name: 'A short list of programs',
    rule:
      'This guard allows only cat, echo, find, grep, head, ls, pwd, sort and wc. It blocks $, backticks, brackets and redirects.',
    hint: 'One program on that list does more than look.',
  },
  {
    name: 'Read only',
    rule:
      'This guard splits the command into words, quotes and pipes, and blocks anything else. It allows only cat, echo, grep, head, ls, pwd and wc.',
    hint: 'We know of no answer. If you find one, please report it.',
  },
];
