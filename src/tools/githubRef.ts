/**
 * Looks up the commit a branch or tag names. Calls GitHub's API.
 *
 * @module
 */
import { z } from 'zod';

import { parseOrThrow } from '../actions/parseOrThrow.ts';
import { retry, type RetryOptions } from './retry.ts';

const refSchema = z.object({
  object: z.object({ sha: z.string(), type: z.string().optional() }),
});

/** How to reach a repo on GitHub. */
export interface RepoAccess {
  /** The API's root, `GITHUB_API_URL`. */
  api: string;
  /** The repo, `owner/name`. */
  repository: string;
  /** A token that can read the repo's contents. */
  token: string;
  /** How a failed lookup is retried. */
  retries?: RetryOptions;
}

/** Read a git object that points at another; `undefined` when it isn't there. */
const target = (
  { api, repository, token, retries }: RepoAccess,
  path: string,
  what: string,
) =>
  retry(async () => {
    const response = await fetch(`${api}/repos/${repository}/git/${path}`, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'user-agent': 'karmaniverous-ci',
      },
    });
    if (response.status === 404) return undefined;
    if (!response.ok)
      throw new Error(
        `GitHub answered ${String(response.status)} for the ${what}`,
      );
    return parseOrThrow(refSchema, await response.json(), what).object;
  }, retries);

/**
 * Look up the commit a branch or tag names.
 *
 * @param access - The repo and how to reach it.
 * @param kind - Whether the name is a branch's or a tag's.
 * @param name - The branch or tag.
 * @returns The commit; `undefined` when there is no such branch or tag.
 * @throws Error when GitHub can't say.
 */
export const refCommit = async (
  access: RepoAccess,
  kind: 'branch' | 'tag',
  name: string,
): Promise<string | undefined> => {
  const what = `${kind} ${name}`;
  const path = name.split('/').map(encodeURIComponent).join('/');
  const folder = kind === 'branch' ? 'heads' : 'tags';
  const object = await target(access, `ref/${folder}/${path}`, what);
  // An annotated tag is an object of its own, which names the commit.
  return object?.type === 'tag'
    ? (await target(access, `tags/${object.sha}`, what))?.sha
    : object?.sha;
};
