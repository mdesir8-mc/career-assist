import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  useAddEducation,
  useAddBullet,
  useAddLink,
  useAddSkill,
  useReorderBullets,
  useReorderSkills,
  useDeleteBullet,
  useDeleteEducation,
  useDeleteLink,
  useDeleteSkill,
  useIntake,
  useProfile,
  useSaveIdentity,
  useSavePreferences,
  useUpdateBullet,
  useUpdateEducation,
  useUpdateLink,
  useUpdateSkill,
} from "../api/profile";
import type { Education, ExperienceBullet, Preferences, ProfileLink, Skill, SkillLevel } from "../../shared/types";
import { classify, extractText } from "../lib/extract-text";

const LEVELS: SkillLevel[] = ["learning", "working", "expert"];
const REMOTE_OPTS: Preferences["remote"][] = ["any", "remote", "hybrid", "onsite"];

export default function ProfilePage() {
  const { data: profile, isLoading } = useProfile();
  const [profileSearch, setProfileSearch] = useState("");
  const searchTokens = useMemo(() => tokenizeSearch(profileSearch), [profileSearch]);
  const isSearching = searchTokens.length > 0;
  const visibleSkills = useMemo(() => {
    if (!profile) return [];
    if (!isSearching) return profile.skills;
    return profile.skills.filter((skill) =>
      matchesSearch(searchTokens, [skill.name, skill.level, skill.evidenceUrl ?? ""]),
    );
  }, [isSearching, profile, searchTokens]);
  const visibleBullets = useMemo(() => {
    if (!profile) return [];
    if (!isSearching) return profile.bullets;
    return profile.bullets.filter((bullet) =>
      matchesSearch(searchTokens, [bullet.role, bullet.text, ...(bullet.tags ?? [])]),
    );
  }, [isSearching, profile, searchTokens]);

  if (isLoading || !profile) {
    return (
      <main className="dossier">
        <div className="loader">Loading dossier</div>
      </main>
    );
  }

  const fileNo = profile.id.slice(-8).toUpperCase();
  const today = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <main className="dossier">
      <header className="masthead reveal d1">
        <div className="masthead__meta">
          <span>Vol. I · No. 01</span>
          <span>Career Intelligence</span>
        </div>
        <h1 className="masthead__title">
          The <em>Dossier</em>
        </h1>
        <div className="masthead__meta masthead__meta--right">
          <span>File · {fileNo}</span>
          <span>Filed · {today}</span>
        </div>
        <div className="masthead__strap" style={{ gridColumn: "1 / -1" }}>
          <span>
            Subject · <b>{profile.name || "Anonymous"}</b>
          </span>
          <span>
            Skills logged · <b>{profile.skills.length.toString().padStart(2, "0")}</b>
          </span>
          <span>
            Bullets on file · <b>{profile.bullets.length.toString().padStart(2, "0")}</b>
          </span>
          <span>
            Classification · <b>Personal</b>
          </span>
        </div>
      </header>

      <div className="grid">
        <section className="sec col--full reveal d2">
          <Identity
            name={profile.name}
            headline={profile.headline}
            summary={profile.summary}
            locationCity={profile.locationCity}
            locationCountry={profile.locationCountry}
          />
        </section>

        <section className="sec col--full reveal d3">
          <SectionHead
            num="§00"
            title={<>Intake <em>desk</em></>}
            caption="Paste or upload — Opus files it"
          />
          <IntakePanel />
        </section>

        <section className="sec reveal d4">
          <SectionHead
            num="§01"
            title="Education"
            caption="Degrees & programs"
            count={profile.education.length}
          />
          <EducationList education={profile.education} />
        </section>

        <section className="sec reveal d4">
          <SectionHead
            num="§02"
            title="Links"
            caption="Resume contact surface"
            count={profile.links.length}
          />
          <LinkList links={profile.links} />
        </section>

        <ProfileSearch
          value={profileSearch}
          onChange={setProfileSearch}
          skillCount={visibleSkills.length}
          totalSkills={profile.skills.length}
          bulletCount={visibleBullets.length}
          totalBullets={profile.bullets.length}
          isSearching={isSearching}
        />

        <section className="sec reveal d5">
          <SectionHead
            num="§03"
            title="Skills"
            caption="Ledger of capabilities"
            count={visibleSkills.length}
          />
          <Skills skills={visibleSkills} isSearching={isSearching} />
        </section>

        <section className="sec reveal d6">
          <SectionHead
            num="§04"
            title={<>Experience <em>Bullets</em></>}
            caption="Reusable atoms"
            count={visibleBullets.length}
          />
          <Bullets bullets={visibleBullets} isSearching={isSearching} />
        </section>

        <section className="sec col--full reveal d7">
          <SectionHead
            num="§05"
            title="Preferences"
            caption="Hard & soft constraints"
          />
          <PreferencesForm prefs={profile.preferences} />
        </section>
      </div>

      <footer className="colophon reveal d8">
        <span>
          Set in <b>Fraunces</b>, <b>Newsreader</b>, <b>Space Mono</b>.
        </span>
        <span>Career Assist · v0.1 · Single-user edition</span>
        <span>© {new Date().getFullYear()}</span>
      </footer>
    </main>
  );
}

/* ---------------------------------------------------------------------- */

function ProfileSearch({
  value,
  onChange,
  skillCount,
  totalSkills,
  bulletCount,
  totalBullets,
  isSearching,
}: {
  value: string;
  onChange: (value: string) => void;
  skillCount: number;
  totalSkills: number;
  bulletCount: number;
  totalBullets: number;
  isSearching: boolean;
}) {
  const totalVisible = skillCount + bulletCount;
  const totalRows = totalSkills + totalBullets;

  return (
    <section className="profile-search col--full reveal d4" aria-label="Search skills and experience">
      <div className="profile-search__main">
        <span className="profile-search__num">Index</span>
        <label className="profile-search__label" htmlFor="profile-skill-experience-search">
          Search skills and experience
        </label>
        <div className="profile-search__control">
          <input
            id="profile-skill-experience-search"
            className="profile-search__input"
            value={value}
            placeholder="SQL, leadership, analytics, dashboards..."
            onChange={(e) => onChange(e.target.value)}
          />
          {value ? (
            <button
              type="button"
              className="profile-search__clear"
              onClick={() => onChange("")}
              aria-label="clear search"
            >
              ×
            </button>
          ) : null}
        </div>
      </div>
      <div className="profile-search__meta" aria-live="polite">
        <span>
          {isSearching
            ? `${totalVisible.toString().padStart(2, "0")} / ${totalRows
                .toString()
                .padStart(2, "0")} matches`
            : `${totalRows.toString().padStart(2, "0")} filed`}
        </span>
        <span>
          {skillCount.toString().padStart(2, "0")} skill{skillCount === 1 ? "" : "s"}
        </span>
        <span>
          {bulletCount.toString().padStart(2, "0")} bullet{bulletCount === 1 ? "" : "s"}
        </span>
      </div>
    </section>
  );
}

function tokenizeSearch(value: string): string[] {
  return normalizeSearch(value)
    .split(/\s+/)
    .filter(Boolean);
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesSearch(needles: string[], fields: string[]): boolean {
  const haystack = normalizeSearch(fields.join(" "));
  if (!needles.length) return true;
  if (!haystack) return false;

  const query = needles.join(" ");
  const compactHaystack = haystack.replace(/[\s.]+/g, "");
  const compactQuery = query.replace(/[\s.]+/g, "");
  if (haystack.includes(query) || compactHaystack.includes(compactQuery)) return true;

  const haystackTokens = haystack.split(/\s+/).filter(Boolean);
  return needles.every((needle) =>
    haystackTokens.some((token) => tokensAreSimilar(needle, token)),
  );
}

function tokensAreSimilar(needle: string, token: string): boolean {
  if (token.includes(needle)) return true;
  if (needle.length >= 4 && needle.includes(token)) return true;

  const needleStem = looseStem(needle);
  const tokenStem = looseStem(token);
  if (needleStem.length >= 4 && tokenStem.length >= 4) {
    if (tokenStem.includes(needleStem) || needleStem.includes(tokenStem)) return true;
  }

  if (needle.length <= 2 || token.length <= 2) return token.startsWith(needle);

  const distance = levenshteinDistance(needle, token);
  const maxLength = Math.max(needle.length, token.length);
  const maxEdits = maxLength <= 4 ? 1 : maxLength <= 8 ? 2 : 3;
  return distance <= maxEdits || 1 - distance / maxLength >= 0.72;
}

function looseStem(value: string): string {
  const suffixes = ["izations", "ization", "ations", "ation", "ments", "ment", "ings", "ing", "ics", "ers", "er", "ed", "es", "s"];
  const suffix = suffixes.find((ending) => value.length - ending.length >= 4 && value.endsWith(ending));
  return suffix ? value.slice(0, -suffix.length) : value;
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  const current = Array.from({ length: b.length + 1 }, () => 0);

  for (let i = 1; i <= a.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + cost,
      );
    }
    previous.splice(0, previous.length, ...current);
  }

  return previous[b.length];
}

/* ---------------------------------------------------------------------- */

function SectionHead({
  num,
  title,
  caption,
  count,
}: {
  num: string;
  title: ReactNode;
  caption?: string;
  count?: number;
}) {
  return (
    <header className="sec__head">
      <span className="sec__num">{num}</span>
      <h2 className="sec__title">{title}</h2>
      <span className="sec__count">
        {count !== undefined ? `${count.toString().padStart(2, "0")} · ` : ""}
        {caption ?? ""}
      </span>
    </header>
  );
}

/* ---------------------------------------------------------------------- */

function Identity(props: {
  name: string;
  headline?: string;
  summary?: string;
  locationCity?: string | null;
  locationCountry?: string | null;
}) {
  const [name, setName] = useState(props.name);
  const [headline, setHeadline] = useState(props.headline ?? "");
  const [summary, setSummary] = useState(props.summary ?? "");
  const [locationCity, setLocationCity] = useState(props.locationCity ?? "");
  const [locationCountry, setLocationCountry] = useState(props.locationCountry ?? "");
  const save = useSaveIdentity();

  const dirty =
    name !== props.name ||
    headline !== (props.headline ?? "") ||
    summary !== (props.summary ?? "") ||
    locationCity !== (props.locationCity ?? "") ||
    locationCountry !== (props.locationCountry ?? "");

  return (
    <article className="identity">
      <span className="identity__label">Subject of file</span>
      <input
        className="identity__name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Your name"
      />
      <input
        className="identity__headline"
        value={headline}
        onChange={(e) => setHeadline(e.target.value)}
        placeholder="Headline — e.g. Data science student · SQL/Python · Tableau"
      />
      <div className="identity__location">
        <input
          value={locationCity}
          onChange={(e) => setLocationCity(e.target.value)}
          placeholder="City — e.g. Washington, D.C."
        />
        <input
          value={locationCountry}
          onChange={(e) => setLocationCountry(e.target.value)}
          placeholder="Country — e.g. United States"
        />
      </div>
      <textarea
        className="identity__summary"
        value={summary}
        onChange={(e) => setSummary(e.target.value)}
        placeholder="A paragraph. Who you are, what you're building toward, why the reader should want to talk to you."
      />
      <div className="identity__actions">
        <button
          className="btn btn--primary"
          disabled={!dirty || save.isPending}
          onClick={() =>
            save.mutate({
              name,
              headline,
              summary,
              locationCity: locationCity.trim() || null,
              locationCountry: locationCountry.trim() || null,
            })
          }
        >
          {save.isPending ? "Filing…" : "Commit changes"}
        </button>
      </div>
    </article>
  );
}

/* ---------------------------------------------------------------------- */

function EducationList({ education }: { education: Education[] }) {
  const [title, setTitle] = useState("");
  const [org, setOrg] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [description, setDescription] = useState("");
  const [editing, setEditing] = useState<Education | null>(null);
  const add = useAddEducation();
  const update = useUpdateEducation();
  const del = useDeleteEducation();

  const sorted = useMemo(
    () =>
      [...education].sort(
        (a, b) =>
          a.order - b.order ||
          Number(b.current) - Number(a.current) ||
          (b.startDate ?? "").localeCompare(a.startDate ?? ""),
      ),
    [education],
  );

  const submit = () => {
    if (!title.trim() || !org.trim()) return;
    add.mutate({
      title: title.trim(),
      org: org.trim(),
      startDate: startDate.trim() || null,
      endDate: endDate.trim() || null,
      current: !endDate.trim(),
      description: description.trim() || null,
      order: education.length,
    });
    setTitle("");
    setOrg("");
    setStartDate("");
    setEndDate("");
    setDescription("");
  };

  return (
    <div>
      <div className="mini-ledger">
        {sorted.length ? (
          sorted.map((entry) => (
            <article
              className="mini-entry"
              key={entry.id}
              role="button"
              tabIndex={0}
              onClick={() => setEditing(entry)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setEditing(entry);
                }
              }}
              title="Edit education"
            >
              <button
                className="mini-entry__delete"
                onClick={(e) => {
                  e.stopPropagation();
                  del.mutate(entry.id);
                }}
                aria-label="delete education"
              >
                ×
              </button>
              <header className="mini-entry__title">{entry.title}</header>
              <p className="mini-entry__meta">
                {entry.org} · {dateRange(entry)}
              </p>
              {entry.description ? <p className="mini-entry__text">{entry.description}</p> : null}
              <div className="mini-entry__actions">
                <button
                  className="btn btn--ghost"
                  disabled={update.isPending}
                  onClick={(e) => {
                    e.stopPropagation();
                    update.mutate({ id: entry.id, current: !entry.current });
                  }}
                >
                  {entry.current ? "Mark ended" : "Mark current"}
                </button>
              </div>
            </article>
          ))
        ) : (
          <p className="empty-state">No education filed yet.</p>
        )}
      </div>

      <div className="addrow addrow--stacked">
        <input className="field" placeholder="Degree or program" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="field" placeholder="School" value={org} onChange={(e) => setOrg(e.target.value)} />
        <input className="field" placeholder="Start date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        <input className="field" placeholder="End date or blank for current" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        <input className="field" placeholder="Notes" value={description} onChange={(e) => setDescription(e.target.value)} />
        <button className="btn btn--ink" disabled={!title || !org || add.isPending} onClick={submit}>
          + Education
        </button>
      </div>

      {editing && (
        <EducationModal
          entry={editing}
          onClose={() => setEditing(null)}
          onSave={(patch) => {
            update.mutate({ id: editing.id, ...patch });
            setEditing(null);
          }}
          onDelete={() => {
            del.mutate(editing.id);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function LinkList({ links }: { links: ProfileLink[] }) {
  const [type, setType] = useState("website");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [editing, setEditing] = useState<ProfileLink | null>(null);
  const add = useAddLink();
  const update = useUpdateLink();
  const del = useDeleteLink();

  const sorted = useMemo(
    () => [...links].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
    [links],
  );

  const submit = () => {
    if (!name.trim() || !url.trim()) return;
    add.mutate({
      type: type.trim() || "website",
      name: name.trim(),
      url: url.trim(),
      order: links.length,
    });
    setType("website");
    setName("");
    setUrl("");
  };

  return (
    <div>
      <div className="mini-ledger">
        {sorted.length ? (
          sorted.map((link) => (
            <article
              className="mini-entry"
              key={link.id}
              role="button"
              tabIndex={0}
              onClick={() => setEditing(link)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setEditing(link);
                }
              }}
              title="Edit link"
            >
              <button
                className="mini-entry__delete"
                onClick={(e) => {
                  e.stopPropagation();
                  del.mutate(link.id);
                }}
                aria-label="delete link"
              >
                ×
              </button>
              <header className="mini-entry__title">{link.name}</header>
              <p className="mini-entry__meta">{link.type}</p>
              <a
                className="mini-entry__text"
                href={link.url}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
              >
                {link.url}
              </a>
            </article>
          ))
        ) : (
          <p className="empty-state">No links filed yet.</p>
        )}
      </div>

      <div className="addrow addrow--stacked">
        <input className="field" placeholder="Type" value={type} onChange={(e) => setType(e.target.value)} />
        <input className="field" placeholder="Label" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="field" placeholder="URL" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button className="btn btn--ink" disabled={!name || !url || add.isPending} onClick={submit}>
          + Link
        </button>
      </div>

      {editing && (
        <LinkModal
          link={editing}
          onClose={() => setEditing(null)}
          onSave={(patch) => {
            update.mutate({ id: editing.id, ...patch });
            setEditing(null);
          }}
          onDelete={() => {
            del.mutate(editing.id);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function dateRange(entry: Pick<Education, "startDate" | "endDate" | "current">) {
  if (entry.startDate && entry.current) return `${entry.startDate} - Present`;
  if (entry.startDate && entry.endDate) return `${entry.startDate} - ${entry.endDate}`;
  return entry.startDate || entry.endDate || "Dates not set";
}

/* ---------------------------------------------------------------------- */

function Skills({ skills, isSearching }: { skills: Skill[]; isSearching: boolean }) {
  const [name, setName] = useState("");
  const [level, setLevel] = useState<SkillLevel>("working");
  const [editing, setEditing] = useState<Skill | null>(null);
  const add = useAddSkill();
  const del = useDeleteSkill();
  const update = useUpdateSkill();
  const reorder = useReorderSkills();

  // Server returns skills in user-chosen order (asc by `order` column).
  // Reordering while a search filter is active would mutate the visible slice
  // of the profile, not the full list — disable it in that case.
  const moveSkill = (idx: number, delta: -1 | 1) => {
    if (isSearching) return;
    const target = idx + delta;
    if (target < 0 || target >= skills.length) return;
    const ids = skills.map((s) => s.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    reorder.mutate(ids);
  };

  const submit = () => {
    if (!name) return;
    add.mutate({ name, level });
    setName("");
  };

  return (
    <div>
      <div className="skills">
        {skills.length ? (
          skills.map((s, i) => (
            <SkillRow
              key={s.id}
              skill={s}
              idx={i}
              canMoveUp={!isSearching && i > 0}
              canMoveDown={!isSearching && i < skills.length - 1}
              onMoveUp={() => moveSkill(i, -1)}
              onMoveDown={() => moveSkill(i, 1)}
              onOpen={() => setEditing(s)}
              onChangeLevel={(lvl) => update.mutate({ id: s.id, level: lvl })}
              onDelete={() => del.mutate(s.id)}
            />
          ))
        ) : (
          <p className="empty-state">
            {isSearching ? "No skills match this search." : "No skills filed yet."}
          </p>
        )}
      </div>

      <div className="addrow">
        <input
          className="field"
          placeholder="New skill (e.g. dbt, Kalman filtering, SwiftUI)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        <select
          className="select"
          value={level}
          onChange={(e) => setLevel(e.target.value as SkillLevel)}
        >
          {LEVELS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
        <button
          className="btn btn--ink"
          disabled={!name || add.isPending}
          onClick={submit}
        >
          + Log
        </button>
      </div>

      {editing && (
        <SkillModal
          skill={editing}
          onClose={() => setEditing(null)}
          onSave={(patch) => {
            update.mutate({ id: editing.id, ...patch });
            setEditing(null);
          }}
          onDelete={() => {
            del.mutate(editing.id);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function SkillRow({
  skill,
  idx,
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onOpen,
  onChangeLevel,
  onDelete,
}: {
  skill: Skill;
  idx: number;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onOpen: () => void;
  onChangeLevel: (lvl: SkillLevel) => void;
  onDelete: () => void;
}) {
  const [popoverOpen, setPopoverOpen] = useState(false);

  return (
    <div
      className="skill"
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      title="Edit details"
    >
      <span className="skill__reorder" onClick={(e) => e.stopPropagation()}>
        <button
          className="skill__reorder-btn"
          onClick={(e) => { e.stopPropagation(); onMoveUp(); }}
          disabled={!canMoveUp}
          aria-label="move skill up"
        >
          ▲
        </button>
        <button
          className="skill__reorder-btn"
          onClick={(e) => { e.stopPropagation(); onMoveDown(); }}
          disabled={!canMoveDown}
          aria-label="move skill down"
        >
          ▼
        </button>
      </span>
      <span className="skill__idx">{(idx + 1).toString().padStart(2, "0")}</span>
      <span className="skill__name">
        <span className="skill__name-btn">{skill.name}</span>
        <LevelChip
          level={skill.level}
          open={popoverOpen}
          onToggle={() => setPopoverOpen((o) => !o)}
          onSelect={(lvl) => {
            setPopoverOpen(false);
            if (lvl !== skill.level) onChangeLevel(lvl);
          }}
          onDismiss={() => setPopoverOpen(false)}
        />
      </span>
      <button
        className="skill__delete"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        aria-label="delete skill"
      >
        ×
      </button>
    </div>
  );
}

function LevelChip({
  level,
  open,
  onToggle,
  onSelect,
  onDismiss,
}: {
  level: SkillLevel;
  open: boolean;
  onToggle: () => void;
  onSelect: (lvl: SkillLevel) => void;
  onDismiss: () => void;
}) {
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) onDismiss();
    };
    const onEsc = (e: KeyboardEvent) => e.key === "Escape" && onDismiss();
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open, onDismiss]);

  return (
    <span ref={wrapRef} style={{ position: "relative", display: "inline-block" }}>
      <button
        type="button"
        className={`skill__lvl skill__lvl--${level} skill__lvl-btn`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
      >
        {level}
      </button>
      {open && (
        <div className="popover" role="listbox" style={{ top: "calc(100% + 6px)", left: 0 }}>
          {LEVELS.map((l) => (
            <button
              key={l}
              type="button"
              role="option"
              aria-selected={l === level}
              className="popover__item"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(l);
              }}
            >
              {l}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

/* ---------------------------------------------------------------------- */

const MODAL_EXIT_MS = 220;

function useModalExit(cb: () => void) {
  const [closing, setClosing] = useState(false);
  const close = (fn: () => void = cb) => {
    if (closing) return;
    setClosing(true);
    setTimeout(fn, MODAL_EXIT_MS);
  };
  return { closing, close };
}

function SkillModal({
  skill,
  onClose,
  onSave,
  onDelete,
}: {
  skill: Skill;
  onClose: () => void;
  onSave: (patch: Partial<Skill>) => void;
  onDelete: () => void;
}) {
  const [name, setName] = useState(skill.name);
  const [level, setLevel] = useState<SkillLevel>(skill.level);
  const [weight, setWeight] = useState<number>(skill.weight ?? 0.5);
  const [evidenceUrl, setEvidenceUrl] = useState(skill.evidenceUrl ?? "");
  const { closing, close } = useModalExit(onClose);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [close]);

  return createPortal(
    <div className="modal-overlay" data-closing={closing} onClick={() => close()}>
      <div
        className="modal"
        data-closing={closing}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <header className="modal__head">
          <div>
            <span className="modal__num">§01 · Skill entry</span>
            <h3 className="modal__title">{skill.name}</h3>
          </div>
          <button className="modal__close" onClick={() => close()} aria-label="close">×</button>
        </header>

        <div className="modal__body">
          <div className="field-group">
            <span className="field-group__label">Name</span>
            <input
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>

          <div className="field-group">
            <span className="field-group__label">Level</span>
            <div className="chips">
              {LEVELS.map((l) => (
                <button
                  key={l}
                  type="button"
                  className="chip"
                  aria-pressed={level === l}
                  onClick={() => setLevel(l)}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div className="field-group">
            <span className="field-group__label">
              Weight
              <span className="field-group__value">{Math.round(weight * 100)}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={weight}
              onChange={(e) => setWeight(Number(e.target.value))}
              className="slider"
            />
          </div>

          <div className="field-group">
            <span className="field-group__label">Evidence URL</span>
            <input
              className="field"
              value={evidenceUrl}
              placeholder="github.com/... , portfolio link, cert URL"
              onChange={(e) => setEvidenceUrl(e.target.value)}
            />
          </div>
        </div>

        <footer className="modal__foot">
          <button className="btn btn--ghost" onClick={() => close(onDelete)}>Delete</button>
          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn" onClick={() => close()}>Cancel</button>
            <button
              className="btn btn--primary"
              disabled={!name.trim()}
              onClick={() =>
                close(() =>
                  onSave({
                    name: name.trim(),
                    level,
                    weight,
                    evidenceUrl: evidenceUrl.trim() || undefined,
                  }),
                )
              }
            >
              Save changes
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/* ---------------------------------------------------------------------- */

function BulletModal({
  bullet,
  onClose,
  onSave,
  onDelete,
}: {
  bullet: ExperienceBullet;
  onClose: () => void;
  onSave: (patch: Partial<ExperienceBullet>) => void;
  onDelete: () => void;
}) {
  const [role, setRole] = useState(bullet.role);
  const [text, setText] = useState(bullet.text);
  const [tags, setTags] = useState((bullet.tags ?? []).join(", "));
  const { closing, close } = useModalExit(onClose);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [close]);

  const parsedTags = tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  return createPortal(
    <div className="modal-overlay" data-closing={closing} onClick={() => close()}>
      <div
        className="modal"
        data-closing={closing}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <header className="modal__head">
          <div>
            <span className="modal__num">§02 · Experience bullet</span>
            <h3 className="modal__title">{bullet.role}</h3>
          </div>
          <button className="modal__close" onClick={() => close()} aria-label="close">×</button>
        </header>

        <div className="modal__body">
          <div className="field-group">
            <span className="field-group__label">Role</span>
            <input
              className="field"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              autoFocus
            />
          </div>

          <div className="field-group">
            <span className="field-group__label">Accomplishment</span>
            <textarea
              className="field"
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Verb, object, measurable result"
            />
          </div>

          <div className="field-group">
            <span className="field-group__label">Tags</span>
            <input
              className="field"
              value={tags}
              placeholder="comma, separated, tags"
              onChange={(e) => setTags(e.target.value)}
            />
          </div>
        </div>

        <footer className="modal__foot">
          <button className="btn btn--ghost" onClick={() => close(onDelete)}>Delete</button>
          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn" onClick={() => close()}>Cancel</button>
            <button
              className="btn btn--primary"
              disabled={!role.trim() || !text.trim()}
              onClick={() =>
                close(() =>
                  onSave({
                    role: role.trim(),
                    text: text.trim(),
                    tags: parsedTags,
                  }),
                )
              }
            >
              Save changes
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/* ---------------------------------------------------------------------- */

function EducationModal({
  entry,
  onClose,
  onSave,
  onDelete,
}: {
  entry: Education;
  onClose: () => void;
  onSave: (patch: Partial<Education>) => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState(entry.title);
  const [org, setOrg] = useState(entry.org);
  const [startDate, setStartDate] = useState(entry.startDate ?? "");
  const [endDate, setEndDate] = useState(entry.endDate ?? "");
  const [current, setCurrent] = useState(entry.current);
  const [description, setDescription] = useState(entry.description ?? "");
  const { closing, close } = useModalExit(onClose);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [close]);

  return createPortal(
    <div className="modal-overlay" data-closing={closing} onClick={() => close()}>
      <div
        className="modal"
        data-closing={closing}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <header className="modal__head">
          <div>
            <span className="modal__num">§03 · Education entry</span>
            <h3 className="modal__title">{entry.title}</h3>
          </div>
          <button className="modal__close" onClick={() => close()} aria-label="close">×</button>
        </header>

        <div className="modal__body">
          <div className="field-group">
            <span className="field-group__label">Degree or program</span>
            <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
          </div>

          <div className="field-group">
            <span className="field-group__label">School</span>
            <input className="field" value={org} onChange={(e) => setOrg(e.target.value)} />
          </div>

          <div className="field-group">
            <span className="field-group__label">Start date</span>
            <input className="field" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </div>

          <div className="field-group">
            <span className="field-group__label">End date</span>
            <input
              className="field"
              value={endDate}
              placeholder="blank for current"
              disabled={current}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>

          <div className="field-group">
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type="checkbox"
                checked={current}
                onChange={(e) => {
                  setCurrent(e.target.checked);
                  if (e.target.checked) setEndDate("");
                }}
              />
              <span className="field-group__label" style={{ margin: 0 }}>Currently enrolled</span>
            </label>
          </div>

          <div className="field-group">
            <span className="field-group__label">Notes</span>
            <textarea
              className="field"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>

        <footer className="modal__foot">
          <button className="btn btn--ghost" onClick={() => close(onDelete)}>Delete</button>
          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn" onClick={() => close()}>Cancel</button>
            <button
              className="btn btn--primary"
              disabled={!title.trim() || !org.trim()}
              onClick={() =>
                close(() =>
                  onSave({
                    title: title.trim(),
                    org: org.trim(),
                    startDate: startDate.trim() || null,
                    endDate: current ? null : (endDate.trim() || null),
                    current,
                    description: description.trim() || null,
                  }),
                )
              }
            >
              Save changes
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/* ---------------------------------------------------------------------- */

function LinkModal({
  link,
  onClose,
  onSave,
  onDelete,
}: {
  link: ProfileLink;
  onClose: () => void;
  onSave: (patch: Partial<ProfileLink>) => void;
  onDelete: () => void;
}) {
  const [type, setType] = useState(link.type);
  const [name, setName] = useState(link.name);
  const [url, setUrl] = useState(link.url);
  const [description, setDescription] = useState(link.description ?? "");
  const { closing, close } = useModalExit(onClose);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [close]);

  return createPortal(
    <div className="modal-overlay" data-closing={closing} onClick={() => close()}>
      <div
        className="modal"
        data-closing={closing}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <header className="modal__head">
          <div>
            <span className="modal__num">§04 · Profile link</span>
            <h3 className="modal__title">{link.name}</h3>
          </div>
          <button className="modal__close" onClick={() => close()} aria-label="close">×</button>
        </header>

        <div className="modal__body">
          <div className="field-group">
            <span className="field-group__label">Type</span>
            <input className="field" value={type} onChange={(e) => setType(e.target.value)} />
          </div>
          <div className="field-group">
            <span className="field-group__label">Label</span>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <div className="field-group">
            <span className="field-group__label">URL</span>
            <input className="field" value={url} onChange={(e) => setUrl(e.target.value)} />
          </div>
          <div className="field-group">
            <span className="field-group__label">Description</span>
            <textarea
              className="field"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>

        <footer className="modal__foot">
          <button className="btn btn--ghost" onClick={() => close(onDelete)}>Delete</button>
          <div style={{ display: "flex", gap: 10 }}>
            <button className="btn" onClick={() => close()}>Cancel</button>
            <button
              className="btn btn--primary"
              disabled={!name.trim() || !url.trim()}
              onClick={() =>
                close(() =>
                  onSave({
                    type: type.trim() || "website",
                    name: name.trim(),
                    url: url.trim(),
                    description: description.trim() || null,
                  }),
                )
              }
            >
              Save changes
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/* ---------------------------------------------------------------------- */

function IntakePanel() {
  const [text, setText] = useState("");
  const [filename, setFilename] = useState<string | null>(null);
  const [status, setStatus] = useState<
    { kind: "idle" } | { kind: "busy" } | { kind: "ok"; skills: number; bullets: number } | { kind: "err"; msg: string }
  >({ kind: "idle" });
  const intake = useIntake();

  const readFile = async (f: File) => {
    setFilename(f.name);
    if (!classify(f)) {
      setStatus({
        kind: "err",
        msg: "Unsupported file. Use .txt / .md / .csv / .pdf / .docx.",
      });
      return;
    }
    setStatus({ kind: "busy" });
    try {
      const content = await extractText(f);
      setText((prev) => (prev ? prev + "\n\n" + content : content));
      setStatus({ kind: "idle" });
    } catch (e) {
      setStatus({ kind: "err", msg: (e as Error).message });
    }
  };

  const run = async () => {
    if (!text.trim()) return;
    setStatus({ kind: "busy" });
    try {
      const res = await intake.mutateAsync({ text });
      setStatus({ kind: "ok", skills: res.skills, bullets: res.bullets });
      setText("");
      setFilename(null);
    } catch (e) {
      const msg = (e as { response?: { data?: { error?: string } }; message?: string }).response?.data
        ?.error ?? (e as Error).message ?? "Parse failed";
      setStatus({ kind: "err", msg });
    }
  };

  return (
    <article className="intake">
      <p className="intake__lede">
        Paste a resume, a LinkedIn export, or scribble a few skills and bullets in plain
        English. Opus reads the pile, extracts atoms, files them straight into the ledger.
      </p>

      <div className="intake__grid">
        <textarea
          className="intake__textarea"
          value={text}
          placeholder="Paste resume text, LinkedIn export, or freeform: 'Learned Rust last quarter, shipped a Cargo-based CLI that…'"
          onChange={(e) => setText(e.target.value)}
        />

        <div className="intake__row">
          <div className="intake__actions">
            <label className="intake__file-btn">
              ▲ Upload .pdf / .docx / .txt / .md / .csv
              <input
                type="file"
                accept=".txt,.md,.markdown,.csv,.tsv,.log,.pdf,.docx,text/plain,text/markdown,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) readFile(f);
                  e.target.value = "";
                }}
              />
            </label>
            {filename && <span className="intake__filename">▪ {filename}</span>}
          </div>

          <div className="intake__actions">
            <IntakeStatus status={status} />
            <button
              className="btn btn--primary"
              disabled={!text.trim() || status.kind === "busy"}
              onClick={run}
            >
              {status.kind === "busy" ? "Filing…" : "Process with Opus"}
            </button>
          </div>
        </div>

        <p className="intake__hint">
          Model: Claude Opus 4.8 · Existing skills/bullets are preserved · Duplicates dedup at the row level
        </p>
      </div>
    </article>
  );
}

function IntakeStatus({
  status,
}: {
  status:
    | { kind: "idle" }
    | { kind: "busy" }
    | { kind: "ok"; skills: number; bullets: number }
    | { kind: "err"; msg: string };
}) {
  if (status.kind === "idle") return null;
  if (status.kind === "busy") {
    return <span className="intake__status intake__status--busy">Opus filing</span>;
  }
  if (status.kind === "ok") {
    return (
      <span className="intake__status intake__status--ok">
        Filed · {status.skills} skill{status.skills === 1 ? "" : "s"} · {status.bullets} bullet
        {status.bullets === 1 ? "" : "s"}
      </span>
    );
  }
  return <span className="intake__status intake__status--err">Error · {status.msg}</span>;
}

/* ---------------------------------------------------------------------- */

function Bullets({ bullets, isSearching }: { bullets: ExperienceBullet[]; isSearching: boolean }) {
  const [role, setRole] = useState("");
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<ExperienceBullet | null>(null);
  const add = useAddBullet();
  const update = useUpdateBullet();
  const del = useDeleteBullet();
  const reorder = useReorderBullets();

  const moveBullet = (idx: number, delta: -1 | 1) => {
    if (isSearching) return;
    const target = idx + delta;
    if (target < 0 || target >= bullets.length) return;
    const ids = bullets.map((b) => b.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    reorder.mutate(ids);
  };

  const submit = () => {
    if (!role || !text) return;
    add.mutate({ role, text, tags: [] });
    setText("");
  };

  return (
    <div>
      <div className="bullets">
        {bullets.length ? (
          bullets.map((b, i) => (
            <article
              key={b.id}
              className="bullet"
              role="button"
              tabIndex={0}
              onClick={() => setEditing(b)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setEditing(b);
                }
              }}
              title="Edit bullet"
            >
              <span className="bullet__reorder" onClick={(e) => e.stopPropagation()}>
                <button
                  className="bullet__reorder-btn"
                  onClick={(e) => { e.stopPropagation(); moveBullet(i, -1); }}
                  disabled={isSearching || i === 0}
                  aria-label="move bullet up"
                >
                  ▲
                </button>
                <button
                  className="bullet__reorder-btn"
                  onClick={(e) => { e.stopPropagation(); moveBullet(i, 1); }}
                  disabled={isSearching || i === bullets.length - 1}
                  aria-label="move bullet down"
                >
                  ▼
                </button>
              </span>
              <button
                className="bullet__delete"
                onClick={(e) => {
                  e.stopPropagation();
                  del.mutate(b.id);
                }}
                aria-label="delete bullet"
              >
                ×
              </button>
              <header className="bullet__role">{b.role}</header>
              <p className="bullet__text">{b.text}</p>
              {b.tags?.length ? (
                <div className="bullet__tags">
                  {b.tags.map((t) => (
                    <span key={t} className="bullet__tag">
                      {t}
                    </span>
                  ))}
                </div>
              ) : null}
            </article>
          ))
        ) : (
          <p className="empty-state">
            {isSearching ? "No experience bullets match this search." : "No bullets filed yet."}
          </p>
        )}
      </div>

      {editing && (
        <BulletModal
          bullet={editing}
          onClose={() => setEditing(null)}
          onSave={(patch) => {
            update.mutate({ id: editing.id, ...patch });
            setEditing(null);
          }}
          onDelete={() => {
            del.mutate(editing.id);
            setEditing(null);
          }}
        />
      )}

      <div className="addrow addrow--bullet">
        <input
          className="field"
          placeholder="Role"
          value={role}
          onChange={(e) => setRole(e.target.value)}
        />
        <input
          className="field"
          placeholder="Accomplishment — verb, object, measurable result"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        <button
          className="btn btn--ink"
          disabled={!role || !text || add.isPending}
          onClick={submit}
        >
          + Entry
        </button>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------- */

function PreferencesForm({ prefs }: { prefs: Preferences | null }) {
  const [remote, setRemote] = useState<Preferences["remote"]>(prefs?.remote ?? "any");
  const [compFloor, setCompFloor] = useState(prefs?.compFloor?.toString() ?? "");
  const [industries, setIndustries] = useState((prefs?.industries ?? []).join(", "));
  const [dealbreakers, setDealbreakers] = useState((prefs?.dealbreakers ?? []).join(", "));
  const save = useSavePreferences();

  return (
    <div className="prefs">
      <div className="pref">
        <span className="pref__label">Remote posture</span>
        <div className="chips">
          {REMOTE_OPTS.map((r) => (
            <button
              key={r}
              type="button"
              className="chip"
              aria-pressed={remote === r}
              onClick={() => setRemote(r)}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <div className="pref">
        <span className="pref__label">Compensation floor (USD)</span>
        <input
          className="field"
          type="number"
          value={compFloor}
          placeholder="e.g. 120000"
          onChange={(e) => setCompFloor(e.target.value)}
        />
      </div>

      <div className="pref">
        <span className="pref__label">Industries of interest</span>
        <input
          className="field"
          value={industries}
          placeholder="comma separated"
          onChange={(e) => setIndustries(e.target.value)}
        />
      </div>

      <div className="pref">
        <span className="pref__label">Dealbreakers</span>
        <input
          className="field"
          value={dealbreakers}
          placeholder="comma separated"
          onChange={(e) => setDealbreakers(e.target.value)}
        />
      </div>

      <div className="pref__actions">
        <button
          className="btn btn--primary"
          disabled={save.isPending}
          onClick={() =>
            save.mutate({
              remote,
              compFloor: compFloor ? Number(compFloor) : undefined,
              industries: splitCsv(industries),
              dealbreakers: splitCsv(dealbreakers),
            })
          }
        >
          {save.isPending ? "Filing…" : "File preferences"}
        </button>
      </div>
    </div>
  );
}

function splitCsv(s: string): string[] {
  return s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}
