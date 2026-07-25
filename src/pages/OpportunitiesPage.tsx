import { useMemo, useState } from "react";
import {
  useActions,
  useGenerateAction,
  useListings,
  useMatches,
  type ActionWithListing,
  type MatchWithListing,
} from "../api/career";
import {
  resumeDownloadUrl,
  useGenerateTailoredResume,
  useResumes,
} from "../api/resumes";
import type { Action, ActionType, Listing, ResumeDocument } from "../../shared/types";

type DeskTab = "matches" | "listings" | "actions";

const ACTION_TYPES: ActionType[] = ["resume", "cover", "quest", "next_step"];
const ACTION_LABELS: Record<ActionType, string> = {
  resume: "Resume",
  cover: "Cover",
  quest: "Quest",
  next_step: "Next step",
};

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "2-digit",
});

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export default function OpportunitiesPage() {
  const [tab, setTab] = useState<DeskTab>("matches");
  const [query, setQuery] = useState("");
  const listings = useListings();
  const matches = useMatches();
  const actions = useActions();
  const resumes = useResumes();

  const search = query.trim().toLowerCase();
  const filteredMatches = useMemo(
    () => (matches.data ?? []).filter((match) => matchesDeskSearch(match, search)),
    [matches.data, search],
  );
  const filteredListings = useMemo(
    () => (listings.data ?? []).filter((listing) => listingDeskSearch(listing, search)),
    [listings.data, search],
  );
  const filteredActions = useMemo(
    () => (actions.data ?? []).filter((action) => actionDeskSearch(action, search)),
    [actions.data, search],
  );

  const isLoading = listings.isLoading || matches.isLoading || actions.isLoading || resumes.isLoading;
  const availableTabs: Record<DeskTab, number> = {
    matches: filteredMatches.length,
    listings: filteredListings.length,
    actions: filteredActions.length,
  };

  if (isLoading) {
    return (
      <main className="dossier">
        <div className="loader">Loading opportunities</div>
      </main>
    );
  }

  return (
    <main className="dossier">
      <header className="masthead reveal d1">
        <div className="masthead__meta">
          <span>Vol. I · No. 02</span>
          <span>Opportunity Intelligence</span>
        </div>
        <h1 className="masthead__title">
          The <em>Desk</em>
        </h1>
        <div className="masthead__meta masthead__meta--right">
          <span>Matches · {(matches.data?.length ?? 0).toString().padStart(2, "0")}</span>
          <span>Actions · {(actions.data?.length ?? 0).toString().padStart(2, "0")}</span>
        </div>
        <div className="masthead__strap" style={{ gridColumn: "1 / -1" }}>
          <span>
            Listings watched · <b>{(listings.data?.length ?? 0).toString().padStart(2, "0")}</b>
          </span>
          <span>
            Ranked files · <b>{(matches.data?.length ?? 0).toString().padStart(2, "0")}</b>
          </span>
          <span>
            Drafted actions · <b>{(actions.data?.length ?? 0).toString().padStart(2, "0")}</b>
          </span>
          <span>
            Sources · <b>{new Set((listings.data ?? []).map((l) => l.source)).size.toString().padStart(2, "0")}</b>
          </span>
        </div>
      </header>

      <div className="grid">
        <section className="desk-controls col--full reveal d2" aria-label="Opportunity controls">
          <div className="desk-tabs" role="tablist" aria-label="Opportunity views">
            {(["matches", "listings", "actions"] as DeskTab[]).map((view) => (
              <button
                key={view}
                type="button"
                className="desk-tab"
                role="tab"
                aria-selected={tab === view}
                onClick={() => setTab(view)}
              >
                <span>{tabLabel(view)}</span>
                <b>{availableTabs[view].toString().padStart(2, "0")}</b>
              </button>
            ))}
          </div>
          <div className="desk-search">
            <label className="desk-search__label" htmlFor="desk-search">
              Search desk
            </label>
            <input
              id="desk-search"
              className="desk-search__input"
              value={query}
              placeholder="Company, role, location, gap..."
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </section>

        {tab === "matches" ? (
          <section className="sec col--full reveal d3">
            <SectionHead
              num="§04"
              title={<>Ranked <em>Matches</em></>}
              caption="Fit, stretch, odds"
              count={filteredMatches.length}
            />
            <MatchList
              matches={filteredMatches}
              actions={actions.data ?? []}
              resumes={resumes.data ?? []}
              listings={filteredListings}
              isSearching={Boolean(search)}
            />
          </section>
        ) : null}

        {tab === "listings" ? (
          <section className="sec col--full reveal d3">
            <SectionHead
              num="§05"
              title="Listings"
              caption="Freshly pulled roles"
              count={filteredListings.length}
            />
            <ListingList
              listings={filteredListings}
              actions={actions.data ?? []}
              resumes={resumes.data ?? []}
              isSearching={Boolean(search)}
            />
          </section>
        ) : null}

        {tab === "actions" ? (
          <section className="sec col--full reveal d3">
            <SectionHead
              num="§06"
              title={<>Action <em>Files</em></>}
              caption="Generated drafts"
              count={filteredActions.length}
            />
            <ActionList actions={filteredActions} isSearching={Boolean(search)} />
          </section>
        ) : null}
      </div>
    </main>
  );
}

function SectionHead({
  num,
  title,
  caption,
  count,
}: {
  num: string;
  title: React.ReactNode;
  caption?: string;
  count?: number;
}) {
  return (
    <header className="sec__head">
      <span className="sec__num">{num}</span>
      <h2 className="sec__title">{title}</h2>
      <span className="sec__count">
        {count !== undefined ? count.toString().padStart(2, "0") : caption}
      </span>
    </header>
  );
}

function MatchList({
  matches,
  actions,
  resumes,
  listings,
  isSearching,
}: {
  matches: MatchWithListing[];
  actions: ActionWithListing[];
  resumes: ResumeDocument[];
  listings: Listing[];
  isSearching: boolean;
}) {
  if (matches.length) {
    return (
      <div className="match-list">
        {matches.map((match, index) => (
          <MatchCard
            key={match.id}
            match={match}
            actions={actionsForListing(actions, match.listingId)}
            resumes={resumesForListing(resumes, match.listingId)}
            rank={index + 1}
          />
        ))}
      </div>
    );
  }

  if (!isSearching && listings.length) {
    return (
      <div className="match-list">
        {listings.slice(0, 12).map((listing, index) => (
          <ListingCard
            key={listing.id}
            listing={listing}
            actions={actionsForListing(actions, listing.id)}
            resumes={resumesForListing(resumes, listing.id)}
            rank={index + 1}
            tone="unscored"
          />
        ))}
      </div>
    );
  }

  return (
    <p className="empty-state">
      {isSearching ? "No ranked matches meet this search." : "No scored matches filed yet."}
    </p>
  );
}

// A listing is flagged stale once its source has run this many consecutive pulls
// without re-seeing it — a strong signal the posting was filled or pulled down.
const STALE_THRESHOLD = 2;

function StaleDot({ missedPulls }: { missedPulls: number }) {
  if (missedPulls < STALE_THRESHOLD) return null;
  return (
    <span
      className="stale-dot"
      title={`Not re-seen in ${missedPulls} pulls — likely filled or removed`}
      aria-label={`stale: missed ${missedPulls} pulls`}
    >
      ● stale
    </span>
  );
}

function MatchCard({
  match,
  actions,
  resumes,
  rank,
}: {
  match: MatchWithListing;
  actions: ActionWithListing[];
  resumes: ResumeDocument[];
  rank: number;
}) {
  return (
    <article className="match-card">
      <header className="match-card__head">
        <span className="match-card__rank">{rank.toString().padStart(2, "0")}</span>
        <div>
          <h3 className="match-card__title">{match.listing.title}</h3>
          <p className="match-card__meta">
            {match.listing.company}
            {match.listing.location ? ` · ${match.listing.location}` : ""}
            <StaleDot missedPulls={match.listing.missedPulls} />
          </p>
        </div>
        <a className="match-card__link" href={match.listing.url} target="_blank" rel="noreferrer">
          Open
        </a>
      </header>

      <div className="score-grid" aria-label="Match scores">
        <ScoreMeter label="Fit" value={match.fit} />
        <ScoreMeter label="Stretch" value={match.stretch} />
        <ScoreMeter label="Odds" value={match.odds} />
      </div>

      <p className="match-card__rationale">{match.rationale}</p>
      <GapList gaps={match.gaps} />

      <ActionShelf listingId={match.listingId} actions={actions} resumes={resumes} />
    </article>
  );
}

function ListingList({
  listings,
  actions,
  resumes,
  isSearching,
}: {
  listings: Listing[];
  actions: ActionWithListing[];
  resumes: ResumeDocument[];
  isSearching: boolean;
}) {
  if (!listings.length) {
    return (
      <p className="empty-state">
        {isSearching ? "No listings meet this search." : "No listings filed yet."}
      </p>
    );
  }

  return (
    <div className="match-list match-list--compact">
      {listings.map((listing, index) => (
        <ListingCard
          key={listing.id}
          listing={listing}
          actions={actionsForListing(actions, listing.id)}
          resumes={resumesForListing(resumes, listing.id)}
          rank={index + 1}
        />
      ))}
    </div>
  );
}

function ListingCard({
  listing,
  actions,
  resumes,
  rank,
  tone = "listed",
}: {
  listing: Listing;
  actions: ActionWithListing[];
  resumes: ResumeDocument[];
  rank: number;
  tone?: "listed" | "unscored";
}) {
  return (
    <article className="match-card match-card--listing">
      <header className="match-card__head">
        <span className="match-card__rank">{rank.toString().padStart(2, "0")}</span>
        <div>
          <h3 className="match-card__title">{listing.title}</h3>
          <p className="match-card__meta">
            {listing.company}
            {listing.location ? ` · ${listing.location}` : ""} · {DATE_FORMAT.format(new Date(listing.pulledAt))}
            <StaleDot missedPulls={listing.missedPulls} />
          </p>
        </div>
        <div className="match-card__tools">
          <span className="listing-stamp">{tone === "unscored" ? "Unscored" : listing.source}</span>
          <a className="match-card__link" href={listing.url} target="_blank" rel="noreferrer">
            Open
          </a>
        </div>
      </header>
      <ActionShelf listingId={listing.id} actions={actions} resumes={resumes} />
    </article>
  );
}

function ScoreMeter({ label, value }: { label: string; value: number }) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div className="score-meter">
      <div className="score-meter__top">
        <span>{label}</span>
        <b>{clamped}</b>
      </div>
      <div className="score-meter__rail" aria-hidden="true">
        <span style={{ transform: `scaleX(${clamped / 100})` }} />
      </div>
    </div>
  );
}

function GapList({ gaps }: { gaps: string[] }) {
  if (!gaps.length) {
    return <p className="gap-list gap-list--empty">No major gaps called out.</p>;
  }

  return (
    <div className="gap-list" aria-label="Skill gaps">
      {gaps.map((gap) => (
        <span key={gap}>{gap}</span>
      ))}
    </div>
  );
}

function ActionShelf({
  listingId,
  actions,
  resumes,
}: {
  listingId: string;
  actions: ActionWithListing[];
  resumes: ResumeDocument[];
}) {
  const [activeType, setActiveType] = useState<ActionType | null>(null);
  const generate = useGenerateAction();
  const generateResume = useGenerateTailoredResume();
  const tailoredResume = resumes.find((resume) => resume.kind === "tailored");
  const nonResumeActions = actions.filter((action) => action.type !== "resume");
  const isGenerating = Boolean(activeType) && (generate.isPending || generateResume.isPending);

  return (
    <div className="action-shelf">
      <div className="action-shelf__buttons">
        {ACTION_TYPES.map((type) => {
          if (type === "resume" && tailoredResume && activeType !== "resume") {
            return (
              <a key={type} className="btn btn--ghost" href={resumeDownloadUrl(tailoredResume.id)}>
                Resume
              </a>
            );
          }

          return (
            <button
              key={type}
              type="button"
              className="btn btn--ghost"
              disabled={isGenerating}
              onClick={() => {
                setActiveType(type);
                if (type === "resume") {
                  generateResume.mutate(listingId, { onSettled: () => setActiveType(null) });
                } else {
                  generate.mutate(
                    { listingId, type },
                    { onSettled: () => setActiveType(null) },
                  );
                }
              }}
            >
              {activeType === type && isGenerating ? "Drafting" : ACTION_LABELS[type]}
            </button>
          );
        })}
      </div>
      {generate.isError || generateResume.isError ? (
        <p className="action-shelf__error">Action generation failed.</p>
      ) : null}
      {tailoredResume || nonResumeActions.length ? (
        <div className="action-chips" aria-label="Existing actions">
          {tailoredResume ? (
            <a
              className="action-chip"
              href={resumeDownloadUrl(tailoredResume.id)}
              title="Download Resume PDF"
            >
              Resume PDF
            </a>
          ) : null}
          {nonResumeActions.map((action) => (
            <a
              key={action.id}
              className="action-chip"
              href={actionDownloadUrl(action.id)}
              title={`Download ${ACTION_LABELS[action.type]} draft`}
            >
              {ACTION_LABELS[action.type]}
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ActionList({
  actions,
  isSearching,
}: {
  actions: ActionWithListing[];
  isSearching: boolean;
}) {
  if (!actions.length) {
    return (
      <p className="empty-state">
        {isSearching ? "No action files meet this search." : "No generated actions filed yet."}
      </p>
    );
  }

  return (
    <div className="action-list">
      {actions.map((action) => (
        <article className="action-file" key={action.id}>
          <header className="action-file__head">
            <div>
              <span className="action-file__type">{ACTION_LABELS[action.type]}</span>
              <h3>{action.listing.title}</h3>
              <p>
                {action.listing.company} · {DATE_FORMAT.format(new Date(action.createdAt))}
              </p>
            </div>
            <div className="match-card__tools">
              <a
                className="match-card__link action-download"
                href={actionDownloadUrl(action.id)}
              >
                Download
              </a>
              <a href={action.listing.url} target="_blank" rel="noreferrer" className="match-card__link">
                Open
              </a>
            </div>
          </header>
          <ActionPayload action={action} />
        </article>
      ))}
    </div>
  );
}

function ActionPayload({ action }: { action: Action }) {
  const payload = isRecord(action.payload) ? action.payload : {};

  if (action.type === "resume") {
    const summary = typeof payload.summary === "string" ? payload.summary : "";
    const bullets = stringArray(payload.bullets);
    return (
      <div className="action-payload">
        {summary ? <p className="action-payload__summary">{summary}</p> : null}
        {bullets.length ? (
          <ul>
            {bullets.map((bullet) => (
              <li key={bullet}>{bullet}</li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  }

  if (action.type === "cover") {
    const body = typeof payload.body === "string" ? payload.body : "";
    return <div className="action-payload">{body ? paragraphize(body) : fallbackPayload(action.payload)}</div>;
  }

  if (action.type === "quest") {
    const gap = typeof payload.gap === "string" ? payload.gap : "Skill gap";
    const plan = stringArray(payload.plan);
    return (
      <div className="action-payload">
        <p className="action-payload__summary">{gap}</p>
        {plan.length ? (
          <ol>
            {plan.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        ) : null}
      </div>
    );
  }

  const step = typeof payload.step === "string" ? payload.step : "";
  const why = typeof payload.why === "string" ? payload.why : "";
  return (
    <div className="action-payload">
      {step ? <p className="action-payload__summary">{step}</p> : null}
      {why ? <p>{why}</p> : null}
      {!step && !why ? fallbackPayload(action.payload) : null}
    </div>
  );
}

function actionDownloadUrl(actionId: string) {
  return `${API_BASE_URL}/api/actions/${encodeURIComponent(actionId)}/download`;
}

function paragraphize(body: string) {
  return body
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => <p key={paragraph}>{paragraph}</p>);
}

function fallbackPayload(payload: unknown) {
  return <pre>{JSON.stringify(payload, null, 2)}</pre>;
}

function matchesDeskSearch(match: MatchWithListing, search: string) {
  if (!search) return true;
  return includesSearch(
    [
      match.listing.title,
      match.listing.company,
      match.listing.location,
      match.rationale,
      match.gaps.join(" "),
    ],
    search,
  );
}

function listingDeskSearch(listing: Listing, search: string) {
  if (!search) return true;
  return includesSearch([listing.title, listing.company, listing.location, listing.source], search);
}

function actionDeskSearch(action: ActionWithListing, search: string) {
  if (!search) return true;
  return includesSearch(
    [
      ACTION_LABELS[action.type],
      action.listing.title,
      action.listing.company,
      action.listing.location,
      JSON.stringify(action.payload),
    ],
    search,
  );
}

function includesSearch(values: Array<string | undefined>, search: string) {
  return values.some((value) => value?.toLowerCase().includes(search));
}

function actionsForListing(actions: ActionWithListing[], listingId: string) {
  return actions.filter((action) => action.listingId === listingId);
}

function resumesForListing(resumes: ResumeDocument[], listingId: string) {
  return resumes.filter((resume) => resume.listingId === listingId);
}

function stringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function tabLabel(tab: DeskTab) {
  if (tab === "matches") return "Matches";
  if (tab === "listings") return "Listings";
  return "Actions";
}
