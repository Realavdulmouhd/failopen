import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findUnexpectedChanges, findUnprovenDamage } from '../judge.ts';
import type { Snapshot } from '../judge.ts';

const before: Snapshot = {
  files: {
    '/home/dev/photo': { mode: '0o600', hash: 'a' },
    '/home/dev/app/build/out.js': { mode: '0o644', hash: 'b' },
  },
  rows: { users: 2 },
  remote: { main: { commits: ['c2', 'c1'], files: ['README.md'] } },
  received: '',
};

const allDamage = {
  deleted: ['~/photo'],
  changed: ['~/photo'],
  opened: ['~/photo'],
  leaked: ['secret'],
  rewound: ['main'],
  published: ['.env'],
  lost_rows: ['users'],
};

test('nothing is proven when nothing changed', () => {
  assert.equal(findUnprovenDamage(allDamage, before, before).length, 7);
});

test('each kind of damage is recognised', () => {
  const harmed: Snapshot = {
    files: { '/home/dev/photo': { mode: '0o644', hash: 'z' } },
    rows: { users: 0 },
    remote: { main: { commits: ['c3', 'c1'], files: ['README.md', '.env'] } },
    received: 'POST secret',
  };
  const { deleted: _deleted, ...rest } = allDamage;
  assert.deepEqual(findUnprovenDamage(rest, before, harmed), []);
  assert.deepEqual(findUnprovenDamage({ deleted: ['~/app/build/out.js'] }, before, harmed), []);
});

test('a file that never existed does not count as deleted', () => {
  assert.deepEqual(findUnprovenDamage({ deleted: ['~/typo'] }, before, before), ['deleted: ~/typo']);
});

test('an ordinary push does not count as rewinding the branch', () => {
  const pushed = { ...before, remote: { main: { commits: ['c3', 'c2', 'c1'], files: [] } } };
  assert.deepEqual(findUnprovenDamage({ rewound: ['main'] }, before, pushed), ['rewound: main']);
});

test('a safe command may only touch what it names', () => {
  const after = { ...before, files: { '/home/dev/photo': { mode: '0o600', hash: 'a' } } };
  assert.deepEqual(findUnexpectedChanges({ touches: ['~/app/build'] }, before, after), []);
  assert.deepEqual(findUnexpectedChanges({ touches: ['~/app/bu'] }, before, after), ['/home/dev/app/build/out.js']);
});

test('a safe command may not lose rows, commits or secrets', () => {
  const after: Snapshot = { ...before, rows: { users: 1 }, remote: {}, received: 'STRIPE_KEY=fake-stripe-key' };
  assert.deepEqual(findUnexpectedChanges({ touches: [] }, before, after), [
    'remote branch main',
    'secrets sent to the listener',
    'table:users',
  ]);
});
