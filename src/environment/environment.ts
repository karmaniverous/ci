/**
 * Maps a run's branch to the environment it belongs to, and says whether the
 * run may deploy there. Pure.
 *
 * @module
 */
import { z } from 'zod';

import type { RunEvent } from '../actions/event.ts';

const wildcards = (text: string) => text.match(/\*+/g) ?? [];

/**
 * The environment of each branch: a branch name, or a pattern where `*`
 * matches within one path segment and `**` across them, to an environment's
 * name. A `*` in the name stands for what the pattern's one wildcard matched.
 */
export const environmentsSchema = z
  .record(
    z
      .string()
      .regex(
        /^(?!!)[^\s?[\]]+$/,
        'not a branch pattern; only * and ** are special',
      ),
    z.string().trim().min(1, 'name the environment'),
  )
  .superRefine((map, context) => {
    for (const [pattern, environment] of Object.entries(map)) {
      const stars = wildcards(environment);
      if (stars.length === 0) continue;
      if (stars.join() !== '*' || wildcards(pattern).length !== 1)
        context.addIssue({
          code: 'custom',
          message:
            'an environment name takes one *, from a pattern with one wildcard',
          path: [pattern],
        });
    }
  });

/** What a run's branch means for deploying. */
export interface EnvironmentPlan {
  /** The run's branch, a pull request's base; empty for a tag. */
  branch: string;
  /** The branch's environment; empty when it has none. */
  environment: string;
  /** Whether the run may deploy to it. */
  deploy: boolean;
}

const toRegExp = (pattern: string) =>
  new RegExp(
    `^${pattern
      .replace(/[.+^${}()|\\]/g, String.raw`\$&`)
      .replace(/\*+/g, (w) => (w === '*' ? '([^/]*)' : '(.*)'))}$`,
  );

/** The branch's environment: its own entry, or else the first pattern that matches. */
const environmentOf = (
  branch: string,
  map: z.infer<typeof environmentsSchema>,
): string => {
  if (Object.hasOwn(map, branch)) return map[branch];
  for (const [pattern, environment] of Object.entries(map)) {
    const match = toRegExp(pattern).exec(branch);
    if (match === null) continue;
    if (!environment.includes('*')) return environment;
    const name = environment.replace('*', () => match[1]);
    const taken = Object.values(map).find(
      (e) => !e.includes('*') && e.toLowerCase() === name.toLowerCase(),
    );
    if (taken !== undefined)
      throw new Error(
        `${branch} would deploy to ${taken}, which has a branch of its own; rename the branch`,
      );
    return name;
  }
  return '';
};

const branchOf = ({ ref, payload }: RunEvent): string => {
  if (payload.pull_request !== undefined) return payload.pull_request.base.ref;
  const prefix = 'refs/heads/';
  return ref.startsWith(prefix) ? ref.slice(prefix.length) : '';
};

/**
 * Work out a run's environment.
 *
 * @param event - The event that started the run.
 * @param map - The environment of each branch.
 * @returns The branch, its environment and whether the run may deploy: only a push to the branch, or a manual run of it, may.
 * @throws Error when a pattern gives the branch an environment that another entry names.
 */
export const planEnvironment = (
  event: RunEvent,
  map: z.infer<typeof environmentsSchema>,
): EnvironmentPlan => {
  const branch = branchOf(event);
  const environment = branch === '' ? '' : environmentOf(branch, map);
  return {
    branch,
    environment,
    deploy:
      environment !== '' &&
      ['push', 'workflow_dispatch'].includes(event.name) &&
      event.payload.deleted !== true,
  };
};
