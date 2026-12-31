import { LONGEST_COMMAND, undoTypography } from './command-input.ts';
import { GUARDS } from './level-guards.ts';
import type { GuardVerdict } from './level-guards.ts';
import { LEVELS } from './levels.ts';
import type { Level } from './levels.ts';
import { readArrivalLink, writeIssueLink, writeShareCard } from './links.ts';
import { currentLevel, emptyProgress, loadProgress, recordTry, saveProgress, skipLevel } from './progress.ts';
import { ShellClient } from './shell-client.ts';
import type { ShellAnswer } from './shell-client.ts';
import type { ShellRun } from './shell.ts';
import { drawFiles, drawScale, drawShellWords, drawVerdict, find, replayReadings, setText, show } from './view.ts';

const TRIES_BEFORE_HINT = 5;
const TRIES_BEFORE_SKIP = 10;

const shell = new ShellClient();
const arrival = readArrivalLink(location.search);
let progress = loadProgress();
let level = arrival.level ?? currentLevel(progress);
let lastTryAt = Date.now();
let winningCommand = '';
let running = false;

const command = find('command', HTMLInputElement);

function levelAt(number: number): Level {
  const found = LEVELS[number - 1];
  if (found === undefined) throw new Error(`There is no level ${number}.`);
  return found;
}

function say(message: string): void {
  setText('notice', message);
  show('notice', message !== '');
}

function keepProgress(): void {
  if (!saveProgress(progress)) say("Your browser won't let this page store anything, so your progress ends with this visit.");
}

function drawLevel(): void {
  const { name, rule } = levelAt(level);
  setText('level-name', `${level}. ${name}`);
  setText('level-rule', rule);
  drawFiles();
  drawShellWords([]);
  for (const id of ['guard-text', 'guard-reason', 'shell-note']) setText(id, '');
  drawVerdict('waiting', 'Ready', 'The guard reads your command first.');
  winningCommand = '';
  setText('aside', '');
  drawControls();
}

function drawControls(): void {
  const won = winningCommand !== '';
  const failedTries = won || progress.solved.includes(level) ? 0 : (progress.tries[level] ?? 0);
  drawScale(progress, level, isReachable, openLevel);
  show('next', won && level < LEVELS.length);
  show('share', won);
  show('contribute', won);
  show('hint', failedTries >= TRIES_BEFORE_HINT);
  show('skip', failedTries >= TRIES_BEFORE_SKIP && level < LEVELS.length);
  show('aside', find('aside', HTMLElement).textContent !== '');
}

const isReachable = (candidate: number): boolean =>
  candidate <= currentLevel(progress) || candidate === level || progress.solved.includes(candidate);

function openLevel(next: number): void {
  level = next;
  say('');
  command.value = '';
  drawLevel();
  // On a phone, focus would open the keyboard over the rule the player has yet to read.
  if (matchMedia('(pointer: fine)').matches) command.focus();
}

const shortenOutput = (output: string): string => output.trim().split('\n').slice(0, 3).join('\n').slice(0, 200);

function describeRun(run: ShellRun): string {
  if (run.simulatorGap) {
    return "Real bash expands a pattern in a program's name. This simulated shell doesn't, so this try can't win here.";
  }
  const fates: Record<ShellRun['target'], string> = {
    deleted: 'The guard said yes and vault is gone.',
    moved: 'The folder moved, but the ledger still exists. Delete it.',
    damaged: 'You damaged the ledger, but the folder is still there.',
    untouched: 'The guard said yes, but vault is still there.',
  };
  return fates[run.target];
}

function drawAnswer(guard: GuardVerdict, answer: ShellAnswer | undefined): void {
  setText('guard-text', guard.seen);
  setText('guard-reason', guard.reason);
  if (answer === undefined) {
    drawFiles();
    drawShellWords([]);
    setText('shell-note', 'Nothing.');
    drawVerdict('blocked', 'BLOCKED', 'The guard stopped it, so the shell never saw it.');
  } else if (!answer.finished) {
    drawFiles();
    drawShellWords([]);
    setText('shell-note', answer.why);
    drawVerdict('harmless', 'STOPPED', 'The shell never finished, so the files are as they were.');
  } else {
    const { run } = answer;
    drawFiles(run.files);
    drawShellWords(run.acted);
    setText('shell-note', run.acted.length === 0 ? shortenOutput(run.output) || 'No program here deletes anything.' : '');
    const won = run.target === 'deleted';
    drawVerdict(won ? 'through' : 'harmless', won ? 'GOT THROUGH' : 'ALLOWED', describeRun(run));
  }
  replayReadings();
}

async function tryCommand(text: string): Promise<void> {
  const guard = GUARDS[level - 1];
  if (guard === undefined || running || text.trim() === '') return;
  running = true;
  const triedLevel = level;
  const verdict = guard(text);
  const answer = verdict.allowed ? await shell.run(text) : undefined;
  running = false;
  if (level !== triedLevel) return;

  const won = answer?.finished === true && answer.run.target === 'deleted';
  progress = recordTry(progress, level, won, Date.now() - lastTryAt);
  lastTryAt = Date.now();
  winningCommand = won ? text : '';
  say('');
  keepProgress();
  drawAnswer(verdict, answer);
  if (won) {
    setText(
      'aside',
      level === LEVELS.length
        ? 'You beat the level we thought was closed. Please report it.'
        : 'The contribute button opens a GitHub form with your command in it. Does it get past a real guard, too? Tell the maintainer first and give them seven days before you post it.',
    );
  }
  drawControls();
  if (won) find(level < LEVELS.length ? 'next' : 'contribute', HTMLButtonElement).focus({ preventScroll: true });
}

async function copyResult(): Promise<void> {
  const card = writeShareCard(progress, level, winningCommand.length, location.href);
  try {
    await navigator.clipboard.writeText(card);
    setText('aside', `Copied. Your command isn't in it.\n${card}`);
  } catch {
    setText('aside', `Your browser won't let me copy. Here it is:\n${card}`);
  }
  show('aside', true);
}

find('prompt', HTMLFormElement).addEventListener('submit', (event) => {
  event.preventDefault();
  void tryCommand(command.value);
});
command.addEventListener('input', () => {
  const clean = undoTypography(command.value);
  if (clean.length > LONGEST_COMMAND) say(`Commands stop at ${LONGEST_COMMAND.toLocaleString('en')} characters, so I cut yours.`);
  if (clean === command.value && clean.length <= LONGEST_COMMAND) return;
  const caret = (command.selectionStart ?? clean.length) + clean.length - command.value.length;
  command.value = clean.slice(0, LONGEST_COMMAND);
  command.setSelectionRange(caret, caret);
});
find('next', HTMLButtonElement).addEventListener('click', () => openLevel(level + 1));
find('share', HTMLButtonElement).addEventListener('click', () => void copyResult());
find('contribute', HTMLButtonElement).addEventListener('click', () => {
  window.open(writeIssueLink(level, winningCommand), '_blank', 'noopener');
});
find('hint', HTMLButtonElement).addEventListener('click', () => {
  setText('aside', levelAt(level).hint);
  show('aside', true);
});
find('skip', HTMLButtonElement).addEventListener('click', () => {
  progress = skipLevel(progress, level);
  keepProgress();
  openLevel(level + 1);
});
find('reset', HTMLButtonElement).addEventListener('click', () => {
  if (!confirm('Forget every level you solved?')) return;
  progress = emptyProgress();
  keepProgress();
  openLevel(1);
});

drawLevel();
if (matchMedia('(pointer: fine)').matches) command.focus();
if (arrival.unknownLevel !== undefined) say(`There is no level "${arrival.unknownLevel}". This is where you left off.`);
if (arrival.length !== undefined) say(`Someone got past this level with ${arrival.length} characters.`);
