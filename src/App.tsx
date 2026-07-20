import { useState } from "react";
import OpportunitiesPage from "./pages/OpportunitiesPage";
import ProfilePage from "./pages/ProfilePage";
import ResumePage from "./pages/ResumePage";
import ThemePicker from "./components/ThemePicker";

type View = "profile" | "resume" | "opportunities";

export default function App() {
  const [view, setView] = useState<View>("profile");

  return (
    <>
      <nav className="workspace-nav" aria-label="Workspace">
        <ThemePicker />
        <button
          type="button"
          className="workspace-nav__item"
          aria-pressed={view === "profile"}
          onClick={() => setView("profile")}
        >
          Profile
        </button>
        <button
          type="button"
          className="workspace-nav__item"
          aria-pressed={view === "resume"}
          onClick={() => setView("resume")}
        >
          Resume
        </button>
        <button
          type="button"
          className="workspace-nav__item"
          aria-pressed={view === "opportunities"}
          onClick={() => setView("opportunities")}
        >
          Opportunities
        </button>
      </nav>
      {view === "profile" ? <ProfilePage /> : view === "resume" ? <ResumePage /> : <OpportunitiesPage />}
    </>
  );
}
