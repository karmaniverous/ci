/**
 * release-it config: the shared preset from `@karmaniverous/repo-tools`, for
 * a package that is tagged and gets a GitHub release, but isn't on npm. The
 * overrides are what the next `repo-tools` generates by itself.
 *
 * @module
 */
import { createReleaseItConfig } from '@karmaniverous/repo-tools/release-it';

export default createReleaseItConfig({
  cwd: import.meta.dirname,
  overrides: {
    github: { releaseName: "${name.split('/').pop()}@${version}" },
    hooks: {
      'after:release': [
        'git switch -c release/${version}',
        'git push -u origin release/${version}',
        'git switch ${branchName}',
      ],
    },
  },
});
