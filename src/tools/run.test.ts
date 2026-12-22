import { describe, expect, it } from 'vitest';

import { run, runOrThrow } from './run.ts';

const script = 'console.log("out"); console.error("why"); process.exit(3)';

describe('run', () => {
  it('collects the output, whatever the exit code', async () => {
    expect(await run(process.execPath, ['-e', script])).toEqual({
      code: 3,
      stdout: 'out\n',
      stderr: 'why\n',
    });
  });

  it('passes input through byte for byte in latin1', async () => {
    const echo = 'process.stdin.pipe(process.stdout)';
    const { stdout } = await run(process.execPath, ['-e', echo], {
      input: '\u00e9\0\u00a0',
      encoding: 'latin1',
    });
    expect(stdout).toBe('\u00e9\0\u00a0');
  });

  it('gives up on a command that takes too long, whatever it started', async () => {
    const started = Date.now();
    const command = `require('child_process').spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 5000)'], { stdio: 'inherit' })`;
    await expect(
      run(process.execPath, ['-e', command], { timeout: 1_000 }),
    ).rejects.toThrow('took over 1 seconds');
    expect(Date.now() - started).toBeLessThan(4_000);
  });

  it('fails when the command cannot start', async () => {
    await expect(run('no-such-command')).rejects.toThrow(
      'Cannot run no-such-command',
    );
  });
});

describe('runOrThrow', () => {
  it('returns trimmed output', async () => {
    expect(await runOrThrow(process.execPath, ['-e', 'console.log(1)'])).toBe(
      '1',
    );
  });

  it("carries the command's own error", async () => {
    await expect(runOrThrow(process.execPath, ['-e', script])).rejects.toThrow(
      'exited 3: why',
    );
  });
});
