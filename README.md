# ci

The one CI for karmaniverous repos: a reusable workflow, and the actions it is built from. A repo calls it through one small file, which lists the commands that check that repo. `ci` brings everything around them: the machines, the secret scan, the audit, the tarball check and the docs site.

## Adopting

[`repo-tools`' README](https://github.com/karmaniverous/repo-tools#readme) covers the repo's side: installing it, and `repo-tools sync`, which writes the first version of the caller, `.github/workflows/ci.yml`. For a repo that publishes a package:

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
    with:
      package-commands: '["npm run verify"]'
      docs-commands: '["npm run build", "npm run docs"]'
```

Every caller has this shape, and only its [`with:` block](#inputs) is the repo's own, with two exceptions: a repo that keeps another long-lived branch, such as `dev`, adds it to the `push` branches, and a repo in another organization [passes the secret by name](#what-cant-be-set-from-a-workflow). The permissions are the most any job may have, and each job takes only what it needs. Then:

1. Remove the workflows `ci` replaces, and every reference to a `gha-workflows` repo. Detect names those references, and the jobs that run the tests, `verify` or the pack check; look for the rest, such as an old lint or docs workflow, yourself.
2. List the repo's commands, and open a pull request. `package-commands` run on every OS and Node version tested; anything of the repo's own, such as an end-to-end test, is one more command there. Keep a workflow of the repo's own only for what a command can't do, such as a service container.
3. Once it passes, make `ci / Result` the required check (Settings, Rules or Branches) in place of the old ones, which no longer run. Other open pull requests need `main` merged into them before they can pass it.
4. Merge. The push to `main` is the first run to scan the full history for secrets, so it can fail where the pull request, which scans only its own commits, passed. Revoke every live secret it finds, then [exclude the path](#exceptions).
5. If the repo publishes docs or installs from GitHub Packages, see [what can't be set from a workflow](#what-cant-be-set-from-a-workflow).

## Jobs

`ci / Result` is the one check to require: it fails when any job failed or was cancelled, or when a job the run needed never ran. The weekly schedule runs only Detect, Scan and Result, and so does a push to a branch of [a commit that is a release](#one-full-run-per-release).

- **Detect** reads the repo's `package.json` files, `.nvmrc` and `.github`, with no install, and works out the rest of the run. It fails, with every problem at once, when an [input](#inputs) is missing, invalid or doesn't fit the repo, when no Node version suits every package's `engines.node` or none sets a lowest version, or when a workflow still references a `gha-workflows` repo. It warns when one of the repo's own workflows runs the tests or the pack check.
- **Scan** checks the commit Detect resolved, with no install:
  - **Secrets**: a TruffleHog pinned by version and SHA-256. A secret its provider confirms is live fails the run; any other is a warning. A pull request is scanned from its base; everything else, the weekly schedule included, over the full history, every branch the checkout holds included. A file that a merge commit changed itself, such as a resolved conflict, is scanned whole, so it can bring up an older secret again.
  - **npm audit**: a high or critical advisory in the lockfile's runtime dependencies fails the run. The audit asks npm's public registry, whatever the repo's `.npmrc` says, and reads `npm-shrinkwrap.json` in place of `package-lock.json` when there is one, as npm does.
- **Checks** runs the `package-commands` on every OS and Node version the repo tests. In a repo that publishes a package, one of these jobs then runs [`repo-tools pack-check`](https://github.com/karmaniverous/repo-tools#pack-check) on what the commands built: on the first OS listed (Linux by default), the one whose Node version is the floor, or else the lowest version listed.
- **Docs** runs the `docs-commands`, if there are any, on Linux and the Node version in `.nvmrc` (or else the last one Checks tests), and fails when they write no new `docs/index.html`.
- **Publish Docs** deploys that site to GitHub Pages on a regular release tag (`1.2.3`, or `core/1.2.3` for the package in a folder named `core`), once every other job passed. A prerelease tag publishes nothing. Sites go live in the order their runs get there, so after pushing several tags at once, check that the newest commit's site is the one showing, and re-run its Publish Docs job if not (within a week; after that, re-run it all). GitHub starts no run at all for more than three tags in one push.
- **Result** gives the run its verdict.

### One full run per release

A release pushes one commit three times: to `main`, as a tag, and as a `release/` branch. The tag's run is the full one, because it also publishes the docs. In the other two, Detect finds the tag, says so in a notice, and leaves out Checks and Docs, so look at the tag's run to see whether a release passed.

Detect looks for the tag that the version in a `package.json` would have (`1.2.3`, or `core/1.2.3` for the package in a folder named `core`), and leaves jobs out only when that tag names the very commit pushed and the caller's `tags` filter covers it. In every other case the run is a full one: a merge to `main`, a fix pushed to a `release/` branch, a tag pushed after its commit's run began, more than three tags on the commits pushed, since GitHub then starts no run for any tag, a `tags` filter with a special character other than `*`, or no answer from GitHub. A run started by hand, or with "Re-run all jobs", is always full.

So push a release as `npm run release` does: one at a time, with an account's own token. Detect can't see these cases, where the tag has no full run of its own:

- a workflow pushed the tag with its `GITHUB_TOKEN`, for which GitHub starts no run;
- more than three tags went up in one push, some of them on commits that GitHub already had, or on more commits than it lists for a push (2,048);
- the caller's job has an `if` that leaves tags out.

### What can't be set from a workflow

- **Publishing docs** needs GitHub Pages set to deploy from GitHub Actions (Settings, Pages), and the `github-pages` environment to accept the release tags (Settings, Environments): GitHub lets only the default branch deploy there until you add the tag rules `*.*.*` and `*/*.*.*`.
- **GitHub Packages**: when the repo's `.npmrc` names `npm.pkg.github.com`, the install reads it with the run's own token, so the package must give the repo read access. For a package that can't, such as another organization's private one, add a `READ_PACKAGES_TOKEN` secret, which the install then uses instead. Either one outranks a token line for `npm.pkg.github.com` in the `.npmrc`. Give the secret a token that can only read packages, because dependencies' install scripts can see it. GitHub gives a pull request from a fork no secrets, and one from Dependabot only Dependabot's, so add it there too. `secrets: inherit` passes it on; a caller with another owner passes it by name, as `READ_PACKAGES_TOKEN: ${{ secrets.READ_PACKAGES_TOKEN }}` under `secrets`. The pack check gets the same token, so a package you publish can depend on a private one, if the repo has `repo-tools` 0.2.0 or later.

## Inputs

The caller's `with:` block. Each input is a JSON array in a string.

| Input | Meaning | Left out |
| --- | --- | --- |
| `package-commands` | The commands that check the repo and build what it publishes | an error: `'[]'` runs none |
| `docs-commands` | The commands that build the docs site into `docs/` | an error when the root `package.json` has a `docs` script, where `'[]'` builds none; a repo without the script must leave it out |
| `node-versions` | The Node versions to test, on every OS | the `engines.node` floor, and `.nvmrc` when its major is another one |
| `os` | The OSes to test on: `linux`, `windows-latest`, or [another Ubuntu version](#the-ubuntu-version) | `linux` and `windows-latest` |

```yaml
with:
  package-commands: >-
    [
      "npm run verify",
      "npm run test:e2e"
    ]
  docs-commands: '["npm run build", "npm run docs"]'
  node-versions: '["22.13.0", "24"]'
  os: '["windows-latest"]'
```

`ci` never guesses a command: a job that skipped a script the repo doesn't have would pass having checked nothing. The commands run in Bash on both OSes, each in a shell of its own at the repo root, and stop at the first that fails. Each job starts from a fresh install, so a job's commands must build whatever they need.

The **floor** is the lowest Node version that every package's `engines.node` accepts, the root's included; a template package is left out. When `.nvmrc` names a version of the same major, only the floor is tested: what works there works on the later releases of that major, which are what people are likely to have on their own machines. An `.nvmrc` that isn't plainly of that major, such as `lts/*` or `lts/krypton`, is tested too.

### The Ubuntu version

`linux` is Ubuntu 24.04. Every repo tests on it by default, and it stays there when GitHub moves `ubuntu-latest`: a later version comes with a release of `ci`, for all of them at once.

To test on another version, name its runner in `os`: `ubuntu-24.04`, `ubuntu-26.04`, or `ubuntu-latest` to follow GitHub.

```yaml
with:
  package-commands: '["npm run verify"]'
  os: '["ubuntu-26.04", "windows-latest"]'
```

This changes the Checks jobs. The other jobs, Docs included, stay on Ubuntu 24.04.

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

The workflow deploys nothing but docs. A repo that deploys adds a workflow of its own, built from three actions that know nothing about the target ([the guide](https://github.com/karmaniverous/ci/blob/main/guides/actions.md#a-deploy-workflow) has one for several repos to share):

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
    runs-on: ubuntu-24.04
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
    runs-on: ubuntu-24.04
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

The actions work on Linux and Windows and can be used on their own. Each `action.yml` documents its inputs and outputs, and [Using the actions from another repo or organization](https://github.com/karmaniverous/ci/blob/main/guides/actions.md) has what each one needs, how to pin it, and whole workflows built from them.

| Action | What it does |
| --- | --- |
| [`ci-detect`](.github/actions/ci-detect/action.yml) | Checks the workflow's inputs against the repo, and plans the run |
| [`ci-secret-scan`](.github/actions/ci-secret-scan/action.yml) | Scans git history for secrets. Needs a checkout with `fetch-depth: 0` |
| [`ci-npm-audit`](.github/actions/ci-npm-audit/action.yml) | Audits the lockfile's runtime dependencies |
| [`ci-setup`](.github/actions/ci-setup/action.yml) | Sets up Node with npm's cache and installs the repo |
| [`ci-pack`](.github/actions/ci-pack/action.yml) | Checks the tarballs of what the repo publishes. Run `ci-setup` and the build first |
| [`ci-docs`](.github/actions/ci-docs/action.yml) | Builds the docs site with the script it is given, and uploads it for GitHub Pages when asked. Run `ci-setup` first |
| [`ci-result`](.github/actions/ci-result/action.yml) | Fails unless every planned job succeeded. Run it with `if: always()` |
| [`ci-environment`](.github/actions/ci-environment/action.yml) | Maps the branch to its environment, and says whether the run may deploy |
| [`ci-deploy-gate`](.github/actions/ci-deploy-gate/action.yml) | Waits while the target has too many deploys in progress |
| [`ci-superseded`](.github/actions/ci-superseded/action.yml) | Fails a re-run whose branch has moved on |

## Versions

Every release has a tag of its own, such as `1.2.3`, that never moves. The major tag, `v1`, names the release callers run, and only the owner moves it.

These are what a major version protects. Removing or renaming one, or changing what it means, takes a new major:

- the workflow's [inputs](#inputs), and the files under [Exceptions](#exceptions);
- the job names, `ci / Result` above all, except the OS and Node version in a Checks job's name;
- the permissions and secrets a caller passes;
- the actions' inputs and outputs.

A new [Ubuntu version](#the-ubuntu-version) is a minor release. It renames the Checks jobs, as a new Node version does, so require `ci / Result` and not a Checks job.

To release, copy `.env.local.template` to `.env.local` once and put a GitHub token in it. Then run this on an up-to-date `main`:

```bash
npm run release -- 1.2.3
```

It runs `verify`, writes the version and the changelog, commits and pushes both to `main` with the tag, makes the GitHub release and pushes a `release/1.2.3` branch. If `main` has required checks, you need the right to bypass them. When CI has passed on the new tag, point `v1` at it, and every caller runs it from then on:

```bash
npm run major 1.2.3
```

**To roll back**, run that second command with the version to go back to. A run that already failed on the bad release needs "Re-run all jobs": GitHub's "Re-run failed jobs" keeps the release it started with.

A prerelease (`npm run release:pre -- 1.3.0-0`) moves no major tag, and `npm run major` refuses it. To try one, pin its tag in one repo's caller, on a branch.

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
- [`self.yml`](.github/workflows/self.yml) calls the workflow by local path, so a pull request here runs the workflow it changes, and runs the actions on Ubuntu 24.04, `ubuntu-latest` and Windows. This repo publishes no package and has no docs, so `scripts/action-fixtures.ts` makes small repos to run those actions on. Only its `Action tests` jobs do that: require all of them here, besides `ci / Result`.

## License

BSD-3-Clause

---

Built for you with ❤️ on Bali! Find more great tools & templates on [my GitHub Profile](https://github.com/karmaniverous).

Need a team that builds like this? [John Galt Services](https://johngalt.id) gets it done fast, right, and for less than you'd expect.
