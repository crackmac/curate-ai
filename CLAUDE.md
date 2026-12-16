# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

```bash
npm run dev          # Start dev server (localhost:3000)
npm run build        # Production build
npm run lint         # ESLint
npm test             # Run unit tests (Vitest)
npx drizzle-kit generate   # Generate migration from schema changes
npx drizzle-kit migrate    # Apply migrations to a fresh DB only — NEVER against the existing dev curate.db once drizzle/0004 is checked in (it would run the 0004 table-rebuild dance on the populated DB with FK enforcement active mid-dance); existing DBs migrate only via boot-time runMigrations()
npx drizzle-kit push       # Dev shortcut (skips migration files, silently rewrites existing DDL) — never use on the existing dev curate.db
```

Unit tests use Vitest (`*.test.ts` colocated with source). Tests cover pure logic
only (no DB/network). CI (`.github/workflows/`) runs lint, tests, build, `npm audit`,
and CodeQL on pushes and PRs to `main`.

## Architecture

CurateAI is a Next.js 16 app that aggregates content from multiple sources, ranks it using a two-stage AI pipeline, and presents a personalized daily digest.

### Data flow

```
Sources → Ingest API → content_items table → Curation Pipeline → curated_items table → Digest UI
```

**Ingestion** (`POST /api/ingest`, admin-only, optional `?category=` to scope to one category): `runIngest(category)` in `src/lib/ingest.ts` iterates enabled sources, calls the matching adapter, writes raw items to `content_items`. The route is a thin wrapper; the scheduler calls `runIngest` directly. Triggered by in-process `node-cron` schedules — one ingest job and one curate job per row in the `categories` table (`src/lib/scheduler.ts`), not hardcoded.

**Curation** (`POST /api/curate`, admin-only, optional `?category=` to scope to one category): Three-stage pipeline in `pipeline.ts`, run via `runCurationPipeline(userId, category?)` (also called directly by the scheduler). It pulls the 400 most-recent embedded items (filtered to `category`'s sources when scoped), then Stage 1 ranks them by embedding cosine similarity against the user interest vector (the Interest Profile; built by `buildInterestVector` from `signals.ts` weights plus the User's Topic embeddings, which together weigh one newest Save and fade by `DECAY` per Positive Signal — `topicSignalWeight`; the Topic Score chart builds it without Topics) and keeps the top `MAX_CANDIDATES` (100). If the user has no Topics and no interest signal yet, Stage 1 is skipped and the 100 most-recent items are used. Either way, candidates whose embedding is within `LOOKALIKE_THRESHOLD` of any current Less Like This item are demoted below the rest before the cut (`demoteLookalikes`). Stage 2 sends those to an LLM (Anthropic if `ANTHROPIC_API_KEY` is set, else Ollama — see Environment variables) for scoring, explanation, and reason tagging. Stage 3 assembles the digest: scores are boosted for cross-source items, then a diversity cap (`max(3, ceil(digestSize / uniqueSourceTypes))`) limits items per source type, with an overflow pass filling remaining slots. `digestSize` defaults to 20. A category-scoped run only deletes/rewrites that category's slice of `curated_items` for the day (safe: each category's content items are disjoint, so this never collides with another category's same-day rows). `generateMissingEmbeddings()` is also category-scoped when a category is given, so one category's embedding backlog can't starve another's. Triggered per-category by the `categories` table's `curateCron`.

**Serving** (`GET /api/content`, optional `?category=`): Returns today's curated digest, ordered by `position` when scoped to one category or by `score` descending for the "all" view (per-category curate runs can produce overlapping `position` values across categories). Falls back to round-robin recent content if no curation exists yet. `GET/POST/PATCH/DELETE /api/categories` is full CRUD over the `categories` table (see Categories below); `GET/POST /api/preferences/topic-scores` reads/updates per-topic affinity scores.

**Feedback** (`POST /api/interact`): Records a `click` / `save` / `dismiss` / `less_like_this` interaction against a content item. `save` and `less_like_this` are mutually exclusive on/off states (the request carries `active`; a partial unique index allows one per item); `click` and `dismiss` are append-only events. Clicks and saves feed the interest vector via `positiveSignalWeights()` (`signals.ts`): one signal per item, a Save outweighs a Click (`CLICK_WEIGHT`), `less_like_this` cancels a Click, and Saves and Clicks keep separate newest-first windows. Order interactions by `id`, not `created_at` (ids follow insert order, the ordering convention for "most recent"; timestamps are real since #14 but `id` remains primary); saves and `less_like_this` feed the LLM prompt's "recently saved / disliked" hints on the next curation run. `dismiss` has no ranking effect. Acted-on items never return (`exclusion.ts`): a Curation Run skips every interacted item except Clicked/Saved ones already in today's Digest (it's rebuilt several times a day), and `/api/content` hides Dismissed and Less Like This items. Hiding a card offers an inline Undo (`dismiss` / `less_like_this` with `active: false`).

### Categories

Categories are a first-class table (`categories`: `slug`, `name`, `ingestCron`, `curateCron`), not a hardcoded list — unlimited custom categories can be created via Settings. `sources.category` is a free-text column referencing `categories.slug` by convention (no DB-level FK; SQLite can't add one to an existing column without a table rebuild, so the relationship is enforced at the API layer instead).

`src/lib/scheduler.ts`'s `reconcileSchedules()` reads the table and registers an ingest + curate `node-cron` job per row, tracking the created `ScheduledTask` handles (on `globalThis`, so the list is shared across module instances) so it can `.destroy()` and re-register them. Each job imports `runIngest` / `runCurationPipeline` at fire time and calls them directly — there is no scheduler HTTP self-call and no scheduler secret. `POST`/`PATCH`/`DELETE /api/categories` all call `reconcileSchedules()` after committing, so adding a category, editing its cadence, or renaming its slug takes effect immediately — no restart needed. Renaming a slug cascades to `sources.category`. Deleting a category still referenced by sources is blocked with `409` rather than cascading.

`CategoryManager.tsx` (Settings) manages categories; its cadence pickers are presets (`CADENCE_PRESETS` — "Every 4 hours", "Once daily", etc.) mapped to cron strings with stagger offsets baked in, not raw cron input, to avoid every category's jobs bursting on the same shared services (Reddit) or LLM provider at once.

### Source adapters

Each adapter in `src/lib/sources/` implements the `SourceAdapter` interface: an `id` string and a `fetch(config)` method returning `RawContentItem[]`. Adapters: `hackernews`, `reddit` (subreddit via config), `rss`, `youtube`, `bluesky`. Register new adapters in `src/lib/sources/index.ts`.

### Curation pipeline (`src/lib/curation/`)

- **embeddings.ts** — Lazy-loaded HuggingFace `all-MiniLM-L6-v2` model (384-dim vectors). One extractor per process: the loading promise lives in a `globalThis` slot shared by route and scheduler code alike; first call downloads the model, and a failed load is retried on the next call.
- **similarity.ts** — Cosine similarity and the weighted interest vector (`weightedInterestVector`).
- **signals.ts** — `positiveSignalWeights`: turns Interactions into one Positive Signal weight per item.
- **ranker.ts** — LLM ranking. Uses `ANTHROPIC_API_KEY` env var to choose Anthropic, otherwise falls back to Ollama (`OLLAMA_URL`, `OLLAMA_MODEL`).
- **pipeline.ts** — Orchestrates the full curation run for a user.

### Database

SQLite via `better-sqlite3` + Drizzle ORM. DB path is configured via `DATABASE_PATH` env var (defaults to `curate.db` at project root for local dev; `/data/curate.db` on Fly.io). Schema is in `src/lib/db/schema.ts`. WAL mode and foreign keys are enabled. Timestamps are ISO 8601 UTC strings (`new Date().toISOString()` shape); expression defaults in the schema must be `sql\`…\`` fragments — a plain string `.default("(datetime('now'))")` was the #14 bug (drizzle writes the string as a literal value AND drizzle-kit bakes it quoted into fresh DDL).

Key tables: `users`, `user_preferences` (JSON-encoded topics/content types), `categories` (slug/name/ingestCron/curateCron), `sources`, `user_sources` (per-user enable/disable), `content_items` (with blob `embedding` column), `curated_items` (scored/explained/positioned), `interactions` (click/save/dismiss/less_like_this).

The `seed()` function runs at server startup via `instrumentation.ts` to ensure default categories, default sources, and a local dev user exist (idempotent via `onConflictDoNothing`, with by-slug sync loops afterward for fields `onConflictDoNothing` won't update on existing rows).

### Frontend

- Client components using SWR for data fetching (`useDigest`, `useInteraction`, `useCategories` hooks).
- Pages: `/` (public digest grid with `CategoryTabs` filtering), `/saved` (public), `/login` (admin sign-in form; already-authenticated admins are sent to `/admin`), and `/admin` (server-gated operations and settings: Refresh/Curate with an All-categories/category selector and ingest report, `CategoryManager`, source management, `TopicManager`, and `TopicScoreChart`). `/settings` is a 307 redirect to `/admin` (`next.config.ts`).
- Tailwind CSS v4 with dark mode support.
- Icons from `lucide-react`.

### Single-user assumption

All API routes hardcode `USER_ID = 1`. Multi-user support is schema-ready but not wired up.

### Admin access control

The Digest is public; everything that changes it is admin-only. Three modules, kept separate so the pure logic stays testable:

- `src/lib/access.ts` (pure, no `next/*`): the route policy. `routeAccess(method, pathname)` is **default-deny** — only the methods listed in `PUBLIC_ROUTE_METHODS` (`GET /api/content`, `GET /api/saved`, `GET /api/categories`, `POST /api/interact`, `GET/POST /api/auth/*`) are public; every other route+method is `admin`. Also holds the mutation guards: same-origin check (`Sec-Fetch-Site` / `Origin` vs `Host`), request-shape rules (body-bearing mutations must be `application/json`, form-capable media types get `415`, bodyless ones such as Refresh/Curate/DELETE/logout may omit Content-Type), and the login limiter (5 failures / 15 min per `Fly-Client-IP`, one shared bucket otherwise, `x-forwarded-for` never trusted).
- `src/lib/auth-core.ts` (pure): the session token `v1.<expiry>.<HMAC>` signed with a key derived from `ADMIN_PASSWORD`, plus password checks and the boot-time password warning. Unset or whitespace-only `ADMIN_PASSWORD` means every admin check fails closed.
- `src/lib/auth.ts` (the only auth module allowed to import `next/headers`): `withRouteAccess(handler)` wraps **every** exported API handler (`export const POST = withRouteAccess(async (request, context) => …)`), applying the origin/shape guards and the session check; `getAdminSession()` backs the `/admin` layout and page gates and the `/login` page. Session cookie `admin_session`: HttpOnly, SameSite=Lax, Secure in production, 7 days (`ADMIN_SESSION_TTL_HOURS`), cleared by `POST /api/auth/logout`; rotating `ADMIN_PASSWORD` invalidates all sessions.

`src/lib/access.test.ts` walks every `src/app/api/**/route.ts`, so a new route must be wrapped per method and classified in `access.ts` (or the test fails on an unclassified or unwrapped handler) and added to the matrix in that test.

Frontend: `/admin` is gated in both its server layout and its page — layouts are cached and do not rerender on navigation, so the page check is the admin-UI boundary, while the data routes enforce their own 401s (the layout is only UX). `/settings` 307-redirects to `/admin` via `next.config.ts`. `DigestHeader` fetches `/api/auth/session` and shows only an Admin link to the authenticated admin; it contains no mutation controls, so visitors see no admin affordance.

### Deployment

Hosted on Fly.io (`fly.toml`, region `lax`) as a single-machine deployment with a persistent volume `curate_data` mounted at `/data`. The `instrumentation.ts` `register()` hook runs on server boot (Node runtime only): it logs the `ADMIN_PASSWORD` warning when unset or weak, calls `runMigrations()`, then `seed()`, then `startScheduler()`. Docker image uses Next.js standalone output mode. `ADMIN_PASSWORD` is a Fly secret (`fly secrets set ADMIN_PASSWORD=$(openssl rand -base64 32)`), never an `[env]` value.

Note: `runMigrations()` (`src/lib/db/migrate.ts`) applies the Drizzle migrations in full *only if the `sources` table does not yet exist*. On an existing DB it doesn't re-run the migration set, but it still applies specific hand-coded idempotent backfills on every boot (e.g. `ALTER TABLE sources ADD COLUMN category`, `CREATE TABLE IF NOT EXISTS categories`). It does not apply new incremental Drizzle migrations to an existing DB — after changing the schema, add a matching hand-coded backfill here (for production) *and* run `npx drizzle-kit generate` (for fresh installs going through the real migration path).

Timestamp-defaults state after #14: the schema's `sql\`strftime\`` defaults are inlined by drizzle into every INSERT, so all app writes get real ISO timestamps on every DB. On an *existing* DB the DDL defaults were never fixed (SQLite can't change a default in place): 7 tables (`users`, `user_preferences`, `sources`, `user_sources`, `content_items`, `curated_items`, `interactions`) still carry the dead quoted literal `DEFAULT '(datetime(''now''))'`, and `categories` keeps a live, working **classic-format** default (`DEFAULT (datetime('now'))` — its hand-coded `CREATE TABLE IF NOT EXISTS` predates the ISO switch, and the `IF NOT EXISTS` makes the new string a no-op there). Consequences: any future raw SQL INSERT omitting a timestamp column must set it explicitly (a raw insert into `categories` on an existing DB would get a classic `YYYY-MM-DD HH:MM:SS` value), and historical rows written before the fix hold the literal `(datetime('now'))` — treat it as unknown time, never parse or sort on it.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | No | Claude ranking if set; otherwise falls back to Ollama. **Intentionally unset in production** — this deployment uses Ollama's hosted cloud API instead (see below) |
| `OLLAMA_URL` | No (default `http://localhost:11434`) | Ollama endpoint — local server or a hosted API. Production uses `https://ollama.com` |
| `OLLAMA_MODEL` | No (default `llama3.1:8b`) | Ollama model name. Production uses `glm-5.2:cloud` — `llama3.1:8b` isn't on Ollama's hosted cloud fleet, which only serves frontier-scale models |
| `OLLAMA_API_KEY` | For hosted Ollama endpoints | Sent as `Authorization: Bearer` when set; omitted for unauthenticated local servers. `rankWithOllama` also sets `think: false` — cloud reasoning models otherwise spend their whole token budget on a hidden thinking trace before the JSON answer |
| `DATABASE_PATH` | No (default `./curate.db`) | SQLite database file path |
| `ADMIN_PASSWORD` | **Yes** for admin access | Single admin secret for `/login`; also derives the session signing key, so rotating it logs out every session. Unset or whitespace-only → admin login and every admin route return 401. Generate with `openssl rand -base64 32` (≥128 bits); shorter than 20 characters triggers a boot and login warning. Set in `.env.local` locally and as a Fly secret in production — never in `fly.toml [env]`, the Dockerfile, or git. `.env.example` documents it |
| `ADMIN_SESSION_TTL_HOURS` | No (default `168`) | Admin session cookie lifetime in hours |
| `YOUTUBE_API_KEY` | For YouTube source | YouTube Data API access |
| `REDDIT_USER_AGENT` | No | User-Agent header for Reddit `.rss` requests |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | No | Public GA4 measurement ID (`G-…`). **Build-time inlined** (NEXT_PUBLIC\*); set in `fly.toml [env]`, and changing it requires a rebuild/redeploy. Empty/unset → no consent banner, no chip, no GA scripts. When set, GA loads only after the visitor accepts the consent banner (`src/components/GaConsentGate.tsx`); not a secret. |

## Agent skills

### Issue tracker

Issues live in GitHub Issues for `crackmac/curate-ai` (via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-label vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
