import {
  type CreateNodes,
  type CreateNodesResult,
  createNodesFromFiles,
  readJsonFile,
  type TargetConfiguration,
} from '@nx/devkit';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export interface TypecheckOptions {
  targetName?: string;
}

/**
 * Infers a cached `typecheck` target for every app and lib with a `project.json`, covering
 * sources **and specs**:
 * - Angular projects: `ngc --noEmit` (also checks templates under strictTemplates). `@nx/js/typescript`
 *   does not infer one for Angular's solution-style tsconfigs.
 * - Other TypeScript projects: `tsc --noEmit`. `@nx/js/typescript` only checks `tsconfig.lib.json`,
 *   and Vitest strips types without checking them, so spec type errors would otherwise go unnoticed.
 *
 * Registered after `@nx/js/typescript` in nx.json, so this target wins.
 */
export const createNodes: CreateNodes<TypecheckOptions> = [
  '**/tsconfig.{app,lib}.json',
  (configFiles, options, context) =>
    createNodesFromFiles(
      (configFile, opts, ctx) => inferTypecheckTarget(configFile, opts ?? {}, ctx.workspaceRoot),
      configFiles,
      options,
      context,
    ),
];

function inferTypecheckTarget(
  configFile: string,
  { targetName = 'typecheck' }: TypecheckOptions,
  workspaceRoot: string,
): CreateNodesResult {
  const projectRoot = dirname(configFile);
  const absoluteRoot = join(workspaceRoot, projectRoot);

  if (!existsSync(join(absoluteRoot, 'project.json'))) {
    return {};
  }

  const angular = isAngularProject(join(absoluteRoot, 'tsconfig.json'));
  const compiler = angular ? 'ngc' : 'tsc';
  const tsconfigs = [basename(configFile), 'tsconfig.spec.json'].filter((file) =>
    existsSync(join(absoluteRoot, file)),
  );

  const target: TargetConfiguration = {
    executor: 'nx:run-commands',
    cache: true,
    inputs: [
      'default',
      '^production',
      {
        externalDependencies: angular ? ['typescript', '@angular/compiler-cli'] : ['typescript'],
      },
    ],
    options: {
      cwd: projectRoot,
      command: tsconfigs.map((file) => `${compiler} -p ${file} --noEmit`).join(' && '),
    },
    metadata: {
      technologies: angular ? ['typescript', 'angular'] : ['typescript'],
      description: angular
        ? 'Type-checks sources, specs and templates with the Angular compiler.'
        : 'Type-checks sources and specs with the TypeScript compiler.',
    },
  };

  return { projects: { [projectRoot]: { targets: { [targetName]: target } } } };
}

function isAngularProject(tsconfigPath: string): boolean {
  return (
    existsSync(tsconfigPath) &&
    readJsonFile<{ angularCompilerOptions?: unknown }>(tsconfigPath).angularCompilerOptions !==
      undefined
  );
}
