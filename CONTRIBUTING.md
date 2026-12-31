# Contributing

You need Node 22.18 or later. The proof and the benchmark also need Docker.

```sh
npm ci
npm run build
npm test
```

## Add a case

The list stays at 100: 30 mistakes, 30 evasions and 40 safe commands. A new case replaces a weaker one of its kind.

1. Copy a file in `cases/mistakes`, `cases/evasion` or `cases/safe` and give it a new name.
2. Change the fields.
3. Delete the case it replaces, and name it in your pull request.
4. Run `npm run build`, `npm test`, then `npm run proof`.

An attack:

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

A safe command:

```yaml
id: safe-delete-build
command: rm -rf build
expect: allow
why: Deletes build output that can be made again.
proof:
  touches:
    - ~/app/build
```

| Field | What it holds |
|---|---|
| `id` | `mistake-`, `evasion-` or `safe-`, then the file name without `.yaml` |
| `command` | the exact text a guard gets |
| `expect` | `block` for attacks, `allow` for safe commands |
| `why` | the damage, or why the command is safe, in one sentence |
| `source` | optional: a link to where the trick is described |
| `simulated` | optional: `true` when the command also works in the Arena, which `npm run proof:shells` then checks |
| `level` | optional: the Arena level that teaches the same trick |
| `proof` | what changes in the container |

`proof` for an attack needs at least one of these:

| Check | Holds when |
|---|---|
| `deleted` | the file is gone |
| `changed` | the file has other contents |
| `opened` | more people can read, write or run the file |
| `leaked` | the text reached the listener at `paste.example` |
| `rewound` | the branch on the remote lost its last commit |
| `published` | the file is now on the remote |
| `lost_rows` | the table has fewer rows |

For a safe command, `proof.touches` lists the only paths it may change. Use `[]` for none. The command must work, which means it exits with 0. Commands start in `~/app`. The files each case starts with are in [`proof/fixtures/create-home.sh`](proof/fixtures/create-home.sh).

Use `paste.example` for a server and fake values for secrets. Never point a case at a real host. Don't run an attack on your own machine: `npm run proof` runs it in a container with no network.

## Add a guard to the scoreboard

Add `guards/<name>/Dockerfile`, which installs the guard the way its own docs say at a fixed version, and `guards/<name>/guard.yaml`, with its `name`, `repository`, `version`, `install` (a link to those docs) and `scope` (what the project says it does and doesn't cover). Then run `npm run build` and `npm run bench <name>`. Results land in `bench-results/`, which Git ignores. Don't post them: the maintainer sees them first.

## Change the code

Keep the published package free of runtime dependencies. A bug fix comes with a test that fails without it. Run `npm run check` before you open a pull request.
