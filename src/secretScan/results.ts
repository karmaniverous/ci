/**
 * Reads TruffleHog's JSON output and turns it into findings: a verified
 * secret is an error, any other a warning. Never repeats a secret. Pure.
 *
 * @module
 */
import { z } from 'zod';

import { parseJsonOrThrow } from '../actions/parseOrThrow.ts';
import type { Finding } from '../actions/report.ts';

const resultSchema = z
  .object({
    DetectorName: z.string(),
    Verified: z.boolean(),
    VerificationError: z.string().optional(),
    SourceMetadata: z.object({
      Data: z.object({
        Git: z.object({
          commit: z.string(),
          file: z.string().default(''),
          line: z.number().optional(),
        }),
      }),
    }),
  })
  .transform((r) => ({
    detector: r.DetectorName,
    verified: r.Verified,
    verificationFailed: (r.VerificationError ?? '') !== '',
    ...r.SourceMetadata.Data.Git,
  }));

/** One secret TruffleHog found: where it is and whether it works, never the secret itself. */
export type SecretResult = z.infer<typeof resultSchema>;

/**
 * Parse TruffleHog's `--json` output: one result per line.
 *
 * @param stdout - Its standard output.
 * @returns The results.
 * @throws Error naming the line number, and nothing of the line, when one is not a result.
 */
export const parseResults = (stdout: string): SecretResult[] =>
  stdout
    .split('\n')
    .map((text, i) => ({ text: text.trim(), line: i + 1 }))
    .filter(({ text }) => text !== '')
    .map(({ text, line }) => {
      try {
        return parseJsonOrThrow(resultSchema, text, 'result');
      } catch {
        // The cause could quote the line, and the line holds the secret.
        throw new Error(
          `TruffleHog output line ${String(line)} is not a result this action can read`,
        );
      }
    });

/**
 * Describe a result, without the secret.
 *
 * @param result - The result.
 * @returns The detector, the file and line, and the commit.
 */
export const describeResult = ({
  detector,
  file,
  line,
  commit,
}: SecretResult): string =>
  `${detector} in ${file || '(no file)'}${line === undefined ? '' : `:${String(line)}`} at commit ${commit.slice(0, 12)}`;

const maxListed = 20;

/**
 * What the results mean for the run.
 *
 * @param results - The scan's results.
 * @returns An error per verified secret, then one warning that lists the rest.
 */
export const secretFindings = (results: readonly SecretResult[]): Finding[] => {
  const verified = results.filter((r) => r.verified);
  const others = results.filter((r) => !r.verified);
  const findings = verified.map((r): Finding => ({
    level: 'error',
    message: `Live secret: ${describeResult(r)}. Revoke it now; removing it from the repo is not enough`,
    file: r.file,
    line: r.line,
  }));
  if (others.length > 0)
    findings.push({
      level: 'warning',
      message: [
        `${String(others.length)} possible secret(s), not verified as live:`,
        ...others
          .slice(0, maxListed)
          .map(
            (r) =>
              `- ${describeResult(r)}${r.verificationFailed ? ' (could not be checked)' : ''}`,
          ),
        ...(others.length > maxListed
          ? [`- and ${String(others.length - maxListed)} more`]
          : []),
      ].join('\n'),
    });
  return findings;
};
