/**
 * What a check found, and how an action reports it: annotations on the run,
 * failing the step when there is any error. Writes workflow commands.
 *
 * @module
 */
import * as core from '@actions/core';

/** One thing a check has to say. */
export interface Finding {
  /** `error` fails the action; `warning` and `notice` only annotate the run. */
  level: 'error' | 'warning' | 'notice';
  /** What was found, and what to do about it. */
  message: string;
  /** The file it is about, relative to the repo root, with `/` separators. */
  file?: string | undefined;
  /** The line in that file, from 1. */
  line?: number | undefined;
}

/** Whether any finding is an error. */
export const hasErrors = (findings: readonly Finding[]): boolean =>
  findings.some((f) => f.level === 'error');

/**
 * Annotate the run with every finding, and fail the step when any is an error.
 *
 * @param findings - The findings, in the order to report them.
 */
export const report = (findings: readonly Finding[]): void => {
  for (const { level, message, file, line } of findings)
    core[level](message, {
      ...(file === undefined ? {} : { file }),
      ...(line === undefined ? {} : { startLine: line }),
    });
  if (hasErrors(findings)) process.exitCode = core.ExitCode.Failure;
};
