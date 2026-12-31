/**
 * Step registry for the API Gherkin suite: Cucumber Expressions, exactly like cucumber-js,
 * so step text such as `the response status is {int}` behaves the way any Cucumber user expects.
 */
import {
  CucumberExpression,
  ParameterTypeRegistry,
  RegularExpression,
  type Expression,
} from '@cucumber/cucumber-expressions';
import type { ApiWorld } from '../support/world';

// Step functions receive the world plus heterogeneous captured arguments.
// biome-ignore lint/suspicious/noExplicitAny: captured Gherkin arguments are typed per step
export type StepFn = (world: ApiWorld, ...args: any[]) => unknown;

interface StepDefinition {
  pattern: string;
  expression: Expression;
  fn: StepFn;
}

const parameterTypes = new ParameterTypeRegistry();
const definitions: StepDefinition[] = [];

function define(pattern: string | RegExp, fn: StepFn): void {
  definitions.push({
    pattern: String(pattern),
    expression: typeof pattern === 'string' ? new CucumberExpression(pattern, parameterTypes) : new RegularExpression(pattern, parameterTypes),
    fn,
  });
}

/** Given / When / Then are interchangeable, as in Cucumber; the keyword is for readers. */
export const Given = define;
export const When = define;
export const Then = define;

export function findStep(text: string): { fn: StepFn; args: unknown[] } {
  const matches = definitions
    .map((d) => ({ d, args: d.expression.match(text) }))
    .filter((m): m is { d: StepDefinition; args: NonNullable<typeof m.args> } => m.args !== null);
  if (matches.length === 0) {
    const snippet = text.replace(/"[^"]*"/g, '{string}').replace(/\b-?\d+\b/g, '{int}');
    throw new Error(`Undefined step: "${text}"\n  Add it to api/steps/*.steps.ts, e.g.\n  Then('${snippet}', async (world) => { … });`);
  }
  if (matches.length > 1) {
    throw new Error(`Ambiguous step "${text}" matches:\n${matches.map((m) => `  - ${m.d.pattern}`).join('\n')}`);
  }
  const [match] = matches as [(typeof matches)[number]];
  return { fn: match.d.fn, args: match.args.map((a) => a.getValue(null)) };
}
