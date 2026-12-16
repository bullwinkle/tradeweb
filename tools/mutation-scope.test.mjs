import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedRanges, isProduction } from './mutation-scope.mjs';

test('targets only new-side lines across a rename, deletions and a new file', () => {
  const diff = `diff --git a/old.ts b/new.ts
--- a/old.ts
+++ b/new.ts
@@ -3 +3 @@
-old
+new
@@ -8,2 +7,0 @@
-removed
-removed
@@ -11,0 +10,2 @@
+first
+second
diff --git a/added.ts b/added.ts
--- /dev/null
+++ b/added.ts
@@ -0,0 +1 @@
+added`;
  assert.deepEqual(changedRanges(diff), ['new.ts:3-3', 'new.ts:10-11', 'added.ts:1-1']);
});

test('does not mutate tests, test support or declarations', () => {
  const files = [
    'app.ts',
    'app.spec.ts',
    'app.test.ts',
    'app.d.ts',
    'test-setup.ts',
    'testing.ts',
    'testing/fake.ts',
  ];
  assert.deepEqual(files.map((file) => `src/${file}`).filter(isProduction), ['src/app.ts']);
});
