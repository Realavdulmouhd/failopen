import { readFileSync } from 'node:fs';

export function readCommand() {
  return JSON.parse(readFileSync(0, 'utf8')).tool_input.command;
}

export function answer(permissionDecision) {
  console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision } }));
}
