import { useState } from "react";
import {
  useAddBullet,
  useAddSkill,
  useDeleteBullet,
  useDeleteSkill,
  useProfile,
  useSaveIdentity,
  useSavePreferences,
} from "../api/profile";
import type { SkillLevel } from "../../shared/types";

export default function ProfilePage() {
  const { data: profile, isLoading } = useProfile();
  if (isLoading || !profile) return <p>Loading…</p>;

  return (
    <main style={{ maxWidth: 720, margin: "2rem auto", fontFamily: "system-ui" }}>
      <h1>Career Assist — Profile</h1>
      <Identity
        name={profile.name}
        headline={profile.headline}
        summary={profile.summary}
      />
      <Skills skills={profile.skills} />
      <Bullets bullets={profile.bullets} />
      <PreferencesForm prefs={profile.preferences} />
    </main>
  );
}

function Identity(props: { name: string; headline?: string; summary?: string }) {
  const [name, setName] = useState(props.name);
  const [headline, setHeadline] = useState(props.headline ?? "");
  const [summary, setSummary] = useState(props.summary ?? "");
  const save = useSaveIdentity();
  return (
    <section>
      <h2>Identity</h2>
      <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
      <input placeholder="Headline" value={headline} onChange={(e) => setHeadline(e.target.value)} />
      <textarea placeholder="Summary" value={summary} onChange={(e) => setSummary(e.target.value)} />
      <button onClick={() => save.mutate({ name, headline, summary })} disabled={save.isPending}>
        Save
      </button>
    </section>
  );
}

function Skills({ skills }: { skills: { id: string; name: string; level: SkillLevel }[] }) {
  const [name, setName] = useState("");
  const [level, setLevel] = useState<SkillLevel>("working");
  const add = useAddSkill();
  const del = useDeleteSkill();
  return (
    <section>
      <h2>Skills</h2>
      <ul>
        {skills.map((s) => (
          <li key={s.id}>
            {s.name} <em>({s.level})</em>{" "}
            <button onClick={() => del.mutate(s.id)}>×</button>
          </li>
        ))}
      </ul>
      <input placeholder="Skill" value={name} onChange={(e) => setName(e.target.value)} />
      <select value={level} onChange={(e) => setLevel(e.target.value as SkillLevel)}>
        <option value="learning">learning</option>
        <option value="working">working</option>
        <option value="expert">expert</option>
      </select>
      <button
        disabled={!name || add.isPending}
        onClick={() => {
          add.mutate({ name, level });
          setName("");
        }}
      >
        Add skill
      </button>
    </section>
  );
}

function Bullets({ bullets }: { bullets: { id: string; role: string; text: string }[] }) {
  const [role, setRole] = useState("");
  const [text, setText] = useState("");
  const add = useAddBullet();
  const del = useDeleteBullet();
  return (
    <section>
      <h2>Experience bullets</h2>
      <ul>
        {bullets.map((b) => (
          <li key={b.id}>
            <strong>{b.role}:</strong> {b.text}{" "}
            <button onClick={() => del.mutate(b.id)}>×</button>
          </li>
        ))}
      </ul>
      <input placeholder="Role" value={role} onChange={(e) => setRole(e.target.value)} />
      <input placeholder="Accomplishment" value={text} onChange={(e) => setText(e.target.value)} />
      <button
        disabled={!role || !text || add.isPending}
        onClick={() => {
          add.mutate({ role, text, tags: [] });
          setText("");
        }}
      >
        Add bullet
      </button>
    </section>
  );
}

function PreferencesForm({ prefs }: { prefs: { remote?: string; compFloor?: number } | null }) {
  const [remote, setRemote] = useState(prefs?.remote ?? "any");
  const [compFloor, setCompFloor] = useState(prefs?.compFloor?.toString() ?? "");
  const save = useSavePreferences();
  return (
    <section>
      <h2>Preferences</h2>
      <select value={remote} onChange={(e) => setRemote(e.target.value)}>
        <option value="any">any</option>
        <option value="remote">remote</option>
        <option value="hybrid">hybrid</option>
        <option value="onsite">onsite</option>
      </select>
      <input
        placeholder="Comp floor"
        type="number"
        value={compFloor}
        onChange={(e) => setCompFloor(e.target.value)}
      />
      <button
        disabled={save.isPending}
        onClick={() =>
          save.mutate({
            remote: remote as "remote" | "hybrid" | "onsite" | "any",
            compFloor: compFloor ? Number(compFloor) : undefined,
          })
        }
      >
        Save preferences
      </button>
    </section>
  );
}
