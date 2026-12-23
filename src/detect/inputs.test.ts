import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { z } from 'zod';

import {
  docsCommands,
  givenNodeVersions,
  linuxRunner,
  nodeVersionSchema,
  packageCommands,
  type RawInputs,
  testedRunners,
} from './inputs.ts';

const given = (inputs: Partial<RawInputs>): RawInputs => ({
  'package-commands': '',
  'docs-commands': '',
  'node-versions': '',
  os: '',
  ...inputs,
});

describe('packageCommands', () => {
  it('returns the commands, [] included', () => {
    expect(
      packageCommands(given({ 'package-commands': '["a", "b"]' })),
    ).toEqual(['a', 'b']);
    expect(packageCommands(given({ 'package-commands': '[]' }))).toEqual([]);
  });

  it.each([
    ['', 'package-commands is required'],
    [' ', 'package-commands is required'],
    ['npm run verify', 'package-commands input is not valid JSON'],
    ['"npm run verify"', 'package-commands input: '],
    ['[" "]', 'a command is empty'],
  ])('refuses "%s"', (text, message) => {
    expect(() => packageCommands(given({ 'package-commands': text }))).toThrow(
      message,
    );
  });
});

describe('docsCommands', () => {
  it.each([
    ['["npm run docs"]', true, ['npm run docs']],
    ['[]', true, []],
    ['', false, []],
  ])(
    'takes "%s" when a docs script is there: %s',
    (text, hasDocs, commands) => {
      expect(docsCommands(given({ 'docs-commands': text }), hasDocs)).toEqual(
        commands,
      );
    },
  );

  it.each([
    ['', true, 'docs-commands is required'],
    ['["npm run docs"]', false, 'docs-commands is given, but'],
    ['[]', false, 'docs-commands is given, but'],
    ['{}', true, 'docs-commands input: '],
  ])(
    'refuses "%s" when a docs script is there: %s',
    (text, hasDocs, message) => {
      expect(() =>
        docsCommands(given({ 'docs-commands': text }), hasDocs),
      ).toThrow(message);
    },
  );
});

describe('givenNodeVersions', () => {
  it('returns the versions, or nothing when they are left out', () => {
    expect(
      givenNodeVersions(given({ 'node-versions': '["24", "26"]' })),
    ).toEqual(['24', '26']);
    expect(givenNodeVersions(given({}))).toBeUndefined();
  });

  it.each([
    ['[]', 'name at least one Node version'],
    ['["24", "24"]', 'a Node version repeats'],
    ['["new"]', 'not a Node version'],
  ])('refuses %s', (text, message) => {
    expect(() => givenNodeVersions(given({ 'node-versions': text }))).toThrow(
      message,
    );
  });
});

const readWorkflow = async (file: string): Promise<unknown> =>
  parse(
    await readFile(
      join(import.meta.dirname, '../../.github/workflows', file),
      'utf8',
    ),
  );

describe('testedRunners', () => {
  it('defaults to one Ubuntu version and Windows', () => {
    expect(testedRunners(given({}))).toEqual([linuxRunner, 'windows-latest']);
  });

  it.each([
    ['["linux"]', [linuxRunner]],
    ['["windows-latest"]', ['windows-latest']],
    ['["ubuntu-26.04", "windows-latest"]', ['ubuntu-26.04', 'windows-latest']],
    ['["ubuntu-latest"]', ['ubuntu-latest']],
  ])('reads %s', (text, runners) => {
    expect(testedRunners(given({ os: text }))).toEqual(runners);
  });

  it.each([
    ['[]', 'name at least one OS'],
    ['["ubuntu-latest", "ubuntu-latest"]', 'an OS repeats'],
    ['["linux", "ubuntu-24.04"]', 'an OS repeats'],
    ['["macos-latest"]', 'ubuntu-latest'],
    ['["ubuntu-24.4"]', 'ubuntu-24.04'],
  ])('refuses %s', (text, message) => {
    expect(() => testedRunners(given({ os: text }))).toThrow(message);
  });

  it("is where the workflow's own jobs run too", async () => {
    const { jobs } = z
      .object({
        jobs: z.record(z.string(), z.object({ 'runs-on': z.string() })),
      })
      .parse(await readWorkflow('ci.yml'));
    const runners = new Set(Object.values(jobs).map((job) => job['runs-on']));
    expect(runners).toEqual(new Set([linuxRunner, '${{ matrix.os }}']));
  });

  it('is where the actions are tested', async () => {
    expect(await readWorkflow('self.yml')).toMatchObject({
      jobs: {
        'action-tests': {
          strategy: {
            matrix: { os: expect.arrayContaining([linuxRunner]) as unknown },
          },
        },
      },
    });
  });
});

describe('nodeVersionSchema', () => {
  it.each(['24', '24.x', '24.22.2', 'lts/*', 'lts/krypton'])(
    'accepts %s',
    (version) => {
      expect(nodeVersionSchema.parse(version)).toBe(version);
    },
  );

  it.each(['', 'latest!', 'lts/', 'node'])('refuses "%s"', (version) => {
    expect(nodeVersionSchema.safeParse(version).success).toBe(false);
  });
});
