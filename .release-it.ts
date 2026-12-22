/**
 * release-it config: the shared preset from `@karmaniverous/repo-tools`, for
 * a package that is tagged and gets a GitHub release, but isn't on npm.
 *
 * @module
 */
import { createReleaseItConfig } from '@karmaniverous/repo-tools/release-it';

export default createReleaseItConfig({ cwd: import.meta.dirname });
