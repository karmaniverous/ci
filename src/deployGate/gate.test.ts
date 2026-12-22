import { describe, expect, it } from 'vitest';

import { countDeploys, waitForTurn } from './gate.ts';

/** Run the gate on a clock of its own, with a count for each look. */
const gate = async (counts: number[], wait = 100) => {
  let time = 0;
  const looks: number[] = [];
  const opened = await waitForTurn({
    count: () => {
      looks.push(time);
      return Promise.resolve(counts[looks.length - 1]);
    },
    limit: 2,
    wait,
    poll: 40,
    log: () => undefined,
    now: () => time,
    sleep: (ms) => {
      time += ms;
      return Promise.resolve();
    },
  });
  return { opened, looks };
};

describe('waitForTurn', () => {
  it('opens at once below the limit', async () => {
    expect(await gate([1])).toEqual({ opened: true, looks: [0] });
  });

  it('waits at the limit, and opens when a deploy ends', async () => {
    expect(await gate([3, 2, 1])).toEqual({ opened: true, looks: [0, 40, 80] });
  });

  it('gives up after the longest wait, with a last look at its end', async () => {
    expect(await gate([2, 2, 2, 2])).toEqual({
      opened: false,
      looks: [0, 40, 80, 100],
    });
  });

  it('looks once when it may not wait', async () => {
    expect(await gate([2], 0)).toEqual({ opened: false, looks: [0] });
  });
});

describe('countDeploys', () => {
  it("reads the command's number", async () => {
    expect(await countDeploys('seq 3 | wc -l')).toBe(3);
  });

  it('fails when the command takes too long', async () => {
    await expect(countDeploys('sleep 5; echo 0', 500)).rejects.toThrow(
      'took over 0.5 seconds',
    );
  });

  it.each([
    ['prints no number', 'echo none', 'must print one number, not "none"'],
    ['prints more than a number', 'echo 3 deploys', 'not "3 deploys"'],
    ['prints nothing', 'true', 'must print one number'],
    ['fails', 'echo why >&2; exit 3', 'exited 3: why'],
    [
      'fails before its last line',
      'echo began >&2; false; echo 0',
      'exited 1: began',
    ],
    [
      'fails inside a pipe',
      'echo began >&2; false | echo 0',
      'exited 1: began',
    ],
  ])('fails when the command %s', async (_, command, message) => {
    await expect(countDeploys(command)).rejects.toThrow(message);
  });
});
