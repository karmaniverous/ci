/**
 * Tells whether a branch has moved on from a commit. Pure.
 *
 * @module
 */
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
