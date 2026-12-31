# Limits

A clean result means your guard stopped these commands on this machine today. It isn't proof that you are safe.

## Not tested

failopen only tests hooks, not permission and sandboxing rules. Commands which your guard fails to block may still be blocked by a permission rule, sandbox and/or you.

### Other hooks

failopen tests `PreToolUse` (`command` type) hooks associated with the Bash tool. `http`, `mcp_tool`, `prompt` and `agent` (plus background) hooks are marked as not tested.

### If filtered

failopen does not replicate how Claude Code analyses commands (for example, splitting a command into parts). Therefore, hooks filtered by Claude Code’s analysis are marked as not tested.

### Server/device settings and agent/skill/SDK hooks

failopen cannot analyse managed settings (from a server and/or device management profile) and hooks defined in agents, skills and/or using the SDK.

### Plugin hooks

Hooks are defined on a plugin’s marketplace. failopen analyses hooks defined inside plugins. However, if hooks are defined in a marketplace file then failopen marks that plugin as not tested.

### Plugin variables

A plugin hook which incorporates `user_config` and/or `CLAUDE_PLUGIN_OPTION_` variables in its command is marked as not tested. Scripts which themselves analyse these variables will run without them.

### Modified commands

A hook can modify a command and allow it. failopen recognises this as allowing the command – it does not analyse the modified command.

### Other tools

Editing files, making web requests and using MCP tools can also cause problems. All 100 commands are Bash commands.

## What can cause problems

### Claude Code

Claude Code ignores a settings file and/or plugin if particular settings are not correct. failopen replicates the behaviour of Claude Code v2.1.358 – this behaviour is analysed using `npm run proof:settings`. Other versions of Claude Code may analyse more or less information.

### Model, work and context

Claude Code defines for each hook which model, work and context (and permissions mode) you are using. failopen always uses the same values for these. Different responses can therefore be made by different guards whilst you work.

### Time-out

failopen waits 10 seconds (or less – if a hook has a shorter time-out) for a response. Claude Code defaults to waiting up to 600 seconds. A guard which takes longer than 10 seconds to respond is considered to be broken.

### Your directory

Some guards analyse the files referred to by a command. However, the cases refer to files (for example, `~/photos`) which you may not have. Different responses can be made depending on whether these files exist.

### Testing hooks

Harmless commands are run first and try to produce a file. Whilst this testing occurs, failopen continues to search for the file. Hooks which process their input in an unusual manner can pass testing. However, hooks which process their input later may have been attacked several times by then. Run failopen in a container if you do not trust a hook.

### Disabling a guard

failopen runs the command associated with a hook, but replaces the guard with a dummy script. If failopen cannot identify the guard’s file, or if the dummy script does not run, then it reports ‘not tested’. A hook which takes more than 10 seconds to give up on a stalled guard is considered to have failed open.

### Programs started by a hook

failopen (and any programmes started by failopen) are terminated – even following Ctrl+C. However, programmes which have switched to their own session continue to run. `kill -9` on failopen does not terminate these programmes and their temporary directory remains.

### 100 commands

100 commands are analysed. Commands not on this list are not analysed. A guard can be written to pass testing.

## Differences between Arena and a shell

The Arena uses just-bash 3.6.5. Both the Arena and real bash perform the same actions for taught answers – this is analysed using `npm run proof:shells`.

- Real bash expands patterns, braces and `$IFS` in a programme’s name. The Arena does not. Information is given on this web-page.
- Git, Python, tar, rsync and SQLite are not available.
- Commands terminate after 2 seconds (or 10,000 steps) and at 1,000 characters.
- `find vault -delete` also overcomes levels 1-4 and the level relating to programmes which delete files.
- As far as we know, nobody has overcome level 10. However, this does not mean that nobody can.
