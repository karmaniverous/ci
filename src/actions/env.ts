/**
 * Reads the variables the GitHub Actions runner sets.
 *
 * @module
 */

/**
 * Read a variable the runner always sets.
 *
 * @param name - The variable.
 * @returns Its value.
 * @throws Error when it is not set.
 */
export const env = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; run this in GitHub Actions`);
  return value;
};
