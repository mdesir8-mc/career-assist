import Anthropic from "@anthropic-ai/sdk";
import type { ExperienceBullet, Skill } from "../../../shared/types";

const anthropic = new Anthropic();
const MODEL = "claude-opus-4-8"; // one-time bootstrap, quality > cost

// Cold-start killer: parse an existing resume (PDF text) + LinkedIn export into
// structured Skill + ExperienceBullet rows for review. Opus, run once per import.
// The user edits the result — this is a seed, not the source of truth.
export async function parseProfile(_resumeText: string, _linkedinText?: string): Promise<{
  skills: Omit<Skill, "id">[];
  bullets: Omit<ExperienceBullet, "id">[];
}> {
  // TODO:
  // 1. prompt Opus to extract skills (name, level, weight guess) + bullets (role, text, tags)
  // 2. return for human review; caller persists after edit
  void anthropic;
  void MODEL;
  throw new Error("parseProfile() not implemented");
}
