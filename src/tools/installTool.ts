/**
 * Installs a pinned command-line tool from its GitHub release: downloads the
 * archive for this platform, checks it against the SHA-256 it is
 * pinned to and unpacks it. Uses the network, writes to the directory it is
 * given.
 *
 * @module
 */
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { retry, type RetryOptions } from './retry.ts';
import { runOrThrow } from './run.ts';

/** One platform's archive. */
interface PinnedArchive {
  /** The end of its file name, after the tool's name and version. */
  suffix: string;
  /** Its SHA-256, in lowercase hex. */
  sha256: string;
}

/** A tool pinned to one GitHub release, with GoReleaser's file names. */
export interface PinnedTool {
  /** The command's name. */
  name: string;
  /** The pinned version. */
  version: string;
  /** The repo that releases it, `owner/name`. */
  repo: string;
  /** Its archives, per `<process.platform>-<process.arch>`. */
  archives: Readonly<Partial<Record<string, PinnedArchive>>>;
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

/**
 * Install a pinned tool.
 *
 * @param tool - The tool.
 * @param options - Where to install it.
 * @returns The path of its executable.
 * @throws Error when the platform has no archive, a download fails, or the archive's checksum differs.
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
  const file = `${name}_${version}_${archive.suffix}`;
  const url = `https://github.com/${repo}/releases/download/v${version}/${file}`;
  const bytes = await retry(async () => {
    const response = await download(url);
    if (!response.ok)
      throw new Error(
        `Cannot download ${url}: HTTP ${String(response.status)}`,
      );
    return Buffer.from(await response.arrayBuffer());
  }, retries);

  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== archive.sha256)
    throw new Error(
      `Checksum mismatch for ${file}: expected ${archive.sha256}, got ${actual}`,
    );

  const dir = join(into, `${name}-${version}`);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, file), bytes);
  await runOrThrow(tarCommand(), ['-xf', file], { cwd: dir });
  return join(dir, platform.startsWith('win32') ? `${name}.exe` : name);
};
