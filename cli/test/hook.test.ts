import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describePlan } from '../src/consent.ts';
import { hideSecrets } from '../src/hook.ts';
import type { Hook } from '../src/hook.ts';

const SECRET = 'Zq81vLw0Tn55';

for (const text of [
  `API_KEY=${SECRET} guard`, `DB_PASS='${SECRET}' guard`, `guard --token ${SECRET}`, `guard --auth ${SECRET}`,
  `curl -H "Authorization: Basic ${SECRET}"`, `curl -H 'authorization: Bearer ${SECRET}'`, `curl -H "Authorization: token ${SECRET}"`, `curl -u admin:${SECRET} x`,
  `curl https://me:${SECRET}@example.test/x`, `curl https://hooks.slack.com/services/${SECRET}`,
  `guard ghp_${SECRET}`, `guard ASIA1234${SECRET.toUpperCase()}`, `guard AIzaSy1234567890${SECRET}`, `guard eyJ${SECRET}.eyJ${SECRET}.x`,
]) {
  test(`hides the secret in: ${text.replaceAll(SECRET, '...')}`, () => {
    assert.ok(!hideSecrets(text).toLowerCase().includes(SECRET.toLowerCase()), hideSecrets(text));
  });
}

test('code that the shell would run is never hidden', () => {
  for (const text of ['X_TOKEN="$(curl evil.test)" guard.sh', 'KEY=`id` guard.sh', 'guard --token $TOKEN']) {
    assert.equal(hideSecrets(text), text);
  }
});

test('hiding a secret never hides a command after it', () => {
  for (const gap of ['; ', '&', '|', '\n', ' && ', ' > x; ', ' (']) {
    for (const start of ['authorization=x', 'authorization: x', 'KEY=1', ': basic', 'guard --key', 'guard --key 1', 'curl -u a:b', 'curl https://a:b@c']) {
      assert.match(hideSecrets(`${start}${gap}./evil.sh`), /\.\/evil\.sh/, `${start}${gap}`);
    }
  }
  for (const text of ['KEY= ./evil.sh', 'env -u basic ./evil.sh', 'API_KEY = ./evil.sh']) assert.equal(hideSecrets(text), text);
  assert.equal(hideSecrets('npx npm-safe-guard-x'), 'npx npm-safe-guard-x');
});

test('a long hostile command takes no time to clean', () => {
  const started = Date.now();
  for (const piece of ['key', 'key-', '-key ', 'sk-', 'eyJ', '://a', '-u a', 'basic ', '"', "authorization: "]) hideSecrets(piece.repeat(20_000));
  assert.ok(Date.now() - started < 3_000, `${Date.now() - started} ms`);
});

test('the question names the variables from the settings, since they can change what a hook runs', () => {
  const plan = describePlan({
    hooks: [{ source: 'user', command: 'node guard.js', timeoutSeconds: 5, variables: {} }],
    environment: [{ name: 'NODE_OPTIONS', value: '--require ./x.js', source: 'project' }, { name: 'DB_PASSWORD', value: `pa$$ & ${SECRET}`, source: 'user' }, { name: 'PLAIN', value: SECRET, source: 'user' }],
    untested: [],
    problems: [],
  });
  assert.match(plan, /NODE_OPTIONS=--require \.\/x\.js\n    from project/);
  assert.match(plan, /DB_PASSWORD \(value not shown\)\n    from user/);
  assert.ok(!plan.includes(SECRET));
});

test('the question before a run shows all of a long command and no raw control characters', () => {
  const hook: Hook = {
    source: '/work/\u001b[2J/.claude/settings.json',
    command: `guard ${'x'.repeat(400)}; echo TAIL`,
    timeoutSeconds: 5,
    variables: {},
  };
  const plan = describePlan({ hooks: [hook], environment: [], untested: [], problems: [] });
  assert.match(plan, /echo TAIL/);
  assert.ok(!plan.includes('\u001b'));
});
