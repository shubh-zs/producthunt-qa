/** API-01 Authentication and API-02 Authorization. */
import { getEnv } from '../config/env';
import { getClientToken, requestToken } from '../core/auth';
import { api } from '../core/client';
import { ApiAssertionError } from '../core/http';
import { Given, Then, When } from '../bdd/registry';
import { gqlDoc } from '../support/documents';
import { select } from '../support/path';
import type { ApiWorld } from '../support/world';

const VIEWER_ID = gqlDoc('ViewerId', '{ viewer { user { id } } }');

When('I send the query with a valid client token in the {word} URL parameter:', async (w: ApiWorld, param: string, document: string) => {
  const token = await getClientToken();
  const url = `${getEnv().PH_API_URL}?${param}=${encodeURIComponent(token)}`;
  w.remember(await api.as('none').raw({ url, body: JSON.stringify({ query: document }) }));
});

When('I send the query with a valid client token in the {word} body field:', async (w: ApiWorld, field: string, document: string) => {
  const token = await getClientToken();
  w.remember(await api.as('none').raw({ body: JSON.stringify({ query: document, [field]: token }) }));
});

When(/^I request a client token with (a wrong client secret|no grant type|the password grant type)$/, async (w: ApiWorld, problem: string) => {
  const env = getEnv();
  const base = { client_id: env.PH_CLIENT_ID, client_secret: env.PH_CLIENT_SECRET };
  const body =
    problem === 'a wrong client secret'
      ? { ...base, client_secret: 'qa-wrong-secret', grant_type: 'client_credentials' }
      : problem === 'no grant type'
        ? base
        : { ...base, grant_type: 'password', username: 'qa@example.com', password: 'qa-not-a-password' };
  w.remember(await requestToken(body));
});

Then('no access token is issued', (w: ApiWorld) => {
  const json = w.last.json as Record<string, unknown> | undefined;
  if (json && typeof json.access_token === 'string') throw new ApiAssertionError('An access token was issued', w.last);
});

Given('I know my own user id', async (w: ApiWorld) => {
  const res = await api.as('developer').query(VIEWER_ID);
  const id = select(res.expectStatus(200).expectNoErrors().data, 'viewer.user.id');
  if (typeof id !== 'string' || id === '0') throw new ApiAssertionError('Could not read the developer token owner\'s id', res);
  w.vars.myUserId = id;
});
