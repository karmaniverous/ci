/**
 * Reads `npm audit --json` and judges it: a high or critical advisory with
 * no current exception is an error. Pure.
 *
 * @module
 */
import { z } from 'zod';

import type { Finding } from '../actions/report.ts';
import type { AuditException } from './exceptions.ts';

const advisorySchema = z.object({
  name: z.string(),
  title: z.string(),
  url: z.string(),
  severity: z.enum(['info', 'low', 'moderate', 'high', 'critical']),
  range: z.string().optional(),
});

/** The parts of npm's audit report (version 2) this check reads. */
export const auditReportSchema = z.object({
  auditReportVersion: z.literal(2),
  vulnerabilities: z.record(
    z.string(),
    z.object({
      // A string names another vulnerable package, listed under its own key.
      via: z.array(z.union([z.string(), advisorySchema])),
    }),
  ),
});

/** npm's audit report. */
export type AuditReport = z.infer<typeof auditReportSchema>;

/** One advisory that affects the repo. */
interface Advisory extends z.infer<typeof advisorySchema> {
  /** Its GitHub id, or its URL when that holds none. */
  id: string;
}

/**
 * Every advisory in a report, once each.
 *
 * @param report - The report.
 * @returns The advisories.
 */
const advisories = ({ vulnerabilities }: AuditReport): Advisory[] => {
  const byId = new Map<string, Advisory>();
  for (const { via } of Object.values(vulnerabilities))
    for (const item of via)
      if (typeof item !== 'string') {
        const id = /GHSA(?:-[a-z0-9]{4}){3}/.exec(item.url)?.[0] ?? item.url;
        byId.set(id, { id, ...item });
      }
  return [...byId.values()];
};

/** What an audit is judged against. */
export interface JudgeInput {
  /** npm's report. */
  report: AuditReport;
  /** The repo's exceptions. */
  exceptions: readonly AuditException[];
  /** The exceptions file, for messages. */
  file: string;
  /** Today, `YYYY-MM-DD`. */
  today: string;
}

/**
 * Judge an audit.
 *
 * @param input - The report, the exceptions and today's date.
 * @returns An error per high or critical advisory with no current exception, a notice per one excepted, and a warning per exception nothing needs any more.
 */
export const judgeAudit = ({
  report,
  exceptions,
  file,
  today,
}: JudgeInput): Finding[] => {
  const blocking = advisories(report).filter(
    ({ severity }) => severity === 'high' || severity === 'critical',
  );
  const byId = new Map(exceptions.map((e) => [e.id, e]));
  return [
    ...blocking.map(({ id, name, title, severity, range, url }): Finding => {
      const what = `${name}${range === undefined ? '' : ` ${range}`}: ${title} (${severity}, ${url})`;
      const exception = byId.get(id);
      if (exception === undefined)
        return {
          level: 'error',
          message: `${what}. Update it or, if there is no fix, accept ${id} in ${file} with a reason and an end date`,
        };
      return exception.expires < today
        ? {
            level: 'error',
            message: `${what}. Its exception in ${file} ended on ${exception.expires}`,
          }
        : {
            level: 'notice',
            message: `${what}. Accepted until ${exception.expires}: ${exception.reason}`,
          };
    }),
    ...exceptions
      .filter((e) => !blocking.some((a) => a.id === e.id))
      .map((e): Finding => ({
        level: 'warning',
        message: `${file} accepts ${e.id}, which no longer needs an exception; remove it`,
      })),
  ];
};
