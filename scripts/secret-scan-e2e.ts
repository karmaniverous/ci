/**
 * Proves the secret scan end to end, with the real TruffleHog and no real
 * secret: a scratch repo holds two made-up tokens, a custom detector finds
 * them, and a local server stands in for the provider, accepting one and
 * refusing the other. Writes only to a temp directory, which it removes.
 *
 * @module
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { scanSecrets } from '../src/secretScan/scan.ts';
import { trufflehog } from '../src/tools/pins.ts';
import { runOrThrow } from '../src/tools/run.ts';
import { toolPath } from './tool.ts';

const token = (state: 'live' | 'dead') => `citest_${state}${'0'.repeat(12)}`;

/** A provider that accepts only the live token; resolves to its URL. */
const startProvider = async () => {
  const server = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => {
      body += chunk.toString();
    });
    request.on('end', () => {
      response.statusCode = body.includes(token('live')) ? 200 : 403;
      response.end();
    });
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert(typeof address === 'object' && address !== null);
  return { server, url: `http://127.0.0.1:${String(address.port)}/` };
};

const scratch = await mkdtemp(join(tmpdir(), 'ci-secret-scan-e2e-'));
const { server, url } = await startProvider();
try {
  const root = join(scratch, 'repo');
  await mkdir(root);
  const git = (...args: string[]) => runOrThrow('git', args, { cwd: root });
  const commit = async (file: string, text: string) => {
    await writeFile(join(root, file), text);
    await git('add', '.');
    await git(
      ...['-c', 'user.name=ci', '-c', 'user.email=ci@example.invalid'],
      ...['-c', 'core.hooksPath=', 'commit', '-m', file],
    );
    return git('rev-parse', 'HEAD');
  };
  await git('init');
  const live = await commit('live.txt', token('live'));
  await commit('dead.txt', token('dead'));
  await git('rm', 'live.txt');

  const config = join(scratch, 'detectors.yml');
  await writeFile(
    config,
    `detectors:
  - name: ci-test
    keywords: [citest]
    regex:
      token: 'citest_[a-z0-9]{16}'
    verify:
      - endpoint: ${url}
        unsafe: true
        successRanges: ['200-200']
`,
  );
  const command = await toolPath(trufflehog, scratch);
  const scan = async (base = '') =>
    (
      await scanSecrets({
        command,
        root,
        base,
        excludeFile: '.trufflehog-exclude',
        scratch,
        extraArgs: [`--config=${config}`],
      })
    )
      .map(({ file, verified }) => `${file} ${verified ? 'live' : 'dead'}`)
      .sort();

  assert.deepEqual(await scan(), ['dead.txt dead', 'live.txt live']);
  assert.deepEqual(await scan(live), ['dead.txt dead']);
  await writeFile(join(root, '.trufflehog-exclude'), String.raw`^live\.txt$`);
  assert.deepEqual(await scan(), ['dead.txt dead']);
  process.stdout.write('secret scan: ok\n');
} finally {
  server.close();
  await rm(scratch, { recursive: true, force: true });
}
