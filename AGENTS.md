<!-- repo-tools: managed block start (do not edit) -->

## Shared gates

`repo-tools verify` (`npm run verify`) is the one definition of green: run it before every push. It runs, in order:

1. `repo-tools sync --check`: the synced files match what the installed `repo-tools` writes. Fix a difference with `repo-tools sync`, never by hand.
2. At the root: `format:check`, `lint`, `typecheck`, `knip`, `docs`.
3. In each package, in workspace build order: `lint`, `typecheck`, `test`, `build`.
4. The pack check, for each publishable package.
5. `verify:repo`, this repository's own extra gates: add checks of its own there.

Every gate passes with zero errors and zero warnings. Never weaken a gate to pass it: fix the code. CI runs the same gates on Linux and Windows.

Synced files are written by `repo-tools sync`. Edit only the lines outside a managed block; change shared content in `repo-tools` itself.

<!-- repo-tools: managed block end -->

## This repository

- After changing `src` or a runtime dependency, run `npm run bundle` and commit the bundles with the change.
- Refer to this repo's own actions and workflows only by `$/`. The one exception is `self.yml`, which calls the workflow by local path.
- Every action works on Linux and Windows. A change to one is exercised by the Action tests job in `self.yml`.
- Never print a secret the scan finds, or anything that could hold one.
- The `ci` keys, the job names, and the actions' inputs and outputs are the public contract: renaming or removing one is a major release.
