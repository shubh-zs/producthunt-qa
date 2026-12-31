import { POSTS_PAGE } from '../queries/posts';

/**
 * Every GraphQL document the step definitions send, registered by name so API-04 can
 * validate the whole suite against the schema snapshot (feature DocStrings are added too).
 * Deliberately-invalid documents (API-08 malformed requests) are NOT registered.
 */
export const DOCUMENTS: Record<string, string> = { PostsPage: POSTS_PAGE };

export function gqlDoc(name: string, document: string): string {
  DOCUMENTS[name] = document;
  return document;
}
