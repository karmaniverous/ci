/**
 * The `ci` key of a repo's root `package.json`: the schema of every setting
 * the workflow reads, with its defaults. Pure.
 *
 * @module
 */
import { validRange } from 'semver';
import { z } from 'zod';

/** The runners a job can use. */
const osSchema = z.enum(['ubuntu-latest', 'windows-latest']);

/** A runner: `ubuntu-latest` or `windows-latest`. */
export type Os = z.infer<typeof osSchema>;

const distinct = (items: readonly string[]) =>
  new Set(items).size === items.length;

const osListSchema = z
  .array(osSchema)
  .min(1, 'name at least one OS')
  .refine(distinct, 'an OS repeats');

const commandSchema = z.string().trim().min(1, 'a command is empty');

/** A Node version as `actions/setup-node` takes it: a semver version or range, or `lts/*`. */
export const nodeVersionSchema = z
  .string()
  .trim()
  .refine(
    (v) => /^lts\/\S+$/.test(v) || (v !== '' && validRange(v) !== null),
    'not a Node version (such as "24", "24.22.2" or "lts/*")',
  );

/** One of the repo's own checks: a named job running its own commands. */
const extraCheckSchema = z.strictObject({
  /** The job's name. */
  name: z.string().trim().min(1, 'name the check'),
  /** The runners it runs on. */
  os: osListSchema.default(['ubuntu-latest']),
  /** Commands run before the repo's install. */
  setupCommands: z.array(commandSchema).default([]),
  /** The check itself, in order, stopping at the first failure. */
  commands: z.array(commandSchema).min(1, 'give at least one command'),
});

/** One of the repo's own checks, defaults applied. */
export type ExtraCheck = z.infer<typeof extraCheckSchema>;

const reservedTargets: readonly unknown[] = ['amplify', 'serverless'];

/** The `ci` key, as a repo writes it. */
export const ciConfigSchema = z.strictObject({
  /** The Node versions Checks tests, on every OS; by default the `engines.node` floor and `.nvmrc`. */
  nodeVersions: z
    .array(nodeVersionSchema)
    .min(1, 'name at least one Node version, or leave nodeVersions out')
    .refine(distinct, 'a Node version repeats')
    .optional(),
  /** The OSes Checks runs on. */
  os: osListSchema.default(['ubuntu-latest', 'windows-latest']),
  /** The repo's own checks. */
  extraChecks: z
    .array(extraCheckSchema)
    .refine(
      (checks) => distinct(checks.map((c) => c.name)),
      'two extra checks share a name',
    )
    .default([]),
  /** The deploy target. */
  deploy: z
    .literal('none', {
      error: ({ input }) =>
        reservedTargets.includes(input)
          ? `the ${String(input)} target is reserved and not built yet; use "none"`
          : 'the only deploy target is "none"',
    })
    .default('none'),
  /** Settings of `repo-tools pack-check`. */
  pack: z
    .strictObject({
      /** Globs no published tarball may hold, besides `*.local` files. */
      forbidden: z.array(z.string()).default([]),
    })
    .optional(),
});

/** The `ci` key, defaults applied. */
export type CiConfig = z.infer<typeof ciConfigSchema>;
