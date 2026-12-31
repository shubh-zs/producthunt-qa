/**
 * Gherkin → bun:test adapter.
 *
 * Feature files are parsed and compiled with Cucumber's own libraries (Backgrounds merged,
 * Scenario Outlines expanded into one test per Examples row), and each scenario becomes a
 * `bun:test` test with a fresh ApiWorld: isolated by construction.
 *
 * Known bugs: a step `known bug "<id>" is expected to fail the next check` arms an expected
 * failure for the REST of the scenario only. A failure before the marker is a real failure.
 * If nothing fails after the marker, the test fails with "fixed?": the bug's status flipped.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'bun:test';
import { AstBuilder, GherkinClassicTokenMatcher, Parser, compile } from '@cucumber/gherkin';
import { IdGenerator, type GherkinDocument, type Pickle } from '@cucumber/messages';
import parseTagExpression from '@cucumber/tag-expressions';
import { hasApiCredentials, hasDeveloperToken } from '../config/env';
import { budget } from '../core/budget';
import { ApiWorld } from '../support/world';
import { DataTable } from './datatable';
import { recordKnownBug, recordSkip } from './report';
import { findStep } from './registry';

export interface LoadedFeature {
  uri: string;
  document: GherkinDocument;
  pickles: readonly Pickle[];
}

/**
 * Rate-limit pacing. Below MIN_REMAINING_BUDGET points the runner never risks a 429:
 *  - API_PACE=wait (default): pause until the window resets, then carry on (polite client)
 *  - API_PACE=fail: fail fast with BLOCKED-ENV (useful when you want a quick red, not a wait)
 */
const MIN_REMAINING_BUDGET = 600;
const PACE = process.env.API_PACE === 'fail' ? 'fail' : 'wait';
/** Generous because a scenario may legitimately wait out a 15-minute rate-limit window. */
const SCENARIO_TIMEOUT_MS = 20 * 60_000;

/**
 * Which scenarios run: a Cucumber tag expression in API_TAGS.
 * Default: the core suite, i.e. everything except @extended. API_TAGS="" runs everything.
 */
const TAGS = process.env.API_TAGS ?? 'not @extended';
/** API_DRY_RUN=1: resolve every step against its definition without sending any request. */
const DRY_RUN = process.env.API_DRY_RUN === '1';
const tagFilter = TAGS.trim() ? parseTagExpression(TAGS) : null;

async function respectRateLimit(): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const remaining = budget.remaining();
    if (remaining === null || remaining >= MIN_REMAINING_BUDGET) return;
    const reset = budget.resetSeconds() ?? 900;
    if (PACE === 'fail') throw new Error(`BLOCKED-ENV: only ${remaining} rate-limit points left; refusing to risk a 429 (API_PACE=fail)`);
    console.log(`    ⏸ ${remaining} rate-limit points left: pausing ${reset + 5}s for the window to reset (API_PACE=fail to fail fast instead)`);
    await Bun.sleep((reset + 5) * 1000);
    budget.forget(); // the next response tells us the new window's numbers
  }
  throw new Error('BLOCKED-ENV: the rate-limit window did not recover after 3 waits');
}

export const suite: { features: LoadedFeature[] } = { features: [] };

export function loadFeatures(dir: string): LoadedFeature[] {
  const newId = IdGenerator.uuid();
  const parser = new Parser(new AstBuilder(newId), new GherkinClassicTokenMatcher());
  suite.features = readdirSync(dir)
    .filter((f) => f.endsWith('.feature'))
    .sort()
    .map((file) => {
      const uri = join(dir, file);
      const document = parser.parse(readFileSync(uri, 'utf8'));
      return { uri, document, pickles: compile(document, uri, newId) };
    });
  return suite.features;
}

/** Every DocString in the suite whose media type is `graphql` (used by the contract check). */
export function graphqlDocStrings(): { uri: string; scenario: string; content: string }[] {
  return suite.features.flatMap((f) =>
    f.pickles.flatMap((p) =>
      p.steps
        .filter((s) => s.argument?.docString?.mediaType === 'graphql')
        .map((s) => ({ uri: f.uri, scenario: p.name, content: s.argument?.docString?.content ?? '' })),
    ),
  );
}

function skipReason(tags: string[]): string | null {
  if (tags.includes('@skip')) return '@skip';
  if (DRY_RUN) return null; // a dry run resolves steps only: no credentials needed
  // CI without secrets (e.g. pull requests from forks): skip with a reason, never crash.
  // @offline scenarios send no request, so they still run.
  if (!tags.includes('@offline') && !hasApiCredentials()) return 'NEEDS-SECRETS: PH_CLIENT_ID / PH_CLIENT_SECRET not set';
  if (tags.includes('@requires-developer-token') && !hasDeveloperToken()) return 'NEEDS-SECRETS: PH_DEV_TOKEN not set';
  return null;
}

export function runFeatures(features: LoadedFeature[]): void {
  for (const feature of features) {
    describe(feature.document.feature?.name ?? feature.uri, () => {
      for (const pickle of feature.pickles) {
        const tags = pickle.tags.map((t) => t.name);
        if (tagFilter && !tagFilter.evaluate(tags)) continue; // not selected by API_TAGS
        const knownBugs = tags.filter((t) => /^@[A-Z]+-\d+$/.test(t) && tags.includes('@known-bug'));
        const title = knownBugs.length ? `${pickle.name}  ⟨known bug ${knownBugs.map((t) => t.slice(1)).join(', ')}⟩` : pickle.name;
        const reason = skipReason(tags);
        if (reason) {
          recordSkip(reason);
          test.skip(`${title}  [${reason}]`, () => {});
          continue;
        }
        if (DRY_RUN) {
          // Cucumber --dry-run: prove every step matches exactly one definition, send nothing.
          test(title, () => {
            for (const step of pickle.steps) findStep(step.text);
          });
          continue;
        }
        test(title, async () => {
          await respectRateLimit();
          const world = new ApiWorld(pickle);
          for (const step of pickle.steps) {
            const { fn, args } = findStep(step.text);
            const extra: unknown[] = [];
            if (step.argument?.docString) extra.push(world.render(step.argument.docString.content));
            if (step.argument?.dataTable) extra.push(new DataTable(step.argument.dataTable.rows.map((r) => r.cells.map((c) => world.render(c.value)))));
            try {
              await fn(world, ...args, ...extra);
            } catch (error) {
              if (world.knownBug) {
                const first = String((error as Error).message ?? error).split('\n')[0];
                console.log(`    ↳ known bug ${world.knownBug} reproduced at "${step.text}": ${first}`);
                recordKnownBug({ id: world.knownBug, scenario: pickle.name, step: step.text, message: first ?? '' });
                return; // expected failure: the remaining steps are not run (Cucumber semantics)
              }
              const e = error as Error;
              e.message = `Step failed: "${step.text}"\n${e.message}`;
              throw e;
            }
          }
          if (world.knownBug) {
            throw new Error(`Known bug ${world.knownBug} was expected to fail after its marker, but every check passed. Fixed? Verify, then remove the known-bug step and tag.`);
          }
        }, SCENARIO_TIMEOUT_MS);
      }
    });
  }
}
