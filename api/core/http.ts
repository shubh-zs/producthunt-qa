import type { z } from 'zod';
import { budget } from './budget';

/** Exactly what went over the wire — kept so every failure can print a curl repro. */
export interface SentRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
}

/**
 * GraphQL error entry. Deliberately lenient: Product Hunt returns OAuth-style
 * `{ error, error_description }` entries for auth failures (no spec `message`),
 * so the type must be able to represent both shapes.
 */
export interface GraphQLErrorEntry {
  message?: string;
  locations?: { line: number; column: number }[];
  path?: (string | number)[];
  extensions?: Record<string, unknown>;
  error?: string;
  error_description?: string;
  [key: string]: unknown;
}

export interface RateLimit {
  limit: number | null;
  remaining: number | null;
  reset: number | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const toNumberOrNull = (v: string | null): number | null => {
  if (v === null || v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export class ApiAssertionError extends Error {
  constructor(reason: string, response: ApiResponse) {
    const body = response.rawBody.length > 1500 ? `${response.rawBody.slice(0, 1500)}…` : response.rawBody;
    super(
      [
        reason,
        `--- response: HTTP ${response.status} (${Math.round(response.durationMs)} ms) ---`,
        body || '<empty body>',
        '--- reproduce (export PH_TOKEN first) ---',
        toCurl(response.request),
      ].join('\n'),
    );
    this.name = 'ApiAssertionError';
  }
}

export class ApiResponse {
  constructor(
    readonly request: SentRequest,
    readonly status: number,
    readonly headers: Headers,
    readonly rawBody: string,
    readonly json: unknown,
    readonly durationMs: number,
  ) {}

  /** `data` member of a GraphQL response (undefined if absent / not JSON). */
  get data(): unknown {
    return isRecord(this.json) ? this.json.data : undefined;
  }

  get errors(): GraphQLErrorEntry[] {
    if (!isRecord(this.json) || !Array.isArray(this.json.errors)) return [];
    return this.json.errors.filter(isRecord) as GraphQLErrorEntry[];
  }

  get rateLimit(): RateLimit {
    return {
      limit: toNumberOrNull(this.headers.get('x-rate-limit-limit')),
      remaining: toNumberOrNull(this.headers.get('x-rate-limit-remaining')),
      reset: toNumberOrNull(this.headers.get('x-rate-limit-reset')),
    };
  }

  expectStatus(expected: number): this {
    if (this.status !== expected) throw new ApiAssertionError(`Expected HTTP ${expected} but got ${this.status}`, this);
    return this;
  }

  expectNoErrors(): this {
    if (this.errors.length > 0) {
      throw new ApiAssertionError(`Expected no GraphQL errors but got ${this.errors.length}`, this);
    }
    return this;
  }

  expectErrors(): this {
    if (this.errors.length === 0) throw new ApiAssertionError('Expected GraphQL errors but got none', this);
    return this;
  }

  /** Validate `data` against a zod contract; returns the typed, parsed value. */
  parse<S extends z.ZodType>(schema: S): z.output<S> {
    return this.validate(schema, this.data, 'data');
  }

  /** Validate the whole JSON body (non-GraphQL endpoints such as /oauth/token). */
  parseBody<S extends z.ZodType>(schema: S): z.output<S> {
    return this.validate(schema, this.json, 'body');
  }

  private validate<S extends z.ZodType>(schema: S, value: unknown, label: string): z.output<S> {
    const result = schema.safeParse(value);
    if (!result.success) {
      const issues = result.error.issues
        .slice(0, 10)
        .map((i) => `  - ${label}.${i.path.join('.')}: ${i.message}`)
        .join('\n');
      throw new ApiAssertionError(`Response ${label} violates contract:\n${issues}`, this);
    }
    return result.data;
  }
}

/** Hook for reporting transport retries (the API runner wires it to the CI job summary). */
export const transportEvents: { onRetry: (what: string) => void } = { onRetry: (what) => console.warn(`[transport] ${what}`) };

/** Portable: this module also runs under Node (the Playwright runner imports it for E8). */
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Gateway errors and network failures on a live production API are transport noise, not
 * product verdicts: retry ONCE after 2 s and report it. Never retried: 500 (F-20 asserts a 500),
 * 4xx (those are answers), and anything once a response body says something meaningful.
 */
const TRANSIENT_STATUS = new Set([502, 503, 504]);

export async function send(request: SentRequest, timeoutMs = 15_000): Promise<ApiResponse> {
  for (let attempt = 1; ; attempt += 1) {
    const started = performance.now();
    let res: Response;
    try {
      res = await fetch(request.url, {
        method: request.method,
        headers: request.headers,
        body: request.body,
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (attempt === 1) {
        transportEvents.onRetry(`${request.method} ${request.url.split('?')[0]}: ${(error as Error).name} (${(error as Error).message}), retrying once`);
        await pause(2_000);
        continue;
      }
      throw error;
    }
    if (TRANSIENT_STATUS.has(res.status) && attempt === 1) {
      transportEvents.onRetry(`${request.method} ${request.url.split('?')[0]}: HTTP ${res.status}, retrying once`);
      await res.text().catch(() => '');
      await pause(2_000);
      continue;
    }
    const rawBody = await res.text();
    let json: unknown;
    try {
      json = rawBody ? JSON.parse(rawBody) : undefined;
    } catch {
      json = undefined; // non-JSON body is itself evidence; keep rawBody
    }
    const response = new ApiResponse(request, res.status, res.headers, rawBody, json, performance.now() - started);
    budget.record(response.rateLimit);
    return response;
  }
}

/** Shell-safe curl reproduction with credentials redacted. */
export function toCurl(req: SentRequest): string {
  const sq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  // Tokens can travel in the URL or body too (F-18 tests exactly that): never print them.
  const url = req.url.replace(/((?:access|bearer)_token=)[^&]+/g, '$1<PH_TOKEN>');
  const parts = ['curl -sS -i', '-X', req.method, sq(url)];
  for (const [name, value] of Object.entries(req.headers)) {
    if (name.toLowerCase() === 'authorization') {
      parts.push('-H', value.toLowerCase().startsWith('bearer ') ? '"Authorization: Bearer $PH_TOKEN"' : sq(`${name}: <redacted>`));
    } else {
      parts.push('-H', sq(`${name}: ${value}`));
    }
  }
  if (req.body !== undefined) {
    const redacted = req.body
      .replace(/("client_secret"\s*:\s*")[^"]*"/g, '$1<PH_CLIENT_SECRET>"')
      .replace(/(client_secret=)[^&]*/g, '$1<PH_CLIENT_SECRET>')
      .replace(/("access_token"\s*:\s*")[^"]*"/g, '$1<PH_TOKEN>"');
    parts.push('--data-raw', sq(redacted));
  }
  return parts.join(' ');
}
