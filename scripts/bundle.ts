/**
 * `npm run bundle`: writes the committed action bundles. Run it after
 * changing `src` or a runtime dependency; `verify:repo` fails on a stale one.
 *
 * @module
 */
import { writeFile } from 'node:fs/promises';

import { buildBundles } from './bundles.ts';

for (const { path, text } of await buildBundles()) {
  await writeFile(path, text);
  process.stdout.write(`${path}\n`);
}
