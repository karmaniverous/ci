import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { useTempRepos } from '../testing/tempRepo.ts';
import { installTool, type PinnedTool } from './installTool.ts';
import { runOrThrow } from './run.ts';

const tempRepo = useTempRepos();

const file = 'demo_1.0.0_linux_amd64.tar.gz';
const url = `https://github.com/example/demo/releases/download/v1.0.0/${file}`;

/** A tar.gz holding one file, `demo`. */
const archive = async () => {
  const dir = await tempRepo({ demo: 'the tool' });
  await runOrThrow('tar', ['-czf', file, 'demo'], { cwd: dir });
  return readFile(join(dir, file));
};

const sha256Of = (bytes: Buffer) =>
  createHash('sha256').update(bytes).digest('hex');

const demo = (sha256 = ''): PinnedTool => ({
  name: 'demo',
  version: '1.0.0',
  repo: 'example/demo',
  archives: { 'linux-x64': { suffix: 'linux_amd64.tar.gz', sha256 } },
});

/** Install a tool whose release serves `content`, or a 404 with none. */
const install = async (
  tool: PinnedTool,
  content?: Buffer,
  urls: string[] = [],
  delays: number[] = [],
) =>
  installTool(tool, {
    into: await tempRepo(),
    platform: 'linux-x64',
    retries: { delays },
    download: (from) => {
      urls.push(from);
      return Promise.resolve(
        content === undefined
          ? new Response('', { status: 404 })
          : new Response(new Uint8Array(content)),
      );
    },
  });

describe('installTool', () => {
  it('unpacks an archive that matches its pinned checksum', async () => {
    const bytes = await archive();
    const urls: string[] = [];
    const path = await install(demo(sha256Of(bytes)), bytes, urls);
    expect(await readFile(path, 'utf8')).toBe('the tool');
    expect(urls).toEqual([url]);
  });

  it('refuses an archive whose checksum differs', async () => {
    await expect(
      install(demo(sha256Of(Buffer.from('another'))), await archive()),
    ).rejects.toThrow('Checksum mismatch');
  });

  it('tries a failed download again', async () => {
    const urls: string[] = [];
    await expect(install(demo(), undefined, urls, [0, 0])).rejects.toThrow(
      'HTTP 404',
    );
    expect(urls).toHaveLength(3);
  });

  it('reports a failed download', async () => {
    await expect(install(demo())).rejects.toThrow('HTTP 404');
  });

  it('refuses a platform with no archive', async () => {
    await expect(
      installTool(demo(), { into: '.', platform: 'aix-ppc64' }),
    ).rejects.toThrow('No demo archive for aix-ppc64');
  });
});
