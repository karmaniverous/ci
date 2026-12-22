import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { auditLockfile } from './audit.ts';
import { readExceptions } from './exceptions.ts';

const tempRepo = useTempRepos();
const clean = { auditReportVersion: 2, vulnerabilities: {} };

describe('auditLockfile', () => {
  it('tries again when npm gives no report', async () => {
    const answers = ['{"error":{"summary":"busy"}}', '', JSON.stringify(clean)];
    const lines: string[] = [];
    expect(
      await auditLockfile({
        root: await tempRepo({ 'package-lock.json': {} }),
        retryDelays: [0, 0],
        audit: () => Promise.resolve(answers.shift() ?? ''),
        log: (line) => lines.push(line),
      }),
    ).toEqual(clean);
    expect(lines).toHaveLength(2);
  });

  it('fails when no attempt gives a report', async () => {
    await expect(
      auditLockfile({
        root: await tempRepo({ 'package-lock.json': {} }),
        retryDelays: [0],
        audit: () => Promise.reject(new Error('registry down')),
      }),
    ).rejects.toThrow('registry down');
  });

  it('needs a lockfile', async () => {
    await expect(auditLockfile({ root: await tempRepo() })).rejects.toThrow(
      'No package-lock.json',
    );
  });
});

describe('readExceptions', () => {
  const read = async (content: object) =>
    readExceptions(join(await tempRepo({ 'e.json': content }), 'e.json'));
  const entry = {
    id: 'GHSA-aaaa-bbbb-cccc',
    reason: 'No fix yet',
    expires: '2027-02-18',
  };

  it('reads the file', async () => {
    expect(await read([entry])).toEqual([entry]);
  });

  it('is empty with no file', async () => {
    expect(await readExceptions(join(await tempRepo(), 'e.json'))).toEqual([]);
  });

  it.each([
    ['no end date', [{ id: entry.id, reason: entry.reason }], 'expires'],
    ['a date that is not one', [{ ...entry, expires: '2027-02-30' }], 'date'],
    ['no reason', [{ ...entry, reason: ' ' }], 'say why'],
    ['a bad id', [{ ...entry, id: 'CVE-1' }], 'not an advisory id'],
    ['a repeated id', [entry, entry], 'listed twice'],
  ])('refuses %s', async (_, content, message) => {
    await expect(read(content)).rejects.toThrow(message);
  });
});
