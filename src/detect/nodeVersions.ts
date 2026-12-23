/**
 * Works out the Node floor of a repo from its packages' `engines.node`, and
 * the Node versions Checks tests. Pure.
 *
 * @module
 */
import {
  compare,
  major,
  minVersion,
  satisfies,
  subset,
  validRange,
} from 'semver';

import { nodeVersionSchema } from './inputs.ts';

/** What one package says about Node. */
export interface PackageEngine {
  /** Its directory, relative to the repo root; `.` for the root. */
  dir: string;
  /** Its `engines.node`, when it has one. */
  node: string | undefined;
}

/**
 * The Node floor: the lowest version every package's `engines.node` accepts.
 *
 * @param engines - What each package says.
 * @returns The version, or `undefined` when no package has an `engines.node`.
 * @throws Error naming the packages when a range is invalid, no version suits them all, or none sets a lowest version.
 */
export const nodeFloor = (
  engines: readonly PackageEngine[],
): string | undefined => {
  const ranges = engines.flatMap(({ dir, node }) =>
    node === undefined ? [] : [{ dir, node }],
  );
  const describe = () =>
    ranges.map(({ dir, node }) => `${dir} ("${node}")`).join(', ');
  const invalid = ranges.filter(({ node }) => validRange(node) === null);
  if (invalid.length > 0)
    throw new Error(
      `engines.node is not a valid range in ${invalid.map(({ dir, node }) => `${dir} ("${node}")`).join(', ')}`,
    );
  if (ranges.length === 0) return undefined;
  // The lowest version in an intersection of ranges is some comparator's own
  // lower bound, so the candidates are each alternative's minimum.
  const floor = ranges
    .flatMap(({ node }) => node.split('||'))
    .flatMap((alternative) => minVersion(alternative) ?? [])
    .sort(compare)
    .find((v) => ranges.every(({ node }) => satisfies(v, node)));
  if (floor === undefined)
    throw new Error(`No Node version satisfies engines.node in ${describe()}`);
  if (floor.version === '0.0.0')
    throw new Error(
      `engines.node sets no lowest version in ${describe()}; give one, such as ">=24"`,
    );
  return floor.version;
};

/**
 * The version an `.nvmrc` names.
 *
 * @param text - The file's text.
 * @returns Its version, without a leading `v`.
 * @throws Error when it names no version.
 */
export const nvmrcVersion = (text: string): string => {
  const line = text
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*$/, '').trim())
    .find((l) => l !== '');
  const parsed = nodeVersionSchema.safeParse(line?.replace(/^v(?=\d)/, ''));
  if (!parsed.success)
    throw new Error(`.nvmrc names no Node version: "${text.trim()}"`);
  return parsed.data;
};

/**
 * Of the versions tested, the one closest to the lowest Node a user may have.
 *
 * @param versions - The versions Checks tests.
 * @param floor - The Node floor, when a package has `engines.node`.
 * @returns The floor itself when it is tested, or else the lowest version; a name such as `lts/*` counts as the highest.
 */
export const lowestVersion = (
  versions: readonly string[],
  floor: string | undefined,
): string => {
  if (floor !== undefined && versions.includes(floor)) return floor;
  const lowest = (v: string) =>
    validRange(v) === null ? undefined : minVersion(v);
  return versions.reduce((best, v) => {
    const [a, b] = [lowest(best), lowest(v)];
    return b && (!a || compare(b, a) < 0) ? v : best;
  });
};

/** Where the Node versions come from. */
export interface NodeVersionSources {
  /** The `node-versions` input, when the caller gives it. */
  configured: readonly string[] | undefined;
  /** The Node floor, when a package has `engines.node`. */
  floor: string | undefined;
  /** The `.nvmrc` version, when the repo has the file. */
  nvmrc: string | undefined;
}

/** Whether a version, as `.nvmrc` names it, is always of the same major as the floor. A name such as `lts/*` moves on. */
const sameMajor = (floor: string, version: string): boolean =>
  validRange(version) !== null && subset(version, `${String(major(floor))}.x`);

/**
 * The Node versions Checks tests: the `node-versions` input, or else the
 * floor, and the `.nvmrc` version when its major is another one.
 *
 * @param sources - What the repo states.
 * @returns The versions, in order.
 * @throws Error when the repo states none.
 */
export const nodeVersions = ({
  configured,
  floor,
  nvmrc,
}: NodeVersionSources): string[] => {
  if (configured !== undefined) return [...configured];
  const defaults = [floor, nvmrc].filter((v) => v !== undefined);
  if (defaults.length === 0)
    throw new Error(
      'No Node version to test: set engines.node in package.json, add an .nvmrc, or give the node-versions input',
    );
  return floor !== undefined && nvmrc !== undefined && sameMajor(floor, nvmrc)
    ? [floor]
    : [...new Set(defaults)];
};
