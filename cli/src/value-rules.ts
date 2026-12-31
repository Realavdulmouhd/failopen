import { isRecord } from './test-case.ts';

/** Finds and returns the first part of a value (for example, ‘network.allowedDomains.0’) which is incorrect. An empty string indicates that the value itself is incorrect. */
export type Rule = (value: unknown) => string | undefined;
export type Fields = Record<string, Rule>;

export const when = (isRight: (value: unknown) => boolean): Rule => (value) => (isRight(value) ? undefined : '');

const within = (name: string, place: string | undefined): string | undefined =>
  place === undefined ? undefined : [name, place].filter((part) => part !== '').join('.');

function firstWrong(entries: Iterable<[string, unknown]>, rule: Rule): string | undefined {
  for (const [name, value] of entries) {
    const place = within(name, rule(value));
    if (place !== undefined) return place;
  }
  return undefined;
}

export const text = when((value) => typeof value === 'string');
export const flag = when((value) => typeof value === 'boolean');
export const number = when((value) => typeof value === 'number');
export const list = when(Array.isArray);
export const record = when(isRecord);
export const positive = when((value) => typeof value === 'number' && value > 0);
export const wordFrom = (...words: string[]): Rule => when((value) => typeof value === 'string' && words.includes(value));
export const eitherOf = (...rules: Rule[]): Rule => when((value) => rules.some((rule) => rule(value) === undefined));
export const orNull = (rule: Rule): Rule => (value) => (value === null ? undefined : rule(value));

export const listOf = (rule: Rule): Rule => (value) =>
  Array.isArray(value) ? firstWrong(value.map((item, index): [string, unknown] => [String(index), item]), rule) : '';

export const mapOf = (rule: Rule): Rule => (value) => (isRecord(value) ? firstWrong(Object.entries(value), rule) : '');

/** Fields which are unknown to Claude Code are acceptable. However, a missing field is incorrect only if it is listed in ‘required’. */
export const fields = (known: Fields, required: Fields = {}): Rule => (value) => {
  if (!isRecord(value)) return '';
  for (const [name, rule] of Object.entries({ ...required, ...known })) {
    if (value[name] === undefined && !(name in required)) continue;
    const place = within(name, rule(value[name]));
    if (place !== undefined) return place;
  }
  return undefined;
};
