/**
 * The command-line tools `ci` runs, each pinned to one release. Pure data.
 *
 * @module
 */
import type { PinnedTool } from './installTool.ts';

/** TruffleHog, the secret scanner. */
export const trufflehog: PinnedTool = {
  name: 'trufflehog',
  version: '3.100.2',
  repo: 'trufflesecurity/trufflehog',
  archives: {
    'linux-x64': 'linux_amd64.tar.gz',
    'linux-arm64': 'linux_arm64.tar.gz',
    'win32-x64': 'windows_amd64.tar.gz',
  },
};

/** actionlint, which checks `ci`'s own workflows. */
export const actionlint: PinnedTool = {
  name: 'actionlint',
  version: '1.7.12',
  repo: 'rhysd/actionlint',
  archives: {
    'linux-x64': 'linux_amd64.tar.gz',
    'linux-arm64': 'linux_arm64.tar.gz',
    'win32-x64': 'windows_amd64.zip',
  },
};
