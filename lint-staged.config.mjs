/** @type {import('lint-staged').Configuration} */
export default {
  '*.{ts,mts,mjs,html}': ['eslint --fix --max-warnings=0', 'prettier --write'],
  '*.{json,md,css,scss,yml,yaml}': 'prettier --write',
};
