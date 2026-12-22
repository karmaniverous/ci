/**
 * Holds a deploy back while its target is busy. Waits between looks.
 *
 * @module
 */
import { setTimeout } from 'node:timers/promises';

import { BASH_ARGS, findBash } from '../tools/bash.ts';
import { runOrThrow } from '../tools/run.ts';

/** The longest a count may take, in milliseconds. */
const COUNT_TIMEOUT = 60_000;

/**
 * Count the deploys in progress with a command of the caller's.
 *
 * @param command - A Bash script whose output is the number.
 * @param timeout - The longest it may take, in milliseconds; a minute by default.
 * @returns The number.
 * @throws Error when the command fails, takes too long or prints anything else.
 */
export const countDeploys = async (
  command: string,
  timeout = COUNT_TIMEOUT,
): Promise<number> => {
  const output = await runOrThrow(
    await findBash(),
    [...BASH_ARGS, '-c', command],
    { timeout },
  );
  if (!/^\d+$/.test(output))
    throw new Error(`The command must print one number, not "${output}"`);
  return Number(output);
};

/** What the gate waits for, and for how long. */
export interface GateOptions {
  /** Counts the deploys in progress. */
  count: () => Promise<number>;
  /** The gate opens below this many. */
  limit: number;
  /** The longest wait, in milliseconds. */
  wait: number;
  /** The time between two looks, in milliseconds. */
  poll: number;
  /** Where each look is reported. */
  log: (line: string) => void;
  /** The clock, in milliseconds. */
  now?: () => number;
  /** Lets time pass. */
  sleep?: (ms: number) => Promise<unknown>;
}

/**
 * Wait until fewer deploys than the limit are in progress.
 *
 * @param options - What to wait for.
 * @returns Whether the gate opened; `false` when the longest wait passed first.
 * @throws What the count throws.
 */
export const waitForTurn = async ({
  count,
  limit,
  wait,
  poll,
  log,
  now = Date.now,
  sleep = setTimeout,
}: GateOptions): Promise<boolean> => {
  const deadline = now() + wait;
  for (;;) {
    const busy = await count();
    log(`${String(busy)} in progress; the limit is ${String(limit)}`);
    if (busy < limit) return true;
    const left = deadline - now();
    if (left <= 0) return false;
    await sleep(Math.min(poll, left));
  }
};
