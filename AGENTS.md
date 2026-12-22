<!-- repo-tools: managed block start (do not edit) -->

## Shared gates

`npm run verify` is the one definition of green: run it before every push. It checks the synced files, formatting, lint, types and unused code, then tests and builds, and in a repository with workspaces runs each package's own `verify`. The scripts in `package.json` show exactly what it runs. Add this repository's own gates in `verify:repo`.

Every gate passes with zero errors and zero warnings. Never weaken a gate to pass it: fix the code. CI runs the commands that the repository's CI workflow lists.

Synced files are written by `npm run sync`. Edit only the lines outside a managed block; change shared content in `repo-tools` itself.

<!-- repo-tools: managed block end -->

## This repository

- After changing `src` or a runtime dependency, run `npm run bundle` and commit the bundles with the change.
- Refer to this repo's own actions and workflows only by `$/`. The one exception is `self.yml`, which calls the workflow by local path.
- Every action works on Linux and Windows. A change to one is exercised by the Action tests job in `self.yml`.
- Never print a secret the scan finds, or anything that could hold one.
- The README's Versions section lists the public contract: renaming or removing anything it names is a major release.
