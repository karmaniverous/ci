import { describe, expect, it } from 'vitest';

import { ciConfigSchema, nodeVersionSchema } from './config.ts';

describe('ciConfigSchema', () => {
  it('defaults to both OSes, no extra checks and no deploy', () => {
    expect(ciConfigSchema.parse({})).toEqual({
      os: ['ubuntu-latest', 'windows-latest'],
      extraChecks: [],
      deploy: 'none',
    });
  });

  it('runs an extra check on Linux with no setup unless it says otherwise', () => {
    expect(
      ciConfigSchema.parse({ extraChecks: [{ name: 'a', commands: ['b'] }] })
        .extraChecks,
    ).toEqual([
      { name: 'a', os: ['ubuntu-latest'], setupCommands: [], commands: ['b'] },
    ]);
  });

  it("accepts repo-tools' pack settings", () => {
    expect(
      ciConfigSchema.parse({ pack: { forbidden: ['**/*.test.*'] } }).pack,
    ).toEqual({ forbidden: ['**/*.test.*'] });
  });

  it.each([
    ['an unknown key', { nodeVersion: ['24'] }, 'nodeVersion'],
    ['an unknown OS', { os: ['ubuntu'] }, 'ubuntu-latest'],
    ['no OS', { os: [] }, 'name at least one OS'],
    [
      'a repeated OS',
      { os: ['ubuntu-latest', 'ubuntu-latest'] },
      'an OS repeats',
    ],
    ['no Node version', { nodeVersions: [] }, 'name at least one Node version'],
    ['a repeated Node version', { nodeVersions: ['24', '24'] }, 'repeats'],
    ['a check with no commands', { extraChecks: [{ name: 'a' }] }, 'commands'],
    [
      'a check with an empty list of commands',
      { extraChecks: [{ name: 'a', commands: [] }] },
      'give at least one command',
    ],
    [
      'a blank command',
      { extraChecks: [{ name: 'a', commands: [' '] }] },
      'a command is empty',
    ],
    [
      'two checks of one name',
      {
        extraChecks: [
          { name: 'a', commands: ['b'] },
          { name: 'a', commands: ['c'] },
        ],
      },
      'share a name',
    ],
    [
      'the serverless target',
      { deploy: 'serverless' },
      'the serverless target is reserved',
    ],
    [
      'the amplify target',
      { deploy: 'amplify' },
      'the amplify target is reserved',
    ],
    ['an unknown target', { deploy: 'ftp' }, 'the only deploy target'],
  ])('refuses %s', (_, config, message) => {
    expect(ciConfigSchema.safeParse(config).error?.message).toContain(message);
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
