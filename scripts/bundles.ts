/**
 * Builds the committed action bundles: one self-contained ES module per
 * action, from its `src` entry point. Reads the source; writes nothing.
 *
 * @module
 */
import { join, resolve } from 'node:path';

import { build } from 'esbuild';

const root = resolve(import.meta.dirname, '..');

/** Each action's entry point. */
const entries: Readonly<Record<string, string>> = {
  'ci-deploy-gate': 'src/deployGate/index.ts',
  'ci-detect': 'src/detect/index.ts',
  'ci-environment': 'src/environment/index.ts',
  'ci-npm-audit': 'src/npmAudit/index.ts',
  'ci-result': 'src/result/index.ts',
  'ci-secret-scan': 'src/secretScan/index.ts',
  'ci-superseded': 'src/superseded/index.ts',
};

/** One action's bundle. */
export interface Bundle {
  /** Where it is committed. */
  path: string;
  /** Its text. */
  text: string;
}

/**
 * Build every action's bundle.
 *
 * @returns The bundles, with the same text on every OS.
 */
export const buildBundles = (): Promise<Bundle[]> =>
  Promise.all(
    Object.entries(entries).map(async ([action, entry]) => {
      const { outputFiles } = await build({
        absWorkingDir: root,
        entryPoints: [entry],
        alias: {
          '@actions/http-client': './src/actions/httpClientStub.ts',
          '@actions/http-client/lib/auth': './src/actions/httpClientStub.ts',
        },
        // Bundled CommonJS packages call require() for Node's own modules.
        banner: {
          js: "import { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);",
        },
        bundle: true,
        charset: 'utf8',
        format: 'esm',
        legalComments: 'inline',
        logLevel: 'warning',
        // jsonc-parser's main is UMD, whose require() calls can't be bundled.
        mainFields: ['module', 'main'],
        platform: 'node',
        target: 'node24',
        write: false,
      });
      return {
        path: join(root, '.github/actions', action, 'index.mjs'),
        text: outputFiles.map((f) => f.text).join(''),
      };
    }),
  );
