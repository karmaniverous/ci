# ci

The one CI for karmaniverous repos: a reusable workflow, and the actions it is built from. A repo calls it through one small file that [`@karmaniverous/repo-tools`](https://github.com/karmaniverous/repo-tools) writes, and keeps its settings in `package.json`.

> **Status: under construction.** The workflow has every job but Deploy. That follows before 1.0.0, with the caller file and the adoption guide.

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

Two things can't be set from a workflow:

- **Publishing docs** needs GitHub Pages set to deploy from GitHub Actions (Settings, Pages), and the `github-pages` environment to accept the release tags (Settings, Environments): GitHub lets only the default branch deploy there until you add the tag rules `*.*.*` and `*/*.*.*`.
- **GitHub Packages**: when the repo's `.npmrc` names `npm.pkg.github.com`, the install reads it with the run's own token, so the package must give the repo read access. For a package that can't, such as another organization's private one, add a `READ_PACKAGES_TOKEN` secret, which the install then uses instead. Either one outranks a token line for `npm.pkg.github.com` in the `.npmrc`. Give the secret a token that can only read packages, because dependencies' install scripts can see it. GitHub gives a pull request from a fork no secrets, and one from Dependabot only Dependabot's, so add it there too. `secrets: inherit` passes it on within one organization; a caller elsewhere passes it by name.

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

## Actions

The workflow's own actions work on Linux and Windows and can be used on their own. Each `action.yml` documents its inputs and outputs.

| Action                                                        | What it does                                                                           |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [`ci-detect`](.github/actions/ci-detect/action.yml)           | Plans a run. Takes its config from the `ci` key, or as JSON in its `config` input      |
| [`ci-secret-scan`](.github/actions/ci-secret-scan/action.yml) | Scans git history for secrets. Needs a checkout with `fetch-depth: 0`                  |
| [`ci-npm-audit`](.github/actions/ci-npm-audit/action.yml)     | Audits the lockfile's runtime dependencies                                             |
| [`ci-setup`](.github/actions/ci-setup/action.yml)             | Sets up Node with npm's cache and installs the repo                                    |
| [`ci-pack`](.github/actions/ci-pack/action.yml)               | Builds the repo and checks what it publishes. Run `ci-setup` first                     |
| [`ci-docs`](.github/actions/ci-docs/action.yml)               | Builds the docs site, and uploads it for GitHub Pages when asked. Run `ci-setup` first |
| [`ci-result`](.github/actions/ci-result/action.yml)           | Fails unless every planned job succeeded. Run it with `if: always()`                   |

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
