# ci

The one CI for karmaniverous repos: a reusable workflow, and the actions it is built from. A repo calls it through one small file that [`@karmaniverous/repo-tools`](https://github.com/karmaniverous/repo-tools) writes, and keeps its settings in `package.json`.

## Adopting

[`repo-tools`' README](https://github.com/karmaniverous/repo-tools#readme) covers the repo's side: installing it, and `repo-tools sync`, which writes the caller, `.github/workflows/ci.yml`:

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main, prod, 'release/**']
    tags: ['*.*.*', '**/*.*.*']
  schedule:
    - cron: '17 3 * * 1'
  workflow_dispatch:

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

permissions:
  contents: read
  id-token: write
  pages: write
  packages: read

jobs:
  ci:
    uses: karmaniverous/ci/.github/workflows/ci.yml@v1
    secrets: inherit
```

Every repo's caller is the same: what differs between repos is in the [`ci` key](#the-ci-key). The permissions are the most any job may have, and each job takes only what it needs. Then:

1. Remove the workflows `ci` replaces, and every reference to a `gha-workflows` repo. Detect names those references, and the jobs that run the tests, `verify` or the pack check; look for the rest, such as an old lint or docs workflow, yourself.
2. Open a pull request, and add what the repo needs to its `ci` key until `ci / Result` passes. A check of its own goes in the `verify:repo` script, or in `extraChecks` when it needs setup or an OS of its own. Keep a workflow of the repo's own only for what neither can do, such as a service container.
3. Once it passes, make `ci / Result` the required check (Settings, Rules or Branches) in place of the old ones, which no longer run. Other open pull requests need `main` merged into them before they can pass it.
4. Merge. The push to `main` is the first run to scan the full history for secrets, so it can fail where the pull request, which scans only its own commits, passed. Revoke every live secret it finds, then [exclude the path](#exceptions).
5. If the repo publishes docs or installs from GitHub Packages, see [what can't be set from a workflow](#what-cant-be-set-from-a-workflow).

## Jobs

`ci / Result` is the one check to require: it fails when any job failed or was cancelled, or when a job the run needed never ran. The weekly schedule runs only Detect, Scan and Result.

- **Detect** reads the repo's `package.json` files, `.nvmrc` and `.github`, with no install, and works out the rest of the run. It fails, with every problem at once, when the `ci` key is invalid, when no Node version suits every package's `engines.node` or none sets a lowest version, or when a workflow still references a `gha-workflows` repo. It warns when one of the repo's own workflows runs what `ci` already runs.
- **Scan** checks the commit Detect resolved, with no install:
  - **Secrets**: a TruffleHog pinned by version and SHA-256. A secret its provider confirms is live fails the run; any other is a warning. A pull request is scanned from its base; everything else, the weekly schedule included, over the full history, every branch the checkout holds included. A file that a merge commit changed itself, such as a resolved conflict, is scanned whole, so it can bring up an older secret again.
  - **npm audit**: a high or critical advisory in the lockfile's runtime dependencies fails the run. The audit asks npm's public registry, whatever the repo's `.npmrc` says, and reads `npm-shrinkwrap.json` in place of `package-lock.json` when there is one, as npm does.
- **Checks** runs `npm run verify -- --ci` on every OS and Node version the repo tests. That is [`repo-tools verify`](https://github.com/karmaniverous/repo-tools#verify) without the pack check and the docs, which the next jobs run once.
- **Pack**, in a repo that publishes a package, runs the root `npm run build` on the lowest Node version the repo supports, then `repo-tools pack-check`.
- **Extra checks** are the repo's own, one job per check and OS, named after the check.
- **Docs**, in a repo whose root `package.json` has a `docs` script, runs `npm run docs` and fails when that writes no new `docs/index.html`.
- **Publish Docs** deploys that site to GitHub Pages on a regular release tag (`1.2.3`, or `core/1.2.3` for the package in a folder named `core`), once every other job passed. A prerelease tag publishes nothing. Sites go live in the order their runs get there, so after pushing several tags at once, check that the newest commit's site is the one showing, and re-run its Publish Docs job if not (within a week; after that, re-run it all). GitHub starts no run at all for more than three tags in one push.
- **Result** gives the run its verdict.

Pack, Extra checks and Docs run on Linux, unless an extra check names another OS. The jobs that need one Node version use the one in `.nvmrc`, or else the last one Checks tests.

### What can't be set from a workflow

- **Publishing docs** needs GitHub Pages set to deploy from GitHub Actions (Settings, Pages), and the `github-pages` environment to accept the release tags (Settings, Environments): GitHub lets only the default branch deploy there until you add the tag rules `*.*.*` and `*/*.*.*`.
- **GitHub Packages**: when the repo's `.npmrc` names `npm.pkg.github.com`, the install reads it with the run's own token, so the package must give the repo read access. For a package that can't, such as another organization's private one, add a `READ_PACKAGES_TOKEN` secret, which the install then uses instead. Either one outranks a token line for `npm.pkg.github.com` in the `.npmrc`. Give the secret a token that can only read packages, because dependencies' install scripts can see it. GitHub gives a pull request from a fork no secrets, and one from Dependabot only Dependabot's, so add it there too. `secrets: inherit` passes it on; a caller with another owner passes it by name.

## The `ci` key

Settings live in the root `package.json`. Every one is optional, and an unknown one is an error.

```json
"ci": {
  "nodeVersions": ["24.22.2", "24"],
  "os": ["ubuntu-latest", "windows-latest"],
  "extraChecks": [
    {
      "name": "Plugin",
      "os": ["ubuntu-latest"],
      "setupCommands": ["npm install --global some-cli"],
      "commands": ["npm run validate:plugin"]
    }
  ],
  "deploy": "none",
  "pack": { "forbidden": ["**/*.test.*"] }
}
```

| Setting        | Meaning                                                                                                          | Default                                                     |
| -------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `nodeVersions` | The Node versions to test, on every OS                                                                           | the `engines.node` floor and `.nvmrc` (one entry if equal)  |
| `os`           | The runners to test on: `ubuntu-latest`, `windows-latest`                                                        | both                                                        |
| `extraChecks`  | The repo's own checks: `name` and `commands`, with optional `setupCommands` and `os`                             | none; an extra check runs on `ubuntu-latest` unless it says |
| `deploy`       | The deploy target. `amplify` and `serverless` are reserved and refused                                           | `none`                                                      |
| `pack`         | Settings of [`repo-tools pack-check`](https://github.com/karmaniverous/repo-tools#pack-check): `forbidden` globs | none                                                        |

The commands run in Bash on both OSes, each in a shell of its own at the repo root, and stop at the first that fails. `setupCommands` run once Node is set up and before the repo's install.

The **floor** is the lowest Node version that every package's `engines.node` accepts, the root's included; a template package is left out.

## Exceptions

Two optional files at the repo root:

- **`.trufflehog-exclude`**: paths the secret scan leaves out, one regular expression per line; blank lines and `#` comments are ignored. npm lockfiles and TypeDoc's search index are always left out. Revoke a live secret first: excluding it hides it, and it still works. TruffleHog also skips any line with a `trufflehog:ignore` comment, so look for those in review.
- **`.npm-audit-exceptions.json`**: advisories the repo accepts for now. All three fields are required. After `expires` the advisory fails again, and an entry that is no longer needed is a warning.

  ```json
  [
    {
      "id": "GHSA-aaaa-bbbb-cccc",
      "reason": "No patched release; the affected path is a dev-only CLI",
      "expires": "2027-02-18"
    }
  ]
  ```

## Deploying

The workflow deploys nothing but docs: `none` is the only deploy target so far. A repo that deploys adds a workflow of its own, built from three actions that know nothing about the target:

```yaml
name: Deploy

on:
  push:
    branches: [main, dev, 'release/**', 'preview/*']
  workflow_dispatch:

permissions:
  contents: read

jobs:
  plan:
    runs-on: ubuntu-latest
    outputs:
      environment: ${{ steps.environment.outputs.environment }}
      deploy: ${{ steps.environment.outputs.deploy }}
    steps:
      - id: environment
        uses: karmaniverous/ci/.github/actions/ci-environment@v1
        with:
          environments: |
            { "main": "prod", "dev": "dev", "release/**": "release", "preview/*": "*" }

  deploy:
    needs: plan
    if: needs.plan.outputs.deploy == 'true'
    runs-on: ubuntu-latest
    environment: ${{ needs.plan.outputs.environment }}
    concurrency:
      group: deploy-${{ needs.plan.outputs.environment }}
      queue: max
    steps:
      - uses: actions/checkout@v7
      - uses: karmaniverous/ci/.github/actions/ci-setup@v1
        with:
          node-version: '24'
      # Sign in to the target here, if counting its deploys needs that.
      - uses: karmaniverous/ci/.github/actions/ci-deploy-gate@v1
        with:
          command: ./scripts/count-deploys.sh
          limit: 8
      - uses: karmaniverous/ci/.github/actions/ci-superseded@v1
      - run: npm run deploy
```

- **`ci-environment`** maps the branch to its environment. A branch's own entry wins, then the first pattern that matches: `*` matches within one path segment, and `**` across them. A `*` in the environment's name stands for what the pattern's one wildcard matched, so `preview/blue` deploys to `blue` above. A branch that would reach an environment another entry names in full that way, such as `preview/prod`, fails; two entries whose names both have a `*` can still meet in one environment. Only a push or a manual run deploys; a pull request gets its base branch's environment, with `deploy` false, and a tag gets none.
- **The concurrency group** makes deploys to one environment wait for each other. `queue: max` keeps up to 100 of them, where GitHub would otherwise cancel all but the newest that waits.
- **`ci-deploy-gate`** is for a target that takes only so many deploys at once, across all environments. It waits until your command prints a number below `limit`. After `wait-minutes`, 20 unless you say, it warns and lets the job go on. A count that takes over a minute has failed, and the step fails after three failures in a row. Several jobs can pass at the same moment, so leave the limit some room.
- **`ci-superseded`** fails a re-run whose branch has a newer commit, or is gone, so that it doesn't put an old commit back. To roll back, revert the commit on the branch. Put it right before the deploy, after every wait. It leaves two cases to you:
  - Two pushes close together can reach the concurrency group in either order, and a first attempt isn't checked. Pass `attempt: 2` to check every attempt; a deploy then fails whenever its branch already has a newer commit.
  - It compares a commit with its own branch only. Where several branches share an environment, as `release/**` does above, re-running an older release's deploy puts that release back.

## Actions

The actions work on Linux and Windows and can be used on their own. Each `action.yml` documents its inputs and outputs.

| Action                                                        | What it does                                                                           |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [`ci-detect`](.github/actions/ci-detect/action.yml)           | Plans a run. Takes its config from the `ci` key, or as JSON in its `config` input      |
| [`ci-secret-scan`](.github/actions/ci-secret-scan/action.yml) | Scans git history for secrets. Needs a checkout with `fetch-depth: 0`                  |
| [`ci-npm-audit`](.github/actions/ci-npm-audit/action.yml)     | Audits the lockfile's runtime dependencies                                             |
| [`ci-setup`](.github/actions/ci-setup/action.yml)             | Sets up Node with npm's cache and installs the repo                                    |
| [`ci-pack`](.github/actions/ci-pack/action.yml)               | Builds the repo and checks what it publishes. Run `ci-setup` first                     |
| [`ci-docs`](.github/actions/ci-docs/action.yml)               | Builds the docs site, and uploads it for GitHub Pages when asked. Run `ci-setup` first |
| [`ci-result`](.github/actions/ci-result/action.yml)           | Fails unless every planned job succeeded. Run it with `if: always()`                   |
| [`ci-environment`](.github/actions/ci-environment/action.yml) | Maps the branch to its environment, and says whether the run may deploy                |
| [`ci-deploy-gate`](.github/actions/ci-deploy-gate/action.yml) | Waits while the target has too many deploys in progress                                |
| [`ci-superseded`](.github/actions/ci-superseded/action.yml)   | Fails a re-run whose branch has moved on                                               |

## Versions

Every release has a tag of its own, such as `1.2.3`, that never moves. The major tag, `v1`, names the release callers run, and only the owner moves it.

These are what a major version protects. Removing or renaming one, or changing what it means, takes a new major:

- the `ci` keys, and the files under [Exceptions](#exceptions);
- the scripts the jobs run: `verify`, `build` and `docs`;
- the job names, `ci / Result` above all;
- the permissions and secrets a caller passes;
- the actions' inputs and outputs.

To release, copy `.env.local.template` to `.env.local` once and put a GitHub token in it. Then run this on an up-to-date `main`:

```bash
npm run release -- 1.2.3
```

It runs `verify`, writes the version and the changelog, commits and pushes both to `main` with the tag, makes the GitHub release and pushes a `release/1.2.3` branch. If `main` has required checks, you need the right to bypass them. When CI has passed on the new tag, point `v1` at it, and every caller runs it from then on:

```bash
npm run major 1.2.3
```

**To roll back**, run that second command with the version to go back to. A run that already failed on the bad release needs "Re-run all jobs": GitHub's "Re-run failed jobs" keeps the release it started with.

A prerelease (`npm run release:pre -- 1.3.0-0`) moves no major tag, and `npm run major` refuses it. To try one, pin its tag in one repo's caller, on a branch. `repo-tools sync --check` refuses any pin but `v1` and is the first step of `verify`, so Checks fails there; judge the trial by the other jobs.

## Development

Requires the Node version in `.nvmrc`.

```bash
npm ci
npm run bundle # after changing src or a runtime dependency
npm run verify
```

- `src` holds the TypeScript behind each action. `npm run bundle` writes the `index.mjs` GitHub runs, which is committed.
- `npm run verify:repo`, the last step of `verify`, fails on a stale bundle, on a reference to this repo in any form but GitHub's self-repository path (`$/`), and on an actionlint error. It downloads the pinned actionlint; set `ACTIONLINT_BIN` to use one you have.
- `npx tsx scripts/secret-scan-e2e.ts` runs the secret scan end to end against a made-up provider. Set `TRUFFLEHOG_BIN` to use a TruffleHog you have; the built action, which downloads its own, is then not run.
- `npx tsx scripts/npm-audit-e2e.ts` runs the built audit action on a made-up repo with a critical advisory.
- [`self.yml`](.github/workflows/self.yml) calls the workflow by local path, so a pull request here runs the workflow it changes, and runs the actions on both OSes. This repo publishes no package and has no docs, so `scripts/action-fixtures.ts` makes small repos to run those actions on. Only its `Action tests` jobs do that: require both of them here, besides `ci / Result`.
- Until `@karmaniverous/repo-tools` is on npm, this repo installs it from the tarball in `vendor/`, packed from the commit in the file's name.

## License

BSD-3-Clause

---

Built for you with ❤️ on Bali! Find more great tools & templates on [my GitHub Profile](https://github.com/karmaniverous).

Need a team that builds like this? [John Galt Services](https://johngalt.id) gets it done fast, right, and for less than you'd expect.
