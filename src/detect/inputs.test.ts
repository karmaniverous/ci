import { describe, expect, it } from 'vitest';

import {
  docsCommands,
  givenNodeVersions,
  nodeVersionSchema,
  packageCommands,
  type RawInputs,
  testedOses,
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

describe('testedOses', () => {
  it('returns the runners, Linux and Windows when they are left out', () => {
    expect(testedOses(given({ os: '["windows-latest"]' }))).toEqual([
      'windows-latest',
    ]);
    expect(testedOses(given({}))).toEqual(['ubuntu-latest', 'windows-latest']);
  });

  it.each([
    ['[]', 'name at least one OS'],
    ['["ubuntu-latest", "ubuntu-latest"]', 'an OS repeats'],
    ['["macos-latest"]', 'ubuntu-latest'],
  ])('refuses %s', (text, message) => {
    expect(() => testedOses(given({ os: text }))).toThrow(message);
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
