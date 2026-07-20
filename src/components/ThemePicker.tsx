import { useEffect, useState } from "react";

export type ThemeName = "dossier" | "nightwire" | "meridian";

const STORAGE_KEY = "career-assist-theme";
const THEMES: { id: ThemeName; label: string }[] = [
  { id: "dossier", label: "Dossier" },
  { id: "nightwire", label: "Nightwire" },
  { id: "meridian", label: "Meridian" },
];

function readStoredTheme(): ThemeName {
  const stored = localStorage.getItem(STORAGE_KEY);
  return THEMES.some((t) => t.id === stored) ? (stored as ThemeName) : "dossier";
}

export default function ThemePicker() {
  const [theme, setTheme] = useState<ThemeName>(readStoredTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(STORAGE_KEY, theme);
  }, [theme]);

  return (
    <div className="theme-picker" role="radiogroup" aria-label="Theme">
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          className="theme-picker__item"
          role="radio"
          aria-checked={theme === t.id}
          onClick={() => setTheme(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
