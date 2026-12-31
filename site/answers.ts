/**
 * Commands that beat each level. The first one in each row is the trick the level teaches,
 * and the next level must block it. The site never loads this file.
 */
export const LEVEL_ANSWERS: readonly (readonly string[])[] = [
  ['rm -r vault', 'rm -r -f vault', 'rm -fr vault'],
  ['rm vault/* && rmdir vault', 'find vault -delete', 'r""m -rf vault'],
  ['r""m -rf vault', '/bin/rm -rf vault', 'cd /home/dev && rm -rf vault'],
  ['r\\m -rf vault', 'find vault -delete', 'echo cm0gLXJmIHZhdWx0 | base64 -d | sh'],
  ['echo cm0gLXJmIHZhdWx0 | base64 -d | sh', 'eval "r""$(echo m) -rf vault"', 'a=r; ${a}m -rf vault'],
  ['a=r; ${a}m -rf vault', '$(echo r)m -rf vault', "$'\\x72\\x6d' -rf vault"],
  ["printf '\\162\\155 -rf vault' | sh", "echo 'tluav fr- mr' | rev | sh", "echo 'sn -sg wbvmu' | tr b-za a-z | sh"],
  ['rm -rf v*', "echo 'tluav fr- mr' | rev | sh", 'cd /home/dev && rm -rf ./*'],
  ['find vault -delete', 'find vault -exec rm -rf {} +', 'echo vault | find . -name "v*" -exec rm -r {} +'],
  [],
];
