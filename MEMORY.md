# Career Assist — Session Memory / Handoff

Point-in-time handoff for a fresh session rooted in this repo. Last updated 2026-07-06.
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
- Backend: Express + Prisma, Postgres (Neon in prod) with **pgvector**. `server/`.
- LLM: `@anthropic-ai/sdk` — Sonnet (`claude-sonnet-5`) for match scoring,
  Opus (`claude-opus-4-8`) for artifact generation + profile parse.
- Deploy target: Railway. Releases: semantic-release + Conventional Commits.

## Repo layout

```
src/            React frontend (ProfilePage live; Matches/Actions TODO)
  api/          axios client + React Query hooks (profile.ts)
  pages/        ProfilePage.tsx
server/
  src/routes    profile (live), listings, matches, actions (stubs)
  src/services  ingest/ (ashby adapter), embeddings, matcher, actions,
                profile-parse (Opus)  — matcher/actions/embeddings are TODO stubs
  src/jobs      pull-listings, score-matches (cron entrypoints, stubs)
  prisma        schema.prisma + migrations/ (init applied)
shared/types.ts shared frontend<->server types
docs/technical-design.md   full design (source of truth for decisions)
```

## State (as of last commit)

- Git: clean tree, 6 commits on default branch. **No GitHub remote yet** (local only).
- Build order:
  1. Scaffold + db + migrations ✅
  2. Profile CRUD + Opus parse + editor UI ✅ (verified end-to-end vs local pgvector)
  3. **NEXT: ingest one Ashby board** → listings land + embeddings
  4. Match scorer → ranked fit/stretch/odds
  5. Action generation → resume/cover from bullet atoms

## Local dev

Throwaway pgvector container (mirrors window-shopping's `ws-throwaway`):

```
docker run -d --name ca-throwaway -e POSTGRES_PASSWORD=ca -e POSTGRES_DB=career_assist \
  -p 5434:5432 pgvector/pgvector:pg16
```

`server/.env` (gitignored) points `DATABASE_URL` at it. Boot:

```
npm install && npm --prefix server install
npm --prefix server run prisma:migrate   # or prisma migrate dev on schema change
npm --prefix server run dev               # API on :3000
npm run dev                               # frontend on :5173 (proxies /api -> :3000)
```

Container `ca-throwaway` may still be running from the last session.

## Decisions locked (see docs/technical-design.md)

- **Profile bootstrap** — Opus parses resume PDF text + LinkedIn export into
  skills + atomic experience bullets, then hand-edit. `POST /api/profile/parse`
  (code done; needs `ANTHROPIC_API_KEY` set to run).
- **Match engine** — reuse **graphify** to build a skill-adjacency graph over the
  profile + saved JDs. fit = JD skills you have; stretch = JD skills ~1 hop out;
  3+ hops = wrong-fit not stretch. pgvector + Sonnet do prefilter + prose rationale.
- **Graph refresh** — nightly after ingest to start; revisit incremental later.
- **Three-axis score** — keep fit/stretch/odds separate (badges/radar), never averaged.
- **Ingest source** — public ATS JSON (Ashby first: `posting-api/job-board/{slug}`,
  no auth). Lever + Greenhouse share the shape, slot behind same BoardAdapter.
- **Actions** — on-demand Opus only (bounded spend). resume/cover/quest/next_step in v1.

## Open questions (unresolved)

- **Embedding provider** — Anthropic has NO embeddings endpoint. Pick Voyage vs
  OpenAI vs local. Affects `EMBED_DIM` (schema placeholder = 1536). Blocks step 3.
- **Listing sources** — which target-company boards to seed first (curated ~20-30
  vs aggregator like Adzuna/USAJobs as tier 2).
- **Staleness** — reuse window-shopping's staleness-dot pattern for filled postings.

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
