/**
 * Entry point for the API Gherkin suite: api/features/*.feature → bun:test.
 *   bun test                    # everything under api/ (smoke + features)
 *   bun test --test-name-pattern "API-03"   # one feature
 */
import { join } from 'node:path';
import '../steps/common.steps';
import '../steps/auth.steps';
import '../steps/privacy.steps';
import '../steps/contract.steps';
import '../steps/listing.steps';
import '../steps/errors.steps';
import '../steps/extended.steps';
import { loadFeatures, runFeatures } from '../bdd/runner';

runFeatures(loadFeatures(join(import.meta.dir, '..', 'features')));
