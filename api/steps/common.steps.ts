/** Steps shared by every API feature: identity, requests, status, errors, paths, outcomes. */
import { hasDeveloperToken } from '../config/env';
import { ApiAssertionError } from '../core/http';
import { CONTRACTS } from '../contracts/extended';
import { Given, Then, When } from '../bdd/registry';
import { select } from '../support/path';
import { pacificDay, pacificDayExclusive, type IsoDate } from '../support/windows';
import type { ApiWorld } from '../support/world';

const IDENTITIES = { client: 'client', developer: 'developer', nobody: 'none' } as const;

const fail = (w: ApiWorld, reason: string): never => {
  throw new ApiAssertionError(reason, w.last);
};
const at = (w: ApiWorld, path: string) => select(w.last.data, path);

// ── Given ────────────────────────────────────────────────────────────────────────────
Given('I am calling the API as {word}', (w: ApiWorld, who: string) => {
  const mode = IDENTITIES[who as keyof typeof IDENTITIES];
  if (!mode) throw new Error(`Unknown identity "${who}" (use client | developer | nobody)`);
  if (mode === 'developer' && !hasDeveloperToken()) throw new Error('PH_DEV_TOKEN is not set: tag the scenario @requires-developer-token');
  w.identity = mode;
  w.authorizationHeader = undefined;
});

Given('I send the Authorization header {string}', (w: ApiWorld, header: string) => {
  w.authorizationHeader = header.trim(); // '' = send no Authorization header at all
});

Given('the frozen launch day is {string}', (w: ApiWorld, featureDay: string) => {
  // PH_FROZEN_DAY lets CI move every scenario to another closed day without editing features,
  // e.g. if a launch on the default day is later removed by moderation.
  const day = process.env.PH_FROZEN_DAY?.trim() || featureDay;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`Frozen day must be YYYY-MM-DD, got "${day}"`);
  const full = pacificDay(day as IsoDate);
  w.vars.day = day;
  w.vars.dayStart = full.postedAfter;
  w.vars.nextMidnight = full.postedBefore;
  // End 1 s before midnight: both API bounds are inclusive (F-16).
  w.vars.dayEnd = pacificDayExclusive(day as IsoDate).postedBefore;
});

// ── When ─────────────────────────────────────────────────────────────────────────────
When('I send the query:', async (w: ApiWorld, document: string) => {
  await w.query(document);
});

// ── Then: status and envelope ────────────────────────────────────────────────────────
Then('the response status is {int}', (w: ApiWorld, status: number) => {
  w.last.expectStatus(status);
});

Then('the response is not a server error', (w: ApiWorld) => {
  if (w.last.status >= 500) fail(w, `Expected no server error, got HTTP ${w.last.status}`);
});

Then('there are no GraphQL errors', (w: ApiWorld) => {
  w.last.expectNoErrors();
});

Then('the response data is null', (w: ApiWorld) => {
  if (w.last.data !== null) fail(w, 'Expected "data": null');
});

Then('the first error code is {string}', (w: ApiWorld, code: string) => {
  const first = w.last.errors[0];
  if (first?.error !== code) fail(w, `Expected the first error's code to be "${code}"`);
});

Then('every error has a {string}', (w: ApiWorld, field: string) => {
  const errors = w.last.errors;
  if (errors.length === 0) fail(w, 'Expected at least one error to inspect');
  const missing = errors.filter((e) => typeof e[field] !== 'string' || (e[field] as string).length === 0);
  if (missing.length) fail(w, `${missing.length} of ${errors.length} error(s) lack a non-empty "${field}"`);
});

Then('the response has the header {string}', (w: ApiWorld, name: string) => {
  if (w.last.headers.get(name) === null) fail(w, `Expected the response header "${name}"`);
});

Then('no error message reveals server internals', (w: ApiWorld) => {
  const leak = /(\.rb:\d+|\/app\/|Traceback|ActiveRecord|PG::|NoMethodError|backtrace|stack trace)/i.exec(w.last.rawBody);
  if (leak) fail(w, `Response reveals server internals ("${leak[0]}")`);
});

// ── Then: values at a path inside "data" ─────────────────────────────────────────────
Then('{string} is null', (w: ApiWorld, path: string) => {
  if (at(w, path) !== null) fail(w, `Expected "${path}" to be null`);
});
Then('{string} is true', (w: ApiWorld, path: string) => {
  if (at(w, path) !== true) fail(w, `Expected "${path}" to be true`);
});
Then('{string} is false', (w: ApiWorld, path: string) => {
  if (at(w, path) !== false) fail(w, `Expected "${path}" to be false`);
});
Then('{string} is {string}', (w: ApiWorld, path: string, value: string) => {
  if (String(at(w, path)) !== value) fail(w, `Expected "${path}" to be "${value}", got "${String(at(w, path))}"`);
});
Then('{string} is not {string}', (w: ApiWorld, path: string, value: string) => {
  if (String(at(w, path)) === value) fail(w, `Expected "${path}" not to be "${value}"`);
});

Then('the response matches the {string} contract', (w: ApiWorld, name: string) => {
  const contract = CONTRACTS[name];
  if (!contract) throw new Error(`Unknown contract "${name}" (known: ${Object.keys(CONTRACTS).join(', ')})`);
  w.last.expectStatus(200).expectNoErrors().parse(contract);
});

/** Readable outcomes for validation tables: what a well-behaved API should do. */
Then('the outcome is {string}', (w: ApiWorld, outcome: string) => {
  const r = w.last;
  const edges = at(w, 'posts.edges') as unknown[] | undefined;
  const count = /^(\d+) launch(?:es)?$/.exec(outcome);
  if (outcome === 'a GraphQL error') {
    if (r.errors.length === 0) fail(w, 'Expected a GraphQL error');
  } else if (outcome === 'a client error') {
    if (r.status < 400 || r.status >= 500) fail(w, `Expected a 4xx client error, got HTTP ${r.status}`);
  } else if (outcome === 'an empty page') {
    r.expectNoErrors();
    if (!Array.isArray(edges) || edges.length !== 0) fail(w, `Expected an empty page, got ${Array.isArray(edges) ? edges.length : 'no'} edges`);
  } else if (count) {
    r.expectNoErrors();
    if (!Array.isArray(edges) || edges.length !== Number(count[1])) fail(w, `Expected ${count[1]} launch(es), got ${Array.isArray(edges) ? edges.length : 'none'}`);
  } else if (outcome === 'no crash') {
    if (r.status >= 500 || r.json === undefined) fail(w, `Expected a well-formed non-5xx response, got HTTP ${r.status}`);
  } else {
    throw new Error(`Unknown outcome "${outcome}"`);
  }
});

// ── Known bugs ───────────────────────────────────────────────────────────────────────
Then('known bug {string} is expected to fail the next check', (w: ApiWorld, id: string) => {
  w.knownBug = id;
});
