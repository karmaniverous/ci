import { describe, expect, it } from 'vitest';

import {
  lowestVersion,
  nodeFloor,
  nodeVersions,
  nvmrcVersion,
} from './nodeVersions.ts';

const engines = (...ranges: (string | undefined)[]) =>
  ranges.map((node, i) => ({ dir: `packages/${String(i)}`, node }));

describe('nodeFloor', () => {
  it.each([
    [['>=22.13'], '22.13.0'],
    [[undefined, '>=24.22.2'], '24.22.2'],
    [['>=20', '>=24'], '24.0.0'],
    [['^22.12.0 || ^24.0.0 || >=26.0.0'], '22.12.0'],
    [['^24 || ^22'], '22.0.0'],
    // The second alternative of the first range, not its minimum.
    [['^22 || ^24', '>=23'], '24.0.0'],
  ])('is the lowest version that suits %j', (ranges, floor) => {
    expect(nodeFloor(engines(...ranges))).toBe(floor);
  });

  it('is undefined when no package says', () => {
    expect(nodeFloor(engines(undefined))).toBeUndefined();
  });

  it('names a package with an invalid range', () => {
    expect(() => nodeFloor(engines('>=22', 'new'))).toThrow(
      'engines.node is not a valid range in packages/1 ("new")',
    );
  });

  it.each(['*', '', '<25'])('refuses "%s", with no lowest version', (range) => {
    expect(() => nodeFloor(engines(range))).toThrow(
      'engines.node sets no lowest version',
    );
    expect(nodeFloor(engines(range, '>=24'))).toBe('24.0.0');
  });

  it('fails when no version suits every package', () => {
    expect(() => nodeFloor(engines('^22', '>=24'))).toThrow(
      'No Node version satisfies engines.node in packages/0 ("^22"), packages/1 (">=24")',
    );
  });
});

describe('nvmrcVersion', () => {
  it.each([
    ['24\n', '24'],
    ['v24.22.2\r\n', '24.22.2'],
    ['# pinned\n\n22 # why\n', '22'],
    ['lts/*', 'lts/*'],
  ])('reads %j', (text, version) => {
    expect(nvmrcVersion(text)).toBe(version);
  });

  it.each(['', '# none', 'latest!'])('refuses %j', (text) => {
    expect(() => nvmrcVersion(text)).toThrow('.nvmrc names no Node version');
  });
});

describe('lowestVersion', () => {
  it.each([
    [['24', '24.0.0'], '24.0.0', '24.0.0'],
    [['24', '22.13', '23'], '22.13.0', '22.13'],
    [['lts/*', '24', '26'], undefined, '24'],
    [['24', 'lts/*'], undefined, '24'],
    [['lts/*', 'lts/jod'], undefined, 'lts/*'],
  ])('of %j with floor %s takes %s', (versions, floor, expected) => {
    expect(lowestVersion(versions, floor)).toBe(expected);
  });
});

describe('nodeVersions', () => {
  it("takes the repo's own list as it is", () => {
    expect(
      nodeVersions({ configured: ['26'], floor: '22.13.0', nvmrc: '24' }),
    ).toEqual(['26']);
  });

  it.each([
    ['22.13.0', '24', ['22.13.0', '24']],
    ['24.0.0', '24.0.0', ['24.0.0']],
    // One major: the floor alone.
    ['24.22.2', '24', ['24.22.2']],
    ['24.22.2', '24.24.0', ['24.22.2']],
    // These can become another major.
    ['24.22.2', '>=24', ['24.22.2', '>=24']],
    ['24.22.2', 'lts/*', ['24.22.2', 'lts/*']],
    ['22.13.0', undefined, ['22.13.0']],
    [undefined, '24', ['24']],
  ])('defaults to floor %s and .nvmrc %s', (floor, nvmrc, versions) => {
    expect(nodeVersions({ configured: undefined, floor, nvmrc })).toEqual(
      versions,
    );
  });

  it('fails when the repo states none', () => {
    expect(() =>
      nodeVersions({
        configured: undefined,
        floor: undefined,
        nvmrc: undefined,
      }),
    ).toThrow('No Node version to test');
  });
});
