import type { Prisma } from "@prisma/client";

export type ProfileWithRelations = Prisma.ProfileGetPayload<{
  include: { skills: true; bullets: true; education: true; links: true; preferences: true };
}>;

// Flatten the profile into a compact prompt block the LLM reasons over. Shared by
// the match scorer (odds/gaps) and the action generator (tailored artifacts).
// Skills carry level + weight (how central); bullets are the reusable atoms;
// preferences feed the odds/dealbreaker judgement.
export function buildProfileSummary(profile: ProfileWithRelations): string {
  const parts: string[] = [];
  const location = [profile.locationCity, profile.locationCountry].filter(Boolean).join(", ");
  if (location) parts.push(`LOCATION: ${location}`);
  if (profile.headline) parts.push(profile.headline);
  if (profile.summary) parts.push(profile.summary);

  if (profile.links.length) {
    const links = profile.links
      .slice()
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      .map((link) => `${link.name}: ${link.url}`)
      .join("; ");
    parts.push(`LINKS: ${links}`);
  }

  if (profile.education.length) {
    const education = profile.education
      .slice()
      .sort((a, b) => a.order - b.order || (b.startDate ?? "").localeCompare(a.startDate ?? ""))
      .map((entry) => {
        const dates = [entry.startDate, entry.current ? "Present" : entry.endDate].filter(Boolean).join(" - ");
        return `- ${entry.title}, ${entry.org}${dates ? ` (${dates})` : ""}${entry.description ? `: ${entry.description}` : ""}`;
      })
      .join("\n");
    parts.push(`EDUCATION:\n${education}`);
  }

  if (profile.skills.length) {
    const skills = profile.skills
      .slice()
      .sort((a, b) => b.weight - a.weight)
      .map((s) => `${s.name} (${s.level}, weight ${s.weight})`)
      .join(", ");
    parts.push(`SKILLS: ${skills}`);
  }

  if (profile.bullets.length) {
    const bullets = profile.bullets.map((b) => `- ${b.role}: ${b.text}`).join("\n");
    parts.push(`EXPERIENCE:\n${bullets}`);
  }

  const p = profile.preferences;
  if (p) {
    const prefs: string[] = [`remote: ${p.remote}`];
    if (p.compFloor) prefs.push(`comp floor: ${p.compFloor}`);
    if (p.industries.length) prefs.push(`industries: ${p.industries.join(", ")}`);
    if (p.companySizes.length) prefs.push(`company sizes: ${p.companySizes.join(", ")}`);
    if (p.dealbreakers.length) prefs.push(`dealbreakers: ${p.dealbreakers.join(", ")}`);
    parts.push(`PREFERENCES: ${prefs.join("; ")}`);
  }

  return parts.join("\n\n");
}
