/**
 * Writes text to the run's log. What an action logs can hold file names and
 * manifest text from a pull request, and the runner obeys a workflow command
 * (`::…::`) wherever it is printed, so commands are switched off around it.
 *
 * @module
 */
import { randomUUID } from 'node:crypto';
import { EOL } from 'node:os';

/**
 * Log text that is never read as a workflow command.
 *
 * @param text - The text, of one line or more.
 */
export const log = (text: string): void => {
  // The runner resumes only on this token, which the text can't know.
  const token = randomUUID();
  process.stdout.write(
    [`::stop-commands::${token}`, text, `::${token}::`, ''].join(EOL),
  );
};
