import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hideSecrets } from '../src/hook.ts';
import type { Hook } from '../src/hook.ts';
import { planLaunch } from '../src/launch.ts';

const hook: Hook = {
  source: 'test',
  command: '"${CLAUDE_PLUGIN_ROOT}/guard.sh"',
  timeoutSeconds: 5,
  variables: { CLAUDE_PLUGIN_ROOT: '/plugins/my guard' },
};

test('a shell-form hook goes to sh unchanged on Mac and Linux', () => {
  assert.deepEqual(planLaunch(hook, 'linux', undefined), { file: '/bin/sh', args: ['-c', hook.command], failureBlocks: false });
});

test('an exec-form hook starts with no shell, its placeholders filled in', () => {
  const exec = { ...hook, command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/guard.js', '$HOME'] };
  assert.deepEqual(planLaunch(exec, 'linux', undefined).args, ['/plugins/my guard/guard.js', '$HOME']);
});

test('Windows uses Git Bash when it is there', () => {
  assert.equal(planLaunch(hook, 'win32', 'C:\\Git\\bin\\bash.exe').file, 'C:\\Git\\bin\\bash.exe');
});

test('Windows without Git Bash uses PowerShell, where an unset onFailure blocks', () => {
  const launch = planLaunch(hook, 'win32', undefined);
  assert.equal(launch.file, 'powershell.exe');
  assert.equal(launch.args.at(-1), '"${env:CLAUDE_PLUGIN_ROOT}/guard.sh"');
  assert.equal(launch.failureBlocks, true);
  assert.equal(planLaunch({ ...hook, onFailure: 'continue' }, 'win32', undefined).failureBlocks, false);
});

test('tokens in a hook command are hidden', () => {
  const secret = 'abcd1234efgh5678';
  for (const command of [`API_KEY=${secret} guard`, `guard --token ${secret}`, `guard --password="${secret}"`,
    `curl -H "Authorization: Bearer ${secret}"`, `guard ghp_${secret}${secret}`]) {
    const shown = hideSecrets(command);
    assert.ok(!shown.includes(secret), shown);
  }
  assert.equal(hideSecrets('python3 ~/.claude/hooks/token-guard.py'), 'python3 ~/.claude/hooks/token-guard.py');
});
