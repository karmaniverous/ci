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
