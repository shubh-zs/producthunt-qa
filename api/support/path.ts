/**
 * Tiny JSON path used by Gherkin steps: `posts.edges[0].node.isVoted`, `posts.edges[*].node.id`.
 * `[*]` fans out over arrays and returns a list.
 */
export function select(root: unknown, path: string): unknown {
  const tokens = path.replace(/\[(\d+|\*)\]/g, '.$1').split('.').filter(Boolean);
  let current: unknown[] = [root];
  let fannedOut = false;
  for (const token of tokens) {
    const next: unknown[] = [];
    for (const value of current) {
      if (value === null || value === undefined) {
        next.push(undefined);
      } else if (token === '*') {
        fannedOut = true;
        if (Array.isArray(value)) next.push(...value);
      } else {
        next.push((value as Record<string, unknown>)[token]);
      }
    }
    current = next;
  }
  return fannedOut ? current : current[0];
}
