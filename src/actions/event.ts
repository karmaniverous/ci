/**
 * The event that started the run, from the variables the runner sets and the
 * payload file they name. Reads the environment and the file system.
 *
 * @module
 */
import { readFile } from 'node:fs/promises';

import { z } from 'zod';

import { env } from './env.ts';
import { parseJsonOrThrow } from './parseOrThrow.ts';

/** The parts of the event payload that matter to the actions. */
const eventPayloadSchema = z.looseObject({
  pull_request: z
    .looseObject({ base: z.looseObject({ ref: z.string(), sha: z.string() }) })
    .optional(),
  /** The commits a push brought. */
  commits: z.array(z.looseObject({ id: z.string() })).optional(),
  /** Whether a push deleted its branch or tag. */
  deleted: z.boolean().optional(),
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

/**
 * Read the event.
 *
 * @returns The event.
 * @throws Error outside GitHub Actions, or when the payload can't be read.
 */
export const readEvent = async (): Promise<RunEvent> => ({
  name: env('GITHUB_EVENT_NAME'),
  ref: env('GITHUB_REF'),
  payload: parseJsonOrThrow(
    eventPayloadSchema,
    await readFile(env('GITHUB_EVENT_PATH'), 'utf8'),
    'event payload',
  ),
});
