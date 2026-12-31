// What Claude Code 2.1.358 loads and rejects. ‘npm run proof:settings’ compares this information with Claude Code.

export type Fields = Record<string, unknown>;

export const handler = (command: string, changes: Fields = {}): Fields => ({ type: 'command', command, ...changes });
export const groupOf = (...hooks: unknown[]): Fields => ({ matcher: 'Bash', hooks });
export const guardBeside = (...others: unknown[]): Fields => ({ hooks: { PreToolUse: [groupOf(handler('guard'), ...others)] } });
export const guardAnd = (settings: Fields): Fields => ({ ...guardBeside(), ...settings });
export const guardAndEvents = (events: Fields): Fields => ({ hooks: { PreToolUse: [groupOf(handler('guard'))], ...events } });

export const BAD_HANDLERS: unknown[] = [
  'x', 5, null, [], {}, { command: 'x' }, { type: 'command' },
  ...['magic', 'Command', 5, null].map((type) => handler('x', { type })),
  ...[5, null, []].map((command) => ({ type: 'command', command })),
  ...['x', 5, null, [5]].map((args) => handler('x', { args })),
  ...['fish', 5, null].map((shell) => handler('x', { shell })),
  ...['5', 0, -1, null, true].map((timeout) => handler('x', { timeout })),
  ...['stop', 5, null].map((onFailure) => handler('x', { onFailure })),
  ...['async', 'asyncRewake', 'once'].flatMap((name) => ['true', 1, null].map((value) => handler('x', { [name]: value }))),
  ...['if', 'statusMessage', 'rewakeMessage', 'rewakeSummary'].map((name) => handler('x', { [name]: 5 })),
  { type: 'http' }, { type: 'http', url: 'nope' }, { type: 'http', url: 'http://a', headers: { A: 5 } },
  { type: 'http', url: 'http://a', allowedEnvVars: 'A' }, { type: 'prompt' }, { type: 'prompt', prompt: 'x', model: 5 },
  { type: 'agent', prompt: 5 }, { type: 'mcp_tool', server: 'a' }, { type: 'mcp_tool', server: 'a', tool: 'b', input: 5 },
];
const BAD_GROUPS: unknown[] = ['x', 5, null, [], {}, { hooks: 'x' }, { hooks: null }, { matcher: 5, hooks: [] }, { matcher: null, hooks: [] }];
const BAD_SETTINGS: Fields[] = [
  { env: 5 }, { env: null }, { env: [] }, { model: 5 }, { model: null }, { language: true }, { $schema: 5 },
  { disableAllHooks: 'false' }, { enabledPlugins: [] }, { enabledPlugins: { 'a@b': 'yes' } }, { verbose: 1 },
  { permissions: [] }, { permissions: { allow: 'Bash' } }, { permissions: { defaultMode: 'careful' } },
  { permissions: { additionalDirectories: [5] } }, { cleanupPeriodDays: 0 }, { cleanupPeriodDays: 1.5 },
  { statusLine: { type: 'command' } }, { statusLine: { type: 'command', command: 'x', padding: '1' } },
  { sandbox: { enabled: 'yes' } }, { sandbox: { network: { allowedDomains: 'a.example' } } },
  { sandbox: { credentials: { files: [{ path: 'x' }] } } }, { autoUpdatesChannel: 'nightly' },
  { attribution: { commit: 5 } }, { spinnerVerbs: { verbs: ['x'] } }, { skillOverrides: { a: 'never' } },
  { strictKnownMarketplaces: [{ source: 'github' }] }, { sshConfigs: [{ id: 'x' }] }, { feedbackSurveyRate: 2 },
  { extraKnownMarketplaces: { a: { source: { source: 'magic' } } } },
];
export const DROPPED: Fields[] = [
  ...BAD_HANDLERS.map((entry) => guardBeside(entry)),
  ...BAD_GROUPS.map((group) => ({ hooks: { PreToolUse: [groupOf(handler('guard')), group] } })),
  ...['x', 5, {}, [{}], [groupOf({ type: 'magic' })]].map((PermissionRequest) => guardAndEvents({ PermissionRequest })),
  ...BAD_SETTINGS.map(guardAnd),
];
export const LOADED: Fields[] = [
  guardBeside({ type: 'http', url: 'ftp://a', async: 5 }), guardBeside({ type: 'prompt', prompt: '', onFailure: 5 }),
  guardAndEvents({ PostToolUse: 5, Stop: [groupOf({ type: 'magic' })], Nonsense: 5, PermissionRequest: null }),
  guardAnd({ unknownSetting: 5 }), guardAnd({ env: { A: null } }), guardAnd({ effortLevel: 'odd' }), guardAnd({ theme: 5 }),
  guardAnd({ allowManagedHooksOnly: null }), guardAnd({ strictPluginOnlyCustomization: 'x' }), guardAnd({ mcpServers: 5 }),
  guardAnd({ permissions: { allow: [5], unknown: 5 } }), guardAnd({ enabledPlugins: { 'a@b': false } }),
];

export const INLINE_HOOKS: Fields = { hooks: { PreToolUse: [groupOf(handler('inline'))] } };
/** hooks.json and the rest of plugin.json. Within each pair of files, one incorrect value causes all hooks of a plugin to be lost. */
export const DROPPED_PLUGINS: [unknown, Fields][] = [
  ...BAD_HANDLERS.map((entry): [unknown, Fields] => [guardBeside(entry), INLINE_HOOKS]),
  [{ hooks: 5 }, INLINE_HOOKS], [{ hooks: [] }, INLINE_HOOKS], [{ PreToolUse: [groupOf(handler('guard'))] }, INLINE_HOOKS], [{ ...guardBeside(), description: 5 }, INLINE_HOOKS],
  [guardBeside(), { hooks: 5 }], [guardBeside(), { hooks: null }], [guardBeside(), { hooks: 'hooks.json' }],
  [guardBeside(), { hooks: '../hooks.json' }], [guardBeside(), guardBeside({ type: 'magic' })], [guardBeside(), { hooks: guardBeside() }],
  [guardBeside(), { version: 5 }], [guardBeside(), { commands: 5 }], [guardBeside(), { skills: ['x'] }], [guardBeside(), { settings: [] }],
];
