import { z } from 'zod';
import { getEnv } from '../config/env';
import { send, type ApiResponse } from './http';

/** Contract for the client-credentials token response (observed shape, 2026-12-29). */
export const TokenResponse = z.object({
  access_token: z.string().min(20),
  token_type: z.string(),
  scope: z.string(),
  created_at: z.number().int().optional(),
});

/** Raw call to the token endpoint — used directly by auth negative tests. */
export function requestToken(
  body: Record<string, unknown> | string,
  options: { contentType?: string; method?: string } = {},
): Promise<ApiResponse> {
  const contentType = options.contentType ?? 'application/json';
  return send({
    method: options.method ?? 'POST',
    url: getEnv().PH_OAUTH_TOKEN_URL,
    headers: { 'Content-Type': contentType, Accept: 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

let cachedToken: Promise<string> | undefined;

/**
 * Client-only (no user context) token, minted once per test process.
 * One exchange per run keeps us well inside the 450 req / 15 min budget.
 */
export function getClientToken(): Promise<string> {
  cachedToken ??= (async () => {
    const env = getEnv();
    const res = await requestToken({
      client_id: env.PH_CLIENT_ID,
      client_secret: env.PH_CLIENT_SECRET,
      grant_type: 'client_credentials',
    });
    return res.expectStatus(200).parseBody(TokenResponse).access_token;
  })();
  return cachedToken;
}
