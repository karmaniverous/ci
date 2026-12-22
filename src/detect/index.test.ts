import { describe, expect, it } from 'vitest';

import { actionRunner } from '../testing/actionRunner.ts';
import { git, useGitRepos } from '../testing/gitRepo.ts';
import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';

const tempRepo = useTempRepos();
const gitRepo = useGitRepos(tempRepo);
const detect = actionRunner('ci-detect', tempRepo);

const runAction = async (
  files: RepoFiles,
  inputs: Record<string, string> = { 'package-commands': '["a", "b"]' },
) => {
  const root = await gitRepo({ '.nvmrc': '24', ...files });
  const result = await detect({
    cwd: root,
    inputs,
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
    const { code, sha, outputs } = await runAction(
      { 'package.json': { name: 'lib', scripts: { docs: 'typedoc' } } },
      {
        'package-commands': '["a", "b"]',
        'docs-commands': '["c"]',
        'node-versions': '["24.1.0"]',
        os: '["ubuntu-latest"]',
      },
    );
    expect(code).toBe(0);
    expect(outputs).toEqual({
      sha,
      shape: 'root',
      publishable: '["."]',
      'node-floor': '',
      'node-version': '24',
      matrix:
        '{"include":[{"os":"ubuntu-latest","node":"24.1.0","pack":true}]}',
      'package-script': '(\na\n)\n(\nb\n)',
      'docs-script': '(\nc\n)',
      jobs: '["scan","checks","docs"]',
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

  it('fails with an annotation and no outputs when an input is missing', async () => {
    const { code, stdout, outputs } = await runAction(
      { 'package.json': { name: 'lib' } },
      {},
    );
    expect(code).toBe(1);
    expect(stdout).toContain('::error::package-commands is required');
    expect(outputs).toEqual({});
  });
});
