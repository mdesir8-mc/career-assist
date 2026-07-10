# Career Assist — Session Memory / Handoff

Point-in-time handoff for a fresh session rooted in this repo. Last updated 2026-07-10.
Verify code claims against the actual tree before relying on them.

## What this is

Personal career agent for a long-term job search. Feed it your profile once
(skills, experience, preferences); it pulls job listings on a schedule, ranks each
by **fit / stretch / odds**, and generates **suggested actions** (tailored resume +
cover drafts, skill-gap quests, concrete next steps). Not a job board — a
wishlist-style agent, same posture as the `window-shopping` project but for jobs.

v1 is **single-user** (just me). Auth, multi-user, mobile, digest, tracker = later.

Separate repo from window-shopping. Nothing imported across; conventions copied.

## Stack (forked from window-shopping)

- Frontend: React + Vite + TypeScript, React Query, Zustand. Root `src/`.
- Backend: Express + Prisma, Postgres (Railway in prod) with **pgvector**. `server/`.
- LLM: `@anthropic-ai/sdk` — Sonnet (`claude-sonnet-5`) for match scoring,
  Opus (`claude-opus-4-8`) for artifact generation + profile parse.
- Embeddings: Voyage (`voyage-3.5`, 1024-d) for listing/profile prefilter.
- Deploy target: Railway. Releases: semantic-release + Conventional Commits.

## Repo layout

```
src/            React frontend (ProfilePage live; Matches/Listings/Actions UI TODO)
  api/          axios client + React Query hooks (profile.ts only so far)
  pages/        ProfilePage.tsx dossier/intake/editor UI
server/
  src/routes    profile, listings, matches, actions, jobs (all live)
  src/services  ingest/ (Ashby adapter), embeddings (Voyage), matcher (Sonnet),
                actions + profile-parse (Opus), profile-summary
  src/jobs      pull-listings, score-matches (cron entrypoints; live)
  prisma        schema.prisma + migrations/ (pgvector + embeddings applied)
.github/        daily-jobs workflow calls guarded cron endpoints
shared/types.ts shared frontend<->server types
docs/technical-design.md   full design (source of truth for decisions)
```

## State (2026-07-10)

- Git: `main` tracks `origin/main` at `bdd30cc` (`docs: note prod DB is Railway
  Postgres, not Neon`). Remote: `https://github.com/mdesir8-mc/career-assist.git`.
- Working tree has existing local edits: `.claude/launch.json`,
  `src/api/profile.ts`, `src/pages/ProfilePage.tsx`, `src/styles/dossier.css`;
  `AGENTS.md` is untracked. Treat these as user/work-in-progress changes and
  do not overwrite casually.
- Build order:
  1. Scaffold + db + migrations ✅
  2. Profile CRUD + Opus parse + editor UI ✅ (verified end-to-end vs local pgvector)
  3. Ingest one Ashby board → listings land + embeddings ✅
  4. Match scorer → ranked fit/stretch/odds ✅
  5. Action generation → resume/cover/quest/next_step from bullet atoms ✅
- Current frontend surface: profile dossier only. Listings, matches, and actions
  are available through API/job routes but do not yet have React views.
- Next high-leverage task: build the Matches/Listings/Actions frontend loop
  (ranked feed, action generation buttons, rendered action payloads).
- Type checks passed on 2026-07-10:
  `npm run typecheck` and `npx tsc -p server/tsconfig.json --noEmit`.

## Local dev

Throwaway pgvector container (mirrors window-shopping's `ws-throwaway`):

```
docker run -d --name ca-throwaway -e POSTGRES_PASSWORD=ca -e POSTGRES_DB=career_assist \
  -p 5434:5432 pgvector/pgvector:pg16
```

`server/.env` (gitignored) points `DATABASE_URL` at it. Key env vars:
`DATABASE_URL`, `ANTHROPIC_API_KEY`, `VOYAGE_API_KEY`, `ASHBY_BOARDS`,
`CRON_SECRET`, `APP_BASE_URL`.

Boot:

```
npm install && npm --prefix server install
npm --prefix server run prisma:migrate   # or prisma migrate dev on schema change
npm --prefix server run dev               # API on :3000
npm run dev                               # frontend on :5173 (proxies /api -> :3000)
```

Container `ca-throwaway` may still be running from prior sessions.

## Decisions locked (see docs/technical-design.md)

- **Profile bootstrap** — Opus parses resume PDF text + LinkedIn export into
  skills + atomic experience bullets, then hand-edit. `POST /api/profile/parse`
  (code done; needs `ANTHROPIC_API_KEY` set to run).
- **Embeddings** — Voyage (`voyage-3.5`, 1024-d). Prisma does not model vector
  fields; migrations add raw `vector(1024)` columns on `Listing` and `Skill`,
  then services read/write them with raw SQL.
- **Match engine** — pgvector prefilters unscored listings by profile-summary
  similarity, then Sonnet scores fit/stretch/odds holistically with prose
  rationale and gaps. The earlier graphify skill-adjacency idea was tried and
  reverted; whole-JD skill cosine made fit worse on wrong-fit roles.
- **Three-axis score** — keep fit/stretch/odds separate (badges/radar), never averaged.
- **Ingest source** — public ATS JSON (Ashby first: `posting-api/job-board/{slug}`,
  no auth). Lever + Greenhouse share the shape, slot behind same BoardAdapter.
- **Actions** — on-demand Opus only (bounded spend). resume/cover/quest/next_step in v1.
- **Cron** — GitHub Actions workflow POSTs `/api/jobs/pull`, then
  `/api/jobs/score`, guarded by `x-cron-secret`.

## Open questions (unresolved)

- **Listing sources** — which target-company boards to seed first (curated ~20-30
  vs aggregator like Adzuna/USAJobs as tier 2).
- **Staleness** — reuse window-shopping's staleness-dot pattern for filled postings.
- **Frontend information architecture** — whether the next UI should be one ranked
  feed with inline actions, or separate Listings / Matches / Actions tabs.

## Conventions

- Conventional Commits enforced (semantic-release): `fix: feat: feat!: docs:
  refactor: test: chore:`. Specific subjects, never vague.
- Commit messages end with `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
- Don't push/merge unprompted.

## Notion mirror

Own hub, separate from window-shopping's. Rule: important new `.md` here →
titled child page under the hub; keep edits + Last-updated synced.
- Hub "🎯 Career Assist": page id `395c2a34-81e9-81fc-a03c-e37e45ed4284`
- Technical Design child: page id `395c2a34-81e9-81df-b7f6-fc187bd0069b`
  (mirrors docs/technical-design.md)
- Notion connector sees only shared pages. `plugin:Notion:notion` server needs
  auth; the working connector was used instead.
