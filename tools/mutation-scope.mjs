export function isProduction(file) {
  return (
    file.endsWith('.ts') &&
    !/(\.(spec|test|d)\.ts$|\/(test-setup|testing)\.ts$|\/testing\/)/.test(file)
  );
}

/** Convert zero-context Git hunks to Stryker's inclusive, one-based mutation ranges. */
export function changedRanges(diff) {
  const ranges = [];
  for (const patch of diff.split(/^diff --git /m)) {
    const file = /^\+\+\+ b\/([^\t\n]+)\t?$/m.exec(patch)?.[1];
    if (!file || !isProduction(file)) continue;
    for (const [, start, count = '1'] of patch.matchAll(
      /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm,
    )) {
      if (count !== '0') ranges.push(`${file}:${start}-${Number(start) + Number(count) - 1}`);
    }
  }
  return ranges;
}
