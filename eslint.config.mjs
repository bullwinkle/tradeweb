// @ts-check
import nx from '@nx/eslint-plugin';
import vitest from '@vitest/eslint-plugin';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

const TS_FILES = ['**/*.ts', '**/*.mts', '**/*.cts'];
const JS_FILES = ['**/*.js', '**/*.mjs', '**/*.cjs'];
const SPEC_FILES = ['**/*.spec.ts', '**/*.test.ts', '**/test-setup.ts'];

/**
 * Architecture rules. Every project MUST carry exactly one `type:*` tag and
 * (for libraries) one `scope:*` tag. Untagged libraries cannot be imported by
 * anything, which makes tagging self-enforcing.
 *
 *   app ──► feature ──► ui ──► design-system
 *    │         │        │
 *    │         ├──► data-access ──► domain ──► util
 *    └─────────┴────────┴──────────────┴────────┘
 *
 * When introducing a new business scope (e.g. `scope:pricing`) add:
 *   { sourceTag: 'scope:pricing', onlyDependOnLibsWithTags: ['scope:pricing', 'scope:shared'] }
 */
const FRAMEWORK_FREE = ['@angular/*', '@angular/**', 'rxjs', 'rxjs/*', 'zone.js'];

const depConstraints = [
  // Layering (type:*)
  {
    sourceTag: 'type:app',
    onlyDependOnLibsWithTags: [
      'type:feature',
      'type:ui',
      'type:data-access',
      'type:domain',
      'type:util',
      'type:design-system',
    ],
  },
  {
    sourceTag: 'type:e2e',
    onlyDependOnLibsWithTags: ['type:domain', 'type:util'],
  },
  {
    sourceTag: 'type:feature',
    onlyDependOnLibsWithTags: [
      'type:ui',
      'type:data-access',
      'type:domain',
      'type:util',
      'type:design-system',
    ],
  },
  {
    sourceTag: 'type:ui',
    onlyDependOnLibsWithTags: ['type:ui', 'type:domain', 'type:util', 'type:design-system'],
  },
  {
    sourceTag: 'type:data-access',
    onlyDependOnLibsWithTags: ['type:data-access', 'type:domain', 'type:util'],
  },
  {
    sourceTag: 'type:domain',
    onlyDependOnLibsWithTags: ['type:domain', 'type:util'],
    bannedExternalImports: FRAMEWORK_FREE,
  },
  {
    sourceTag: 'type:util',
    onlyDependOnLibsWithTags: ['type:util'],
    bannedExternalImports: FRAMEWORK_FREE,
  },
  {
    sourceTag: 'type:design-system',
    onlyDependOnLibsWithTags: ['type:design-system'],
    bannedExternalImports: FRAMEWORK_FREE,
  },
  {
    // Workspace tooling (Nx plugins, generators, scripts) never imports product code
    sourceTag: 'type:tooling',
    onlyDependOnLibsWithTags: ['type:tooling'],
  },
  {
    // Rust crates compiled to .wasm. Consumed at runtime by URL, never imported from TS
    sourceTag: 'type:wasm',
    onlyDependOnLibsWithTags: [],
  },
  // Execution context (runtime:*)
  {
    // Code bundled into a Web Worker: no DOM framework, no zone, no Angular DI
    sourceTag: 'runtime:worker',
    bannedExternalImports: FRAMEWORK_FREE,
  },
  // Bounded contexts (scope:*)
  {
    sourceTag: 'scope:shared',
    onlyDependOnLibsWithTags: ['scope:shared'],
  },
  {
    sourceTag: 'scope:market',
    onlyDependOnLibsWithTags: ['scope:market', 'scope:shared'],
  },
];

export default defineConfig(
  globalIgnores([
    '**/dist',
    '**/coverage',
    '**/test-output',
    '**/test-results',
    '**/playwright-report',
    '**/.angular',
    '**/vite.config.*.timestamp*',
    '**/vitest.config.*.timestamp*',
  ]),

  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  // Registered globally so every project (and every lint rule below) can
  // reference the @angular-eslint plugins. Rules are inert in non-Angular code.
  ...nx.configs['flat/angular'],
  ...nx.configs['flat/angular-template'],

  {
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
      reportUnusedInlineConfigs: 'error',
    },
  },

  // Type-aware linting for all TypeScript sources.
  ...[...tseslint.configs.strictTypeChecked, ...tseslint.configs.stylisticTypeChecked].map(
    (config) => ({ ...config, files: TS_FILES }),
  ),
  {
    files: TS_FILES,
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  { files: JS_FILES, ...tseslint.configs.disableTypeChecked },

  {
    files: [...TS_FILES, ...JS_FILES],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          enforceBuildableLibDependency: true,
          allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
          depConstraints,
        },
      ],
      eqeqeq: ['error', 'always'],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'rxjs/operators',
              message: "Import operators from 'rxjs'.",
            },
            {
              name: '@angular/core',
              importNames: ['NgZone', 'provideZoneChangeDetection'],
              message: 'The app is zoneless: rely on signals and OnPush instead of NgZone.',
            },
            {
              name: '@angular/common',
              importNames: ['CommonModule', 'NgClass', 'NgStyle', 'NgIf', 'NgFor', 'NgSwitch'],
              message:
                'Use built-in control flow (@if/@for/@switch) and [class.x]/[style.x] bindings.',
            },
          ],
        },
      ],
    },
  },

  {
    files: TS_FILES,
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      '@typescript-eslint/prefer-readonly': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true },
      ],
    },
  },

  // Angular — modern, signal-first, zoneless conventions (Angular v20+ style guide).
  {
    files: ['**/*.ts'],
    rules: {
      '@angular-eslint/prefer-on-push-component-change-detection': 'error',
      '@angular-eslint/prefer-standalone': 'error',
      '@angular-eslint/prefer-inject': 'error',
      '@angular-eslint/prefer-signals': 'error',
      '@angular-eslint/prefer-signal-model': 'error',
      '@angular-eslint/prefer-output-emitter-ref': 'error',
      '@angular-eslint/prefer-output-readonly': 'error',
      '@angular-eslint/prefer-host-metadata-property': 'error',
      '@angular-eslint/no-uncalled-signals': 'error',
      '@angular-eslint/computed-must-return': 'error',
      '@angular-eslint/no-implicit-take-until-destroyed': 'error',
      '@angular-eslint/use-lifecycle-interface': 'error',
      '@angular-eslint/no-lifecycle-call': 'error',
      '@angular-eslint/no-async-lifecycle-method': 'error',
      '@angular-eslint/relative-url-prefix': 'error',
      '@angular-eslint/consistent-component-styles': ['error', 'string'],
    },
  },
  {
    files: ['**/*.html'],
    rules: {
      '@angular-eslint/template/prefer-control-flow': 'error',
      '@angular-eslint/template/prefer-self-closing-tags': 'error',
      '@angular-eslint/template/prefer-ngsrc': 'error',
      '@angular-eslint/template/prefer-contextual-for-variables': 'error',
      '@angular-eslint/template/prefer-template-literal': 'error',
      '@angular-eslint/template/prefer-static-string-properties': 'error',
      '@angular-eslint/template/no-any': 'error',
      '@angular-eslint/template/no-duplicate-attributes': 'error',
      '@angular-eslint/template/no-interpolation-in-attributes': 'error',
      '@angular-eslint/template/button-has-type': 'error',
    },
  },

  // Unit tests (Vitest)
  {
    files: SPEC_FILES,
    ...vitest.configs.recommended,
    rules: {
      ...vitest.configs.recommended.rules,
      'vitest/no-focused-tests': 'error',
      'vitest/no-disabled-tests': 'error',
      'vitest/consistent-test-it': ['error', { fn: 'it', withinDescribe: 'it' }],
      'vitest/prefer-hooks-on-top': 'error',
      'vitest/prefer-to-be': 'error',
      '@typescript-eslint/unbound-method': 'off',
      'vitest/unbound-method': 'error',
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
);
