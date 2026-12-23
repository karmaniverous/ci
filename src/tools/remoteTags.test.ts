import { createServer } from 'node:http';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { git, useGitRepos } from '../testing/gitRepo.ts';
import { useTempRepos } from '../testing/tempRepo.ts';
import { parseTags, remoteTags } from './remoteTags.ts';

const servers: ReturnType<typeof createServer>[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  for (const server of servers.splice(0)) server.close();
});

const tempRepo = useTempRepos();
const gitRepo = useGitRepos(tempRepo);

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
    const server = createServer(({ rawHeaders }, response) => {
      seen.push(
        rawHeaders.filter((_, i) => /^authorization$/i.test(rawHeaders[i - 1])),
      );
      response.statusCode = 403;
      response.end();
    });
    servers.push(server);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    if (typeof address !== 'object' || address === null)
      throw new Error('no address');
    const url = `http://127.0.0.1:${String(address.port)}`;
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
});
