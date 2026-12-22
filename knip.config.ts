/**
 * knip config: the shared preset from `@karmaniverous/repo-tools`, plus each
 * action's entry point and the scripts.
 *
 * @module
 */
import { createKnipConfig } from '@karmaniverous/repo-tools/knip';

export default createKnipConfig({
  root: import.meta.dirname,
  overrides: {
    '.': {
      entry: [
        'src/*/index.ts',
        'src/actions/httpClientStub.ts',
        'scripts/*.ts',
      ],
      project: ['scripts/**/*.ts'],
    },
  },
});
