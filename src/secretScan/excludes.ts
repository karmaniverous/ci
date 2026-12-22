/**
 * The paths the secret scan leaves out: the shared defaults plus the repo's
 * own exclude file. Reads the file system.
 *
 * @module
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

/** Generated files no repo scans, whose hashes look like keys: npm's lockfile and TypeDoc's search index. */
export const defaultExcludes: readonly string[] = [
  String.raw`(^|/)(package-lock|npm-shrinkwrap)\.json$`,
  String.raw`(^|/)docs/assets/(search|navigation)\.js$`,
];

/**
 * The patterns to exclude.
 *
 * @param file - The repo's exclude file: one regular expression per line; blank lines and `#` comments are ignored. It need not exist.
 * @returns The defaults, then the repo's own.
 */
export const excludePatterns = async (file: string): Promise<string[]> => {
  const own = existsSync(file)
    ? (await readFile(file, 'utf8'))
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== '' && !line.startsWith('#'))
    : [];
  return [...defaultExcludes, ...own];
};
