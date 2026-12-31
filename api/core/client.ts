import { getEnv } from '../config/env';
import { getClientToken } from './auth';
import { send, type ApiResponse } from './http';

/**
 * Who is calling:
 *  - 'client'    → client-credentials token (public scope, no user context)
 *  - 'developer' → developer token (user context; PH_DEV_TOKEN)
 *  - 'none'      → no Authorization header
 *  - { authorization } → any raw header value (negative auth tests)
 */
export type AuthMode = 'client' | 'developer' | 'none' | { authorization: string };

export interface QueryOptions {
  operationName?: string;
  timeoutMs?: number;
}

/**
 * Typed, fluent GraphQL client — REST-Assured style, in TypeScript:
 *
 *   const res  = await api.as('client').query(DOC, vars);      // given / when
 *   const data = res.expectStatus(200).expectNoErrors().parse(Contract); // then
 */
export class GraphQLClient {
  constructor(private readonly auth: AuthMode = 'client') {}

  /** Immutable: returns a client bound to a different identity. */
  as(auth: AuthMode): GraphQLClient {
    return new GraphQLClient(auth);
  }

  async query(document: string, variables?: object, options: QueryOptions = {}): Promise<ApiResponse> {
    const body: Record<string, unknown> = { query: document };
    if (variables !== undefined) body.variables = variables;
    if (options.operationName !== undefined) body.operationName = options.operationName;
    return this.raw({ body: JSON.stringify(body) }, options.timeoutMs);
  }

  /** Low-level escape hatch for protocol tests (malformed bodies, GET, wrong content-type…). */
  async raw(
    request: { method?: string; url?: string; headers?: Record<string, string>; body?: string },
    timeoutMs?: number,
  ): Promise<ApiResponse> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(await this.authorizationHeader()),
      ...request.headers,
    };
    return send(
      { method: request.method ?? 'POST', url: request.url ?? getEnv().PH_API_URL, headers, body: request.body },
      timeoutMs,
    );
  }

  private async authorizationHeader(): Promise<Record<string, string>> {
    const auth = this.auth;
    if (auth === 'none') return {};
    if (typeof auth === 'object') return { Authorization: auth.authorization };
    if (auth === 'developer') {
      const token = getEnv().PH_DEV_TOKEN;
      if (!token) throw new Error('PH_DEV_TOKEN is not set — guard this test with test.skipIf(!hasDeveloperToken())');
      return { Authorization: `Bearer ${token}` };
    }
    return { Authorization: `Bearer ${await getClientToken()}` };
  }
}

export const api = new GraphQLClient();
