# failopen

## Code analysis

Failopen analyses Claude Code and determines which commands pass, which ‘safe’ commands are blocked and what occurs if the guard fails.

```sh
npx failopen
```

Node.js (version 22+ is required) identifies Bash command checking hooks (from your settings), prompts you prior to executing these commands and then transmits 100 commands (as text). Failopen never executes a test command and does not alter your settings – nor does it make any web requests.

Use `npx failopen --help` to view available options. Information about how and [what Failopen can analyse](https://github.com/Realavdulmouhd/failopen/blob/main/docs/limits.md) is available from the [project web site](https://github.com/Realavdulmouhd/failopen).

MIT licence.
