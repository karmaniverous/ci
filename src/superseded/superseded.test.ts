import { afterEach, describe, expect, it, vi } from 'vitest';

import { branchHead } from './superseded.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const lookup = (retries: number[]) =>
  branchHead({
    api: 'https://api.example',
    repository: 'owner/repo',
    branch: 'main',
    token: 'secret',
    retries: { delays: retries },
  });

describe('branchHead', () => {
  it('tries again when GitHub fails', async () => {
    const answer = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 502 }))
      .mockResolvedValueOnce(Response.json({ object: { sha: 'abc' } }));
    vi.stubGlobal('fetch', answer);
    await expect(lookup([0])).resolves.toBe('abc');
  });

  it.each([
    ['a refusal', new Response('', { status: 403 }), 'answered 403'],
    ['an answer with no commit', Response.json({}), 'branch main'],
  ])('fails on %s', async (_, response, message) => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(response));
    await expect(lookup([])).rejects.toThrow(message);
  });
});
