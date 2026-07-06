// Embedding helper. Used to (a) embed profile skills/bullets once, and
// (b) embed each listing's JD on ingest, so the matcher can cheaply prefilter
// candidates by cosine similarity before spending an LLM call.
//
// Provider TBD — see docs/technical-design.md "Open questions". Anthropic has no
// embeddings endpoint, so this wraps a third party (Voyage / OpenAI) behind one
// function. Keep the vendor swappable.

export const EMBED_DIM = 1536;

export async function embed(_text: string): Promise<number[]> {
  // TODO: call embedding provider, return EMBED_DIM-length vector.
  throw new Error("embed() not implemented — pick a provider first");
}

// Store/query via raw SQL against the pgvector column, e.g.
//   SELECT id FROM "Listing" ORDER BY embedding <=> $1 LIMIT 50;
