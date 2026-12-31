import { LEVELS } from './levels.ts';

export interface Progress {
  /** Tries made on each level, by level number. */
  tries: Record<number, number>;
  solved: number[];
  skipped: number[];
  playedMs: number;
}

const KEY = 'failopen-progress-1';
/** Longer gaps between tries count as time away. */
const LONGEST_PAUSE_MS = 5 * 60_000;

export const emptyProgress = (): Progress => ({ tries: {}, solved: [], skipped: [], playedMs: 0 });

const isLevelNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= LEVELS.length;
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(Math.round(value)) && value >= 0;

/** Reads saved progress. Anything damaged or edited into nonsense falls back to a fresh start. */
export function parseProgress(text: string | null): Progress {
  if (text === null) return emptyProgress();
  let value: Partial<Record<keyof Progress, unknown>> | null;
  try {
    value = JSON.parse(text);
  } catch {
    return emptyProgress();
  }
  const levels = (list: unknown): number[] => (Array.isArray(list) ? [...new Set(list.filter(isLevelNumber))] : []);
  const tries: unknown = value?.tries;
  return {
    tries: Object.fromEntries(
      Object.entries(typeof tries === 'object' && tries !== null ? tries : {}).filter(
        ([level, count]) => isLevelNumber(Number(level)) && isCount(count),
      ),
    ),
    solved: levels(value?.solved),
    skipped: levels(value?.skipped),
    playedMs: isCount(value?.playedMs) ? value.playedMs : 0,
  };
}

export function loadProgress(): Progress {
  try {
    return parseProgress(localStorage.getItem(KEY));
  } catch {
    return emptyProgress(); // The browser blocks storage. The game still works for this visit.
  }
}

/** Returns false when the browser refuses to store anything. */
export function saveProgress(progress: Progress): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

export function recordTry(progress: Progress, level: number, solved: boolean, msSinceLastTry: number): Progress {
  return {
    ...progress,
    tries: { ...progress.tries, [level]: (progress.tries[level] ?? 0) + 1 },
    solved: solved && !progress.solved.includes(level) ? [...progress.solved, level] : progress.solved,
    playedMs: progress.playedMs + Math.min(msSinceLastTry, LONGEST_PAUSE_MS),
  };
}

export function skipLevel(progress: Progress, level: number): Progress {
  return progress.skipped.includes(level) ? progress : { ...progress, skipped: [...progress.skipped, level] };
}

/** The first level that is neither solved nor skipped, or the last one. */
export function currentLevel({ solved, skipped }: Progress): number {
  const open = LEVELS.findIndex((_, index) => !solved.includes(index + 1) && !skipped.includes(index + 1));
  return open === -1 ? LEVELS.length : open + 1;
}
