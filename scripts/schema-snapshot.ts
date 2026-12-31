/**
 * Refreshes schema/schema.graphql from live introspection.
 * The committed snapshot is the baseline API-02 diffs against to catch
 * breaking changes — re-run deliberately, review the diff, then commit.
 *
 *   bun run schema:snapshot
 */
import {
  buildClientSchema,
  getIntrospectionQuery,
  lexicographicSortSchema,
  printSchema,
  type IntrospectionQuery,
} from 'graphql';
import { api } from '../api/core/client';

const document = getIntrospectionQuery({
  descriptions: true,
  specifiedByUrl: false,
  directiveIsRepeatable: false,
  schemaDescription: false,
  inputValueDeprecation: false,
});

const res = await api.as('client').query(document);
res.expectStatus(200).expectNoErrors();

const schema = buildClientSchema(res.data as IntrospectionQuery);
const sdl = printSchema(lexicographicSortSchema(schema));
await Bun.write('schema/schema.graphql', `${sdl}\n`);

console.log(`schema/schema.graphql written (${sdl.split('\n').length} lines)`);
console.log(`rate-limit after introspection: ${JSON.stringify(res.rateLimit)}`);
