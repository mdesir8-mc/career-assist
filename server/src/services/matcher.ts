import Anthropic from "@anthropic-ai/sdk";
import type { Match } from "../../../shared/types";

const anthropic = new Anthropic();
const MODEL = "claude-sonnet-5"; // scoring is high-volume — use Sonnet, not Opus
const MAX_TOKENS = 1536; // headroom so a long rationale + gaps can't truncate the JSON
const MAX_ATTEMPTS = 3;

export type Score = Omit<Match, "listingId" | "scoredAt">;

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
export async function scoreListing(profileSummary: string, jdText: string): Promise<Score> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const msg = await anthropic.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: SYSTEM,
        messages: [{ role: "user", content: `PROFILE:\n${profileSummary}\n\nJOB:\n${jdText}` }],
      });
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

// Sonnet is told to return bare JSON, but strip a ```json fence if one slips in.
function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("scoreListing: no JSON in response");
  return text.slice(start, end + 1);
}
