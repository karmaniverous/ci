/**
 * Moves the major tag every caller follows (`v1`) to a released version,
 * forward for a release or back for a rollback. Runs git and pushes the tag
 * to `origin`.
 *
 * @module
 */
import { parse } from 'semver';

import { runOrThrow } from '../tools/run.ts';

/**
 * The major tag a release moves.
 *
 * @param version - The release, `x.y.z`.
 * @returns Its major tag.
 * @throws Error when it is not a regular release's version.
 */
export const majorTagOf = (version: string): string => {
  const parsed = parse(version);
  if (parsed?.raw !== parsed?.version || parsed?.prerelease.length !== 0)
    throw new Error(
      `"${version}" is not a release: give the version as x.y.z, with no prerelease`,
    );
  return `v${String(parsed.major)}`;
};

/**
 * Point the major tag on `origin` at a released version's commit.
 *
 * @param root - The repo.
 * @param version - The release, whose tag is on `origin`.
 * @returns The tag that moved, and the commit it now names.
 * @throws Error when the version is not a release, or git fails.
 */
export const moveMajorTag = async (
  root: string,
  version: string,
): Promise<{ tag: string; commit: string }> => {
  const tag = majorTagOf(version);
  const git = (...args: string[]) => runOrThrow('git', args, { cwd: root });
  await git('fetch', '--no-tags', 'origin', `refs/tags/${version}`);
  // The commit, not the tag object an annotated tag names.
  const commit = await git('rev-parse', 'FETCH_HEAD^{commit}');
  await git('push', '--force', 'origin', `${commit}:refs/tags/${tag}`);
  return { tag, commit };
};
