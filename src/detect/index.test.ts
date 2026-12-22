import { mkdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';
import { run, runOrThrow } from '../tools/run.ts';

const tempRepo = useTempRepos();
const bundle = resolve('.github/actions/ci-detect/index.mjs');

/** Run the committed bundle as the runner does: inputs, event and outputs in the environment. */
const runAction = async (files: RepoFiles) => {
  const root = await tempRepo({ '.nvmrc': '24', ...files });
  const git = (...args: string[]) =>
    runOrThrow(
      'git',
      [
        ...['-c', 'user.name=ci', '-c', 'user.email=ci@example.invalid'],
        ...['-c', 'core.hooksPath=', ...args],
      ],
      { cwd: root },
    );
  await git('init');
  await git('add', '.');
  await git('commit', '-m', 'one');
  const runner = await tempRepo({
    'event.json': { pull_request: { base: { sha: 'abc' } } },
    output: '',
  });
  await mkdir(join(runner, 'temp'));
  const result = await run(process.execPath, [bundle], {
    cwd: root,
    env: {
      ...process.env,
      GITHUB_EVENT_NAME: 'pull_request',
      GITHUB_EVENT_PATH: join(runner, 'event.json'),
      GITHUB_OUTPUT: join(runner, 'output'),
      GITHUB_REF: 'refs/pull/1/merge',
      NODE_OPTIONS: '',
    },
  });
  return {
    ...result,
    sha: await git('rev-parse', 'HEAD'),
    output: await readFile(join(runner, 'output'), 'utf8'),
  };
};

describe('ci-detect', () => {
  it('sets its outputs from the repo and the event', async () => {
    const { code, sha, output } = await runAction({
      'package.json': { name: 'lib', ci: { os: ['ubuntu-latest'] } },
    });
    expect(code).toBe(0);
    const values = Object.fromEntries(
      [...output.matchAll(/^(.+)<<(\S+)\r?\n(.*)\r?\n\2$/gm)].map(
        ([, name, , value]) => [name, value],
      ),
    );
    expect(values).toEqual({
      sha,
      shape: 'root',
      publishable: '["."]',
      'node-floor': '',
      matrix: '{"include":[{"os":"ubuntu-latest","node":"24"}]}',
      'extra-checks': '{"include":[]}',
      checks: 'true',
      docs: 'false',
      'publish-docs': 'false',
      deploy: 'none',
      'scan-base': 'abc',
    });
  });

  it('fails with an annotation and no outputs on a bad config', async () => {
    const { code, stdout, output } = await runAction({
      'package.json': { name: 'lib', ci: { deploy: 'amplify' } },
    });
    expect(code).toBe(1);
    expect(stdout).toContain('::error::package.json ci key');
    expect(output).toBe('');
  });
});
