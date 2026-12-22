/**
 * Decides which of the workflow's jobs a run has. Pure.
 *
 * @module
 */

/** The jobs Detect plans, by their ids in `ci.yml`. */
export const plannedJobIds = [
  'scan',
  'checks',
  'pack',
  'extra-checks',
  'docs',
  'publish-docs',
] as const;

/** A job Detect plans. */
export type JobId = (typeof plannedJobIds)[number];

/** What decides the jobs. */
export interface JobFacts {
  /** Whether anything but Scan runs. */
  checks: boolean;
  /** Whether the repo publishes a package. */
  publishable: boolean;
  /** Whether the repo has checks of its own. */
  extraChecks: boolean;
  /** Whether the repo has a docs site. */
  docs: boolean;
  /** Whether the run is for a regular release tag. */
  release: boolean;
}

/**
 * Plan a run's jobs.
 *
 * @param facts - What the repo has and what the event means.
 * @returns The jobs that must run, and succeed, for the run to pass.
 */
export const planJobs = ({
  checks,
  publishable,
  extraChecks,
  docs,
  release,
}: JobFacts): JobId[] => {
  const planned: Readonly<Record<JobId, boolean>> = {
    scan: true,
    checks,
    pack: checks && publishable,
    'extra-checks': checks && extraChecks,
    docs: checks && docs,
    'publish-docs': checks && docs && release,
  };
  return plannedJobIds.filter((id) => planned[id]);
};
