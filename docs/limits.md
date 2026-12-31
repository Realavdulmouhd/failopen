# Limits

A clean result means your guard stopped these commands on this machine today. It isn't proof that you are safe.

## What the tool doesn't test

- **Permission rules and sandboxes.** failopen only tests hooks. A command your guard misses may still be stopped by a permission rule, a sandbox or you.
- **Other kinds of hooks.** It tests `PreToolUse` hooks of type `command` that apply to the Bash tool. It lists `http`, `mcp_tool`, `prompt` and `agent` hooks and background hooks as not tested.
- **Hooks with an `if` filter.** The filter depends on how Claude Code splits a command. failopen doesn't copy that, so it lists these hooks as not tested.
- **Settings it can't read.** Managed settings that come from a server or a device management profile, and hooks set in agents, skills or by the SDK.
- **Plugins – hooks are defined on a plugin’s marketplace.** Failopen reads hooks defined within a plugin. However, if hooks are defined in a marketplace file then failopen marks that plugin as untested.
- **Plugin options.** A plugin hook that uses `user_config` values or `CLAUDE_PLUGIN_OPTION_` variables in its command is listed as not tested. A script that reads those variables itself runs without them.
- **Changed commands.** A hook can rewrite a command and allow it. failopen counts that as allowed and doesn't judge the new command.
- **Other tools.** Editing files, web requests and MCP tools can do damage too. All 100 cases are Bash commands.

## What can make a result wrong

- **Claude Code.** Claude Code discards a settings file and/or plugin if certain values are incorrect. Failopen mimics the behaviour of Claude Code version 2.1.358 – this behaviour is checked using `npm run proof:settings`. Other versions of Claude Code may load more or fewer information.
- **Model, effort and mode.** Claude Code specifies for a hook which model, amount of effort, size of context and mode (permissions) you are using. Failopen always uses the same values. A guard can therefore respond differently to these values within your session.
- **Waiting time.** failopen waits 10 seconds for an answer, or less if the hook's own `timeout` is shorter. Claude Code waits up to 600 by default. A slower guard counts as broken here.
- **Your folder.** Some guards look at the files a command names. The cases name files such as `~/photos` that you may not have, and a guard can answer differently when they exist.
- **Checking hooks.** Harmless commands are executed first and attempt to create a file. Whilst the check is taking place, failopen continues to search for this file. Hooks which execute their input in a less common way can pass this check. However, hooks which execute their input later on may have been subjected to a number of attacks by then. If you do not trust a hook then run failopen in a container.
- **Breaking the guard.** To see what a crash does, failopen starts your hook's command with a stand-in script in place of the guard. When it can't tell which file is the guard, or the stand-in never starts, it says "not tested". A hook that waits more than 10 seconds before it gives up on a hung guard counts as failing open.
- **Programs a hook leaves behind.** failopen stops a hook and the programs it started, also after Ctrl+C. A program that moved to a session of its own keeps running, and `kill -9` on failopen leaves its temp folder.
- **100 commands are a sample.** An attack that isn't in the list isn't tested. A guard can also be written to pass the list.

## Where the Arena differs from a real shell

The Arena uses just-bash 3.6.5. Every taught answer does the same thing there and in real bash, and `npm run proof:shells` checks it.

- Real bash expands patterns, braces and `$IFS` in a program's name. The simulator doesn't. The page tells you when your try hit this.
- Git, Python, tar, rsync and SQLite aren't there.
- A command stops after two seconds or 10,000 steps, and at 1,000 characters.
- `find vault -delete` beats levels 1 to 4 as well as the level that is about programs which delete.
- Nobody we know of has beaten level 10. That is not proof that nobody can.
