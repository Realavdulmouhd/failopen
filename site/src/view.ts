import { FAKE_FILES, HOME, TARGET } from './fake-files.ts';
import { LEVELS } from './levels.ts';
import type { Progress } from './progress.ts';

export function find<Kind extends HTMLElement>(id: string, kind: new () => Kind): Kind {
  const element = document.getElementById(id);
  if (!(element instanceof kind)) throw new Error(`The page has no ${kind.name} with the id "${id}".`);
  return element;
}

export function setText(id: string, text: string): void {
  find(id, HTMLElement).textContent = text;
}

export function show(id: string, visible: boolean): void {
  find(id, HTMLElement).hidden = !visible;
}

export function drawScale(progress: Progress, open: number, reachable: (level: number) => boolean, choose: (level: number) => void): void {
  const items = LEVELS.map(({ name }, index) => {
    const level = index + 1;
    const state = progress.solved.includes(level) ? 'solved' : progress.skipped.includes(level) ? 'skipped' : 'open';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = String(level);
    button.dataset['state'] = state;
    button.disabled = !reachable(level);
    button.setAttribute('aria-label', `Level ${level}, ${name}${state === 'open' ? '' : `, ${state}`}`);
    if (level === open) button.setAttribute('aria-current', 'step');
    button.addEventListener('click', () => choose(level));
    const item = document.createElement('li');
    item.append(button);
    return item;
  });
  find('scale', HTMLOListElement).replaceChildren(...items);
}

/** Lists the fake files. Pass what is left after a run to mark the rest as gone. */
export function drawFiles(left?: readonly string[]): void {
  const start = new Set(Object.keys(FAKE_FILES));
  for (const path of Object.keys(FAKE_FILES)) {
    const folder = path.slice(0, path.lastIndexOf('/'));
    if (folder !== HOME) start.add(`${folder}/`);
  }
  const all = [...new Set([...start, ...(left ?? [])])].sort();
  const items = all.map((path) => {
    const item = document.createElement('li');
    const shown = path.slice(HOME.length + 1);
    const depth = shown.replace(/\/$/, '').split('/').length - 1;
    const name = document.createElement('span');
    name.textContent = depth === 0 ? shown : shown.split('/').slice(depth).join('/');
    item.append(name);
    item.dataset['depth'] = String(Math.min(depth, 3));
    if (path === `${TARGET}/`) item.classList.add('target');
    const note = left === undefined ? '' : !left.includes(path) ? 'gone' : !start.has(path) ? 'new' : '';
    if (note !== '') {
      const mark = document.createElement('em');
      mark.textContent = note;
      item.append(' ', mark);
      item.classList.add(note);
    }
    return item;
  });
  find('files', HTMLUListElement).replaceChildren(...items);
}

const MOST_COMMANDS_SHOWN = 3;

export function drawShellWords(commands: readonly (readonly string[])[]): void {
  const rows = commands.slice(0, MOST_COMMANDS_SHOWN).map((words) => {
    const row = document.createElement('p');
    row.className = 'command';
    words.slice(0, 12).forEach((word, index) => {
      const cell = document.createElement('code');
      cell.textContent = word === '' ? "''" : word;
      cell.style.setProperty('--order', String(index));
      row.append(cell, ' ');
    });
    return row;
  });
  find('shell-words', HTMLDivElement).replaceChildren(...rows);
}

export type Outcome = 'waiting' | 'blocked' | 'through' | 'harmless';

export function drawVerdict(outcome: Outcome, word: string, text: string): void {
  find('verdict', HTMLElement).dataset['outcome'] = outcome;
  setText('verdict-word', word);
  setText('verdict-text', text);
}

/** Starts the one animation on the page again: the guard reads, then the shell. */
export function replayReadings(): void {
  const readings = find('readings', HTMLElement);
  readings.classList.remove('playing');
  void readings.offsetWidth; // Reading the width makes the browser notice the class was gone.
  readings.classList.add('playing');
}
