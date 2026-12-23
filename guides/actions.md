# Using the actions from another repo or organization

The [README](https://github.com/karmaniverous/ci#readme) describes the workflow. This guide is for a repo or an organization that writes workflows of its own: how to refer to the actions, what each one needs, and complete examples to start from.

- [Workflow or actions?](#workflow-or-actions)
- [Before the first run](#before-the-first-run)
- [What each action needs](#what-each-action-needs)
- [A CI workflow of your own](#a-ci-workflow-of-your-own)
- [Private packages](#private-packages)
- [A deploy workflow](#a-deploy-workflow)
- [Replacing an in-house CI](#replacing-an-in-house-ci)

## Workflow or actions?

**Call the workflow** when its jobs are the ones you want. Any repo on GitHub can, with the [README's caller](https://github.com/karmaniverous/ci#adopting) and two changes:

- `secrets: inherit` is for callers in the same organization or enterprise. Name the one secret the workflow takes instead, if you use it:

  ```yaml
  secrets:
    READ_PACKAGES_TOKEN: ${{ secrets.READ_PACKAGES_TOKEN }}
  ```

- Add every branch you keep, such as `dev`, to `on.push.branches`. A pull request runs whatever its base branch is.

**Use the actions** in a workflow of your own when you need something the workflow has no input for: a job of your own that `Result` must wait for, another permission, or a sign-in before the checks. An organization with several such repos keeps that workflow in one repo, as `on: workflow_call`, and its repos call it as they would this one.

A repo can do both: call the workflow for its checks, and have a [deploy workflow](#a-deploy-workflow) of its own.

## Before the first run

**The organization's Actions policy** (Settings, Actions, General) must allow the actions, or the run doesn't start. If it allows only selected ones, add `karmaniverous/ci/*` to the list (if a run still says an action isn't allowed, add the path it names), and turn on "Allow actions created by GitHub": the workflow, `ci-setup` and `ci-docs` use `actions/*`.

**The version** follows the `@`:

| Reference | You run |
| --- | --- |
| `@v1` | the current 1.x release, updated for you; what a caller normally uses |
| `@1.0.0` | that release, for good |
| `@<full commit SHA>` | that commit, for good |

If a policy requires every action to be pinned to a full SHA, pinning these isn't enough: `ci-setup`, `ci-docs` and this repo's workflow use `actions/*` by tag, and the policy covers those too. Write a workflow of your own, with steps of your own in place of those two. The other eight use no other action. Or keep them, and lock that workflow's actions with [`gh actions-lock`](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles), which covers the actions inside them too.

Use one version for all the actions of a workflow: outputs of one are inputs of another. [Versions](https://github.com/karmaniverous/ci#versions) lists what a major version protects.

**Permissions** only shrink on the way down. A workflow that is called can use no more than its caller grants, and a run whose called workflow asks for more doesn't start. So the caller grants the most any job needs, and each job takes its own share. The next table has what each action needs.

**Secrets** go only to the workflow that is called directly. If that one calls another, it must pass them on. An environment's secrets reach only a job that names the `environment`, in the called workflow, and the caller must still pass them: with `secrets: inherit`, or from another organization by name, which the called workflow then declares. A secret that nobody passes is an empty string, with no error.

## What each action needs

All of them are tested on `ubuntu-24.04`, `ubuntu-latest` and `windows-latest`. Refer to one as `karmaniverous/ci/.github/actions/<name>@v1`. Each `action.yml`, linked here, is the full list of inputs and outputs.

| Action | Must run first | Permissions | Required inputs | Outputs |
| --- | --- | --- | --- | --- |
| [`ci-detect`](../.github/actions/ci-detect/action.yml) | checkout | `contents: read` | `package-commands` | `sha`, `matrix`, `package-script`, `docs-script`, `jobs`, `scan-base`, `node-version`, `node-floor`, `shape`, `publishable` |
| [`ci-secret-scan`](../.github/actions/ci-secret-scan/action.yml) | checkout with `fetch-depth: 0` | `contents: read` |  | `verified`, `unverified` |
| [`ci-npm-audit`](../.github/actions/ci-npm-audit/action.yml) | checkout | `contents: read` |  |  |
| [`ci-setup`](../.github/actions/ci-setup/action.yml) | checkout | `contents: read`, and `packages: read` to install from GitHub Packages | `node-version` |  |
| [`ci-pack`](../.github/actions/ci-pack/action.yml) | `ci-setup`, the build | none of its own, or `packages: read` to install from GitHub Packages |  |  |
| [`ci-docs`](../.github/actions/ci-docs/action.yml) | `ci-setup` | none of its own | `script` |  |
| [`ci-result`](../.github/actions/ci-result/action.yml) | every other job | none | `needs`, `planned` |  |
| [`ci-environment`](../.github/actions/ci-environment/action.yml) | nothing | none | `environments` | `branch`, `environment`, `deploy` |
| [`ci-deploy-gate`](../.github/actions/ci-deploy-gate/action.yml) | whatever its command needs | none of its own | `command`, `limit` | `timed-out` |
| [`ci-superseded`](../.github/actions/ci-superseded/action.yml) | nothing | `contents: read` |  |  |

`contents: read` is what `actions/checkout` needs, except in `ci-superseded`, which reads the branch from GitHub itself. The actions that read the repo take a `working-directory`, for a repo checked out somewhere other than the workspace's root.

Some things the inputs don't say:

- **`ci-detect`** needs a Node version from `engines.node`, `.nvmrc` or `node-versions`, and an `engines.node` must set a lowest one. It applies the [README's rules](https://github.com/karmaniverous/ci#inputs) for its inputs, so a repo with a root `docs` script must pass `docs-commands` (`'[]'` for none), and one without it must not. It fails on a workflow in the repo that still refers to a repo named `gha-workflows`, whoever owns it. Its `jobs` output follows the event: on `schedule` it is `scan` alone, and `publish-docs` is there only on a regular release tag. With `once-per-release: true`, it is `scan` alone for a push to a branch of a commit that is [a release](https://github.com/karmaniverous/ci#one-full-run-per-release), when the workflow that started the run also runs on the release's tag.
- **`ci-secret-scan`** downloads TruffleHog from its GitHub release and checks its hash, for Linux on x64 and arm64 and Windows on x64. It fails on a shallow checkout. A live secret fails the step. To only report for a while, set `continue-on-error: true` on it.
- **`ci-npm-audit`** covers runtime dependencies, and only high and critical advisories. It has no report on devDependencies: run `npm audit` in a step of its own if you want one.
- **`ci-setup`** doesn't read `.nvmrc`: pass the version, or `ci-detect`'s `node-version`. It is for npm only, with a `package-lock.json` or `npm-shrinkwrap.json`. It runs `npm ci` and installs no global tools, so call a CLI with `npx` or from an npm script, or install it in a step after this one. The [token](#private-packages) goes to the install only.
- **`ci-pack`** runs the `repo-tools` the repo has installed, so the repo needs [`@karmaniverous/repo-tools`](https://github.com/karmaniverous/repo-tools) as a devDependency.
- **`ci-docs`** only uploads the site. Publishing it takes a job with `actions/deploy-pages`, `pages: write` and `id-token: write`, as in [this repo's workflow](../.github/workflows/ci.yml).
- **`ci-environment`** goes by the event: the branch pushed, the base branch of a pull request, or the branch chosen under "Run workflow". It doesn't see a `ref` input of your own.
- **`ci-deploy-gate`** treats its command's failure as a failure, not as a busy target. To let the deploy go on when counting fails, have the command print only `0` then: `n=$(./scripts/count-deploys.sh) || n=0; echo "$n"`.

## A CI workflow of your own

The same jobs as this repo's workflow without the docs, in a repo that other repos call, here `acme/ci`:

```yaml
# acme/ci/.github/workflows/ci.yml
name: ci

on:
  workflow_call:
    inputs:
      # Not required here: ci-detect refuses a caller that leaves it out. If
      # GitHub did, no job would start, and a required check would wait for ever.
      package-commands:
        type: string
        required: false
      docs-commands:
        type: string
        required: false
    secrets:
      READ_PACKAGES_TOKEN:
        required: false

permissions: {}

jobs:
  detect:
    name: Detect
    runs-on: ubuntu-24.04
    permissions:
      contents: read
    outputs:
      sha: ${{ steps.detect.outputs.sha }}
      matrix: ${{ steps.detect.outputs.matrix }}
      package-script: ${{ steps.detect.outputs.package-script }}
      jobs: ${{ steps.detect.outputs.jobs }}
      scan-base: ${{ steps.detect.outputs.scan-base }}
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - id: detect
        uses: karmaniverous/ci/.github/actions/ci-detect@v1
        with:
          package-commands: ${{ inputs.package-commands }}
          docs-commands: ${{ inputs.docs-commands }}

  scan:
    name: Scan
    needs: detect
    if: contains(fromJSON(needs.detect.outputs.jobs), 'scan')
    runs-on: ubuntu-24.04
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ needs.detect.outputs.sha }}
          fetch-depth: 0
          persist-credentials: false
      - uses: karmaniverous/ci/.github/actions/ci-secret-scan@v1
        with:
          base: ${{ needs.detect.outputs.scan-base }}
      - if: ${{ !cancelled() }}
        uses: karmaniverous/ci/.github/actions/ci-npm-audit@v1

  checks:
    name: Checks (${{ matrix.os }}, Node ${{ matrix.node }})
    needs: detect
    if: contains(fromJSON(needs.detect.outputs.jobs), 'checks')
    runs-on: ${{ matrix.os }}
    strategy:
      fail-fast: false
      matrix: ${{ fromJSON(needs.detect.outputs.matrix) }}
    permissions:
      contents: read
      packages: read
    steps:
      - uses: actions/checkout@v7
        with:
          ref: ${{ needs.detect.outputs.sha }}
          persist-credentials: false
      - uses: karmaniverous/ci/.github/actions/ci-setup@v1
        with:
          node-version: ${{ matrix.node }}
          token: ${{ secrets.READ_PACKAGES_TOKEN || github.token }}
      # GitHub drops a job output that holds a secret's value, and an empty
      # script would pass.
      - if: needs.detect.outputs.package-script == ''
        shell: bash
        run: |
          echo "::error::The package commands didn't reach this job."
          exit 1
      # Your own sign-in or services go here.
      - run: ${{ needs.detect.outputs.package-script }}
        shell: bash
      - if: matrix.pack
        uses: karmaniverous/ci/.github/actions/ci-pack@v1
        with:
          token: ${{ secrets.READ_PACKAGES_TOKEN || github.token }}

  result:
    name: Result
    needs: [detect, scan, checks]
    if: always()
    runs-on: ubuntu-24.04
    permissions: {}
    steps:
      - uses: karmaniverous/ci/.github/actions/ci-result@v1
        with:
          needs: ${{ toJSON(needs) }}
          planned: ${{ needs.detect.outputs.jobs }}
```

A repo calls it with a file of its own:

```yaml
# .github/workflows/ci.yml
name: CI

on:
  pull_request:
  push:
    branches: [main, dev, 'release/**']
  schedule:
    - cron: '17 3 * * 1'
  workflow_dispatch:

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

permissions:
  contents: read
  packages: read

jobs:
  ci:
    uses: acme/ci/.github/workflows/ci.yml@v1
    secrets: inherit
    with:
      package-commands: '["npm run verify"]'
```

- It tests on Linux and Windows, at the Node floor, and at `.nvmrc`'s version when its major is another one. For other choices, give the workflow `os` and `node-versions` inputs and pass them to `ci-detect`: `os: '["linux"]'` is Linux only. `linux` is Ubuntu 24.04, also when `ubuntu-latest` has moved on; name a runner instead, such as `ubuntu-26.04` or `ubuntu-latest`, to [test on another version](../README.md#the-ubuntu-version). The matrix covers the `checks` job only: the others run where their own `runs-on` says.
- `Result` fails when a planned job isn't among its `needs`. This workflow has no docs job, so a repo with a `docs` script passes `docs-commands: '[]'`; list the command that builds them under `package-commands` to check them. To publish them, add the `docs` and `publish-docs` jobs from [this repo's workflow](../.github/workflows/ci.yml), and both to `result`'s `needs`.
- `contains(fromJSON(…jobs), '…')` is what keeps the weekly schedule to the scan. A job of your own needs a condition of its own, such as `github.event_name != 'schedule'`. List it in `result`'s `needs`, where its failure counts, planned or not.
- Require one check: `ci / Result`, the calling job's name and then the called one's.
- If `acme/ci` is private, allow the organization's repos to use it (its Settings, Actions, General, Access). Only private repos can then call it: a public repo needs a public one. Either way, `acme/ci` needs the `v1` tag its callers name.

## Private packages

**Installing.** `ci-setup` gives its `token` to `npm ci` when the repo's root `.npmrc` names `npm.pkg.github.com`:

```ini
@acme:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

The second line is for local use, and can stay: in CI `ci-setup`'s token outranks it. The run's own token, the default, reads a package when the job has `packages: read` and the package's settings ("Manage Actions access") give the repo access. For any other, pass a secret: a classic personal access token with only `read:packages`, since GitHub Packages takes no fine-grained one. Add it to Dependabot's secrets too. A pull request from a fork gets no secrets.

**The pack check.** `repo-tools pack-check` installs each tarball in a scratch folder. If a package you publish depends on a private one, that install needs the registry and a token too. Pass `ci-pack` the same `token` as `ci-setup`: it goes to the pack check on the same condition, but has no default, so without it npm's own config applies. `repo-tools` 0.2.0 or later also passes on the registry lines of the root `.npmrc`. An older one doesn't. The packages under test run in the same step, so they can read the token: give it nothing but `read:packages`.

For a registry other than GitHub Packages, let the `.npmrc` name a variable, such as `//npm.acme.dev/:_authToken=${ACME_NPM_TOKEN}`, and set it in the job's `env`: both installs read it, and so does everything else in the job.

**The audit** asks npm's public registry, which has no advisories for private packages. Their names and versions are part of what it asks.

## A deploy workflow

The README's [Deploying](https://github.com/karmaniverous/ci#deploying) explains the three deploy actions. This is the same workflow for an organization's repos to call, with a branch per environment and a checked deploy:

```yaml
# acme/ci/.github/workflows/deploy.yml
name: deploy

on:
  workflow_call:
    inputs:
      environments:
        description: Branch patterns to environments, as JSON.
        type: string
        default: |
          { "main": "prod", "dev": "dev", "release/**": "test", "preview/*": "*" }
      deploy-command:
        type: string
        required: true
    secrets:
      READ_PACKAGES_TOKEN:
        required: false

permissions: {}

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
          environments: ${{ inputs.environments }}

  deploy:
    needs: plan
    if: needs.plan.outputs.deploy == 'true'
    runs-on: ubuntu-24.04
    # Brings the environment's own secrets, variables and approval rules.
    environment: ${{ needs.plan.outputs.environment }}
    concurrency:
      group: deploy-${{ needs.plan.outputs.environment }}
      queue: max
    permissions:
      contents: read
      packages: read
      id-token: write
    steps:
      - uses: actions/checkout@v7
        with:
          persist-credentials: false
      - uses: karmaniverous/ci/.github/actions/ci-setup@v1
        with:
          node-version: '24'
          token: ${{ secrets.READ_PACKAGES_TOKEN || github.token }}
      # Sign in to the cloud here: id-token lets a role trust this run.
      - uses: karmaniverous/ci/.github/actions/ci-deploy-gate@v1
        with:
          # In the calling repo, and executable. Leave this step out if the
          # target has no limit.
          command: ./scripts/count-deploys.sh
          limit: 8
      - uses: karmaniverous/ci/.github/actions/ci-superseded@v1
      - run: ${{ inputs.deploy-command }}
        shell: bash
        # A secret reaches the command only if it is listed here.
        env:
          STAGE: ${{ needs.plan.outputs.environment }}
```

To deploy only what passed its checks, call both workflows from one file. With the `on` and `concurrency` blocks of [the caller above](#a-ci-workflow-of-your-own), and every branch that deploys under `push`:

```yaml
permissions:
  contents: read
  packages: read
  id-token: write

jobs:
  ci:
    uses: acme/ci/.github/workflows/ci.yml@v1
    secrets: inherit
    with:
      package-commands: '["npm run verify"]'
  deploy:
    needs: ci
    uses: acme/ci/.github/workflows/deploy.yml@v1
    secrets: inherit
    with:
      deploy-command: npm run deploy
```

A pull request, a tag and the weekly schedule deploy nothing, because `ci-environment` gives them `deploy` false.

- **Order.** Everything slow or waiting comes before `ci-superseded`, and only the deploy after it.
- **One branch, one run at a time.** Keep the caller's `concurrency` group: it makes a branch's runs wait for each other, so an older commit can't deploy after a newer one whose checks were faster. It never stops a branch's run that has started. Of the runs still waiting, GitHub keeps only the newest, which has the others' commits. Without the group, pass `attempt: 2` to `ci-superseded`, which then checks first attempts too.
- **Cloud sign-in.** With `environment:` on the job, the subject of its OIDC token ends in `:environment:<name>`, not in the branch, as in `repo:<owner>/<repo>:environment:<name>`. In a newer repo the subject also [holds the owner's and repo's IDs](https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims). A cloud role that trusts a branch needs its trust policy changed before the first deploy.
- **Checks that need an environment's settings.** `ci-environment` gives a pull request its base branch's environment, with `deploy` false. A branch no pattern matches gets an empty name, so choose the one to check it against: `${{ needs.plan.outputs.environment || 'dev' }}`. Use the name to choose settings that aren't secret, and don't put it in that job's `environment:`, which would hand the environment's secrets to the pull request's code.
- **A `ref` input.** If "Run workflow" takes a `ref` to deploy, `ci-environment` still answers for the branch the run started from, and `ci-superseded` compares that branch. Pass `ci-superseded` the `branch` and `sha` you checked out. It is simpler to have no such input: start the run from the branch to deploy.

## Replacing an in-house CI

1. **Map each step** of the old workflow to an action in the [table](#what-each-action-needs), and keep the steps that have none. Check names, exception files and secret names are the ones other settings depend on, so list those first.
2. **Move the exceptions** to the [two files](https://github.com/karmaniverous/ci#exceptions) these actions read, or pass your file's name as `exclude-file` or `exceptions-file`. The audit's file is checked strictly: an unknown key, a duplicate, or a date that isn't `YYYY-MM-DD` fails.
3. **Try it in one repo.** Pin that repo's caller to a branch of the new workflow, and open a pull request. To see the full-history secret scan before it can block `main`, start a run by hand from the branch ("Run workflow" needs the file on the default branch first, with a `workflow_dispatch` trigger), or put `continue-on-error: true` on the scan for the first days.
4. **Change the required check** to `ci / Result` once it has passed there. While a repo still requires an old name, its pull requests wait for a check that never comes.
5. **Then remove** the old actions and the tools only they used.
