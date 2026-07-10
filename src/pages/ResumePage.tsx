import { useEffect, useMemo, useState } from "react";
import {
  resumeDownloadUrl,
  useGenerateGeneralResume,
  useResumes,
  useUpdateResume,
} from "../api/resumes";
import { useProfile } from "../api/profile";
import type {
  ExperienceBullet,
  ResumeBulletLine,
  ResumeContent,
  ResumeDocument,
  ResumeExperienceBlock,
  ResumeSkillLine,
  Skill,
} from "../../shared/types";

type DraftState = Pick<
  ResumeDocument,
  "id" | "title" | "targetRole" | "selectedSkillIds" | "selectedBulletIds" | "content"
>;

const EMPTY_CONTENT: ResumeContent = {
  name: "",
  headline: "",
  location: "",
  links: [],
  summary: "",
  skills: [],
  experience: [],
  education: [],
};

export default function ResumePage() {
  const profile = useProfile();
  const resumes = useResumes();
  const generateGeneral = useGenerateGeneralResume();
  const updateResume = useUpdateResume();
  const generalResume = useMemo(
    () => (resumes.data ?? []).find((resume) => resume.kind === "general" && !resume.listingId),
    [resumes.data],
  );
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [isDirty, setDirty] = useState(false);

  useEffect(() => {
    if (!generalResume) return;
    if (loadedId === generalResume.id && isDirty) return;
    setDraft(toDraft(generalResume));
    setLoadedId(generalResume.id);
    setDirty(false);
  }, [generalResume, isDirty, loadedId]);

  const isLoading = profile.isLoading || resumes.isLoading;
  const skills = profile.data?.skills ?? [];
  const bullets = profile.data?.bullets ?? [];

  async function handleBuild() {
    const resume = await generateGeneral.mutateAsync();
    setDraft(toDraft(resume));
    setLoadedId(resume.id);
    setDirty(false);
  }

  async function handleSave() {
    if (!draft) return null;
    const saved = await updateResume.mutateAsync(draft);
    setDraft(toDraft(saved));
    setLoadedId(saved.id);
    setDirty(false);
    return saved;
  }

  async function handleDownload() {
    if (!draft) return;
    const saved = isDirty ? await handleSave() : draft;
    if (saved) window.location.href = resumeDownloadUrl(saved.id);
  }

  function edit(updater: (current: DraftState) => DraftState) {
    setDraft((current) => {
      if (!current) return current;
      setDirty(true);
      return updater(current);
    });
  }

  if (isLoading) {
    return (
      <main className="dossier">
        <div className="loader">Loading resume desk</div>
      </main>
    );
  }

  return (
    <main className="dossier">
      <header className="masthead reveal d1">
        <div className="masthead__meta">
          <span>Vol. I · No. 03</span>
          <span>Resume Studio</span>
        </div>
        <h1 className="masthead__title">
          The <em>Resume</em>
        </h1>
        <div className="masthead__meta masthead__meta--right">
          <span>Skills · {skills.length.toString().padStart(2, "0")}</span>
          <span>Bullets · {bullets.length.toString().padStart(2, "0")}</span>
        </div>
        <div className="masthead__strap" style={{ gridColumn: "1 / -1" }}>
          <span>
            Included skills · <b>{(draft?.selectedSkillIds.length ?? 0).toString().padStart(2, "0")}</b>
          </span>
          <span>
            Included bullets · <b>{(draft?.selectedBulletIds.length ?? 0).toString().padStart(2, "0")}</b>
          </span>
          <span>
            State · <b>{isDirty ? "Unsaved" : draft ? "Saved" : "Not built"}</b>
          </span>
          <span>
            Format · <b>PDF</b>
          </span>
        </div>
      </header>

      <div className="resume-workbench reveal d2">
        <aside className="resume-source" aria-label="Resume source material">
          <div className="resume-source__head">
            <span>Source index</span>
            <button
              type="button"
              className="btn btn--primary"
              disabled={generateGeneral.isPending}
              onClick={handleBuild}
            >
              {draft ? "Rebuild" : "Build"}
            </button>
          </div>
          <SourceGroup title="Skills">
            {skills.map((skill) => (
              <SourceCheck
                key={skill.id}
                disabled={!draft}
                checked={draft?.selectedSkillIds.includes(skill.id) ?? false}
                label={skill.name}
                meta={`${skill.level} · ${Math.round(skill.weight * 100)}%`}
                onChange={(checked) => draft && edit((current) => toggleSkill(current, skill, checked))}
              />
            ))}
          </SourceGroup>
          <SourceGroup title="Experience">
            {bullets.map((bullet) => (
              <SourceCheck
                key={bullet.id}
                disabled={!draft}
                checked={draft?.selectedBulletIds.includes(bullet.id) ?? false}
                label={bullet.text}
                meta={bullet.role}
                onChange={(checked) => draft && edit((current) => toggleBullet(current, bullet, checked))}
              />
            ))}
          </SourceGroup>
        </aside>

        <section className="resume-stage" aria-label="Editable resume preview">
          <div className="resume-toolbar">
            <div>
              <span className="resume-toolbar__eyebrow">Editable preview</span>
              <h2>{draft?.title ?? "General resume"}</h2>
            </div>
            <div className="resume-toolbar__actions">
              <button
                type="button"
                className="btn"
                disabled={!draft || !isDirty || updateResume.isPending}
                onClick={handleSave}
              >
                Save edits
              </button>
              <button
                type="button"
                className="btn btn--ink"
                disabled={!draft || updateResume.isPending}
                onClick={handleDownload}
              >
                Download PDF
              </button>
            </div>
          </div>

          {draft ? (
            <ResumeEditor draft={draft} edit={edit} />
          ) : (
            <div className="resume-empty">
              <p>Build a general resume from the profile source index.</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function ResumeEditor({
  draft,
  edit,
}: {
  draft: DraftState;
  edit: (updater: (current: DraftState) => DraftState) => void;
}) {
  return (
    <article className="resume-paper">
      <label className="resume-field resume-field--title">
        <span>File title</span>
        <input
          value={draft.title}
          onChange={(e) => edit((current) => ({ ...current, title: e.target.value }))}
        />
      </label>
      <label className="resume-field">
        <span>Target role</span>
        <input
          value={draft.targetRole ?? ""}
          onChange={(e) => edit((current) => ({ ...current, targetRole: e.target.value }))}
        />
      </label>

      <div className="resume-paper__identity">
        <input
          className="resume-paper__name"
          value={draft.content.name}
          onChange={(e) => editContent(edit, (content) => ({ ...content, name: e.target.value }))}
        />
        <input
          className="resume-paper__headline"
          value={draft.content.headline}
          onChange={(e) => editContent(edit, (content) => ({ ...content, headline: e.target.value }))}
        />
        <input
          className="resume-paper__contact"
          value={draft.content.location ?? ""}
          placeholder="Location"
          onChange={(e) => editContent(edit, (content) => ({ ...content, location: e.target.value }))}
        />
        <div className="resume-link-lines">
          {draft.content.links.map((link, index) => (
            <div className="resume-link-line" key={link.id}>
              <input
                value={link.label}
                placeholder="Label"
                onChange={(e) =>
                  editContent(edit, (content) => ({
                    ...content,
                    links: content.links.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, label: e.target.value } : item,
                    ),
                  }))
                }
              />
              <input
                value={link.url}
                placeholder="URL"
                onChange={(e) =>
                  editContent(edit, (content) => ({
                    ...content,
                    links: content.links.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, url: e.target.value } : item,
                    ),
                  }))
                }
              />
            </div>
          ))}
        </div>
      </div>

      <ResumeSection title="Summary">
        <textarea
          className="resume-paper__summary"
          value={draft.content.summary}
          onChange={(e) => editContent(edit, (content) => ({ ...content, summary: e.target.value }))}
        />
      </ResumeSection>

      <ResumeSection title="Skills">
        <div className="resume-skill-lines">
          {draft.content.skills.map((skill, index) => (
            <input
              key={skill.id}
              value={skill.text}
              onChange={(e) =>
                editContent(edit, (content) => ({
                  ...content,
                  skills: content.skills.map((line, lineIndex) =>
                    lineIndex === index ? { ...line, text: e.target.value } : line,
                  ),
                }))
              }
            />
          ))}
        </div>
      </ResumeSection>

      <ResumeSection title="Experience">
        <div className="resume-exp-list">
          {draft.content.experience.map((block, blockIndex) => (
            <div className="resume-exp" key={block.id}>
              <input
                className="resume-exp__role"
                value={block.role}
                onChange={(e) =>
                  editContent(edit, (content) => ({
                    ...content,
                    experience: content.experience.map((item, itemIndex) =>
                      itemIndex === blockIndex ? { ...item, role: e.target.value } : item,
                    ),
                  }))
                }
              />
              {block.bullets.map((bullet, bulletIndex) => (
                <textarea
                  key={bullet.id}
                  value={bullet.text}
                  onChange={(e) =>
                    editContent(edit, (content) => ({
                      ...content,
                      experience: content.experience.map((item, itemIndex) =>
                        itemIndex === blockIndex
                          ? {
                              ...item,
                              bullets: item.bullets.map((line, lineIndex) =>
                                lineIndex === bulletIndex ? { ...line, text: e.target.value } : line,
                              ),
                            }
                          : item,
                      ),
                    }))
                  }
                />
              ))}
            </div>
          ))}
        </div>
      </ResumeSection>

      <ResumeSection title="Education">
        <div className="resume-education-list">
          {draft.content.education.map((entry, index) => (
            <div className="resume-education" key={entry.id}>
              <input
                value={entry.title}
                placeholder="Degree or program"
                onChange={(e) =>
                  editContent(edit, (content) => ({
                    ...content,
                    education: content.education.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, title: e.target.value } : item,
                    ),
                  }))
                }
              />
              <input
                value={entry.org}
                placeholder="School"
                onChange={(e) =>
                  editContent(edit, (content) => ({
                    ...content,
                    education: content.education.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, org: e.target.value } : item,
                    ),
                  }))
                }
              />
              <input
                value={entry.dateRange ?? ""}
                placeholder="Dates"
                onChange={(e) =>
                  editContent(edit, (content) => ({
                    ...content,
                    education: content.education.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, dateRange: e.target.value } : item,
                    ),
                  }))
                }
              />
              <textarea
                value={entry.description ?? ""}
                placeholder="Notes"
                onChange={(e) =>
                  editContent(edit, (content) => ({
                    ...content,
                    education: content.education.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, description: e.target.value } : item,
                    ),
                  }))
                }
              />
            </div>
          ))}
        </div>
      </ResumeSection>
    </article>
  );
}

function SourceGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="resume-source__group">
      <h3>{title}</h3>
      <div className="resume-source__items">{children}</div>
    </section>
  );
}

function SourceCheck({
  checked,
  disabled,
  label,
  meta,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  meta: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="resume-source__item">
      <input
        type="checkbox"
        disabled={disabled}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <b>{meta}</b>
        {label}
      </span>
    </label>
  );
}

function ResumeSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="resume-paper__section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function toDraft(resume: ResumeDocument): DraftState {
  return {
    id: resume.id,
    title: resume.title,
    targetRole: resume.targetRole,
    selectedSkillIds: resume.selectedSkillIds,
    selectedBulletIds: resume.selectedBulletIds,
    content: cloneContent(resume.content),
  };
}

function editContent(
  edit: (updater: (current: DraftState) => DraftState) => void,
  contentUpdater: (content: ResumeContent) => ResumeContent,
) {
  edit((current) => ({ ...current, content: contentUpdater(current.content) }));
}

function toggleSkill(draft: DraftState, skill: Skill, checked: boolean): DraftState {
  const selectedSkillIds = checked
    ? [...new Set([...draft.selectedSkillIds, skill.id])]
    : draft.selectedSkillIds.filter((id) => id !== skill.id);
  const existing = draft.content.skills.some((line) => line.sourceSkillId === skill.id);
  const skills = checked
    ? existing
      ? draft.content.skills
      : [...draft.content.skills, skillLine(skill)]
    : draft.content.skills.filter((line) => line.sourceSkillId !== skill.id);

  return { ...draft, selectedSkillIds, content: { ...draft.content, skills } };
}

function toggleBullet(draft: DraftState, bullet: ExperienceBullet, checked: boolean): DraftState {
  const selectedBulletIds = checked
    ? [...new Set([...draft.selectedBulletIds, bullet.id])]
    : draft.selectedBulletIds.filter((id) => id !== bullet.id);

  let experience = draft.content.experience.map((block) => ({
    ...block,
    bullets: block.bullets.filter((line) => checked || line.sourceBulletId !== bullet.id),
  }));

  if (checked && !experience.some((block) => block.bullets.some((line) => line.sourceBulletId === bullet.id))) {
    const blockIndex = experience.findIndex((block) => block.role === bullet.role);
    const line = bulletLine(bullet);
    if (blockIndex >= 0) {
      experience = experience.map((block, index) =>
        index === blockIndex ? { ...block, bullets: [...block.bullets, line] } : block,
      );
    } else {
      experience = [...experience, experienceBlock(bullet, line)];
    }
  }

  experience = experience.filter((block) => block.bullets.length);
  return { ...draft, selectedBulletIds, content: { ...draft.content, experience } };
}

function skillLine(skill: Skill): ResumeSkillLine {
  return {
    id: `skill-${skill.id}`,
    sourceSkillId: skill.id,
    text: skill.name,
  };
}

function bulletLine(bullet: ExperienceBullet): ResumeBulletLine {
  return {
    id: `bullet-${bullet.id}`,
    sourceBulletId: bullet.id,
    text: bullet.text,
  };
}

function experienceBlock(bullet: ExperienceBullet, line: ResumeBulletLine): ResumeExperienceBlock {
  return {
    id: `exp-${bullet.id}`,
    role: bullet.role,
    bullets: [line],
  };
}

function cloneContent(content: ResumeContent): ResumeContent {
  return {
    ...EMPTY_CONTENT,
    ...content,
    links: (content.links ?? []).map((link) => ({ ...link })),
    skills: content.skills.map((skill) => ({ ...skill })),
    experience: content.experience.map((block) => ({
      ...block,
      bullets: block.bullets.map((bullet) => ({ ...bullet })),
    })),
    education: (content.education ?? []).map((entry) => ({ ...entry })),
  };
}
