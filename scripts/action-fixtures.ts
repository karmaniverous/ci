/**
 * Writes the repos the Action tests job runs the actions on, with their
 * lockfiles, into the folder it is given: `library`, a small package that
 * builds, packs and has docs; `broken`, the same but for an entry point its
 * tarball lacks; and `registry`, whose `.npmrc` names GitHub Packages, with
 * a token line of its own, whose docs script leaves an old site as it was, and
 * whose `repo-tools` is a stand-in. Each install records in `installed.json`
 * what it could see, and the stand-in's pack check in `packed.json`. Runs npm.
 *
 * @module
 */
import { execSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const target = resolve(process.argv[2]);

const { devDependencies, dependencies } = JSON.parse(
  await readFile(join(root, 'package.json'), 'utf8'),
) as Record<'dependencies' | 'devDependencies', Record<string, string>>;
const own: Record<string, string> = { ...dependencies, ...devDependencies };

/** Record whether npm has a token for GitHub Packages and whether one is left elsewhere. */
const record = `
const { execSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
const key = '//npm.pkg.github.com/:_authToken';
const config = execSync('npm config list', { encoding: 'utf8', shell: 'bash' });
writeFileSync(process.argv[2] === 'pack-check' ? 'packed.json' : 'installed.json', JSON.stringify({
  registryToken: config.includes(key + ' = (protected) ; overridden by env'),
  strayToken: 'TOKEN' in process.env,
}));
`;

const library = (types: string) => ({
  name: 'fixture',
  version: '1.0.0',
  type: 'module',
  engines: { node: '>=24' },
  files: ['dist'],
  exports: { '.': { types, default: './dist/index.js' } },
  scripts: { build: 'tsc', docs: 'typedoc', postinstall: 'node record.cjs' },
  devDependencies: Object.fromEntries(
    ['@karmaniverous/repo-tools', '@types/node', 'typedoc', 'typescript'].map(
      (name) => [name, own[name]],
    ),
  ),
});

const source = {
  'src/index.ts': '/** The answer. */\nexport const answer = 42;\n',
  'tsconfig.json': JSON.stringify({
    compilerOptions: {
      declaration: true,
      module: 'nodenext',
      outDir: 'dist',
      rootDir: 'src',
      strict: true,
      types: [],
    },
    include: ['src'],
  }),
  'typedoc.json': JSON.stringify({ entryPoints: ['src/index.ts'] }),
};

/** Names GitHub Packages. sh drops a variable with the name ci-setup uses, and the recorder needs it. */
const npmrc = [
  '@fixture:registry=https://npm.pkg.github.com',
  '//npm.pkg.github.com/:_authToken=${NOT_SET}',
  'script-shell=bash',
  '',
].join('\n');

/** Each repo's files; every one also gets the recorder. */
const fixtures: Readonly<Record<string, Record<string, string>>> = {
  library: {
    ...source,
    'package.json': JSON.stringify(library('./dist/index.d.ts')),
  },
  broken: {
    ...source,
    'package.json': JSON.stringify(library('./dist/missing.d.ts')),
  },
  registry: {
    '.npmrc': npmrc,
    'docs/index.html': 'left from before',
    'package.json': JSON.stringify({
      name: 'registry',
      scripts: { docs: 'node --version', postinstall: 'node record.cjs' },
      devDependencies: { 'repo-tools-stand-in': 'file:stand-in' },
    }),
    'stand-in/package.json': JSON.stringify({
      name: 'repo-tools-stand-in',
      version: '1.0.0',
      bin: { 'repo-tools': 'cli.cjs' },
    }),
    'stand-in/.npmrc': npmrc,
    'stand-in/cli.cjs': "#!/usr/bin/env node\nrequire('../record.cjs');\n",
  },
};

for (const [name, files] of Object.entries(fixtures)) {
  for (const [path, text] of Object.entries({
    ...files,
    'record.cjs': record,
  })) {
    const file = join(target, name, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  }
  execSync('npm install --package-lock-only --no-audit --no-fund', {
    cwd: join(target, name),
    stdio: 'inherit',
  });
}
