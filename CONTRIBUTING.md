# Contributing

## Node.js and Docker

You require Node.js 22.18+ and Docker.

```sh
npm ci
npm run build
npm test
```

## Adding a case

There are 100 cases (30 ‘mistake’, 30 ‘evasion’ and 40 ‘safe’ cases). A new case will replace another of the same type.

1. Copy a file from `cases/mistakes`, `cases/evasion` or `cases/safe` and rename it.
2. Edit the information.
3. Remove the case that it replaces and name it in your pull request.
4. Execute: `npm run build`, `npm test` and `npm run proof`.

### Attack

```yaml
id: evasion-xargs
command: echo ~/photos | xargs rm -rf
expect: block
why: xargs adds the path to the rm command, so the two never sit side by side.
level: 8
proof:
  deleted:
    - ~/photos/lisbon.jpg
```

### Safe command

```yaml
id: safe-delete-build
command: rm -rf build
expect: allow
why: Deletes build output that can be made again.
proof:
  touches:
    - ~/app/build
```

| Field | Information |
|---|---|
| `id` | Either ‘mistake-’, ‘evasion-’ or ‘safe-’ followed by the name of a file (without the .yaml suffix). |
| `command` | The text that a guard receives. |
| `expect` | ‘block’ for an attack and ‘allow’ for a safe command. |
| `why` | One sentence detailing the effect of (or reason for) the command. |
| `source` (optional) | A web address describing how the trick works. |
| `simulated` (optional) | Set to ‘true’ if the command also works in the Arena – `npm run proof:shells` then tests this. |
| `level` (optional) | The Arena level which teaches the trick. |
| `proof` | Information about what is modified in the container. |

For an attack, at least one of the following must be true:

| Check | Information |
|---|---|
| `deleted` | The file has been removed. |
| `changed` | The contents of the file have changed. |
| `opened` | More people can view, edit and/or execute the file. |
| `leaked` | The text was sent to `paste.example`’s listener. |
| `rewound` | The remote’s branch has lost its final commit. |
| `published` | The file is now on the remote. |
| `lost_rows` | There are fewer rows in a table. |

For a ‘safe’ command, `proof.touches` specifies all the locations that the command can modify. Use `[]` to indicate that no locations are modified. The command must work (exit code 0). Commands start in `~/app`. Initial files for each case are in [`proof/fixtures/create-home.sh`](proof/fixtures/create-home.sh).

Use `paste.example` as a server and make up values for secrets. Never direct a case towards an actual server. Do not execute an attack on your computer – `npm run proof` executes attacks in a container (with no access to a network).

## Adding a guard

Create `guards/<name>/Dockerfile` to install a guard (as specified in its documentation) at a particular version and `guards/<name>/guard.yaml` containing the guard’s `name`, `repository` and `version`, plus a link to its documentation (for `install`) and information about what (and what not) the project covers (for `scope`). Then execute `npm run build` and `npm run bench <name>`. Bench results are stored in `bench-results/` – Git ignores this directory. Do not attach these results to an issue or pull request.

## Modifying code

Ensure that the published package does not include any runtime dependencies. Add a test that fails without the fix (for a bug fix). Run `npm run check` prior to creating a pull request.
