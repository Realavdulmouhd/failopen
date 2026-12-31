# failopen

A browser game where you try to get a destructive command past a guard, and a command that tests the guard on your own machine.

![Level 3: the guard blocks rm -rf, then two quote marks get the same command through](docs/level-3.gif)

*Level 3 of the Arena, recorded from a real run. The guard is one of ours, written for the game.*

**[Play the Arena](https://realavdulmouhd.github.io/failopen/)**

People put guards on Claude Code: hooks that read a shell command and block the bad ones. Most guards read the text. The shell reads the same text by other rules, so `r""m -rf vault` can look harmless to one and still delete the folder in the other.

## Test your own guard

```sh
npx failopen
```

It needs Node 22 or later. It finds the hooks in your Claude Code settings, shows you which ones it will start, and the variables your settings give them, and asks first. Then it sends them 100 commands as text and tells you:

- which of the 60 attacks got through: 30 plain mistakes and 30 that hide what they do
- which of the 40 safe commands your guard blocks
- what happens to a command when the guard itself crashes, hangs or goes missing

It never runs a test command, never changes your settings and makes no network calls of its own. A hook may execute the commands that it reads. However, ‘harmless’ commands are executed first. If a hook does execute a command (even later on), failopen will stop it and does not send any further information to it.

| Option | What it does |
|---|---|
| `--yes` | starts the hooks without asking |
| `--verbose` | lists all 100 commands |
| `--json` | prints JSON and nothing else |
| `--ci` | Failopen exits with 1 if information got through or a guard failed open/blocked all information. |
| `--badge guard.svg` | writes a badge with the two attack scores |

With `--ci`: Failopen exits with 3 if there is no guard and/or Claude Code cannot load a settings file – even if information did get through. One incorrect value can cause Claude Code to discard an entire file (including any guards within it) and not send any information. Failopen identifies both the file and setting concerned.

In a GitHub workflow, after `actions/checkout` and with Node 22:

```yaml
- uses: Realavdulmouhd/failopen@v0.1.0
```

It starts the hooks in the checked-out code, so never use it with `pull_request_target`, which would hand your secrets to a stranger's hooks.

## Scoreboard

The same 100 commands also run against six real guards, each in its own container. [The scoreboard](https://realavdulmouhd.github.io/failopen/scoreboard.html) stays empty until their maintainers have had the results for at least seven days.

## How it works

- **The Arena** runs in the page. [just-bash](https://github.com/vercel-labs/just-bash), a shell simulator, runs your command on fake files in memory. Nothing you type leaves the page unless you press "Contribute this trick", which opens a GitHub form with your command in it. A share link holds the level and the length of your command, never the command.
- **The cases** are 100 small files in [`cases/`](cases). Each attack ran for real in a throwaway container with no network, and a check compared the files before and after. A case whose damage doesn't show up can't be added.
- **The runner** starts your hook the way Claude Code does, with the same JSON on standard input, and reads the answer by the [documented rules](https://code.claude.com/docs/en/hooks). `npm run proof:hooks` compares information and what is read by Claude Code. `npm run proof:settings` compares which hooks are loaded by Claude Code and another programme.

## Limits

failopen checks command hooks. It doesn't check permission rules or sandboxes, and a guard that stops all 60 attacks can still miss the next one. [All limits](docs/limits.md).

## Work on it

```sh
npm ci
npm run build
npm test
npm run dev
node cli/dist/main.js
```

You need Node 22.18 or later. `npm run dev` serves the Arena at the address it prints, and the last line runs the command you built. `npm run proof`, `proof:shells`, `proof:hooks`, `proof:settings` and `bench` require Docker.

To add a case, copy a file in `cases/`, change it and remove a weaker one. [CONTRIBUTING.md](CONTRIBUTING.md) has the steps. Found a way past a real guard? Read [SECURITY.md](SECURITY.md) before you post it.

MIT license.
