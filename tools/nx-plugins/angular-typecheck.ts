import {
  type CreateNodes,
  type CreateNodesResult,
  createNodesFromFiles,
  readJsonFile,
  type TargetConfiguration,
} from '@nx/devkit';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export interface AngularTypecheckOptions {
  targetName?: string;
}

/**
 * Infers a cached `typecheck` target for every Angular project (app or lib),
 * type-checking sources, specs and templates via `ngc --noEmit` (strictTemplates).
 * `@nx/js/typescript` does not infer one for Angular's solution-style tsconfigs.
 */
export const createNodes: CreateNodes<AngularTypecheckOptions> = [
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
  { targetName = 'typecheck' }: AngularTypecheckOptions,
  workspaceRoot: string,
): CreateNodesResult {
  const projectRoot = dirname(configFile);
  const absoluteRoot = join(workspaceRoot, projectRoot);

  if (
    !existsSync(join(absoluteRoot, 'project.json')) ||
    !isAngularProject(join(absoluteRoot, 'tsconfig.json'))
  ) {
    return {};
  }

  const tsconfigs = [basename(configFile), 'tsconfig.spec.json'].filter((file) =>
    existsSync(join(absoluteRoot, file)),
  );

  const target: TargetConfiguration = {
    executor: 'nx:run-commands',
    cache: true,
    inputs: [
      'default',
      '^production',
      { externalDependencies: ['typescript', '@angular/compiler-cli'] },
    ],
    options: {
      cwd: projectRoot,
      command: tsconfigs.map((file) => `ngc -p ${file} --noEmit`).join(' && '),
    },
    metadata: {
      technologies: ['typescript', 'angular'],
      description: 'Type-checks sources, specs and templates with the Angular compiler.',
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
