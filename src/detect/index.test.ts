import { describe, expect, it } from 'vitest';

import { actionRunner } from '../testing/actionRunner.ts';
import { git, useGitRepos } from '../testing/gitRepo.ts';
import { useStubApi } from '../testing/stubApi.ts';
import { type RepoFiles, useTempRepos } from '../testing/tempRepo.ts';

const tempRepo = useTempRepos();
const gitRepo = useGitRepos(tempRepo);
const detect = actionRunner('ci-detect', tempRepo);
const startApi = useStubApi();

const runAction = async (
  files: RepoFiles,
  inputs: Record<string, string> = { 'package-commands': '["a", "b"]' },
) => {
  const root = await gitRepo({ '.nvmrc': '24', ...files });
  const result = await detect({
    cwd: root,
    inputs: { 'once-per-release': 'false', ...inputs },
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
        os: '["linux"]',
      },
    );
    expect(code).toBe(0);
    expect(outputs).toEqual({
      sha,
      shape: 'root',
      publishable: '["."]',
      'node-floor': '',
      'node-version': '24',
      matrix: '{"include":[{"os":"ubuntu-24.04","node":"24.1.0","pack":true}]}',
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

  it.each([
    ['true', '["scan"]', '::notice::This commit is the release 1.2.3'],
    ['false', '["scan","checks"]', ''],
  ])(
    'with once-per-release %s, plans %s for a push of a tagged commit to main',
    async (oncePerRelease, jobs, notice) => {
      const root = await gitRepo({
        'package.json': { name: 'lib', version: '1.2.3' },
        '.nvmrc': '24',
        '.github/workflows/ci.yml': "on: { push: { tags: ['*.*.*'] } }",
      });
      const sha = await git(root, 'rev-parse', 'HEAD');
      const { url, requests } = await startApi((path) =>
        path.includes('/ref/')
          ? { object: { sha: 'tag-object', type: 'tag' } }
          : { object: { sha, type: 'commit' } },
      );
      const { code, stdout, outputs } = await detect({
        cwd: root,
        inputs: {
          'package-commands': '["a"]',
          'once-per-release': oncePerRelease,
          token: 'secret',
        },
        env: {
          GITHUB_API_URL: url,
          GITHUB_EVENT_NAME: 'push',
          GITHUB_REF: 'refs/heads/main',
          GITHUB_REPOSITORY: 'owner/repo',
          GITHUB_WORKFLOW_REF:
            'owner/repo/.github/workflows/ci.yml@refs/heads/main',
        },
      });
      expect(code).toBe(0);
      expect(outputs.jobs).toBe(jobs);
      expect(stdout).toContain(notice);
      expect(requests).toEqual(
        notice === ''
          ? []
          : [
              '/repos/owner/repo/git/ref/tags/1.2.3 Bearer secret',
              '/repos/owner/repo/git/tags/tag-object Bearer secret',
            ],
      );
    },
  );
});
