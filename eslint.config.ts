/**
 * ESLint config: the shared level from `@karmaniverous/repo-tools`, for the
 * kinds this package has. The committed action bundles are generated.
 *
 * @module
 */
import { createEslintConfig } from '@karmaniverous/repo-tools/eslint';

export default createEslintConfig({
  ignores: ['.github/actions/**'],
  maxLines: 300,
  tsconfigRootDir: import.meta.dirname,
});
