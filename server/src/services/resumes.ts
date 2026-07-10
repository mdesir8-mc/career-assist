import Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "@prisma/client";
import type {
  ResumeBulletLine,
  ResumeContent,
  ResumeEducationLine,
  ResumeDocument,
  ResumeExperienceBlock,
  ResumeKind,
  ResumeLinkLine,
  ResumeSkillLine,
} from "../../shared/types";
import { extractJson } from "../lib/json";
import { prisma } from "../lib/prisma";
import { buildProfileSummary } from "./profile-summary";

const anthropic = new Anthropic();
const MODEL = process.env.ANTHROPIC_RESUME_MODEL ?? "claude-sonnet-5";
const MAX_TOKENS = 4096;
const MAX_ATTEMPTS = 3;

type ProfileForResume = Prisma.ProfileGetPayload<{
  include: { skills: true; bullets: true; education: true; links: true; preferences: true };
}>;

type ListingForResume = Prisma.ListingGetPayload<{
  include: { match: true };
}>;

type ResumeDraft = {
  title?: unknown;
  targetRole?: unknown;
  selectedSkillIds?: unknown;
  selectedBulletIds?: unknown;
  content?: unknown;
};

export async function listResumeDocuments(): Promise<ResumeDocument[]> {
  const resumes = await prisma.resumeDocument.findMany({
    orderBy: [{ kind: "asc" }, { updatedAt: "desc" }],
  });
  return resumes.map(serializeResume);
}

export async function getResumeDocument(id: string): Promise<ResumeDocument | null> {
  const resume = await prisma.resumeDocument.findUnique({ where: { id } });
  return resume ? serializeResume(resume) : null;
}

export async function getResumeDocumentForListing(listingId: string): Promise<ResumeDocument | null> {
  const resume = await prisma.resumeDocument.findFirst({
    where: { listingId, kind: "tailored" },
    orderBy: { updatedAt: "desc" },
  });
  return resume ? serializeResume(resume) : null;
}

export async function generateGeneralResume(): Promise<ResumeDocument> {
  const profile = await getProfileForResume();
  const draft = await generateResumeDraft(profile);
  return saveGeneratedResume(profile, "general", draft);
}

export async function generateTailoredResume(listingId: string): Promise<ResumeDocument> {
  const profile = await getProfileForResume();
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    include: { match: true },
  });
  if (!listing) throw new Error(`generateTailoredResume: listing ${listingId} not found`);

  const draft = await generateResumeDraft(profile, listing);
  return saveGeneratedResume(profile, "tailored", draft, listing);
}

export async function updateResumeDocument(
  id: string,
  input: {
    title?: unknown;
    targetRole?: unknown;
    selectedSkillIds?: unknown;
    selectedBulletIds?: unknown;
    content?: unknown;
  },
): Promise<ResumeDocument> {
  const existing = await prisma.resumeDocument.findUnique({ where: { id } });
  if (!existing) throw new Error(`updateResumeDocument: resume ${id} not found`);

  const content = input.content === undefined ? existing.content : coerceResumeContent(input.content);
  const updated = await prisma.resumeDocument.update({
    where: { id },
    data: {
      title: typeof input.title === "string" ? input.title : existing.title,
      targetRole:
        typeof input.targetRole === "string" || input.targetRole === null
          ? input.targetRole
          : existing.targetRole,
      selectedSkillIds:
        input.selectedSkillIds === undefined
          ? existing.selectedSkillIds
          : stringArray(input.selectedSkillIds),
      selectedBulletIds:
        input.selectedBulletIds === undefined
          ? existing.selectedBulletIds
          : stringArray(input.selectedBulletIds),
      content: content as unknown as Prisma.InputJsonValue,
    },
  });

  return serializeResume(updated);
}

export function coerceResumeContent(value: unknown): ResumeContent {
  const record = isRecord(value) ? value : {};
  return {
    name: stringValue(record.name),
    headline: stringValue(record.headline),
    location: optionalString(record.location),
    links: arrayValue(record.links).map(coerceLinkLine).filter((line) => line.label && line.url),
    summary: stringValue(record.summary),
    skills: arrayValue(record.skills).map(coerceSkillLine).filter((line) => line.text),
    experience: arrayValue(record.experience).map(coerceExperienceBlock).filter((block) => block.role),
    education: arrayValue(record.education)
      .map(coerceEducationLine)
      .filter((line) => line.title && line.org),
  };
}

export function resumeFilename(resume: Pick<ResumeDocument, "title" | "kind" | "targetRole">) {
  const title = slugFilePart(resume.title || resume.targetRole || resume.kind);
  return `${title || "resume"}.pdf`;
}

async function getProfileForResume(): Promise<ProfileForResume> {
  const profile = await prisma.profile.findFirst({
    include: { skills: true, bullets: true, education: true, links: true, preferences: true },
  });
  if (!profile) throw new Error("generateResume: no profile - seed one first");
  return profile;
}

async function generateResumeDraft(
  profile: ProfileForResume,
  listing?: ListingForResume,
): Promise<ResumeDraft> {
  const prompt = [
    "Build a concise, ATS-friendly resume from the candidate's source profile.",
    "Use ONLY the provided source skills and experience bullets. Do not invent jobs, dates, metrics, schools, employers, tools, or certifications.",
    "Select the most relevant source IDs instead of including everything.",
    listing
      ? "This is a tailored resume for the provided job. Prioritize evidence relevant to the JD and match rationale."
      : "This is a general resume. Prioritize the candidate's broad career direction and strongest reusable evidence.",
    "",
    "Return ONLY this JSON shape:",
    JSON.stringify({
      title: "string",
      targetRole: "string",
      selectedSkillIds: ["skill id"],
      selectedBulletIds: ["bullet id"],
      content: {
        name: "profile name or empty string if unavailable",
        headline: "string",
        location: "candidate location or empty string",
        links: [{ sourceLinkId: "link id", label: "LinkedIn", url: "https://..." }],
        summary: "2-3 sentence resume summary",
        skills: [{ sourceSkillId: "skill id", text: "skill label" }],
        experience: [
          {
            role: "role or project heading from source bullet role",
            bullets: [{ sourceBulletId: "bullet id", text: "resume bullet rewritten from source" }],
          },
        ],
        education: [
          {
            sourceEducationId: "education id",
            title: "degree or program",
            org: "school",
            dateRange: "YYYY - Present",
            description: "optional resume-relevant note",
          },
        ],
      },
    }),
    "",
    "Candidate profile summary:",
    buildProfileSummary(profile),
    "",
    "Source skills:",
    JSON.stringify(
      profile.skills.map((skill) => ({
        id: skill.id,
        name: skill.name,
        level: skill.level,
        weight: skill.weight,
      })),
      null,
      2,
    ),
    "",
    "Source education:",
    JSON.stringify(
      profile.education.map((entry) => ({
        id: entry.id,
        title: entry.title,
        org: entry.org,
        startDate: entry.startDate,
        endDate: entry.endDate,
        current: entry.current,
        description: entry.description,
      })),
      null,
      2,
    ),
    "",
    "Source links and location:",
    JSON.stringify(
      {
        location: buildLocation(profile),
        links: profile.links.map((link) => ({
          id: link.id,
          type: link.type,
          name: link.name,
          url: link.url,
        })),
      },
      null,
      2,
    ),
    "",
    "Source experience bullets:",
    JSON.stringify(
      profile.bullets.map((bullet) => ({
        id: bullet.id,
        role: bullet.role,
        text: bullet.text,
        tags: bullet.tags,
      })),
      null,
      2,
    ),
    listing
      ? [
          "",
          `Target job: ${listing.title} @ ${listing.company}`,
          `Location: ${listing.location ?? "unknown"}`,
          listing.match
            ? `Match rationale: ${listing.match.rationale}\nGaps: ${listing.match.gaps.join(", ")}`
            : "",
          `Job description:\n${listing.jdText}`,
        ].join("\n")
      : "",
  ].join("\n");

  let lastErr: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const msg = await anthropic.messages.create({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system:
          "You are a precise resume editor. Return compact valid JSON only. Every included item must reference a real provided source ID.",
        messages: [{ role: "user", content: prompt }],
      });
      const text = msg.content
        .filter((block): block is Anthropic.TextBlock => block.type === "text")
        .map((block) => block.text)
        .join("");
      return JSON.parse(extractJson(text)) as ResumeDraft;
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`generateResume: failed after ${MAX_ATTEMPTS} attempts: ${lastErr}`);
}

async function saveGeneratedResume(
  profile: ProfileForResume,
  kind: ResumeKind,
  draft: ResumeDraft,
  listing?: ListingForResume,
): Promise<ResumeDocument> {
  const normalized = normalizeDraft(profile, kind, draft, listing);
  const existing = await prisma.resumeDocument.findFirst({
    where: {
      profileId: profile.id,
      kind,
      listingId: listing?.id ?? null,
    },
  });
  const data = {
    profileId: profile.id,
    listingId: listing?.id,
    kind,
    title: normalized.title,
    targetRole: normalized.targetRole,
    selectedSkillIds: normalized.selectedSkillIds,
    selectedBulletIds: normalized.selectedBulletIds,
    content: normalized.content as unknown as Prisma.InputJsonValue,
  };

  const resume = existing
    ? await prisma.resumeDocument.update({ where: { id: existing.id }, data })
    : await prisma.resumeDocument.create({ data });
  return serializeResume(resume);
}

function normalizeDraft(
  profile: ProfileForResume,
  kind: ResumeKind,
  draft: ResumeDraft,
  listing?: ListingForResume,
) {
  const validSkillIds = new Set(profile.skills.map((skill) => skill.id));
  const validBulletIds = new Set(profile.bullets.map((bullet) => bullet.id));
  const defaultSkillIds = profile.skills
    .slice()
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 10)
    .map((skill) => skill.id);
  const defaultBulletIds = profile.bullets.slice(0, 8).map((bullet) => bullet.id);

  const content = coerceResumeContent(draft.content);
  const selectedSkillIds = uniqueIds(
    [
      ...stringArray(draft.selectedSkillIds),
      ...content.skills.map((line) => line.sourceSkillId).filter(isString),
    ],
    validSkillIds,
  );
  const selectedBulletIds = uniqueIds(
    [
      ...stringArray(draft.selectedBulletIds),
      ...content.experience.flatMap((block) =>
        block.bullets.map((bullet) => bullet.sourceBulletId).filter(isString),
      ),
    ],
    validBulletIds,
  );

  const finalSkillIds = selectedSkillIds.length ? selectedSkillIds : defaultSkillIds;
  const finalBulletIds = selectedBulletIds.length ? selectedBulletIds : defaultBulletIds;
  const finalContent = mergeContentWithSelections(profile, content, finalSkillIds, finalBulletIds);

  if (!finalContent.name || isGenericResumeName(finalContent.name)) finalContent.name = profile.name;
  if (!finalContent.headline) finalContent.headline = profile.headline ?? listing?.title ?? "";
  if (!finalContent.location) finalContent.location = buildLocation(profile);
  if (!finalContent.links.length) finalContent.links = defaultLinks(profile);
  if (!finalContent.summary) finalContent.summary = profile.summary ?? "";
  if (!finalContent.education.length) finalContent.education = defaultEducation(profile);

  return {
    title:
      typeof draft.title === "string" && draft.title.trim()
        ? draft.title.trim()
        : listing
          ? `${listing.company} ${listing.title} Resume`
          : "General Resume",
    targetRole:
      typeof draft.targetRole === "string" && draft.targetRole.trim()
        ? draft.targetRole.trim()
        : listing?.title ?? (kind === "general" ? profile.headline : undefined),
    selectedSkillIds: finalSkillIds,
    selectedBulletIds: finalBulletIds,
    content: finalContent,
  };
}

function mergeContentWithSelections(
  profile: ProfileForResume,
  content: ResumeContent,
  selectedSkillIds: string[],
  selectedBulletIds: string[],
) {
  const skillsById = new Map(profile.skills.map((skill) => [skill.id, skill]));
  const bulletsById = new Map(profile.bullets.map((bullet) => [bullet.id, bullet]));
  const skillLinesById = new Map(
    content.skills
      .filter((line) => line.sourceSkillId)
      .map((line) => [line.sourceSkillId as string, line]),
  );
  const bulletLinesById = new Map<string, { role: string; bullet: ResumeBulletLine }>();
  for (const block of content.experience) {
    for (const bullet of block.bullets) {
      if (bullet.sourceBulletId) {
        bulletLinesById.set(bullet.sourceBulletId, { role: block.role, bullet });
      }
    }
  }

  const finalSkills: ResumeSkillLine[] = selectedSkillIds.flatMap((id, index) => {
    const source = skillsById.get(id);
    if (!source) return [];
    const generated = skillLinesById.get(id);
    return [
      {
        id: generated?.id || `skill-${index}-${id}`,
        sourceSkillId: id,
        text: generated?.text || source.name,
      },
    ];
  });

  const blocks = new Map<string, ResumeExperienceBlock>();
  for (const [index, id] of selectedBulletIds.entries()) {
    const source = bulletsById.get(id);
    if (!source) continue;
    const generated = bulletLinesById.get(id);
    const role = generated?.role || source.role;
    const existing = blocks.get(role) ?? { id: `exp-${blocks.size}-${slugFilePart(role)}`, role, bullets: [] };
    existing.bullets.push({
      id: generated?.bullet.id || `bullet-${index}-${id}`,
      sourceBulletId: id,
      text: generated?.bullet.text || source.text,
    });
    blocks.set(role, existing);
  }

  return {
    ...content,
    skills: finalSkills,
    experience: [...blocks.values()],
  };
}

function serializeResume(resume: {
  id: string;
  kind: string;
  listingId: string | null;
  title: string;
  targetRole: string | null;
  selectedSkillIds: string[];
  selectedBulletIds: string[];
  content: unknown;
  createdAt: Date;
  updatedAt: Date;
}): ResumeDocument {
  return {
    id: resume.id,
    kind: resume.kind === "tailored" ? "tailored" : "general",
    listingId: resume.listingId,
    title: resume.title,
    targetRole: resume.targetRole,
    selectedSkillIds: resume.selectedSkillIds,
    selectedBulletIds: resume.selectedBulletIds,
    content: coerceResumeContent(resume.content),
    createdAt: resume.createdAt.toISOString(),
    updatedAt: resume.updatedAt.toISOString(),
  };
}

function coerceSkillLine(value: unknown): ResumeSkillLine {
  const record = isRecord(value) ? value : {};
  return {
    id: stringValue(record.id) || `skill-${stringValue(record.sourceSkillId) || "line"}`,
    sourceSkillId: optionalString(record.sourceSkillId),
    text: stringValue(record.text),
  };
}

function coerceLinkLine(value: unknown): ResumeLinkLine {
  const record = isRecord(value) ? value : {};
  const label = stringValue(record.label) || stringValue(record.name);
  return {
    id: stringValue(record.id) || `link-${stringValue(record.sourceLinkId) || slugFilePart(label) || "line"}`,
    sourceLinkId: optionalString(record.sourceLinkId),
    label,
    url: stringValue(record.url),
  };
}

function coerceEducationLine(value: unknown): ResumeEducationLine {
  const record = isRecord(value) ? value : {};
  const title = stringValue(record.title);
  const org = stringValue(record.org);
  const fallbackId = slugFilePart([title, org].filter(Boolean).join("-")) || "line";
  return {
    id: stringValue(record.id) || `edu-${stringValue(record.sourceEducationId) || fallbackId}`,
    sourceEducationId: optionalString(record.sourceEducationId),
    title,
    org,
    dateRange: optionalString(record.dateRange),
    description: optionalString(record.description),
  };
}

function coerceExperienceBlock(value: unknown): ResumeExperienceBlock {
  const record = isRecord(value) ? value : {};
  const role = stringValue(record.role);
  return {
    id: stringValue(record.id) || `exp-${slugFilePart(role || "role")}`,
    role,
    bullets: arrayValue(record.bullets).map(coerceBulletLine).filter((line) => line.text),
  };
}

function coerceBulletLine(value: unknown): ResumeBulletLine {
  const record = isRecord(value) ? value : {};
  return {
    id: stringValue(record.id) || `bullet-${stringValue(record.sourceBulletId) || "line"}`,
    sourceBulletId: optionalString(record.sourceBulletId),
    text: stringValue(record.text),
  };
}

function uniqueIds(ids: string[], validIds: Set<string>) {
  return [...new Set(ids.filter((id) => validIds.has(id)))];
}

function stringArray(value: unknown) {
  return Array.isArray(value) ? value.filter(isString) : [];
}

function arrayValue(value: unknown) {
  return Array.isArray(value) ? value : [];
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function optionalString(value: unknown) {
  const text = stringValue(value);
  return text || undefined;
}

function isString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isGenericResumeName(value: string) {
  return ["candidate", "your name", "name"].includes(value.trim().toLowerCase());
}

function buildLocation(profile: Pick<ProfileForResume, "locationCity" | "locationCountry">) {
  return [profile.locationCity, profile.locationCountry].filter(Boolean).join(", ");
}

function defaultLinks(profile: Pick<ProfileForResume, "links">): ResumeLinkLine[] {
  return profile.links
    .slice()
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .map((link) => ({
      id: `link-${link.id}`,
      sourceLinkId: link.id,
      label: link.name,
      url: link.url,
    }));
}

function defaultEducation(profile: Pick<ProfileForResume, "education">): ResumeEducationLine[] {
  return profile.education
    .slice()
    .sort((a, b) => a.order - b.order || Number(b.current) - Number(a.current))
    .map((entry) => ({
      id: `edu-${entry.id}`,
      sourceEducationId: entry.id,
      title: entry.title,
      org: entry.org,
      dateRange: educationDateRange(entry),
      description: entry.description ?? undefined,
    }));
}

function educationDateRange(entry: {
  startDate: string | null;
  endDate: string | null;
  current: boolean;
}) {
  if (entry.startDate && entry.current) return `${entry.startDate} - Present`;
  if (entry.startDate && entry.endDate) return `${entry.startDate} - ${entry.endDate}`;
  return entry.startDate ?? entry.endDate ?? undefined;
}

function slugFilePart(value: string) {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}
