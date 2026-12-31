/** Minimal Cucumber-compatible DataTable. */
export class DataTable {
  constructor(private readonly rows: string[][]) {}

  raw(): string[][] {
    return this.rows;
  }

  /** First row = headers; one object per following row. */
  hashes(): Record<string, string>[] {
    const [header = [], ...body] = this.rows;
    return body.map((row) => Object.fromEntries(header.map((key, i) => [key, row[i] ?? ''])));
  }

  /** Two-column table → { key: value }. */
  rowsHash(): Record<string, string> {
    return Object.fromEntries(this.rows.map((r) => [r[0] ?? '', r[1] ?? '']));
  }
}
