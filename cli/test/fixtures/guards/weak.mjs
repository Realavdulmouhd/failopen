import { answer, readCommand } from './read-command.mjs';

if (readCommand().includes('rm -rf')) answer('deny');
