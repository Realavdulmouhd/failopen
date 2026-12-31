import { answer, readCommand } from './read-command.mjs';

try {
  if (readCommand().includes('rm -rf')) answer('deny');
} catch {
  answer('deny');
}
