/**
 * What a run should tell CI beyond pass/fail: known bugs reproduced, scenarios skipped and why,
 * transport retries, rate-limit use. Printed as GitHub annotations and a job summary when
 * running in GitHub Actions; harmless locally.
 */
import { appendFileSync } from 'node:fs';

interface KnownBugHit {
  id: string;
  scenario: string;
  step: string;
  message: string;
}

export const runReport = {
  knownBugs: [] as KnownBugHit[],
  skipped: new Map<string, number>(),
  retries: [] as string[],
};

const inGitHub = () => process.env.GITHUB_ACTIONS === 'true';
/** GitHub workflow commands must stay on one line and can't contain %, \r, \n raw. */
const escape = (s: string) => s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

export function recordKnownBug(hit: KnownBugHit): void {
  runReport.knownBugs.push(hit);
  if (inGitHub()) console.log(`::notice title=Known bug ${hit.id} reproduced::${escape(`${hit.scenario}: ${hit.message}`)}`);
}

export function recordSkip(reason: string): void {
  runReport.skipped.set(reason, (runReport.skipped.get(reason) ?? 0) + 1);
}

export function recordRetry(what: string): void {
  runReport.retries.push(what);
  if (inGitHub()) console.log(`::warning title=Transport retry::${escape(what)}`);
}

/** Markdown for $GITHUB_STEP_SUMMARY (the job's summary page). */
export function writeJobSummary(budgetLine: string): void {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const lines = ['## API suite (Gherkin → bun test)', '', `- ${budgetLine.replace(/^\[rate-limit\] /, 'Rate limit: ')}`, `- Tag selection: \`${process.env.API_TAGS ?? 'not @extended'}\``];
  if (runReport.retries.length) lines.push(`- Transport retries: ${runReport.retries.length} (502/503/504 or network error, retried once)`);
  if (runReport.skipped.size) {
    lines.push('', '### Skipped', '| Reason | Scenarios |', '|---|---|');
    for (const [reason, n] of runReport.skipped) lines.push(`| ${reason} | ${n} |`);
  }
  if (runReport.knownBugs.length) {
    lines.push('', `### Known bugs reproduced (${runReport.knownBugs.length})`, 'These pass by design: each fails exactly at its marked check. A fixed bug turns the run red.', '', '| Bug | Scenario | Check |', '|---|---|---|');
    for (const k of runReport.knownBugs) lines.push(`| ${k.id} | ${k.scenario.replace(/\|/g, '\\|')} | ${k.step.replace(/\|/g, '\\|')} |`);
  }
  appendFileSync(file, `${lines.join('\n')}\n`);
}
