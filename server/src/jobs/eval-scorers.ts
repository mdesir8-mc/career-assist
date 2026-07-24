import "dotenv/config";
import { writeFileSync } from "node:fs";
import {
  anthropic,
  buildScoreMessageParams,
  parseScoreMessage,
  parseScoreText,
  SYSTEM,
  MATCHER_MODEL,
  MATCHER_MAX_TOKENS,
  type Score,
} from "../services/matcher";
import { buildProfileSummary } from "../services/profile-summary";
import { prisma } from "../lib/prisma";

// Eval harness: score the same listings with the current Anthropic model (A)
// and a candidate OpenAI-compatible open model (B), then print a head-to-head
// diff. Purpose is to answer one question before any prod migration — does the
// cheap open model score close enough to Sonnet to trust it?
//
// Run:  cd server && npx tsx src/jobs/eval-scorers.ts
// Env:
//   EVAL_N            listings to score (default 20)
//   EVAL_BASE_URL     OpenAI-compatible base (default DeepInfra)
//   EVAL_MODEL        open model id (default Llama 3.3 70B on DeepInfra)
//   EVAL_API_KEY      key for the open provider (required)
//   EVAL_CONCURRENCY  parallel requests per model (default 6)
//   EVAL_OUT          full-JSON dump path (default scratch file)

const N = Number(process.env.EVAL_N ?? 20);
const BASE_URL = process.env.EVAL_BASE_URL ?? "https://api.deepinfra.com/v1/openai";
const OPEN_MODEL = process.env.EVAL_MODEL ?? "meta-llama/Llama-3.3-70B-Instruct";
const OPEN_KEY = process.env.EVAL_API_KEY ?? "";
const CONCURRENCY = Number(process.env.EVAL_CONCURRENCY ?? 6);
const OUT = process.env.EVAL_OUT ?? "/tmp/eval-scorers.json";

// Rough public list prices ($ per 1M tokens), input/output. Batch API halves the
// Anthropic side in prod; here we score direct (no batch), so these are the
// undiscounted rates — the open-model gap only widens under batching.
const PRICE: Record<string, { in: number; out: number }> = {
  "claude-sonnet-5": { in: 3, out: 15 },
  "meta-llama/Llama-3.3-70B-Instruct": { in: 0.23, out: 0.4 },
  "Qwen/Qwen2.5-72B-Instruct": { in: 0.35, out: 0.4 },
};

interface Row {
  listingId: string;
  title: string;
  a?: Score;
  b?: Score;
  aErr?: string;
  bErr?: string;
}

interface Usage {
  inTok: number;
  outTok: number;
  ms: number;
  fails: number;
}

// Bounded-concurrency map: run fn over items, at most `limit` in flight.
async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// --- Model A: current Anthropic scorer (direct, non-batch) ---
async function scoreAnthropic(profile: string, jd: string, usage: Usage): Promise<Score> {
  const t0 = Date.now();
  const msg = await anthropic.messages.create(buildScoreMessageParams(profile, jd));
  usage.ms += Date.now() - t0;
  const u = msg.usage as { input_tokens?: number; output_tokens?: number };
  usage.inTok += u.input_tokens ?? 0;
  usage.outTok += u.output_tokens ?? 0;
  return parseScoreMessage(msg);
}

// --- Model B: candidate open model over an OpenAI-compatible /chat/completions ---
async function scoreOpen(profile: string, jd: string, usage: Usage): Promise<Score> {
  const t0 = Date.now();
  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${OPEN_KEY}` },
    body: JSON.stringify({
      model: OPEN_MODEL,
      max_tokens: MATCHER_MAX_TOKENS,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: `${SYSTEM}\n\nPROFILE:\n${profile}` },
        { role: "user", content: `JOB:\n${jd}` },
      ],
    }),
  });
  usage.ms += Date.now() - t0;
  if (!res.ok) throw new Error(`open ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as {
    choices: { message: { content: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  usage.inTok += json.usage?.prompt_tokens ?? 0;
  usage.outTok += json.usage?.completion_tokens ?? 0;
  return parseScoreText(json.choices[0]?.message?.content ?? "");
}

function cost(model: string, u: Usage): number {
  const p = PRICE[model];
  if (!p) return NaN;
  return (u.inTok * p.in + u.outTok * p.out) / 1_000_000;
}

function pad(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + "…" : s.padEnd(n);
}

async function main() {
  if (!OPEN_KEY) throw new Error("EVAL_API_KEY is required (key for the open provider)");

  const profile = await prisma.profile.findFirst({
    include: { skills: true, bullets: true, education: true, links: true, preferences: true },
  });
  if (!profile) throw new Error("no profile — seed one first");
  const summary = buildProfileSummary(profile);

  const listings = await prisma.listing.findMany({
    where: { jdText: { not: "" } },
    orderBy: { pulledAt: "desc" },
    take: N,
    select: { id: true, title: true, jdText: true },
  });
  if (listings.length === 0) throw new Error("no listings with jdText");

  console.log(`Scoring ${listings.length} listings — A=${MATCHER_MODEL}  B=${OPEN_MODEL}\n`);

  const usageA: Usage = { inTok: 0, outTok: 0, ms: 0, fails: 0 };
  const usageB: Usage = { inTok: 0, outTok: 0, ms: 0, fails: 0 };

  const rows = await pool(listings, CONCURRENCY, async (l): Promise<Row> => {
    const row: Row = { listingId: l.id, title: l.title };
    const [a, b] = await Promise.allSettled([
      scoreAnthropic(summary, l.jdText, usageA),
      scoreOpen(summary, l.jdText, usageB),
    ]);
    if (a.status === "fulfilled") row.a = a.value;
    else {
      row.aErr = (a.reason as Error).message;
      usageA.fails++;
    }
    if (b.status === "fulfilled") row.b = b.value;
    else {
      row.bErr = (b.reason as Error).message;
      usageB.fails++;
    }
    return row;
  });

  // --- Per-listing diff table ---
  console.log(
    pad("title", 34) +
      "  " +
      pad("A fit/str/odds", 16) +
      pad("B fit/str/odds", 16) +
      "  Δfit Δstr Δodds",
  );
  console.log("-".repeat(90));
  const deltas = { fit: [] as number[], stretch: [] as number[], odds: [] as number[] };
  for (const r of rows) {
    if (!r.a || !r.b) {
      console.log(pad(r.title, 34) + "  " + (r.aErr ? `A ERR: ${r.aErr}` : "") + (r.bErr ? `  B ERR: ${r.bErr}` : ""));
      continue;
    }
    const df = r.b.fit - r.a.fit;
    const ds = r.b.stretch - r.a.stretch;
    const dOdds = r.b.odds - r.a.odds;
    deltas.fit.push(Math.abs(df));
    deltas.stretch.push(Math.abs(ds));
    deltas.odds.push(Math.abs(dOdds));
    const sc = (x: Score) => `${x.fit}/${x.stretch}/${x.odds}`;
    const sgn = (n: number) => (n > 0 ? `+${n}` : `${n}`);
    console.log(
      pad(r.title, 34) +
        "  " +
        pad(sc(r.a), 16) +
        pad(sc(r.b), 16) +
        `  ${pad(sgn(df), 4)} ${pad(sgn(ds), 4)} ${pad(sgn(dOdds), 4)}`,
    );
  }

  // --- Aggregate ---
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, c) => a + c, 0) / xs.length : 0);
  const max = (xs: number[]) => (xs.length ? Math.max(...xs) : 0);
  console.log("\n=== mean |Δ| (0-100 scale), lower = closer to Sonnet ===");
  console.log(`  fit     mean ${mean(deltas.fit).toFixed(1)}   max ${max(deltas.fit)}`);
  console.log(`  stretch mean ${mean(deltas.stretch).toFixed(1)}   max ${max(deltas.stretch)}`);
  console.log(`  odds    mean ${mean(deltas.odds).toFixed(1)}   max ${max(deltas.odds)}`);

  console.log("\n=== reliability / speed / cost (this run, direct calls, no batch) ===");
  const line = (name: string, model: string, u: Usage) =>
    console.log(
      `  ${pad(name, 6)} fails ${u.fails}/${listings.length}  ` +
        `tok in ${u.inTok} out ${u.outTok}  ` +
        `${(u.ms / listings.length).toFixed(0)}ms/call  ` +
        `$${cost(model, u).toFixed(4)} (=$${((cost(model, u) / listings.length) * 1000).toFixed(2)}/1k listings)`,
    );
  line("A", MATCHER_MODEL, usageA);
  line("B", OPEN_MODEL, usageB);

  // --- Sample of B rationales/gaps so quality is eyeball-checkable ---
  console.log("\n=== sample open-model output (first 3) ===");
  for (const r of rows.filter((x) => x.b).slice(0, 3)) {
    console.log(`\n• ${r.title}`);
    console.log(`  A: ${r.a?.rationale}`);
    console.log(`     gaps: ${r.a?.gaps.join(", ")}`);
    console.log(`  B: ${r.b?.rationale}`);
    console.log(`     gaps: ${r.b?.gaps.join(", ")}`);
  }

  writeFileSync(OUT, JSON.stringify({ model: OPEN_MODEL, rows, usageA, usageB }, null, 2));
  console.log(`\nFull JSON → ${OUT}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
