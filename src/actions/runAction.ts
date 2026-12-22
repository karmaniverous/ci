/**
 * The entry point every action shares: runs it and turns anything thrown
 * into a failed step with a readable message. Writes workflow commands.
 *
 * @module
 */
import * as core from '@actions/core';

import { messageOf } from './messageOf.ts';

/**
 * Run an action's main function.
 *
 * @param main - The action.
 */
export const runAction = async (
  main: () => void | Promise<void>,
): Promise<void> => {
  try {
    await main();
  } catch (error) {
    core.setFailed(messageOf(error));
  }
};
