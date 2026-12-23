/**
 * Tells whether a push to a branch brought a release commit that the run of
 * its tag checks in full. A release pushes one commit to `main`, as a tag and
 * to a `release/` branch, and each push starts a run. Whatever is in doubt
 * leaves the run a full one. Asks for tags only through the lookup it is
 * given.
 *
 * @module
 */
import { basename } from 'node:path';

import { valid } from 'semver';
import { parse } from 'yaml';
import { z } from 'zod';

import type { RunEvent } from '../actions/event.ts';
import { messageOf } from '../actions/messageOf.ts';
import { plainPattern, refPattern } from '../actions/refPattern.ts';
import type { Finding } from '../actions/report.ts';
import type { RemoteTag } from '../tools/remoteTags.ts';
import type { YamlFile } from './workflows.ts';

/** GitHub starts no run for the tags of a push that brings more than this. */
const maxTagsPerPush = 3;

/** How to find what a release's tag names. */
export interface TagLookup {
  /** The run's commit. */
  sha: string;
  /** The workflow that started the run, `GITHUB_WORKFLOW_REF`: `owner/repo/<path>@<ref>`. */
  workflow: string;
  /** Lists the repo's tags. */
  list: () => Promise<RemoteTag[]>;
}

/**
 * The tag that each package's current version is released as: `x.y.z` for the
 * root, and `<folder>/x.y.z` for a package in the repo.
 *
 * @param packages - Each package's directory, `.` for the root, and version.
 * @returns The tags.
 */
export const tagsOf = (
  packages: readonly { dir: string; version: string | undefined }[],
): string[] =>
  packages.flatMap(({ dir, version }) => {
    if (version === undefined || valid(version) !== version) return [];
    return [dir === '.' ? version : `${basename(dir)}/${version}`];
  });

const triggersSchema = z.looseObject({
  on: z.looseObject({
    push: z.looseObject({
      tags: z.union([z.string().transform((t) => [t]), z.array(z.string())]),
    }),
  }),
});

/** Whether a workflow surely runs on a push of a tag: its `tags` filter has only patterns this can read, and one matches. */
const runsOnTag = (text: string, tag: string): boolean => {
  let workflow: unknown;
  try {
    workflow = parse(text);
  } catch {
    return false;
  }
  const { data } = triggersSchema.safeParse(workflow);
  const patterns = data?.on.push.tags ?? [];
  return (
    // To GitHub, a + repeats what is before it.
    patterns.every((p) => plainPattern.test(p) && !p.includes('+')) &&
    patterns.some((p) => refPattern(p).test(tag))
  );
};

/** What {@link releaseTagOn} goes by. */
export interface ReleaseCommitFacts {
  /** The event that started the run. */
  event: RunEvent;
  /** The repo's workflow files. */
  files: readonly YamlFile[];
  /** The tags a release of this commit would have, from {@link tagsOf}. */
  candidates: readonly string[];
  /** How to look them up; absent when every run is a full one. */
  tags: TagLookup | undefined;
}

/**
 * Find the release tag whose own run checks this run's commit in full.
 *
 * @param facts - The event, the workflows and the tags to look for.
 * @returns The tag, and a notice that names it; a warning and no tag when GitHub can't say; `undefined` when this run is the one that checks the commit.
 */
export const releaseTagOn = async ({
  event,
  files,
  candidates,
  tags,
}: ReleaseCommitFacts): Promise<
  { tag?: string; finding: Finding } | undefined
> => {
  if (
    tags === undefined ||
    event.name !== 'push' ||
    !event.ref.startsWith('refs/heads/')
  )
    return undefined;
  const { sha, workflow, list } = tags;
  // The tag's run reads the workflow from the same commit.
  const text = files.find(({ path }) =>
    workflow.split('@')[0].endsWith(`/${path}`),
  )?.text;
  const pushed = new Set([
    sha,
    ...(event.payload.commits ?? []).map(({ id }) => id),
  ]);
  try {
    const arrived = (await list()).filter(({ commit }) => pushed.has(commit));
    const tag = arrived.find(
      ({ name, commit }) =>
        commit === sha &&
        candidates.includes(name) &&
        runsOnTag(text ?? '', name),
    )?.name;
    if (tag === undefined || arrived.length > maxTagsPerPush) return undefined;
    return {
      tag,
      finding: {
        level: 'notice',
        message: `This commit is the release ${tag}, and the tag's own run checks it in full, so this run only scans it. To check it in full here too, run the workflow by hand.`,
      },
    };
  } catch (error) {
    return {
      finding: {
        level: 'warning',
        message: `Can't tell whether this commit is a release, so this run checks it in full: ${messageOf(error)}`,
      },
    };
  }
};
