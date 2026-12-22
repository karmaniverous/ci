/**
 * `npm run major <version>`: points the major tag every caller follows at a
 * released version, forward or back. Pushes to `origin`.
 *
 * @module
 */
import { resolve } from 'node:path';

import { messageOf } from '../src/actions/messageOf.ts';
import { moveMajorTag } from '../src/release/majorTag.ts';

const [version = ''] = process.argv.slice(2);
try {
  const { tag, commit } = await moveMajorTag(
    resolve(import.meta.dirname, '..'),
    version,
  );
  process.stdout.write(`${tag} is now ${version} (${commit})\n`);
} catch (error) {
  process.stderr.write(`${messageOf(error)}\n`);
  process.exitCode = 1;
}
