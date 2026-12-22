/**
 * Finds a pinned tool for this repo's scripts: the executable an
 * environment variable names, for a machine that can't download it, or a
 * fresh checksum-verified install.
 *
 * @module
 */
import { installTool, type PinnedTool } from '../src/tools/installTool.ts';

/**
 * The path of a pinned tool.
 *
 * @param tool - The tool.
 * @param into - Where to install it.
 * @returns `<NAME>_BIN` from the environment when set; otherwise the installed executable.
 */
export const toolPath = async (
  tool: PinnedTool,
  into: string,
): Promise<string> =>
  process.env[`${tool.name.toUpperCase()}_BIN`] ??
  (await installTool(tool, { into }));
