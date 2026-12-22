/**
 * What the event that started a run means for it: which commits Scan reads,
 * whether anything but Scan runs, and whether the docs are published. Pure.
 *
 * @module
 */
import { prerelease, valid } from 'semver';
import { z } from 'zod';

/** The parts of the event payload that matter here. */
export const eventPayloadSchema = z.looseObject({
  pull_request: z
    .looseObject({ base: z.looseObject({ sha: z.string() }) })
    .optional(),
});

/** The event a run started from. */
export interface RunEvent {
  /** `GITHUB_EVENT_NAME`. */
  name: string;
  /** `GITHUB_REF`. */
  ref: string;
  /** The payload at `GITHUB_EVENT_PATH`. */
  payload: z.infer<typeof eventPayloadSchema>;
}

/** What the event means for the run. */
export interface EventPlan {
  /** Whether every job runs; only Scan does on the weekly schedule. */
  checks: boolean;
  /** Whether the event is a push of a regular release tag. */
  release: boolean;
  /** The commit Scan reads from, on a pull request; empty for the full history. */
  scanBase: string;
}

/**
 * Whether a ref is a regular release tag: `x.y.z`, or `<folder>/x.y.z` for a
 * package in the repo, with no prerelease or build suffix.
 *
 * @param ref - The full ref.
 * @param folders - The folder name of each workspace package.
 * @returns `true` for a regular release tag.
 */
export const isReleaseTag = (
  ref: string,
  folders: readonly string[],
): boolean => {
  const prefix = 'refs/tags/';
  if (!ref.startsWith(prefix)) return false;
  const tag = ref.slice(prefix.length);
  const slash = tag.lastIndexOf('/');
  const version = tag.slice(slash + 1);
  return (
    (slash === -1 || folders.includes(tag.slice(0, slash))) &&
    valid(version) === version &&
    prerelease(version) === null
  );
};

/**
 * Plan a run from its event.
 *
 * @param event - The event.
 * @param folders - The folder name of each workspace package.
 * @returns What it means for the run.
 */
export const planEvent = (
  { name, ref, payload }: RunEvent,
  folders: readonly string[],
): EventPlan => ({
  checks: name !== 'schedule',
  release: name === 'push' && isReleaseTag(ref, folders),
  scanBase: payload.pull_request?.base.sha ?? '',
});
