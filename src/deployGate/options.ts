/**
 * Reads the gate's limits from the action's inputs. Pure.
 *
 * @module
 */
import { z } from 'zod';

import { parseOrThrow } from '../actions/parseOrThrow.ts';
import type { GateOptions } from './gate.ts';

const number = (schema: z.ZodNumber) =>
  z.string().trim().min(1).pipe(z.coerce.number()).pipe(schema);

const schemas = {
  limit: number(z.int().min(1)),
  'wait-minutes': number(z.number().min(0)),
  'poll-seconds': number(z.number().min(1)),
};

/**
 * Read the gate's limits.
 *
 * @param input - Returns an input's text, by its name.
 * @returns The limit, and the waits in milliseconds.
 * @throws Error that names the input that isn't a number it accepts.
 */
export const readLimits = (
  input: (name: string) => string,
): Pick<GateOptions, 'limit' | 'wait' | 'poll'> => {
  const read = (name: keyof typeof schemas) =>
    parseOrThrow(schemas[name], input(name), `${name} input`);
  return {
    limit: read('limit'),
    wait: read('wait-minutes') * 60_000,
    poll: read('poll-seconds') * 1_000,
  };
};
