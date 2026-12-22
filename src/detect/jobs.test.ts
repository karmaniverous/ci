import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

import { type JobFacts, planJobs, plannedJobIds } from './jobs.ts';

const everything: JobFacts = {
  checks: true,
  publishable: true,
  extraChecks: true,
  docs: true,
  release: true,
};

describe('planJobs', () => {
  it.each([
    ['everything', {}, [...plannedJobIds]],
    ['only Scan on the schedule', { checks: false }, ['scan']],
    [
      'no Pack with nothing to publish',
      { publishable: false },
      ['scan', 'checks', 'extra-checks', 'docs', 'publish-docs'],
    ],
    [
      'no Extra checks when the repo has none',
      { extraChecks: false },
      ['scan', 'checks', 'pack', 'docs', 'publish-docs'],
    ],
    [
      'no Docs and no Publish Docs without a docs site',
      { docs: false },
      ['scan', 'checks', 'pack', 'extra-checks'],
    ],
    [
      'no Publish Docs outside a release',
      { release: false },
      ['scan', 'checks', 'pack', 'extra-checks', 'docs'],
    ],
  ] satisfies [string, Partial<JobFacts>, string[]][])(
    'plans %s',
    (_, facts, jobs) => {
      expect(planJobs({ ...everything, ...facts })).toEqual(jobs);
    },
  );
});

/** The parts of `ci.yml` that decide whether a job runs and what it may do. */
const workflowSchema = z.object({
  permissions: z.record(z.string(), z.string()),
  jobs: z.record(
    z.string(),
    z.object({
      needs: z
        .union([z.string(), z.array(z.string())])
        .default([])
        .transform((needs) => [needs].flat()),
      if: z.string().default(''),
      permissions: z.record(z.string(), z.string()),
      env: z.record(z.string(), z.string()).default({}),
      outputs: z.record(z.string(), z.string()).default({}),
      steps: z.array(
        z.object({
          uses: z.string().default(''),
          with: z.record(z.string(), z.unknown()).default({}),
        }),
      ),
    }),
  ),
});

const { permissions, jobs } = workflowSchema.parse(
  parse(await readFile('.github/workflows/ci.yml', 'utf8')),
);
const planned = (id: string) =>
  `contains(fromJSON(needs.detect.outputs.jobs), '${id}')`;

describe('ci.yml', () => {
  it('has the jobs Detect plans, between Detect and Result', () => {
    expect(Object.keys(jobs)).toEqual(['detect', ...plannedJobIds, 'result']);
  });

  it.each(plannedJobIds.filter((id) => id !== 'publish-docs'))(
    'runs %s when it is planned',
    (id) => {
      expect(jobs[id]).toMatchObject({ needs: ['detect'], if: planned(id) });
    },
  );

  it('publishes the docs only after every other job passed', () => {
    const { needs, if: condition } = jobs['publish-docs'];
    expect(needs).toEqual(
      Object.keys(jobs).filter(
        (id) => !['publish-docs', 'result'].includes(id),
      ),
    );
    expect(condition.split(/\s*&&\s*/)).toEqual([
      '!cancelled()',
      "!contains(needs.*.result, 'failure')",
      "!contains(needs.*.result, 'cancelled')",
      planned('publish-docs'),
    ]);
  });

  it('always judges every job', () => {
    expect(jobs.result).toMatchObject({
      needs: Object.keys(jobs).filter((id) => id !== 'result'),
      if: 'always()',
    });
  });

  it('gives write access to Publish Docs alone', () => {
    expect(permissions).toEqual({});
    const writers = Object.entries(jobs).flatMap(([id, job]) =>
      Object.entries(job.permissions)
        .filter(([, access]) => access !== 'read')
        .map(([scope]) => `${id}: ${scope}`),
    );
    expect(writers).toEqual(['publish-docs: id-token', 'publish-docs: pages']);
  });

  it("gives every install the packages token, or else the run's own", () => {
    const tokens = Object.values(jobs)
      .flatMap(({ steps }) => steps)
      .filter(({ uses }) => uses === '$/.github/actions/ci-setup')
      .map((step) => step.with.token);
    expect(tokens).toEqual(
      Array(4).fill('${{ secrets.READ_PACKAGES_TOKEN || github.token }}'),
    );
  });

  it('publishes the site under the name this attempt gave it', () => {
    // deploy-pages refuses two artifacts of one name, which re-runs would leave.
    expect(jobs.docs.env.SITE).toContain('github.run_attempt');
    expect(jobs.docs.outputs.site).toBe('${{ env.SITE }}');
    expect(jobs.docs.steps.at(-1)?.with.artifact).toBe('${{ env.SITE }}');
    expect(jobs['publish-docs'].steps.at(-1)?.with.artifact_name).toBe(
      '${{ needs.docs.outputs.site }}',
    );
  });

  it("checks out Detect's commit in every later job, leaving no token behind", () => {
    const checkouts = Object.entries(jobs).flatMap(([id, { steps }]) =>
      steps
        .filter(({ uses }) => uses.startsWith('actions/checkout@'))
        .map(({ with: inputs }) => ({
          id,
          ref: inputs.ref,
          token: inputs['persist-credentials'],
        })),
    );
    expect(checkouts).toEqual([
      { id: 'detect', ref: undefined, token: false },
      ...plannedJobIds
        .filter((id) => id !== 'publish-docs')
        .map((id) => ({
          id,
          ref: '${{ needs.detect.outputs.sha }}',
          token: false,
        })),
    ]);
  });
});
