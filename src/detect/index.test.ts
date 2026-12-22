import { describe, expect, it } from 'vitest';

import { actionRunner } from '../testing/actionRunner.ts';
import { git, useGitRepos } from '../testing/gitRepo.ts';
import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';

const tempRepo = useTempRepos();
const gitRepo = useGitRepos(tempRepo);
const detect = actionRunner('ci-detect', tempRepo);

const runAction = async (files: RepoFiles) => {
  const root = await gitRepo({ '.nvmrc': '24', ...files });
  const result = await detect({
    cwd: root,
    payload: { pull_request: { base: { ref: 'main', sha: 'abc' } } },
    env: {
      GITHUB_EVENT_NAME: 'pull_request',
      GITHUB_REF: 'refs/pull/1/merge',
    },
  });
  return { ...result, sha: await git(root, 'rev-parse', 'HEAD') };
};

describe('ci-detect', () => {
  it('sets its outputs from the repo and the event', async () => {
    const { code, sha, outputs } = await runAction({
      'package.json': { name: 'lib', ci: { os: ['ubuntu-latest'] } },
    });
    expect(code).toBe(0);
    expect(outputs).toEqual({
      sha,
      shape: 'root',
      publishable: '["."]',
      'node-floor': '',
      'node-version': '24',
      matrix: '{"include":[{"os":"ubuntu-latest","node":"24"}]}',
      'extra-checks': '{"include":[]}',
      jobs: '["scan","checks","pack"]',
      deploy: 'none',
      'scan-base': 'abc',
    });
  });

  it('switches workflow commands off around what the repo wrote', async () => {
    const { stdout } = await runAction({
      'package.json': { name: 'lib\n::error::forged' },
    });
    const lines = stdout.split(/\r?\n/);
    const stop = lines.findIndex((l) => l.startsWith('::stop-commands::'));
    const token = lines[stop].replace('::stop-commands::', '');
    const forged = lines.findIndex((l) => l.startsWith('::error::forged'));
    expect(token).toMatch(/^[0-9a-f-]{36}$/);
    expect(stop).toBeLessThan(forged);
    expect(forged).toBeLessThan(lines.indexOf(`::${token}::`));
  });

  it('fails with an annotation and no outputs on a bad config', async () => {
    const { code, stdout, outputs } = await runAction({
      'package.json': { name: 'lib', ci: { deploy: 'amplify' } },
    });
    expect(code).toBe(1);
    expect(stdout).toContain('::error::package.json ci key');
    expect(outputs).toEqual({});
  });
});
