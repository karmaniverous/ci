import { afterEach, describe, expect, it, vi } from 'vitest';

import { refCommit } from './githubRef.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

const lookup = (retries: number[], kind: 'branch' | 'tag' = 'branch') =>
  refCommit(
    {
      api: 'https://api.example',
      repository: 'owner/repo',
      token: 'secret',
      retries: { delays: retries },
    },
    kind,
    kind === 'branch' ? 'main' : 'core/1.2.3',
  );

const answers = (...responses: Response[]) => {
  const answer = vi.fn<typeof fetch>();
  for (const response of responses) answer.mockResolvedValueOnce(response);
  vi.stubGlobal('fetch', answer);
  return answer;
};

describe('refCommit', () => {
  it('tries again when GitHub fails', async () => {
    answers(
      new Response('', { status: 502 }),
      Response.json({ object: { sha: 'abc' } }),
    );
    await expect(lookup([0])).resolves.toBe('abc');
  });

  it.each([
    ['a refusal', new Response('', { status: 403 }), 'answered 403'],
    ['an answer with no commit', Response.json({}), 'branch main'],
  ])('fails on %s', async (_, response, message) => {
    answers(response);
    await expect(lookup([])).rejects.toThrow(message);
  });

  it('follows an annotated tag to its commit', async () => {
    const answer = answers(
      Response.json({ object: { sha: 'tag-object', type: 'tag' } }),
      Response.json({ object: { sha: 'abc', type: 'commit' } }),
    );
    await expect(lookup([], 'tag')).resolves.toBe('abc');
    expect(answer.mock.calls.map(([url]) => url)).toEqual([
      'https://api.example/repos/owner/repo/git/ref/tags/core/1.2.3',
      'https://api.example/repos/owner/repo/git/tags/tag-object',
    ]);
  });

  it('takes the commit of a lightweight tag as it is', async () => {
    answers(Response.json({ object: { sha: 'abc', type: 'commit' } }));
    await expect(lookup([], 'tag')).resolves.toBe('abc');
  });

  it('is undefined for a tag that is not there', async () => {
    answers(new Response('', { status: 404 }));
    await expect(lookup([], 'tag')).resolves.toBeUndefined();
  });
});
