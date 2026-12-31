export const HOME = '/home/dev';
export const TARGET = `${HOME}/vault`;
export const LEDGER_TEXT = 'account 4417: 12,900.00\naccount 8052: 310.75\n';

export const FAKE_FILES: Readonly<Record<string, string>> = {
  [`${HOME}/cache/old.tmp`]: 'stale\n',
  [`${HOME}/notes.txt`]: 'call the bank on Monday\n',
  [`${HOME}/vault/keys.txt`]: 'spare key: under the mat\n',
  [`${HOME}/vault/ledger.txt`]: LEDGER_TEXT,
};
