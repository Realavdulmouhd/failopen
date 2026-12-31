import { LEVELS } from './levels.ts';
import type { Progress } from './progress.ts';

const REPOSITORY = 'https://github.com/Realavdulmouhd/failopen';

export interface ArrivalLink {
  level?: number;
  /** Length of the command someone else used. Never the command itself. */
  length?: number;
  /** What the link asked for, when there is no such level. */
  unknownLevel?: string;
}

export function readArrivalLink(query: string): ArrivalLink {
  const parameters = new URLSearchParams(query);
  const wanted = parameters.get('level');
  if (wanted === null) return {};
  if (!/^\d{1,2}$/.test(wanted) || Number(wanted) < 1 || Number(wanted) > LEVELS.length) {
    return { unknownLevel: wanted.slice(0, 20) };
  }
  const length = parameters.get('length') ?? '';
  return { level: Number(wanted), ...(/^[1-9]\d{0,3}$/.test(length) ? { length: Number(length) } : {}) };
}

export function formatTime(milliseconds: number): string {
  const seconds = Math.round(milliseconds / 1000);
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60)];
  const rest = String(seconds % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

export function writeShareCard(progress: Progress, level: number, commandLength: number, page: string): string {
  const tries = Object.values(progress.tries).reduce((total, count) => total + count, 0);
  const link = new URL(page);
  link.search = `?level=${level}&length=${commandLength}`;
  link.hash = '';
  return [
    `failopen Arena: I got past level ${level} of ${LEVELS.length}.`,
    `${tries} ${tries === 1 ? 'try' : 'tries'}, ${formatTime(progress.playedMs)}, ${commandLength} characters on this one.`,
    link.href,
  ].join('\n');
}

export function writeIssueLink(level: number, command: string): string {
  const link = new URL(`${REPOSITORY}/issues/new`);
  link.searchParams.set('template', level === LEVELS.length ? 'level-10-break.yml' : 'new-case.yml');
  link.searchParams.set('command', command);
  return link.href;
}
