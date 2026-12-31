import { expect } from 'bun:test';

type Direction = 'asc' | 'desc';

const sortable = (v: unknown): number | string => {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const t = Date.parse(v);
    return Number.isNaN(t) ? v : t; // ISO timestamps compare chronologically
  }
  return String(v);
};

expect.extend({
  /** Every adjacent pair respects the order (ties allowed). Reports the first violation. */
  toBeSortedBy(received: unknown, key: string, direction: Direction = 'desc') {
    if (!Array.isArray(received)) return { pass: false, message: () => 'expected an array' };
    for (let i = 1; i < received.length; i += 1) {
      const prev = sortable((received[i - 1] as Record<string, unknown>)[key]);
      const curr = sortable((received[i] as Record<string, unknown>)[key]);
      const ok = direction === 'desc' ? prev >= curr : prev <= curr;
      if (!ok) {
        return {
          pass: false,
          message: () => `expected items sorted by "${key}" ${direction}; index ${i - 1}→${i} has ${prev} then ${curr}`,
        };
      }
    }
    return { pass: true, message: () => `expected items NOT to be sorted by "${key}" ${direction}` };
  },

  /** No element of `received` appears in `other`. */
  toBeDisjointFrom(received: unknown, other: readonly unknown[]) {
    if (!Array.isArray(received)) return { pass: false, message: () => 'expected an array' };
    const overlap = received.filter((x) => other.includes(x));
    return {
      pass: overlap.length === 0,
      message: () =>
        overlap.length === 0 ? 'expected arrays to overlap' : `expected no overlap, found ${JSON.stringify(overlap)}`,
    };
  },
});

declare module 'bun:test' {
  interface Matchers<T> {
    toBeSortedBy(key: string, direction?: Direction): void;
    toBeDisjointFrom(other: readonly unknown[]): void;
  }
}
