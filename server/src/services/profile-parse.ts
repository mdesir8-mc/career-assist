import Anthropic from "@anthropic-ai/sdk";
import type { ExperienceBullet, Skill } from "../../../shared/types";

const anthropic = new Anthropic();
const MODEL = "claude-opus-4-8"; // one-time bootstrap, quality > cost

export interface ProfileDraft {
  skills: Omit<Skill, "id">[];
  bullets: Omit<ExperienceBullet, "id">[];
}

// Cold-start killer: parse an existing resume (extracted text) + optional LinkedIn
// export into structured Skill + ExperienceBullet rows for review. Opus, run once
// per import. The user edits the result — this is a seed, not the source of truth.
export async function parseProfile(resumeText: string, linkedinText?: string): Promise<ProfileDraft> {
  const msg = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 4096,
    system: [
      "Extract a job-seeker profile from the provided documents.",
      "Return ONLY JSON matching this shape, no prose:",
      '{ "skills": [{ "name": string, "level": "learning"|"working"|"expert", "weight": number 0..1, "evidenceUrl"?: string }],',
      '  "bullets": [{ "role": string, "text": string, "tags": string[] }] }',
      "Rules:",
      "- One bullet = one accomplishment (atomic). Split multi-point responsibilities.",
      "- Dedup skills across both sources.",
      "- weight = how central the skill is (recency + how often it appears in bullets).",
      "- level: expert if led/owned it, working if used it, learning if only mentioned.",
    ].join("\n"),
    messages: [
      {
        role: "user",
        content: `RESUME:\n${resumeText}${linkedinText ? `\n\nLINKEDIN EXPORT:\n${linkedinText}` : ""}`,
      },
    ],
  });

  const text = msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");

  const json = extractJson(text);
  const draft = JSON.parse(json) as ProfileDraft;
  if (!Array.isArray(draft.skills) || !Array.isArray(draft.bullets)) {
    throw new Error("parseProfile: model returned unexpected shape");
  }
  return draft;
}

// Opus is told to return bare JSON, but strip a ```json fence if one slips in.
function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("parseProfile: no JSON in response");
  return text.slice(start, end + 1);
}
