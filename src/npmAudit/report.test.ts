import { describe, expect, it } from 'vitest';

import { type AuditReport, auditReportSchema, judgeAudit } from './report.ts';

const file = '.npm-audit-exceptions.json';
const advisory = (n: number, severity: string) => ({
  source: n,
  name: `pkg-${String(n)}`,
  title: 'Bad',
  url: `https://github.com/advisories/GHSA-aaaa-bbbb-000${String(n)}`,
  severity,
  range: '<2',
});
const report = (...via: unknown[]): AuditReport =>
  auditReportSchema.parse({
    auditReportVersion: 2,
    vulnerabilities: { direct: { via: ['pkg-1'] }, deep: { via } },
  });
const accept = (n: number, expires = '2027-01-01') => ({
  id: `GHSA-aaaa-bbbb-000${String(n)}`,
  reason: 'No fix yet',
  expires,
});
const judge = (
  r: AuditReport,
  exceptions = [] as ReturnType<typeof accept>[],
) => judgeAudit({ report: r, exceptions, file, today: '2027-01-01' });

describe('judgeAudit', () => {
  it.each(['high', 'critical'])('fails on a %s advisory', (severity) => {
    expect(judge(report(advisory(1, severity)))).toEqual([
      {
        level: 'error',
        message: `pkg-1 <2: Bad (${severity}, https://github.com/advisories/GHSA-aaaa-bbbb-0001). Update it or, if there is no fix, accept GHSA-aaaa-bbbb-0001 in ${file} with a reason and an end date`,
      },
    ]);
  });

  it.each(['moderate', 'low', 'info'])('ignores a %s advisory', (severity) => {
    expect(judge(report(advisory(1, severity)))).toEqual([]);
  });

  it('reports an advisory once, however many packages it reaches', () => {
    expect(
      judge(report(advisory(1, 'high'), advisory(1, 'high'))),
    ).toHaveLength(1);
  });

  it('accepts an exception through its last day', () => {
    expect(judge(report(advisory(1, 'high')), [accept(1)])).toEqual([
      expect.objectContaining({
        level: 'notice',
        message: expect.stringContaining(
          'Accepted until 2027-01-01: No fix yet',
        ) as string,
      }),
    ]);
  });

  it('fails again once the exception has ended', () => {
    expect(
      judge(report(advisory(1, 'high')), [accept(1, '2026-12-31')]),
    ).toEqual([
      expect.objectContaining({
        level: 'error',
        message: expect.stringContaining('ended on 2026-12-31') as string,
      }),
    ]);
  });

  it('warns about an exception nothing needs', () => {
    expect(judge(report(advisory(1, 'low')), [accept(1)])).toEqual([
      expect.objectContaining({ level: 'warning' }),
    ]);
  });

  it('names an advisory with no GitHub id by its URL', () => {
    const [finding] = judge(
      report({ ...advisory(1, 'high'), url: 'https://example.invalid/1' }),
    );
    expect(finding.message).toContain('accept https://example.invalid/1');
  });
});
