/**
 * Proves the secret scan end to end, with the real TruffleHog and no real
 * secret: a scratch repo holds made-up tokens, a custom detector finds
 * them, and a local server stands in for the provider, accepting the
 * live ones and refusing the dead one. Writes only to a temp directory, which it removes.
 *
 * @module
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { scanSecrets } from '../src/secretScan/scan.ts';
import { git as gitIn } from '../src/testing/gitRepo.ts';
import { trufflehog } from '../src/tools/pins.ts';
import { run } from '../src/tools/run.ts';
import { toolPath } from './tool.ts';

const bundle = resolve('.github/actions/ci-secret-scan/index.mjs');

/** A file only a merge commit adds; the no-break space is easy to lose. */
const merged = '\u00a0merged.txt';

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
  const git = (...args: string[]) => gitIn(root, ...args);
  const commit = async (file: string, text: string) => {
    await writeFile(join(root, file), text);
    await git('add', '.');
    await git('commit', '-m', file);
    return git('rev-parse', 'HEAD');
  };
  await git('init');
  const live = await commit('live.txt', token('live'));
  await commit('dead.txt', token('dead'));
  await git('rm', 'live.txt');
  await commit('.gitignore', '');
  const beforeMerge = await git('rev-parse', 'HEAD');
  await git('checkout', '-b', 'topic');
  await commit('topic.txt', 'topic');
  await git('checkout', '-b', 'merger', beforeMerge);
  await git('merge', '--no-ff', '--no-commit', 'topic');
  await commit(merged, token('live'));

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

  assert.deepEqual(await scan(), [
    'dead.txt dead',
    'live.txt live',
    `${merged} live`,
  ]);
  assert.deepEqual(await scan(live), ['dead.txt dead', `${merged} live`]);
  assert.deepEqual(await scan(beforeMerge), [`${merged} live`]);
  await writeFile(
    join(root, '.trufflehog-exclude'),
    String.raw`^(live|.?merged)\.txt$`,
  );
  assert.deepEqual(await scan(), ['dead.txt dead']);
  await rm(join(root, '.trufflehog-exclude'));

  // The action downloads its own TruffleHog, so it runs only where that works.
  if (process.env.TRUFFLEHOG_BIN === undefined) {
    const { code, stdout } = await run(process.execPath, [bundle], {
      cwd: root,
      env: {
        ...process.env,
        GITHUB_OUTPUT: '',
        'INPUT_CONFIG-FILE': config,
        'INPUT_EXCLUDE-FILE': '.trufflehog-exclude',
      },
    });
    assert.equal(code, 1);
    assert.match(
      stdout,
      /^::error file=\u00a0merged\.txt,line=1::Live secret/m,
    );
    assert.match(stdout, /^::warning::1 possible secret/m);
    assert(!stdout.includes('citest_'), 'the log holds a secret');
    process.stdout.write('ci-secret-scan action: ok\n');
  }

  process.stdout.write('secret scan: ok\n');
} finally {
  server.close();
  await rm(scratch, { recursive: true, force: true });
}
