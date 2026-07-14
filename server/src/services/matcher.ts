import Anthropic from "@anthropic-ai/sdk";
import type { Match } from "../../shared/types";
import { extractJson } from "../lib/json";

const anthropic = new Anthropic();
const MODEL = "claude-sonnet-5"; // scoring is high-volume — use Sonnet, not Opus
const MAX_TOKENS = 1536; // headroom so a long rationale + gaps can't truncate the JSON
const MAX_ATTEMPTS = 3;

export type Score = Omit<Match, "listingId" | "scoredAt">;

// Per-run cache-usage totals surfaced by score-matches for observability.
export interface CacheUsage {
  cacheCreationInputTokens: number;
  cacheReadInputTokens: number;
  freshInputTokens: number;
}


const SYSTEM = [
  "You are a career matcher. Given a candidate profile and a job description,",
  "score three axes, each 0-100:",
  "- fit: can they do this job today? (skills they already have ∩ requirements)",
  "- stretch: does it move them toward where they want to be in ~2 years?",
  "- odds: realistically, would they get an interview? (seniority, comp, location)",
  "Also list concrete skill gaps: skills the JD wants that the profile lacks.",
  "Keep the rationale to 2-3 sentences so the response stays within the token budget.",
  'Respond with ONLY JSON, no prose: { "fit": n, "stretch": n, "odds": n, "rationale": string, "gaps": string[] }',
].join("\n");

// Score one listing against the profile on three axes. The prompt asks the model
// to justify each number and list concrete gaps (skills the JD wants that the
// profile lacks), which drives skill-gap quests downstream.
//
// Retries transient bad output (truncated / non-JSON responses): the parse or
// validate step throws, we re-ask up to MAX_ATTEMPTS. score-matches' per-listing
// try/catch is the final backstop so one persistently bad listing can't sink the batch.
// Prompt caching: the SYSTEM instructions and the profile summary are identical
// across every call in a score-matches run — mark them as cacheable so calls 2..N
// bill 10% for that prefix instead of 100%. Cache TTL is 5 minutes, which easily
// covers a full sequential batch. The JD stays in user content so each request
// has a distinct cache-miss suffix.
export async function scoreListing(
  profileSummary: string,
  jdText: string,
  usage?: CacheUsage,
): Promise<Score> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const msg = await anthropic.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: [
          { type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } },
          { type: "text", text: `PROFILE:\n${profileSummary}`, cache_control: { type: "ephemeral" } },
        ],
        messages: [{ role: "user", content: `JOB:\n${jdText}` }],
      });
      if (usage) {
        // Anthropic's SDK exposes these on `usage`; sum across the run so the
        // caller can log a single cache-hit summary at the end.
        const u = msg.usage as Anthropic.Usage & {
          cache_creation_input_tokens?: number;
          cache_read_input_tokens?: number;
        };
        usage.cacheCreationInputTokens += u.cache_creation_input_tokens ?? 0;
        usage.cacheReadInputTokens += u.cache_read_input_tokens ?? 0;
        usage.freshInputTokens += u.input_tokens ?? 0;
      }
      const text = msg.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("");
      return validate(JSON.parse(extractJson(text)));
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`scoreListing: failed after ${MAX_ATTEMPTS} attempts: ${lastErr}`);
}

// Coerce/clamp the model output into a well-formed Score. Axes are clamped to
// 0-100 integers; a malformed shape throws so the job surfaces it rather than
// writing a garbage Match.
function validate(raw: unknown): Score {
  if (typeof raw !== "object" || raw === null) throw new Error("scoreListing: non-object response");
  const r = raw as Record<string, unknown>;
  if (typeof r.rationale !== "string") throw new Error("scoreListing: missing rationale");
  return {
    fit: clampScore(r.fit),
    stretch: clampScore(r.stretch),
    odds: clampScore(r.odds),
    rationale: r.rationale,
    gaps: Array.isArray(r.gaps) ? r.gaps.filter((g): g is string => typeof g === "string") : [],
  };
}

function clampScore(n: unknown): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) throw new Error("scoreListing: axis not a number");
  return Math.min(100, Math.max(0, v));
}
