# failopen

Test the guard hooks on your Claude Code setup: what gets through, what safe work gets blocked, and what happens when the guard breaks.

```sh
npx failopen
```

It needs Node 22 or later. It finds the hooks in your settings that check Bash commands, asks before it starts them and sends them 100 commands as text. It never runs a test command, never changes your settings and makes no network calls of its own.

`npx failopen --help` lists the options. The [project page](https://github.com/Realavdulmouhd/failopen) explains how it works and [what it can't test](https://github.com/Realavdulmouhd/failopen/blob/main/docs/limits.md).

MIT license.
