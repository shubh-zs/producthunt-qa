import type { Pickle } from '@cucumber/messages';
import { api, type AuthMode, type GraphQLClient } from '../core/client';
import type { ApiResponse } from '../core/http';

/**
 * Per-scenario state for the API Gherkin suite. A new world is created for every scenario
 * (and every Examples row), so scenarios can't leak state into each other.
 */
export class ApiWorld {
  /** Who is calling: 'client' token by default. */
  identity: AuthMode = 'client';
  /** Explicit Authorization header override; '' means "send no header at all". */
  authorizationHeader: string | undefined;
  /** Values substituted into DocStrings and tables as {{name}}. */
  readonly vars: Record<string, string> = {};
  /** Scratch space for multi-request steps. */
  readonly scratch: Record<string, unknown> = {};
  /** Most recent response, and all responses in order. */
  response: ApiResponse | undefined;
  readonly responses: ApiResponse[] = [];
  /** Set by `known bug "<id>" is expected to fail the next check`. */
  knownBug: string | undefined;

  constructor(readonly pickle: Pickle) {}

  client(): GraphQLClient {
    if (this.authorizationHeader === undefined) return api.as(this.identity);
    return this.authorizationHeader === '' ? api.as('none') : api.as({ authorization: this.authorizationHeader });
  }

  remember(response: ApiResponse): ApiResponse {
    this.response = response;
    this.responses.push(response);
    return response;
  }

  async query(document: string, variables?: object): Promise<ApiResponse> {
    return this.remember(await this.client().query(document, variables));
  }

  /** The last response, or a clear error if a Then step runs before any When. */
  get last(): ApiResponse {
    if (!this.response) throw new Error('No response yet: a "When" step must send a request first');
    return this.response;
  }

  /** Replace {{name}} placeholders; unknown names fail loudly instead of sending "{{x}}". */
  render(text: string): string {
    return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
      const value = this.vars[name];
      if (value === undefined) throw new Error(`Unknown placeholder {{${name}}}: set it with a Given step first`);
      return value;
    });
  }
}
