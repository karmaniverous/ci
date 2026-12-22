/**
 * The message of anything thrown: an `Error`'s message with those of its
 * causes, otherwise the value as a string. Pure.
 *
 * @module
 */

/**
 * The message of a thrown value.
 *
 * @param error - What was thrown.
 * @returns Its message, followed by each cause's.
 */
export const messageOf = (error: unknown): string => {
  if (!(error instanceof Error)) return String(error);
  return error.cause === undefined
    ? error.message
    : `${error.message}: ${messageOf(error.cause)}`;
};
