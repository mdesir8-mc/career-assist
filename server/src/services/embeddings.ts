import { fetchWithBackoff } from "../lib/http-backoff";

// Embedding helper. Used to (a) embed profile skills/bullets once, and
// (b) embed each listing's JD on ingest, so the matcher can cheaply prefilter
// candidates by cosine similarity before spending an LLM call.
//
// Provider: Voyage (Anthropic has no embeddings endpoint). voyage-3.5 returns
// 1024-d vectors by default — keep the vendor swappable behind embed()/embedBatch().

export const EMBED_DIM = 1024;

const MODEL = "voyage-3.5";
const ENDPOINT = "https://api.voyageai.com/v1/embeddings";
const MAX_BATCH = 128; // Voyage caps inputs per request
// Voyage caps a request at 320k tokens. We don't have the tokenizer here, so
// budget on a conservative chars/token estimate with headroom for the miss.
const MAX_BATCH_TOKENS = 280_000;
const CHARS_PER_TOKEN = 3.5; // deliberately low → over-estimates tokens → smaller batches
const MAX_RETRIES = 5;

// input_type tunes the vector for its role: "document" for stored JDs/skills,
// "query" for the profile vector we search with. Cosine is the matching metric.
type InputType = "document" | "query";

interface VoyageResponse {
  data: { embedding: number[]; index: number }[];
}

async function callVoyage(input: string[], inputType: InputType): Promise<number[][]> {
  const key = process.env.VOYAGE_API_KEY;
  if (!key) throw new Error("VOYAGE_API_KEY not set");

  // Retry 429 (rate limit) and 5xx with exponential backoff, honouring
  // Retry-After when present. Free-tier and large boards both hit the RPM/TPM cap.
  const res = await fetchWithBackoff(
    ENDPOINT,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({ model: MODEL, input, input_type: inputType }),
    },
    { maxRetries: MAX_RETRIES },
  );
  if (!res.ok) {
    throw new Error(`voyage ${res.status}: ${await res.text()}`);
  }

  const json = (await res.json()) as VoyageResponse;
  // Voyage returns results in request order via `index`; sort to be safe.
  return json.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
}

export async function embed(text: string, inputType: InputType = "document"): Promise<number[]> {
  const [vec] = await callVoyage([text], inputType);
  return vec;
}

// Split items into groups that each fit Voyage's per-request caps (128 inputs
// AND 320k tokens), using `text` to size each item. A single item never breaches
// the token cap on its own — Voyage truncates each input to its per-input limit —
// so we only guard the per-request sum. Preserves input order.
export function chunkForEmbedding<T>(items: T[], text: (item: T) => string): T[][] {
  const chunks: T[][] = [];
  let chunk: T[] = [];
  let chunkTokens = 0;

  for (const item of items) {
    const tokens = estimateTokens(text(item));
    if (chunk.length > 0 && (chunk.length >= MAX_BATCH || chunkTokens + tokens > MAX_BATCH_TOKENS)) {
      chunks.push(chunk);
      chunk = [];
      chunkTokens = 0;
    }
    chunk.push(item);
    chunkTokens += tokens;
  }
  if (chunk.length > 0) chunks.push(chunk);

  return chunks;
}

// Batch-embed, chunking to Voyage's per-request caps. Preserves input order.
// Callers that need to persist incrementally should drive chunkForEmbedding +
// embed() themselves so partial progress survives a mid-run failure.
export async function embedBatch(texts: string[], inputType: InputType = "document"): Promise<number[][]> {
  const out: number[][] = [];
  for (const chunk of chunkForEmbedding(texts, (t) => t)) {
    out.push(...(await callVoyage(chunk, inputType)));
  }
  return out;
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

// Serialize a JS number[] to the pgvector text literal, e.g. "[0.1,0.2,...]".
// Bind as a text param and cast `::vector` in the SQL (see pull-listings).
export function toVectorLiteral(vec: number[]): string {
  return `[${vec.join(",")}]`;
}
