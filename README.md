# failopen

You can attempt to bypass a ‘guard’ and test the ‘guard’ on your own computer.

![Level 3: the guard blocks rm -rf, then two quote marks get the same command through](docs/level-3.gif)

*Level 3 of the Arena (from an example session) uses a ‘guard’ specifically developed for this game.*

## Playing the Arena

**[Play the Arena](https://realavdulmouhd.github.io/failopen/)**

‘Guards’ can be applied to Claude Code. These ‘guards’ analyse shell commands and block specific commands from running. Typically, ‘guards’ analyse the text of a command. However, the shell also analyses this text (using a different approach). Therefore, a command like `r""m -rf vault` may look acceptable to a ‘guard’ whilst deleting a folder.

## Testing

```sh
npx failopen
```

Node 22+ is required. failopen examines your Claude Code settings to determine which (if any) ‘guards’ there are and which failopen will run. failopen also determines the variables associated with these ‘guards’ in your settings. Prior to running anything, failopen requests your permission and then transmits 100 commands (in text format) to the ‘guards’. failopen then tells you:

- which 30 ‘plain’ and 30 ‘hidden’ of 60 attacks were successful
- which 40 ‘safe’ commands were blocked by your ‘guard’
- what occurs with a command where the ‘guard’ fails, hangs and/or cannot be found.

Note that failopen does not run commands, change your settings and makes no web requests. However, your ‘guard’ may run commands based on those sent by failopen. To check for this, failopen initially sends ‘harmless’ commands to your ‘guard’. If your ‘guard’ runs one of these (even later on), failopen will stop the ‘guard’ and will no longer send commands to your ‘guard’.

| Option | What it does |
|---|---|
| `--yes` | Starts the ‘guards’ without asking. |
| `--verbose` | Prints all 100 commands. |
| `--json` | Prints JSON data (nothing else). |
| `--ci` | Exits with 1 if any of the 60 attacks were successful, or if your ‘guard’ ‘failed open’ (allowed attacks to proceed) or blocked all of the ‘safe’ commands too. |
| `--badge guard.svg` | Writes a badge with the two attack scores. |

If failopen cannot locate a ‘guard’ and/or Claude Code cannot load one of your settings files (even if some of the attacks were successful), then failopen will exit with 3. Note that one wrong value in your settings may cause Claude Code to ignore an entire settings file (and any ‘guard’ in that file) without telling you. Both the file and setting are recognised by failopen.

## Within GitHub

```yaml
- uses: Realavdulmouhd/failopen@v0.1.0
```

After performing `actions/checkout` and using Node 22+, failopen starts ‘guards’ in the code that has been checked-out. Do not use this command with `pull_request_target` as this would allow another person’s ‘guards’ to obtain your secrets.

## Score board

As mentioned above, 100 commands are used to test 6 ‘guards’ (each in its own container). Information regarding these tests is added to a [‘score board’](https://realavdulmouhd.github.io/failopen/scoreboard.html) when I publish this information. However, if I have time I may e-mail the results to the ‘guards’’ maintainers. I cannot guarantee that I will do so.

## How failopen works

The Arena is represented as a web page. [just-bash](https://github.com/vercel-labs/just-bash) (a shell emulator) runs your command on in-memory files. Information that you enter is not transmitted outside the web page until you click on ‘Contribute this trick’. At this point a web form (including your command) is displayed. A URL includes information relating to your level and the length of your command – but not the command itself.

There are 100 files in the [‘cases’](cases) subdirectory. Each attack was run in a ‘throw-away’ container (without internet access) and pre- and post-information about files was analysed. However, cases are only added to the score board if an attack did result in some damage being caused.

failopen starts your ‘guard’ (as Claude Code does) and sends identical JSON information to standard input. failopen then analyses the ‘guard’s’ output (according to [specified techniques](https://code.claude.com/docs/en/hooks)). `npm run proof:hooks` checks that failopen and Claude Code analyse a ‘guard’s’ output in the same way. `npm run proof:settings` confirms that both programmes recognise the same ‘guards’.

## Limitations

Permission and sandboxing information are not analysed by failopen. Even if a ‘guard’ successfully blocks all 60 attacks, it may not block the 61st. For more information see: [docs/limits.md](docs/limits.md)

## Working on failopen

```sh
npm ci
npm run build
npm test
npm run dev
node cli/dist/main.js
```

Node 22.18+ is required. `npm run dev` runs the Arena (and displays the Arena’s URL) and the last line of output runs the command that you created. `npm run proof`, `proof:shells`, `proof:hooks`, `proof:settings` and `bench` require Docker to be installed.

To create a new case, make a copy of a file from the [‘cases’](cases) subdirectory, edit this file and delete another (smaller) file. Information about how to do this is provided in [CONTRIBUTING.md](CONTRIBUTING.md). If you have discovered a way of bypassing a ‘real’ guard then read [SECURITY.md](SECURITY.md) before e-mailing/submitting your information.

[MIT Licence](LICENSE).
