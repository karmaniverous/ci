import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { git, useGitRepos } from '../testing/gitRepo.ts';
import { useStubServers } from '../testing/stubServer.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { parseTags, remoteTags } from './remoteTags.ts';

afterEach(() => {
  vi.unstubAllEnvs();
});

const tempRepo = useTempRepos();
const gitRepo = useGitRepos(tempRepo);
const startServer = useStubServers();

describe('parseTags', () => {
  it("takes git's own list, with the commit of both kinds of tag", async () => {
    const root = await gitRepo();
    await git(root, 'tag', '1.0.0');
    await git(root, 'tag', '-a', 'core/1.2.3', '-m', 'core');
    const commit = await git(root, 'rev-parse', 'HEAD');
    expect(parseTags(await git(root, 'ls-remote', '--tags', '.'))).toEqual([
      { name: '1.0.0', commit },
      { name: 'core/1.2.3', commit },
    ]);
  });

  it('is empty for a repo with no tags', () => {
    expect(parseTags('')).toEqual([]);
  });
});

describe('remoteTags', () => {
  it('signs in with the token alone, tries again, and fails when refused', async () => {
    const seen: string[][] = [];
    const url = await startServer(({ rawHeaders }, response) => {
      seen.push(
        rawHeaders.filter((_, i) => /^authorization$/i.test(rawHeaders[i - 1])),
      );
      response.statusCode = 403;
      response.end();
    });
    // What a checkout that keeps its credentials leaves.
    const home = await tempRepo({
      config: `[http "${url}/"]\n  extraheader = AUTHORIZATION: basic old\n`,
    });
    vi.stubEnv('GIT_CONFIG_GLOBAL', join(home, 'config'));
    await expect(
      remoteTags({
        server: url,
        repository: 'owner/repo',
        token: 'secret',
        retries: { delays: [0] },
      }),
    ).rejects.toThrow('403');
    const login = Buffer.from('x-access-token:secret').toString('base64');
    expect(seen).toEqual([[`basic ${login}`], [`basic ${login}`]]);
  });

  it('gives up on a server that never answers', async () => {
    const url = await startServer(() => undefined);
    await expect(
      remoteTags({
        server: url,
        repository: 'owner/repo',
        token: 'secret',
        retries: { delays: [] },
        timeout: 500,
      }),
    ).rejects.toThrow('git took over 0.5 seconds');
  });
});
