// Types shared between frontend and server.

export type SkillLevel = "learning" | "working" | "expert";

export interface Skill {
  id: string;
  name: string;
  level: SkillLevel;
  weight: number; // 0..1 — how much you want to use this
  evidenceUrl?: string;
}

export interface ExperienceBullet {
  id: string;
  role: string;
  text: string;
  tags: string[];
}

export interface Preferences {
  remote: "remote" | "hybrid" | "onsite" | "any";
  compFloor?: number;
  industries: string[];
  companySizes: string[];
  dealbreakers: string[];
}

export interface Listing {
  id: string;
  source: string;
  title: string;
  company: string;
  url: string;
  location?: string;
  pulledAt: string;
}

export interface Match {
  listingId: string;
  fit: number; // can you do it (0..100)
  stretch: number; // does it grow you (0..100)
  odds: number; // realistic to land (0..100)
  rationale: string;
  gaps: string[];
  scoredAt: string;
}

export type ActionType = "resume" | "cover" | "quest" | "next_step";

export interface Action {
  id: string;
  listingId: string;
  type: ActionType;
  payload: unknown;
  status: "suggested" | "done" | "dismissed";
}

export type ResumeKind = "general" | "tailored";

export interface ResumeSkillLine {
  id: string;
  sourceSkillId?: string;
  text: string;
}

export interface ResumeBulletLine {
  id: string;
  sourceBulletId?: string;
  text: string;
}

export interface ResumeExperienceBlock {
  id: string;
  role: string;
  bullets: ResumeBulletLine[];
}

export interface ResumeContent {
  name: string;
  headline: string;
  summary: string;
  skills: ResumeSkillLine[];
  experience: ResumeExperienceBlock[];
}

export interface ResumeDocument {
  id: string;
  kind: ResumeKind;
  listingId?: string | null;
  title: string;
  targetRole?: string | null;
  selectedSkillIds: string[];
  selectedBulletIds: string[];
  content: ResumeContent;
  createdAt: string;
  updatedAt: string;
}
