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

// Batch-embed, chunking to Voyage's per-request cap. Preserves input order.
export async function embedBatch(texts: string[], inputType: InputType = "document"): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += MAX_BATCH) {
    out.push(...(await callVoyage(texts.slice(i, i + MAX_BATCH), inputType)));
  }
  return out;
}

// Serialize a JS number[] to the pgvector text literal, e.g. "[0.1,0.2,...]".
// Bind as a text param and cast `::vector` in the SQL (see pull-listings).
export function toVectorLiteral(vec: number[]): string {
  return `[${vec.join(",")}]`;
}
