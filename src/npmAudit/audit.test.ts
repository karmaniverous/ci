import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { auditLockfile } from './audit.ts';
import { readExceptions } from './exceptions.ts';

const tempRepo = useTempRepos();
const clean = { auditReportVersion: 2, vulnerabilities: {} };

const lock = { packages: { '': {} } };
const report = () => Promise.resolve(JSON.stringify(clean));

describe('auditLockfile', () => {
  it('tries again when npm gives no report', async () => {
    const answers = ['{"error":{"summary":"busy"}}', JSON.stringify(clean)];
    expect(
      await auditLockfile({
        root: await tempRepo({ 'package-lock.json': lock }),
        retries: { delays: [0] },
        audit: () => Promise.resolve(answers.shift() ?? ''),
      }),
    ).toEqual(clean);
  });

  it('fails when no attempt gives a report', async () => {
    await expect(
      auditLockfile({
        root: await tempRepo({ 'package-lock.json': lock }),
        retries: { delays: [0] },
        audit: () => Promise.reject(new Error('registry down')),
      }),
    ).rejects.toThrow('registry down');
  });

  it('needs a lockfile', async () => {
    await expect(auditLockfile({ root: await tempRepo() })).rejects.toThrow(
      'No package-lock.json',
    );
  });

  it('audits the lockfile npm prefers', async () => {
    const root = await tempRepo({
      'npm-shrinkwrap.json': lock,
      'package-lock.json': lock,
    });
    await auditLockfile({
      root,
      audit: async (cwd) => {
        expect(await readdir(cwd)).toEqual(['npm-shrinkwrap.json']);
        return report();
      },
    });
  });

  it('audits a lockfile from before npm 7', async () => {
    const root = await tempRepo({
      'package-lock.json': { lockfileVersion: 1, dependencies: {} },
    });
    expect(await auditLockfile({ root, audit: report })).toEqual(clean);
  });

  it('audits a copy of the lockfile and manifests, and nothing else', async () => {
    const outside = `ci-test-${randomUUID()}`;
    const parent = await tempRepo({
      [`${outside}/package.json`]: {},
      'repo/.npmrc': 'offline=true',
      'repo/package.json': {},
      'repo/package-lock.json': {
        packages: {
          '': {},
          'packages/core': {},
          'packages/gone': {},
          'node_modules/dep': {},
          'packages/core/node_modules/dep': {},
          [`../${outside}`]: {},
        },
      },
      'repo/packages/core/package.json': {},
      'repo/packages/core/.npmrc': '',
      'repo/node_modules/dep/package.json': {},
    });
    const root = join(parent, 'repo');
    let copied: string[] = [];
    let copy = '';
    await auditLockfile({
      root,
      audit: async (cwd) => {
        copy = cwd;
        copied = (await readdir(cwd, { recursive: true, withFileTypes: true }))
          .filter((e) => e.isFile())
          .map((e) => relative(cwd, join(e.parentPath, e.name)))
          .map((path) => path.split(sep).join('/'))
          .sort();
        return report();
      },
    });
    expect(copied).toEqual([
      'package-lock.json',
      'package.json',
      'packages/core/package.json',
    ]);
    expect(existsSync(join(copy, '..', outside))).toBe(false);
    expect(existsSync(copy)).toBe(false);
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
