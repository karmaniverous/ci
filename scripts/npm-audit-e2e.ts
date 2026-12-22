/**
 * Runs the built ci-npm-audit action against a scratch repo with a critical
 * advisory and an `.npmrc` that would hide it. Asks npm's registry.
 *
 * @module
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { run } from '../src/tools/run.ts';

const root = await mkdtemp(join(tmpdir(), 'ci-npm-audit-e2e-'));
try {
  const manifest = {
    name: 'vulnerable',
    version: '1.0.0',
    dependencies: { minimist: '1.2.0' },
  };
  const lock = {
    name: manifest.name,
    version: manifest.version,
    lockfileVersion: 3,
    requires: true,
    packages: {
      '': manifest,
      'node_modules/minimist': { version: '1.2.0' },
    },
  };
  await writeFile(join(root, 'package.json'), JSON.stringify(manifest));
  await writeFile(join(root, 'package-lock.json'), JSON.stringify(lock));
  await writeFile(join(root, '.npmrc'), 'offline=true\naudit=false\n');

  const { code, stdout } = await run(
    process.execPath,
    [resolve('.github/actions/ci-npm-audit/index.mjs')],
    {
      cwd: root,
      env: {
        ...process.env,
        'INPUT_EXCEPTIONS-FILE': '.npm-audit-exceptions.json',
        'INPUT_WORKING-DIRECTORY': '.',
      },
    },
  );
  assert.match(stdout, /^::error.*GHSA-xvch-5gv4-984h/m);
  assert.equal(code, 1);
  process.stdout.write('npm audit: ok\n');
} finally {
  await rm(root, { recursive: true, force: true });
}
