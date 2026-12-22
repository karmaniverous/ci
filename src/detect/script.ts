/**
 * Turns a list of commands into one Bash script. Pure.
 *
 * @module
 */

/**
 * Join commands into a Bash script that, run with `-e` as GitHub's
 * `shell: bash` does, stops at the first that fails.
 *
 * Each command runs in a subshell of its own, because `-e` alone doesn't stop
 * a script at a failing `a && b`.
 *
 * @param commands - The commands, in order.
 * @returns The script; empty when there are no commands.
 */
export const toScript = (commands: readonly string[]): string =>
  commands.map((command) => `(\n${command}\n)`).join('\n');
