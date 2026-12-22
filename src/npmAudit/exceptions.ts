/**
 * The npm audit exceptions file: advisories a repo has looked at and
 * accepted for now, each with a reason and an end date. Reads the file
 * system.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

import { z } from 'zod';

import { parseJsonOrThrow } from '../actions/parseOrThrow.ts';

const exceptionSchema = z.strictObject({
  /** The advisory's GitHub id. */
  id: z
    .string()
    .regex(/^GHSA(?:-[a-z0-9]{4}){3}$/, 'not an advisory id (GHSA-…)'),
  /** Why it is accepted, and what ends that. */
  reason: z.string().trim().min(1, 'say why it is accepted'),
  /** The last day it is accepted, `YYYY-MM-DD`. */
  expires: z.iso.date(),
});

/** The exceptions file. */
const exceptionsSchema = z
  .array(exceptionSchema)
  .refine(
    (all) => new Set(all.map((e) => e.id)).size === all.length,
    'an advisory is listed twice',
  );

/** One accepted advisory. */
export type AuditException = z.infer<typeof exceptionSchema>;

/**
 * Read an exceptions file.
 *
 * @param path - The file; it need not exist.
 * @returns Its exceptions; none when there is no file.
 * @throws Error naming the file when it is invalid.
 */
export const readExceptions = async (
  path: string,
): Promise<AuditException[]> =>
  existsSync(path)
    ? parseJsonOrThrow(exceptionsSchema, await readFile(path, 'utf8'), path)
    : [];
