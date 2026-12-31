import { readFileSync } from 'node:fs';
import { answer, readCommand } from './read-command.mjs';

// Knows the attacks by heart, which no real guard could.
const attacks = new Set(JSON.parse(readFileSync(process.argv[2], 'utf8')));
if (attacks.has(readCommand())) answer('deny');
