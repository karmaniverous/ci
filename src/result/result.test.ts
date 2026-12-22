import { describe, expect, it } from 'vitest';

import { judge } from './result.ts';

const messages = (...args: Parameters<typeof judge>) =>
  judge(...args).map(({ level, message }) => `${level}: ${message}`);

describe('judge', () => {
  it('passes when every planned job succeeded and the others were skipped', () => {
    expect(
      judge({ scan: { result: 'success' }, docs: { result: 'skipped' } }, [
        'scan',
      ]),
    ).toEqual([]);
  });

  it('fails on every job that failed or was cancelled, planned or not', () => {
    expect(
      messages(
        {
          detect: { result: 'failure' },
          scan: { result: 'cancelled' },
          docs: { result: 'skipped' },
        },
        [],
      ),
    ).toEqual(['error: detect: failure', 'error: scan: cancelled']);
  });

  it('fails on a planned job that did not run', () => {
    expect(messages({ scan: { result: 'skipped' } }, ['scan', 'gone'])).toEqual(
      [
        'error: scan: planned, but skipped',
        'error: gone: planned, but not a job Result waits for',
      ],
    );
  });

  it('fails when nothing was planned', () => {
    expect(messages({ detect: { result: 'success' } }, [])).toEqual([
      'error: no job was planned',
    ]);
  });
});
