/**
 * The command-line tools `ci` runs, each pinned to one release. Pure data.
 * To move a version, copy the new hashes from the release's checksums file.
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
    'linux-x64': {
      suffix: 'linux_amd64.tar.gz',
      sha256:
        '95768c11ecada399e88df145e9ea00fee3a83f473a63498892b492b168b06ee6',
    },
    'linux-arm64': {
      suffix: 'linux_arm64.tar.gz',
      sha256:
        '50c31206b9a4e8db118b673af3085d5b4d326d73e472219232724bf0a2685a63',
    },
    'win32-x64': {
      suffix: 'windows_amd64.tar.gz',
      sha256:
        'f36a5a58cb39741ada5f0d972a947a1efc5c9574bde2e0a6b4e4de609eee3e6c',
    },
  },
};

/** actionlint, which checks `ci`'s own workflows. */
export const actionlint: PinnedTool = {
  name: 'actionlint',
  version: '1.7.12',
  repo: 'rhysd/actionlint',
  archives: {
    'linux-x64': {
      suffix: 'linux_amd64.tar.gz',
      sha256:
        '8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8',
    },
    'linux-arm64': {
      suffix: 'linux_arm64.tar.gz',
      sha256:
        '325e971b6ba9bfa504672e29be93c24981eeb1c07576d730e9f7c8805afff0c6',
    },
    'win32-x64': {
      suffix: 'windows_amd64.zip',
      sha256:
        '6e7241b51e6817ea6a047693d8e6fed13b31819c9a0dd6c5a726e1592d22f6e9',
    },
  },
};
