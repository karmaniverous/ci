/**
 * Installs a pinned command-line tool from its GitHub release: downloads the
 * archive for this platform, checks it against the SHA-256 the release
 * publishes and unpacks it. Uses the network, writes to the directory it is
 * given.
 *
 * @module
 */
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { retry, type RetryOptions } from './retry.ts';
import { runOrThrow } from './run.ts';

/** A tool pinned to one GitHub release, with GoReleaser's file names. */
export interface PinnedTool {
  /** The command's name. */
  name: string;
  /** The pinned version. */
  version: string;
  /** The repo that releases it, `owner/name`. */
  repo: string;
  /** The end of the archive's file name, per `<process.platform>-<process.arch>`. */
  archives: Readonly<Partial<Record<string, string>>>;
}

/** Options for {@link installTool}. */
export interface InstallOptions {
  /** Where to unpack; a folder for the tool and version is made in it. */
  into: string;
  /** The platform to install for; this machine's by default. */
  platform?: string;
  /** The download function; `fetch` by default. */
  download?: (url: string) => Promise<Response>;
  /** How a failed download is retried. */
  retries?: RetryOptions;
}

/** Windows' own tar unpacks zip and `C:` paths; the one Git ships does neither. */
const tarCommand = () =>
  process.platform === 'win32'
    ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : 'tar';

/** The SHA-256 a checksums file (`<sha256>  <file>` per line) gives a file. */
const publishedChecksum = (checksums: string, file: string) =>
  checksums
    .split(/\r?\n/)
    .map((line) => /^(?<sha256>[0-9a-f]{64}) [ *](?<name>\S+)$/.exec(line))
    .find((match) => match?.groups?.name === file)?.groups?.sha256;

/**
 * Install a pinned tool.
 *
 * @param tool - The tool.
 * @param options - Where to install it.
 * @returns The path of its executable.
 * @throws Error when the platform has no archive, a download fails, or the archive's checksum is missing or differs.
 */
export const installTool = async (
  { name, version, repo, archives }: PinnedTool,
  {
    into,
    platform = `${process.platform}-${process.arch}`,
    download = (from) => fetch(from),
    retries,
  }: InstallOptions,
): Promise<string> => {
  const archive = archives[platform];
  if (archive === undefined)
    throw new Error(`No ${name} archive for ${platform}`);
  const get = (file: string) =>
    retry(async () => {
      const url = `https://github.com/${repo}/releases/download/v${version}/${file}`;
      const response = await download(url);
      if (!response.ok)
        throw new Error(
          `Cannot download ${url}: HTTP ${String(response.status)}`,
        );
      return Buffer.from(await response.arrayBuffer());
    }, retries);

  const file = `${name}_${version}_${archive}`;
  const checksums = await get(`${name}_${version}_checksums.txt`);
  const expected = publishedChecksum(checksums.toString('utf8'), file);
  if (expected === undefined)
    throw new Error(`${name} ${version} publishes no checksum for ${file}`);
  const bytes = await get(file);
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== expected)
    throw new Error(
      `Checksum mismatch for ${file}: expected ${expected}, got ${actual}`,
    );

  const dir = join(into, `${name}-${version}`);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, file), bytes);
  await runOrThrow(tarCommand(), ['-xf', file], { cwd: dir });
  return join(dir, platform.startsWith('win32') ? `${name}.exe` : name);
};
