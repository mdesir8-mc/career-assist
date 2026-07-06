import Anthropic from "@anthropic-ai/sdk";
import type { Match } from "../../../shared/types";

const anthropic = new Anthropic();
const MODEL = "claude-sonnet-5"; // scoring is high-volume — use Sonnet, not Opus

export type Score = Omit<Match, "listingId" | "scoredAt">;

// Score one listing against the profile on three axes. The prompt asks the model
// to justify each number and list concrete gaps (skills the JD wants that the
// profile lacks), which drives skill-gap quests downstream.
export async function scoreListing(profileSummary: string, jdText: string): Promise<Score> {
  const msg = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: [
      "You are a career matcher. Given a candidate profile and a job description,",
      "score three axes, each 0-100:",
      "- fit: can they do this job today? (skills they already have ∩ requirements)",
      "- stretch: does it move them toward where they want to be in ~2 years?",
      "- odds: realistically, would they get an interview? (seniority, comp, location)",
      "Also list concrete skill gaps: skills the JD wants that the profile lacks.",
      'Respond with ONLY JSON, no prose: { "fit": n, "stretch": n, "odds": n, "rationale": string, "gaps": string[] }',
    ].join("\n"),
    messages: [
      {
        role: "user",
        content: `PROFILE:\n${profileSummary}\n\nJOB:\n${jdText}`,
      },
    ],
  });

  const text = msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");

  return validate(JSON.parse(extractJson(text)));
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
