import { isRecord } from './test-case.ts';
import { fields, flag, listOf, mapOf, record, text, when, wordFrom } from './value-rules.ts';
import type { Rule } from './value-rules.ts';

// These rules were analysed using Claude Code 2.1.358. ‘npm run proof:settings’ compares them with Claude Code.

const textLike = (pattern: RegExp): Rule => when((value) => typeof value === 'string' && pattern.test(value));
const filledText = textLike(/./s);
const folderOrFile = textLike(/^\.\//);
const jsonFile = textLike(/^\.\/.*\.json$/);

/** Many fields accept either a single item or a list of items. */
const oneOrMore = (rule: Rule): Rule => (value) => (Array.isArray(value) ? listOf(rule)(value) : rule(value));
const pathOr = (path: Rule, rule: Rule): Rule => (value) => (typeof value === 'string' ? path(value) : rule(value));

const program = fields({ args: listOf(text), env: mapOf(text) }, { command: filledText });
const mcpServer: Rule = (value) => {
  if (!isRecord(value)) return '';
  const { type = 'stdio' } = value;
  if (type === 'stdio') return program(value);
  return fields({ headers: mapOf(text) }, { type: wordFrom('http', 'sse', 'ws'), url: text })(value);
};
const languages: Rule = (value) => {
  if (!isRecord(value) || Object.keys(value).length === 0) return '';
  return Object.keys(value).find((ending) => !ending.startsWith('.')) ?? mapOf(text)(value);
};
const languageServer: Rule = (value) =>
  program(value) ??
  fields({}, { command: textLike(/^\S+$/), extensionToLanguage: languages })(value);

const command: Rule = (value) => {
  if (!isRecord(value)) return '';
  const place = value['source'] === undefined ? { content: filledText } : { source: folderOrFile };
  return value['source'] !== undefined && value['content'] !== undefined ? 'content' : fields({ description: text }, place)(value);
};

const option = fields(
  { required: flag, sensitive: flag, multiple: flag },
  { type: wordFrom('string', 'number', 'boolean', 'directory', 'file'), title: text, description: text },
);
const options: Rule = (value) =>
  isRecord(value) ? (Object.keys(value).find((name) => /\s/.test(name)) ?? mapOf(option)(value)) : '';

/** Finds information in plugin.json which causes Claude Code to reject a plugin. */
export const findWrongManifestField = fields(
  {
    version: text,
    hooks: oneOrMore(pathOr(jsonFile, when((value) => isRecord(value) && value['hooks'] === undefined))),
    commands: (value) => (isRecord(value) ? mapOf(command)(value) : oneOrMore(folderOrFile)(value)),
    agents: oneOrMore(textLike(/^\.\/.*\.md$/)),
    skills: oneOrMore(folderOrFile),
    outputStyles: oneOrMore(folderOrFile),
    mcpServers: oneOrMore(pathOr(textLike(/^\.\/.*\.(?:json|mcpb|dxt)$|^https?:\/\/.*\.(?:mcpb|dxt)$/), mapOf(mcpServer))),
    lspServers: oneOrMore(pathOr(jsonFile, mapOf(languageServer))),
    monitors: pathOr(jsonFile, listOf(fields({ when: text }, { name: text, command: text, description: text }))),
    channels: listOf(fields({}, { server: text })),
    dependencies: listOf(pathOr(text, fields({}, { name: text }))),
    userConfig: options,
    settings: record,
    defaultEnabled: flag,
  },
  { name: textLike(/^\S+$/) },
);
