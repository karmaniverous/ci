/**
 * Tries a network step again when it fails. Waits between attempts.
 *
 * @module
 */
import { setTimeout } from 'node:timers/promises';

import { messageOf } from '../actions/messageOf.ts';

/** How a step is retried. */
export interface RetryOptions {
  /** The wait before each retry, in milliseconds: one entry per retry. */
  delays?: readonly number[] | undefined;
  /** Where each failed attempt is reported. */
  log?: ((line: string) => void) | undefined;
}

/**
 * Run a step, and again after each wait while it fails.
 *
 * @param step - The step.
 * @param options - The waits and a logger; two retries by default.
 * @returns What the step returns.
 * @throws What the last attempt throws.
 */
export const retry = async <T>(
  step: () => Promise<T>,
  { delays = [2_000, 10_000], log }: RetryOptions = {},
): Promise<T> => {
  for (const delay of delays)
    try {
      return await step();
    } catch (error) {
      log?.(`${messageOf(error)}; trying again`);
      await setTimeout(delay);
    }
  return step();
};
