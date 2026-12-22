/**
 * Validates a value, or JSON text, against a Zod schema, failing with a
 * readable message that names where the value came from. Pure.
 *
 * @module
 */
import { z } from 'zod';

/**
 * Parse `value` with `schema`, or throw.
 *
 * @param schema - The schema the value must satisfy.
 * @param value - The value to check.
 * @param where - What the value is, the error's prefix.
 * @returns The parsed value, defaults applied.
 * @throws Error naming `where` and listing every issue.
 */
export const parseOrThrow = <S extends z.ZodType>(
  schema: S,
  value: unknown,
  where: string,
): z.output<S> => {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new Error(`${where}: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
};

/**
 * Parse JSON text with `schema`, or throw.
 *
 * @param schema - The schema the parsed JSON must satisfy.
 * @param text - The JSON text.
 * @param where - What the text is, the error's prefix.
 * @returns The parsed value, defaults applied.
 * @throws Error naming `where` when the text is not JSON or fails the schema.
 */
export const parseJsonOrThrow = <S extends z.ZodType>(
  schema: S,
  text: string,
  where: string,
): z.output<S> => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new Error(`${where} is not valid JSON`, { cause: error });
  }
  return parseOrThrow(schema, json, where);
};
