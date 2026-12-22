/**
 * Decides whether a run passed: every planned job succeeded and no job
 * failed. GitHub counts a skipped required check as passed, so a planned
 * job that never ran has to fail here. Pure.
 *
 * @module
 */
import { z } from 'zod';

import type { Finding } from '../actions/report.ts';

/** The `needs` context, as `toJSON` writes it. */
export const needsSchema = z.record(
  z.string(),
  z.looseObject({
    result: z.enum(['success', 'failure', 'cancelled', 'skipped']),
  }),
);

/** The planned jobs, as Detect writes them; none when it made no plan. */
export const plannedSchema = z.array(z.string());

/**
 * Judge a run.
 *
 * @param needs - Each job's result, by id.
 * @param planned - The jobs that had to run.
 * @returns An error per job that failed, was cancelled, or was planned and did not run; one when nothing was planned and nothing says why.
 */
export const judge = (
  needs: z.infer<typeof needsSchema>,
  planned: readonly string[],
): Finding[] => {
  const required = new Set(planned);
  const problems = Object.entries(needs).flatMap(([id, { result }]) => {
    if (result === 'success') return [];
    if (result !== 'skipped') return [`${id}: ${result}`];
    return required.has(id) ? [`${id}: planned, but skipped`] : [];
  });
  const missing = planned
    .filter((id) => !Object.hasOwn(needs, id))
    .map((id) => `${id}: planned, but not a job Result waits for`);
  const messages = [...problems, ...missing];
  if (planned.length === 0 && messages.length === 0)
    messages.push('no job was planned');
  return messages.map((message) => ({ level: 'error', message }));
};
