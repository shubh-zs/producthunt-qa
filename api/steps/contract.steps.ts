/** API-04 Schema contract and breaking changes. */
import { CriticalityLevel, diff } from '@graphql-inspector/core';
import { buildClientSchema, buildSchema, getIntrospectionQuery, parse, validate, type GraphQLSchema, type IntrospectionQuery } from 'graphql';
import { PostsPageData } from '../contracts/post';
import { POSTS_PAGE } from '../queries/posts';
import { graphqlDocStrings } from '../bdd/runner';
import { Then, When } from '../bdd/registry';
import { DOCUMENTS } from '../support/documents';
import { select } from '../support/path';
import type { ApiWorld } from '../support/world';

When('I introspect the live schema', async (w: ApiWorld) => {
  const res = await w.query(
    getIntrospectionQuery({ descriptions: true, specifiedByUrl: false, directiveIsRepeatable: false, schemaDescription: false, inputValueDeprecation: false }),
  );
  w.scratch.live = buildClientSchema(res.expectStatus(200).expectNoErrors().data as IntrospectionQuery);
});

Then('it has no breaking changes compared with {string}', async (w: ApiWorld, snapshotFile: string) => {
  const snapshot = buildSchema(await Bun.file(snapshotFile).text());
  const changes = await diff(snapshot, w.scratch.live as GraphQLSchema);
  const breaking = changes.filter((c) => c.criticality.level === CriticalityLevel.Breaking).map((c) => c.message);
  if (breaking.length) {
    throw new Error(`${breaking.length} breaking change(s) vs ${snapshotFile}:\n  - ${breaking.join('\n  - ')}\nIf intended: bun run schema:snapshot, review the diff, commit.`);
  }
  const other = changes.length - breaking.length;
  if (other) console.log(`    ↳ ${other} non-breaking schema change(s) since the snapshot`);
});

Then('every GraphQL document in the suite validates against {string}', async (_w: ApiWorld, snapshotFile: string) => {
  const schema = buildSchema(await Bun.file(snapshotFile).text());
  // Placeholders become a valid DateTime/ID literal for validation purposes.
  const fill = (s: string) => s.replace(/\{\{\w+\}\}/g, '2026-12-16T08:00:00Z');
  const docs = [
    ...graphqlDocStrings().map((d) => ({ where: `${d.uri} › ${d.scenario}`, content: d.content })),
    ...Object.entries(DOCUMENTS).map(([name, content]) => ({ where: `step document ${name}`, content })),
  ];
  const problems = docs.flatMap((d) => {
    try {
      return validate(schema, parse(fill(d.content))).map((e) => `${d.where}: ${e.message}`);
    } catch (error) {
      return [`${d.where}: ${(error as Error).message}`];
    }
  });
  if (problems.length) throw new Error(`Invalid GraphQL document(s):\n  - ${problems.join('\n  - ')}`);
  console.log(`    ↳ ${docs.length} documents validated`);
});

When('I request {int} featured launches of the frozen day', async (w: ApiWorld, n: number) => {
  await w.query(POSTS_PAGE, { postedAfter: w.vars.dayStart, postedBefore: w.vars.dayEnd, featured: true, first: n });
  w.scratch.contract = PostsPageData;
});

Then('the {string} edges and nodes list the same items in the same order', (w: ApiWorld, connection: string) => {
  const fromEdges = select(w.last.data, `${connection}.edges[*].node.id`) as string[];
  const fromNodes = select(w.last.data, `${connection}.nodes[*].id`) as string[];
  if (fromEdges.length === 0) throw new Error('Precondition: the connection is empty, so nothing can be compared');
  if (JSON.stringify(fromEdges) !== JSON.stringify(fromNodes)) {
    throw new Error(`edges and nodes disagree:\n  edges: ${fromEdges.join(',')}\n  nodes: ${fromNodes.join(',')}`);
  }
});
