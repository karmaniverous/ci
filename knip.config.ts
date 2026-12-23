/**
 * knip config: the shared preset from `@karmaniverous/repo-tools`, plus each
 * action's entry point and the end-to-end checks.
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
        // Run by self.yml, in a string knip doesn't read.
        'scripts/*-e2e.ts',
      ],
    },
  },
});
