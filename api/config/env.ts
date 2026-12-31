import { z } from 'zod';

/**
 * Environment contract. Parsed lazily so E2E specs that never touch the API
 * don't fail just because API credentials are absent.
 *
 * Bun loads `.env` automatically. The Playwright runner (Node) loads it in
 * playwright.config.ts via process.loadEnvFile().
 */
const EnvSchema = z.object({
  PH_API_URL: z.url().default('https://api.producthunt.com/v2/api/graphql'),
  PH_OAUTH_TOKEN_URL: z.url().default('https://api.producthunt.com/v2/oauth/token'),
  PH_CLIENT_ID: z.string().min(1, 'PH_CLIENT_ID (API Key) is required — see .env.example'),
  PH_CLIENT_SECRET: z.string().min(1, 'PH_CLIENT_SECRET (API Secret) is required — see .env.example'),
  /** Optional: developer token (user context). Tests needing it skip when absent. */
  PH_DEV_TOKEN: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined)),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid test environment:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export const hasDeveloperToken = (): boolean => Boolean(getEnv().PH_DEV_TOKEN);

/** Non-throwing check: CI runs without secrets (e.g. fork PRs) must skip, not crash. */
export const hasApiCredentials = (): boolean =>
  Boolean(process.env.PH_CLIENT_ID?.trim() && process.env.PH_CLIENT_SECRET?.trim());
