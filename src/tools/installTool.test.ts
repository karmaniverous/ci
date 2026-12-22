import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { installTool, type PinnedTool } from './installTool.ts';
import { runOrThrow } from './run.ts';

const tempRepo = useTempRepos();

const demo: PinnedTool = {
  name: 'demo',
  version: '1.0.0',
  repo: 'example/demo',
  archives: { 'linux-x64': 'linux_amd64.tar.gz' },
};
const file = 'demo_1.0.0_linux_amd64.tar.gz';
const checksumsFile = 'demo_1.0.0_checksums.txt';

/** A tar.gz holding one file, `demo`. */
const archive = async () => {
  const dir = await tempRepo({ demo: 'the tool' });
  await runOrThrow('tar', ['-czf', file, 'demo'], { cwd: dir });
  return readFile(join(dir, file));
};

const checksumOf = (bytes: Buffer) =>
  `${createHash('sha256').update(bytes).digest('hex')}  ${file}`;

/** Install the demo tool from a release holding `files`; any other file is a 404. */
const install = async (
  files: Readonly<Partial<Record<string, string | Buffer>>>,
  urls: string[] = [],
  delays: number[] = [],
) =>
  installTool(demo, {
    into: await tempRepo(),
    platform: 'linux-x64',
    retries: { delays },
    download: (url) => {
      urls.push(url);
      const content = files[basename(url)];
      return Promise.resolve(
        content === undefined
          ? new Response('', { status: 404 })
          : new Response(new Uint8Array(Buffer.from(content))),
      );
    },
  });

describe('installTool', () => {
  it('unpacks an archive that matches its published checksum', async () => {
    const bytes = await archive();
    const urls: string[] = [];
    const path = await install(
      {
        [file]: bytes,
        [checksumsFile]: `${'0'.repeat(64)}  other.tar.gz\n${checksumOf(bytes)}\n`,
      },
      urls,
    );
    expect(await readFile(path, 'utf8')).toBe('the tool');
    const release = 'https://github.com/example/demo/releases/download/v1.0.0';
    expect(urls).toEqual([`${release}/${checksumsFile}`, `${release}/${file}`]);
  });

  it('refuses an archive whose checksum differs', async () => {
    await expect(
      install({
        [file]: 'tampered',
        [checksumsFile]: checksumOf(await archive()),
      }),
    ).rejects.toThrow('Checksum mismatch');
  });

  it('refuses an archive with no published checksum', async () => {
    await expect(
      install({
        [file]: await archive(),
        [checksumsFile]: `${'0'.repeat(64)}  x${file}\n`,
      }),
    ).rejects.toThrow(`publishes no checksum for ${file}`);
  });

  it('tries a failed download again', async () => {
    const urls: string[] = [];
    await expect(install({}, urls, [0, 0])).rejects.toThrow('HTTP 404');
    expect(urls).toHaveLength(3);
  });

  it('reports a failed download', async () => {
    await expect(install({})).rejects.toThrow('HTTP 404');
  });

  it('refuses a platform with no archive', async () => {
    await expect(
      installTool(demo, { into: '.', platform: 'aix-ppc64' }),
    ).rejects.toThrow('No demo archive for aix-ppc64');
  });
});
