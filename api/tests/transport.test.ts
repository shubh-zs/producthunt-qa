/**
 * Harness self-test (offline, no secrets, no rate-limit budget): the transport retry policy.
 * A local server plays the flaky gateway, so this runs anywhere, including fork PRs.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { send, transportEvents } from '../core/http';

describe('Transport (offline): one retry on gateway errors, never on a real answer', () => {
  let server: ReturnType<typeof Bun.serve>;
  let hits = 0;
  const retries: string[] = [];
  const original = transportEvents.onRetry;

  beforeAll(() => {
    server = Bun.serve({
      port: 0,
      fetch(req) {
        hits += 1;
        const path = new URL(req.url).pathname;
        if (path === '/flaky') return hits === 1 ? new Response('busy', { status: 503 }) : Response.json({ data: { ok: true } });
        if (path === '/down') return new Response('bad gateway', { status: 502 });
        if (path === '/crash') return Response.json({ errors: [{ message: 'SERVER_ERROR' }] }, { status: 500 });
        return new Response('not found', { status: 404 });
      },
    });
    transportEvents.onRetry = (what) => retries.push(what);
  });

  afterAll(() => {
    transportEvents.onRetry = original;
    server.stop(true);
  });

  const call = (path: string) => send({ method: 'POST', url: new URL(path, server.url).toString(), headers: { 'Content-Type': 'application/json' }, body: '{}' });

  test('a 503 is retried once, and the real answer is returned', async () => {
    hits = 0;
    const res = await call('/flaky');
    expect(res.status).toBe(200);
    expect(hits).toBe(2);
    expect(retries.at(-1)).toContain('HTTP 503');
  });

  test('a gateway error that persists is retried only once, then surfaced', async () => {
    hits = 0;
    const res = await call('/down');
    expect(res.status).toBe(502);
    expect(hits).toBe(2);
  });

  test('a 500 is NOT retried: it is the product answering (F-20 asserts exactly this)', async () => {
    hits = 0;
    const res = await call('/crash');
    expect(res.status).toBe(500);
    expect(hits).toBe(1);
  });

  test('a 4xx is NOT retried', async () => {
    hits = 0;
    const res = await call('/missing');
    expect(res.status).toBe(404);
    expect(hits).toBe(1);
  });
});
