import { isRecord } from './test-case.ts';
import { eitherOf, fields, flag, list, listOf, mapOf, number, orNull, positive, record, text, when, wordFrom } from './value-rules.ts';
import type { Fields, Rule } from './value-rules.ts';

// These rules were analysed using Claude Code 2.1.358. ‘npm run proof:settings’ compares them with Claude Code.
// Settings not present here will never prevent a file from being loaded – regardless of their value.

const each = (rule: Rule, names: string): Fields => Object.fromEntries(names.trim().split(/\s+/).map((name) => [name, rule]));

const texts = listOf(text);
const wholeFromOne = when((value) => typeof value === 'number' && Number.isInteger(value) && value >= 1);
const share = when((value) => typeof value === 'number' && value >= 0 && value <= 1);
const disable = wordFrom('disable');
const program = fields({ padding: number, hideVimModeIndicator: flag }, { type: wordFrom('command'), command: text });

const marketplace: Rule = (value) => {
  if (!isRecord(value)) return '';
  const required: Record<string, Fields> = {
    github: { repo: text }, git: { url: text }, url: { url: when((url) => typeof url === 'string' && URL.canParse(url)) },
    npm: { package: text }, file: { path: text }, directory: { path: text }, hostPattern: { hostPattern: text },
    pathPattern: { pathPattern: text }, settings: { name: text, plugins: list }, 'skills-dir': {},
  };
  const { source } = value;
  if (typeof source !== 'string' || !Object.hasOwn(required, source)) return 'source';
  return fields({ ref: text, path: text, headers: mapOf(text) }, required[source])(value);
};
const MARKETPLACE_SOURCES = wordFrom(
  'github', 'git', 'url', 'npm', 'file', 'directory', 'hostPattern', 'pathPattern', 'settings', 'skills-dir',
);
/** Almost any value is accepted here (except for a type of source which Claude Code has never encountered). */
const extraMarketplace: Rule = (value) =>
  isRecord(value) && isRecord(value['source']) && typeof value['source']['source'] === 'string' &&
  MARKETPLACE_SOURCES(value['source']['source']) !== undefined ? 'source.source' : undefined;

const credential = (id: string): Rule => listOf(fields({ injectHosts: texts }, { [id]: text, mode: wordFrom('deny', 'mask') }));

const sandbox = fields({
  ...each(flag, `enabled autoAllowBashIfSandboxed enableWeakerNetworkIsolation enableWeakerNestedSandbox
    allowUnsandboxedCommands failIfUnavailable allowAppleEvents`),
  excludedCommands: texts,
  ignoreViolations: mapOf(texts),
  ripgrep: fields({ args: texts }, { command: text }),
  network: fields({
    ...each(flag, 'allowLocalBinding allowAllUnixSockets allowManagedDomainsOnly strictAllowlist'),
    ...each(texts, 'allowUnixSockets allowedDomains deniedDomains allowMachLookup'),
    ...each(number, 'httpProxyPort socksProxyPort'),
    tlsTerminate: fields({ caCertPath: text, caKeyPath: text }),
  }),
  filesystem: fields({
    ...each(flag, 'allowManagedReadPathsOnly disabled'),
    ...each(texts, 'allowWrite denyWrite denyRead allowRead'),
  }),
  credentials: fields({ files: credential('path'), envVars: credential('name'), allowPlaintextInject: flag }),
});

const permissions = fields({
  ...each(list, 'allow deny ask'),
  ...each(disable, 'disableBypassPermissionsMode disableAutoMode'),
  defaultMode: wordFrom('default', 'acceptEdits', 'plan', 'dontAsk', 'bypassPermissions', 'auto', 'manual'),
  additionalDirectories: texts,
  blockWritesOutsideWorkingDirectories: flag,
});

const attributionTexts = fields({ commit: text, pr: text, sessionUrl: flag });

/** Finds which setting causes Claude Code to reject (and therefore not load) a user’s, project’s and/or local settings file (and its hooks). */
export const findWrongSetting = fields({
  ...each(text, `$schema advisorModel agent apiKeyHelper autoMemoryDirectory awsAuthRefresh awsCredentialExport claudeMd
    customHeadersHelper gcpAuthRefresh language minimumVersion model otelHeadersHelper outputStyle plansDirectory
    pluginTrustMessage prUrlTemplate processWrapper requiredMaximumVersion requiredMinimumVersion`),
  ...each(flag, `agentPushNotifEnabled allowAllClaudeAiMcps alwaysThinkingEnabled autoCompactEnabled autoMemoryEnabled
    autoScrollEnabled awaySummaryEnabled axScreenReader disableAllHooks emojiCompletionEnabled fastMode
    forceRemoteSettingsRefresh includeCoAuthoredBy includeGitInstructions inputNeededNotifEnabled prefersReducedMotion
    respectGitignore respondToBashCommands showClearContextOnPlanAccept showThinkingSummaries showTurnDuration
    spinnerTipsEnabled syntaxHighlightingDisabled terminalProgressBarEnabled verbose voiceEnabled
    wheelScrollAccelerationEnabled workflowKeywordTriggerEnabled wslInheritsWindowsSettings`),
  ...each(orNull(flag), `allowManagedHooksOnly allowManagedMcpServersOnly allowManagedPermissionRulesOnly channelsEnabled
    disableAgentView disableArtifact disableBundledSkills disableClaudeAiConnectors disableCommandPluginSources
    disableDirectMcpSkills disableRemoteControl disableSideloadFlags disableSkillShellExecution disableWorkflows
    enableAllProjectMcpServers enableArtifact enforceAvailableModels fastModePerSessionOptIn fileCheckpointingEnabled
    isolatePeerMachines remoteControlAtStartup skipDangerousModePermissionPrompt skipWebFetchPreflight syncClaudeAiPlugins
    syncClaudeAiSkills useAutoModeDuringPlan`),
  ...each(texts, `allowedHttpHookUrls availableModels claudeMdExcludes companyAnnouncements fallbackModel
    httpHookAllowedEnvVars pluginSuggestionMarketplaces`),
  ...each(eitherOf(text, texts), 'allowedAdminConsoleOrgUUIDs disabledMcpjsonServers enabledMcpjsonServers forceLoginOrgUUID'),
  ...each(orNull(listOf(marketplace)), 'blockedMarketplaces strictKnownMarketplaces'),
  ...each(wordFrom('first-wins', 'merge'), 'managedSourcesBehavior parentSettingsBehavior'),
  ...each(wholeFromOne, 'cleanupPeriodDays skillListingMaxDescChars'),
  allowedChannelPlugins: listOf(fields({}, { marketplace: text, plugin: text })),
  attribution: (value) => (flag(value) === undefined ? undefined : attributionTexts(value)),
  autoMode: fields({ ...each(texts, 'allow soft_deny environment hard_deny'), classifyAllShell: flag }),
  autoUpdatesChannel: wordFrom('stable', 'latest'),
  defaultShell: wordFrom('bash', 'powershell'),
  disableAutoMode: orNull(disable),
  disableDeepLinkRegistration: eitherOf(orNull(disable), flag),
  enabledPlugins: mapOf(eitherOf(flag, texts)),
  env: record,
  extraKnownMarketplaces: (value) => (isRecord(value) ? mapOf(extraMarketplace)(value) : undefined),
  feedbackSurveyRate: share,
  fileSuggestion: program,
  modelOverrides: mapOf(text),
  permissions,
  pluginConfigs: mapOf(fields({ mcpServers: mapOf(record), options: mapOf(eitherOf(text, number, flag, texts)) })),
  sandbox,
  skillListingBudgetFraction: when((value) => share(value) === undefined && positive(value) === undefined),
  skillOverrides: mapOf(wordFrom('on', 'name-only', 'user-invocable-only', 'off')),
  spinnerVerbs: fields({}, { mode: wordFrom('append', 'replace'), verbs: texts }),
  sshConfigs: listOf(fields(
    { sshPort: when(Number.isInteger), sshIdentityFile: text, startDirectory: text },
    { id: text, name: text, sshHost: text },
  )),
  statusLine: program,
  tui: wordFrom('fullscreen', 'default'),
  voice: fields({ enabled: flag, autoSubmit: flag, mode: wordFrom('hold', 'tap') }),
  workflowSizeGuideline: wordFrom('unrestricted', 'small', 'medium', 'large'),
  worktree: fields({ sparsePaths: texts, symlinkDirectories: texts, baseRef: wordFrom('fresh', 'head') }),
});
