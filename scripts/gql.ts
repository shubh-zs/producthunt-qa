/**
 * Exploratory GraphQL runner — for human-driven sessions.
 *
 *   bun run gql '{ viewer { user { username } } }'
 *   bun run gql --as developer '{ viewer { user { username } } }'
 *   bun run gql --as none '{ posts(first: 1) { totalCount } }'
 *   bun run gql --file explore/some-query.graphql --vars '{"first": 3}'
 *
 * Prints status, rate-limit headers, timing, the pretty body and a curl repro.
 */
import { api, type AuthMode } from '../api/core/client';
import { toCurl } from '../api/core/http';

const args = process.argv.slice(2);
let auth: AuthMode = 'client';
let file: string | undefined;
let vars: Record<string, unknown> | undefined;
let showHeaders = false;
const positional: string[] = [];

for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a === '--as') auth = args[++i] as AuthMode;
  else if (a === '--file') file = args[++i];
  else if (a === '--vars') vars = JSON.parse(args[++i] ?? '{}');
  else if (a === '--headers') showHeaders = true;
  else if (a !== undefined) positional.push(a);
}

const document = file ? await Bun.file(file).text() : positional.join(' ');
if (!document.trim()) {
  console.error('usage: bun run gql [--as client|developer|none] [--headers] [--vars JSON] (--file F | "QUERY")');
  process.exit(2);
}

const res = await api.as(auth).query(document, vars);
const rl = res.rateLimit;
console.log(`HTTP ${res.status} · ${Math.round(res.durationMs)} ms · rate-limit ${rl.remaining}/${rl.limit} (reset ${rl.reset}s)`);
if (showHeaders) res.headers.forEach((v, k) => console.log(`  ${k}: ${v}`));
console.log(res.json !== undefined ? JSON.stringify(res.json, null, 2) : res.rawBody);
console.log(`\n# repro\n${toCurl(res.request)}`);
