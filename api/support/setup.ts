/** Preloaded by bunfig.toml before every API test file. */
import { afterAll } from 'bun:test';
import './matchers';
import { recordRetry, writeJobSummary } from '../bdd/report';
import { transportEvents } from '../core/http';
import { budget } from '../core/budget';

transportEvents.onRetry = recordRetry;

afterAll(() => {
  const line = budget.summary();
  console.log(line);
  writeJobSummary(line); // no-op outside GitHub Actions
});
