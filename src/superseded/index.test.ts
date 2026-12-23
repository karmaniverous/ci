import { describe, expect, it } from 'vitest';

import { actionRunner } from '../testing/actionRunner.ts';
import { useStubApi } from '../testing/stubApi.ts';
import { useTempRepos } from '../testing/tempRepo.ts';

const superseded = actionRunner('ci-superseded', useTempRepos());

const startApi = useStubApi();

const rerun = (url: string, attempt = '2') =>
  superseded({
    inputs: { attempt, branch: 'release/a#b', sha: 'abc', token: 'secret' },
    env: { GITHUB_API_URL: url, GITHUB_REPOSITORY: 'owner/repo' },
  });

describe('ci-superseded', () => {
  it("passes a re-run of the branch's newest commit", async () => {
    const { url, requests } = await startApi(() => ({
      object: { sha: 'abc' },
    }));
    expect((await rerun(url)).code).toBe(0);
    expect(requests).toEqual([
      '/repos/owner/repo/git/ref/heads/release/a%23b Bearer secret',
    ]);
  });

  it.each(['2', '3'])(
    'fails attempt %s when the branch moved on, naming the newer commit',
    async (attempt) => {
      const { url } = await startApi(() => ({ object: { sha: 'def' } }));
      const { code, stdout } = await rerun(url, attempt);
      expect(stdout).toContain(
        '::error::release/a#b has moved on from abc to def',
      );
      expect(code).toBe(1);
    },
  );

  it('fails a re-run whose branch is gone', async () => {
    const { url } = await startApi(() => undefined);
    const { code, stdout } = await rerun(url);
    expect(stdout).toContain('::error::The branch release/a#b is gone');
    expect(code).toBe(1);
  });

  it('passes a first attempt without asking', async () => {
    const { url, requests } = await startApi(() => undefined);
    expect((await rerun(url, '1')).code).toBe(0);
    expect(requests).toEqual([]);
  });
});
