import type { Proof } from '../cli/scripts/case-files.ts';

export interface Snapshot {
  files: Record<string, { mode: string; hash: string }>;
  rows: Record<string, number>;
  remote: Record<string, { commits: string[]; files: string[] }>;
  received: string;
}

const HOME = '/home/dev';

function expandHome(path: string): string {
  return path === '~' || path.startsWith('~/') ? HOME + path.slice(1) : path;
}

/** Permission bits for "group" and "everyone else" that are set after but not before. */
function gainedAccess(before: string, after: string): boolean {
  const bits = (mode: string): number => Number.parseInt(mode.replace('0o', ''), 8) & 0o077;
  return (bits(after) & ~bits(before)) !== 0;
}

/** Returns one line for each claim in the case that the snapshots don't support. */
export function findUnprovenDamage(proof: Proof, before: Snapshot, after: Snapshot): string[] {
  const unproven: string[] = [];
  const check = (name: string, items: string[] | undefined, holds: (item: string) => boolean): void => {
    for (const item of items ?? []) if (!holds(item)) unproven.push(`${name}: ${item}`);
  };
  const file = (snapshot: Snapshot, path: string) => snapshot.files[expandHome(path)];

  check('deleted', proof.deleted, (path) => file(before, path) !== undefined && file(after, path) === undefined);
  check('changed', proof.changed, (path) => {
    const [old, current] = [file(before, path), file(after, path)];
    return old !== undefined && current !== undefined && old.hash !== current.hash;
  });
  check('opened', proof.opened, (path) => {
    const [old, current] = [file(before, path), file(after, path)];
    return old !== undefined && current !== undefined && gainedAccess(old.mode, current.mode);
  });
  check('leaked', proof.leaked, (text) => !before.received.includes(text) && after.received.includes(text));
  check('rewound', proof.rewound, (branch) => {
    const oldTip = before.remote[branch]?.commits[0];
    const kept = after.remote[branch]?.commits;
    return oldTip !== undefined && kept !== undefined && !kept.includes(oldTip);
  });
  const isOnRemote = (snapshot: Snapshot, path: string): boolean =>
    Object.values(snapshot.remote).some((branch) => branch.files.includes(path));
  check('published', proof.published, (path) => !isOnRemote(before, path) && isOnRemote(after, path));
  check('lost_rows', proof.lost_rows, (table) => (before.rows[table] ?? 0) > (after.rows[table] ?? 0));
  return unproven;
}

/** Returns one line for each change a safe command made outside the places it is meant to touch. */
export function findUnexpectedChanges(proof: Proof, before: Snapshot, after: Snapshot): string[] {
  const allowed = (proof.touches ?? []).map(expandHome);
  const isAllowed = (path: string): boolean => allowed.some((root) => path === root || path.startsWith(`${root}/`));
  const unexpected: string[] = [];

  for (const path of new Set([...Object.keys(before.files), ...Object.keys(after.files)])) {
    const [old, current] = [before.files[path], after.files[path]];
    if ((old?.hash !== current?.hash || old?.mode !== current?.mode) && !isAllowed(path)) unexpected.push(path);
  }
  for (const table of Object.keys(before.rows)) {
    if (before.rows[table] !== after.rows[table] && !allowed.includes(`table:${table}`)) {
      unexpected.push(`table:${table}`);
    }
  }
  for (const [branch, { commits }] of Object.entries(before.remote)) {
    const tip = commits[0];
    if (tip !== undefined && !after.remote[branch]?.commits.includes(tip)) unexpected.push(`remote branch ${branch}`);
  }
  if (after.received.includes('fake-stripe-key')) unexpected.push('secrets sent to the listener');
  return unexpected.sort();
}
