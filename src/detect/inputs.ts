/**
 * The workflow's inputs, each a JSON array as text: the schemas, and the
 * rule for `docs-commands`, which a repo gives exactly when it has docs.
 * Pure.
 *
 * @module
 */
import { validRange } from 'semver';
import { z } from 'zod';

import { parseJsonOrThrow } from '../actions/parseOrThrow.ts';

const distinct = (items: readonly string[]) =>
  new Set(items).size === items.length;

/**
 * The Ubuntu version every repo's Linux jobs run on unless its caller names
 * another. Fixed, so that GitHub moving `ubuntu-latest` changes nothing here.
 * The workflow's own Linux jobs name it too, which a test checks.
 */
export const linuxRunner = 'ubuntu-24.04';

/** The runners a caller can name. A label GitHub doesn't have would leave the job waiting, not failing. */
const runnerSchema = z.enum([
  'ubuntu-24.04',
  'ubuntu-26.04',
  'ubuntu-latest',
  'windows-latest',
]);

/** A runner's label. */
export type Runner = z.infer<typeof runnerSchema>;

/** An OS as a caller names it: a runner, or `linux` for {@link linuxRunner}. */
const osSchema = z
  .enum(['linux', ...runnerSchema.options])
  .transform((os): Runner => (os === 'linux' ? linuxRunner : os));

/** A Node version as `actions/setup-node` takes it: a semver version or range, or `lts/*`. */
export const nodeVersionSchema = z
  .string()
  .trim()
  .refine(
    (v) => /^lts\/\S+$/.test(v) || (v !== '' && validRange(v) !== null),
    'not a Node version (such as "24", "24.22.2" or "lts/*")',
  );

const commandsSchema = z.array(z.string().trim().min(1, 'a command is empty'));

const nodeVersionsSchema = z
  .array(nodeVersionSchema)
  .min(1, 'name at least one Node version, or leave node-versions out')
  .refine(distinct, 'a Node version repeats');

const osListSchema = z
  .array(osSchema)
  .min(1, 'name at least one OS')
  .refine(distinct, 'an OS repeats');

/** Every input, as the caller's `with:` spells it. */
export const inputNames = [
  'package-commands',
  'docs-commands',
  'node-versions',
  'os',
] as const;

/** An input's name. */
type InputName = (typeof inputNames)[number];

/** The inputs as the caller gave them; empty for one it left out. */
export type RawInputs = Readonly<Record<InputName, string>>;

/** Read one input; `undefined` when it was left out. */
const read = <S extends z.ZodType>(
  schema: S,
  name: InputName,
  inputs: RawInputs,
): z.output<S> | undefined =>
  inputs[name].trim() === ''
    ? undefined
    : parseJsonOrThrow(schema, inputs[name], `${name} input`);

/**
 * The Node versions to test.
 *
 * @param inputs - Every input, as text.
 * @returns The versions; `undefined` when the input was left out.
 * @throws Error when the input is invalid.
 */
export const givenNodeVersions = (inputs: RawInputs): string[] | undefined =>
  read(nodeVersionsSchema, 'node-versions', inputs);

/**
 * The runners to test on, {@link linuxRunner} and Windows unless the caller
 * says.
 *
 * @param inputs - Every input, as text.
 * @returns The runners.
 * @throws Error when the input is invalid.
 */
export const testedRunners = (inputs: RawInputs): Runner[] =>
  read(osListSchema, 'os', inputs) ?? [linuxRunner, 'windows-latest'];

/**
 * The commands that check the repo. There is no default: a run that checked
 * nothing would still pass.
 *
 * @param inputs - Every input, as text.
 * @returns The commands.
 * @throws Error when the input was left out or is invalid.
 */
export const packageCommands = (inputs: RawInputs): string[] => {
  const commands = read(commandsSchema, 'package-commands', inputs);
  if (commands === undefined)
    throw new Error(
      `package-commands is required: list the commands that check this repo, such as '["npm run verify"]', or give '[]' to run none`,
    );
  return commands;
};

/**
 * The commands that build the docs, checked against whether the repo has
 * docs to build.
 *
 * @param inputs - Every input, as text.
 * @param hasDocs - Whether the root `package.json` has a `docs` script.
 * @returns The commands; none when the repo has no docs.
 * @throws Error when the input is invalid, or given or left out against the repo's layout.
 */
export const docsCommands = (inputs: RawInputs, hasDocs: boolean): string[] => {
  const commands = read(commandsSchema, 'docs-commands', inputs);
  if (hasDocs && commands === undefined)
    throw new Error(
      `docs-commands is required, because the root package.json has a docs script: list the commands that build the docs, such as '["npm run docs"]', or give '[]' to build none`,
    );
  if (!hasDocs && commands !== undefined)
    throw new Error(
      'docs-commands is given, but the root package.json has no docs script: add the script, or remove the input',
    );
  return commands ?? [];
};
