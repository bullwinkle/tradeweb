import { createProjectGraphAsync } from '@nx/devkit';
import { Stryker } from '@stryker-mutator/core';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync } from 'node:fs';
import { changedRanges, isProduction } from './mutation-scope.mjs';

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}

function summarize(message) {
  process.stdout.write(`${message}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${message}\n\n`);
  }
}

const [selection, revision] = process.argv.slice(2);
const base =
  selection === '--base'
    ? git('rev-parse', '--verify', '--end-of-options', `${revision}^{commit}`).trim()
    : undefined;
const { nodes } = await createProjectGraphAsync();
const projects = Object.values(nodes).filter(
  ({ data }) => data.targets?.test?.options?.command === 'vitest',
);
if (!base && !projects.some(({ name }) => name === selection)) {
  throw new Error(`Choose a Vitest project: ${projects.map(({ name }) => name).join(', ')}`);
}

// Diff all sources together so moving a file doesn't make every line look new.
const targets = base
  ? changedRanges(
      git(
        '-c',
        'core.quotePath=false',
        'diff',
        '--no-color',
        '--unified=0',
        '--find-renames',
        '--dst-prefix=b/',
        '--diff-filter=AMR',
        base,
        '--',
        '*.ts',
      ),
    )
  : git('ls-files', '-z', '--', '*.ts').split('\0').filter(isProduction);

let ran = false;
for (const { name, data } of projects) {
  if (!base && name !== selection) continue;
  const mutate = targets.filter((target) => target.startsWith(`${data.sourceRoot}/`));
  if (!mutate.length) continue;
  ran = true;
  if (name === 'market-producer') {
    // The Nx test target owns the market-producer-wasm build dependency and its cache.
    execFileSync('nx', ['test', name], { stdio: 'inherit' });
  }
  const configFile = ['vitest', 'vite']
    .map((tool) => `${data.root}/${tool}.config.mts`)
    .find(existsSync);
  if (!configFile) throw new Error(`Missing Vitest configuration for ${name}`);
  const results = await new Stryker({
    mutate,
    testRunner: 'vitest',
    // Isolate jsdom window globals, but keep native Wasm exceptions in the Node test realm.
    vitest: {
      configFile,
      related: false,
      pool: existsSync(`${data.sourceRoot}/test-setup.ts`) ? 'vmForks' : 'forks',
    },
    cleanTempDir: 'always',
    coverageAnalysis: 'perTest',
    concurrency: 2,
    ignorePatterns: ['.nx', '.angular', 'target', 'coverage', '/dist/apps', '/dist/mutation'],
    reporters: ['clear-text', 'html', 'json'],
    htmlReporter: { fileName: `dist/mutation/${name}.html` },
    jsonReporter: { fileName: `dist/mutation/${name}.json` },
  }).runMutationTest();
  const counts = Object.entries(Object.groupBy(results, (result) => result.status)).map(
    ([status, mutants]) => `${status}: ${mutants.length}`,
  );
  summarize(`**${name}** — ${counts.join(', ') || 'No mutants generated'}`);
}
if (!ran) summarize('No eligible production TypeScript changes to mutate.');
