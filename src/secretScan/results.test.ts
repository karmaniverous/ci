import { describe, expect, it } from 'vitest';

import { parseResults, secretFindings } from './results.ts';

const secret = 'the-secret-itself';
const line = (over: object = {}, git: object = {}) =>
  JSON.stringify({
    DetectorName: 'Demo',
    Verified: false,
    Raw: secret,
    SourceMetadata: {
      Data: {
        Git: { commit: '0123456789abcdef', file: 'a.txt', line: 7, ...git },
      },
    },
    ...over,
  });

describe('parseResults', () => {
  it('reads one result per line, without the secret', () => {
    const results = parseResults(
      `${line({ Verified: true })}\n${line({ VerificationError: 'refused' })}\n`,
    );
    expect(results).toEqual([
      {
        detector: 'Demo',
        verified: true,
        verificationFailed: false,
        commit: '0123456789abcdef',
        file: 'a.txt',
        line: 7,
      },
      expect.objectContaining({ verified: false, verificationFailed: true }),
    ]);
    expect(JSON.stringify(results)).not.toContain(secret);
  });

  it('places a result from a scan of files in the commit it is given', () => {
    const text = line({
      SourceMetadata: { Data: { Filesystem: { file: 'b.txt', line: 2 } } },
    });
    expect(parseResults(text, 'abc')).toEqual([
      expect.objectContaining({ commit: 'abc', file: 'b.txt', line: 2 }),
    ]);
  });

  it('never quotes a line it cannot read', () => {
    const broken = `${line()}\n{"Raw":"${secret}"`;
    expect(() => parseResults(broken)).toThrow(
      new Error(
        'TruffleHog output line 2 is not a result this action can read',
      ),
    );
  });
});

describe('secretFindings', () => {
  it('fails on each live secret and warns once about the rest', () => {
    const findings = secretFindings(
      parseResults(
        [
          line({ Verified: true }),
          line(),
          line({ VerificationError: 'x' }, { file: '', line: undefined }),
        ].join('\n'),
      ),
    );
    expect(findings).toEqual([
      {
        level: 'error',
        message:
          'Live secret: Demo in a.txt:7 at commit 0123456789ab. Revoke it now; removing it from the repo is not enough',
        file: 'a.txt',
        line: 7,
      },
      {
        level: 'warning',
        message: [
          '2 possible secret(s), not verified as live:',
          '- Demo in a.txt:7 at commit 0123456789ab',
          '- Demo in (no file) at commit 0123456789ab (could not be checked)',
        ].join('\n'),
      },
    ]);
  });

  it('caps the list', () => {
    const [warning] = secretFindings(
      parseResults(Array.from({ length: 22 }, () => line()).join('\n')),
    );
    expect(warning.message).toMatch(/^22 possible/);
    expect(warning.message).toMatch(/- and 2 more$/);
  });

  it('says nothing about a clean scan', () => {
    expect(secretFindings([])).toEqual([]);
  });
});
