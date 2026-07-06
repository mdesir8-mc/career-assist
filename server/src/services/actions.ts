import Anthropic from "@anthropic-ai/sdk";
import type { Action, ActionType } from "../../../shared/types";

const anthropic = new Anthropic();
const MODEL = "claude-opus-4-8"; // artifact quality matters — Opus, on-demand only

// Generate a suggested action for a listing: a tailored resume or cover draft
// assembled from the profile's experience bullets, a skill-gap quest, or a
// concrete next step. On-demand only (called from POST /api/actions/:id/generate)
// so Opus spend is bounded to listings the user actually saved.
export async function generateAction(
  _listingId: string,
  _type: ActionType,
): Promise<Action> {
  // TODO:
  // 1. load listing + profile (skills, bullets, preferences)
  // 2. build a type-specific prompt (resume | cover | quest | next_step)
  // 3. call Opus, persist Action row, return it
  void anthropic;
  void MODEL;
  throw new Error("generateAction() not implemented");
}
