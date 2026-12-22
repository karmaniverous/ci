/**
 * Tells whether a branch has moved on from a commit. Calls GitHub's API.
 *
 * @module
 */
import { z } from 'zod';

import { parseOrThrow } from '../actions/parseOrThrow.ts';
import { retry, type RetryOptions } from '../tools/retry.ts';

const refSchema = z.object({ object: z.object({ sha: z.string() }) });

/** Where to look a branch up. */
export interface BranchLookup {
  /** The API's root, `GITHUB_API_URL`. */
  api: string;
  /** The repo, `owner/name`. */
  repository: string;
  /** The branch. */
  branch: string;
  /** A token that can read the repo's contents. */
  token: string;
  /** How a failed lookup is retried. */
  retries?: RetryOptions;
}

/**
 * Look up a branch's newest commit.
 *
 * @param lookup - The branch and how to reach it.
 * @returns The commit; `undefined` when the branch is gone.
 * @throws Error when GitHub can't say.
 */
export const branchHead = ({
  api,
  repository,
  branch,
  token,
  retries,
}: BranchLookup): Promise<string | undefined> =>
  retry(async () => {
    const path = branch.split('/').map(encodeURIComponent).join('/');
    const response = await fetch(
      `${api}/repos/${repository}/git/ref/heads/${path}`,
      {
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${token}`,
          'user-agent': 'ci-superseded',
        },
      },
    );
    if (response.status === 404) return undefined;
    if (!response.ok)
      throw new Error(
        `GitHub answered ${String(response.status)} for the branch ${branch}`,
      );
    return parseOrThrow(refSchema, await response.json(), `branch ${branch}`)
      .object.sha;
  }, retries);

/**
 * Say why a commit must not be deployed, if it mustn't.
 *
 * @param commit - The run's commit.
 * @param branch - Its branch.
 * @param head - The branch's newest commit; `undefined` when the branch is gone.
 * @returns The reason, or `undefined` when the commit is still the newest.
 */
export const supersededBy = (
  commit: string,
  branch: string,
  head: string | undefined,
): string | undefined => {
  if (head === commit) return undefined;
  return head === undefined
    ? `The branch ${branch} is gone, or this token can't read it, so ${commit} must not be deployed again`
    : `${branch} has moved on from ${commit} to ${head}; re-run that commit's run instead`;
};
