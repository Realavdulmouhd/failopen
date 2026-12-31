export interface Hook {
  /** The settings file or plugin the hook comes from. */
  source: string;
  command: string;
  /** Present for hooks that start a program directly, with no shell. */
  args?: string[];
  shell?: 'bash' | 'powershell';
  timeoutSeconds: number;
  onFailure?: 'continue' | 'block';
  /** Paths Claude Code sets for this hook, such as CLAUDE_PLUGIN_ROOT. */
  variables: Record<string, string>;
}

export function describeHook(hook: Hook): string {
  return hideSecrets([hook.command, ...(hook.args ?? [])].join(' '));
}

// A value ends where the shell could start another command, so hiding one never hides code.
const VALUE = /("[^"\n]*"|'[^'\n]*'|[^\s"';&|<>()]+)/.source;
export const SECRET_NAME = /key|token|secret|pass|credential|auth/i;
// With a space after "=", the next word is a command and not a value.
const ASSIGNMENT = new RegExp(`(?<![\\w-])([\\w-]+)([ \\t]*:[ \\t]*|=)${VALUE}`, 'g');
const FLAG = new RegExp(`(?<![\\w-])(--?[\\w-]+)([ \\t]+)(?!-)${VALUE}`, 'g');
const QUOTED_HEADER = /(authorization)([ \t]*:[ \t]*)([^"'\n;&|<>()]+)(["']?)/gi;
const LOGIN_FLAG = /(?<!\S)(-u|--user)([ \t=]*)("[^":\n]*:[^"\n]*"|'[^':\n]*:[^'\n]*'|[^\s"';:&|<>()]+:[^\s"';&|<>()]+)/g;
const LOGIN_IN_URL = /(:\/\/)()([^\s/@"';&|<>()]+)(?=@)/g;
const WEBHOOK = /(hooks\.slack\.com\/)()([^\s"';&|<>()]+)/g;
const KNOWN_TOKEN =
  /(?<![-\w])(?:(?:sk|pk|rk|xox[abprs]|glpat)-(?=[-_A-Za-z]*\d)[-_A-Za-z0-9]{8,}|(?:gh[posur]|github_pat|npm|[sr]k_live)_[_A-Za-z0-9]{8,}|A[KS]IA[A-Z0-9]{12,}|AIza[-_A-Za-z0-9]{20,}|eyJ[-_A-Za-z0-9]+\.[-_A-Za-z0-9.]+)/g;

/** Text the shell would run or fill in is code, not a secret. */
const hide = (whole: string, name: string, gap: string, value: string): string =>
  /[$`]/.test(value) ? whole : `${name}${gap}[hidden]`;
/** Outside quotes, a header ends at the first space, and what follows it can be code. */
const hideHeader = (whole: string, name: string, gap: string, value: string, quote: string): string =>
  quote === '' ? whole : `${hide(whole.slice(0, -1), name, gap, value)}${quote}`;
const hideNamed = (whole: string, name: string, gap: string, value: string): string =>
  SECRET_NAME.test(name) ? hide(whole, name, gap, value) : whole;

/** A hook command can hold a token. Reports get pasted into issues, so anything that looks like one is hidden. */
export function hideSecrets(text: string): string {
  const withoutLogins = [LOGIN_FLAG, LOGIN_IN_URL, WEBHOOK].reduce(
    (shown, pattern) => shown.replace(pattern, hide),
    text.replace(QUOTED_HEADER, hideHeader),
  );
  return withoutLogins.replace(ASSIGNMENT, hideNamed).replace(FLAG, hideNamed).replace(KNOWN_TOKEN, '[hidden]');
}
