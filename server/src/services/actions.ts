import Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "@prisma/client";
import type { Action, ActionType } from "../../shared/types";
import { prisma } from "../lib/prisma";
import { extractJson } from "../lib/json";
import { buildProfileSummary } from "./profile-summary";

const anthropic = new Anthropic();
const MODEL = "claude-opus-4-5"; // artifact quality matters — Opus, on-demand only
const MAX_TOKENS = 2048;
const MAX_ATTEMPTS = 3;

const ACTION_TYPES: ActionType[] = ["resume", "cover", "quest", "next_step"];

// Per-type instruction. Each returns a bare JSON object with a type-specific shape
// so the frontend can render it structurally. Resume/cover assemble from the
// profile's experience-bullet atoms; quest targets the match's skill gaps.
const INSTRUCTIONS: Record<ActionType, string> = {
  resume: [
    "Draft a resume tailored to this job, drawn ONLY from the candidate's real",
    "experience bullets and skills — rephrase and prioritize, never invent.",
    'Return JSON: { "summary": string, "bullets": string[] } (3-6 bullets, most',
    "relevant to the JD first).",
  ].join("\n"),
  cover: [
    "Write a concise cover letter (3 short paragraphs) connecting the candidate's",
    "real experience to this role. Specific, no fluff, no invented facts.",
    'Return JSON: { "body": string }.',
  ].join("\n"),
  quest: [
    "The candidate lacks some skills this job wants (see GAPS). Propose one focused",
    "learning quest to close the most valuable gap: what to learn and a short",
    "concrete plan of steps.",
    'Return JSON: { "gap": string, "plan": string[] } (3-5 steps).',
  ].join("\n"),
  next_step: [
    "Suggest the single most useful concrete next move for this candidate on this",
    "listing right now (e.g. a targeted project, a person to reach, a doc to read).",
    'Return JSON: { "step": string, "why": string }.',
  ].join("\n"),
};

// Generate a suggested action for a listing: a tailored resume or cover draft
// assembled from the profile's experience bullets, a skill-gap quest, or a
// concrete next step. On-demand only (POST /api/actions/:id/generate) so Opus
// spend is bounded to listings the user actually saved.
export async function generateAction(listingId: string, type: ActionType): Promise<Action> {
  if (!ACTION_TYPES.includes(type)) {
    throw new Error(`generateAction: unknown type "${type}"`);
  }

  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    include: { match: true },
  });
  if (!listing) throw new Error(`generateAction: listing ${listingId} not found`);

  const profile = await prisma.profile.findFirst({
    include: { skills: true, bullets: true, education: true, links: true, preferences: true },
  });
  if (!profile) throw new Error("generateAction: no profile — seed one first");

  const summary = buildProfileSummary(profile);
  const gaps = listing.match?.gaps ?? [];
  const userContent = [
    `CANDIDATE PROFILE:\n${summary}`,
    `\nJOB (${listing.title} @ ${listing.company}):\n${listing.jdText}`,
    type === "quest" && gaps.length ? `\nGAPS: ${gaps.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const payload = await generatePayload(type, userContent);

  const action = await prisma.action.create({
    data: { listingId, type, payload: payload as Prisma.InputJsonValue, status: "suggested" },
  });

  return {
    id: action.id,
    listingId: action.listingId,
    type: action.type as ActionType,
    payload: action.payload,
    status: action.status as Action["status"],
  };
}

// Call Opus and parse the type-specific JSON payload, retrying transient bad
// output (truncated / non-JSON) the same way the matcher does.
async function generatePayload(type: ActionType, userContent: string): Promise<unknown> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const msg = await anthropic.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: `${INSTRUCTIONS[type]}\nRespond with ONLY the JSON object, no prose.`,
        messages: [{ role: "user", content: userContent }],
      });
      const text = msg.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("");
      return JSON.parse(extractJson(text));
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`generateAction: failed after ${MAX_ATTEMPTS} attempts: ${lastErr}`);
}
