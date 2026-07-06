import Anthropic from "@anthropic-ai/sdk";
import type { Match } from "../../../shared/types";

const anthropic = new Anthropic();
const MODEL = "claude-sonnet-5"; // scoring is high-volume — use Sonnet, not Opus

// Score one listing against the profile on three axes. The prompt asks the model
// to justify each number and list concrete gaps (skills the JD wants that the
// profile lacks), which drives skill-gap quests downstream.
export async function scoreListing(
  profileSummary: string,
  jdText: string,
): Promise<Omit<Match, "listingId" | "scoredAt">> {
  const _msg = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content: [
          "You are a career matcher. Given a candidate profile and a job description,",
          "score fit (can they do it), stretch (does it grow them), odds (realistic to land),",
          "each 0-100. List concrete skill gaps. Respond as JSON:",
          '{ "fit": n, "stretch": n, "odds": n, "rationale": "...", "gaps": ["..."] }',
          "",
          `PROFILE:\n${profileSummary}`,
          `\nJOB:\n${jdText}`,
        ].join("\n"),
      },
    ],
  });
  // TODO: parse JSON out of _msg.content, validate ranges.
  throw new Error("scoreListing() — wire up response parsing");
}
