# CurateAI

CurateAI is a single-user Next.js 16 app that aggregates content from Sources into Content Items, ranks them with an embedding stage and an LLM stage, and presents a personalized daily Digest filtered by Category. The Digest is public; ingestion and curation are admin-only.

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Admin actions (Refresh, Curate, Settings) require `ADMIN_PASSWORD` in `.env.local` and a login at `/login`; an unset password fails closed.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the dev server on `localhost:3000` |
| `npm run build` | Production build (`next build --webpack`) |
| `npm start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm test` | Run unit tests (Vitest) |
| `npx drizzle-kit generate` | Generate a migration from schema changes |
| `npx drizzle-kit migrate` | Apply migrations to `curate.db` |
| `npx drizzle-kit push` | Push schema directly (dev shortcut, skips migration files) |

Unit tests are pure logic only: no database and no network.

## Environment Variables

| Variable | Required | Purpose |
|---|---|---|
| `ADMIN_PASSWORD` | **Yes** for admin access | Admin login secret; also derives the session signing key, so rotating it invalidates sessions. Unset or blank keeps every admin route closed (401). Set in `.env.local` locally and as a Fly secret in production — never in `fly.toml`. |
| `ADMIN_SESSION_TTL_HOURS` | No (default `168`) | Admin session lifetime in hours. |
| `DATABASE_PATH` | No (default `./curate.db`) | SQLite database file path. Fly uses `/data/curate.db` on the persistent volume. |
| `YOUTUBE_API_KEY` | For YouTube Sources | YouTube Data API v3 key. |
| `REDDIT_USER_AGENT` | No | Overrides the browser-like User-Agent used for Reddit's `.rss` feed. |
| `OLLAMA_API_KEY` | For hosted Ollama endpoints | Sent as `Authorization: Bearer`; omitted for an unauthenticated local server. |
| `OLLAMA_URL` | No (default `http://localhost:11434`) | Ollama endpoint. Production uses `https://ollama.com`. |
| `OLLAMA_MODEL` | No (default `llama3.1:8b`) | Ollama model name. Production uses `glm-5.2:cloud`. |
| `ANTHROPIC_API_KEY` | No | Claude ranking fallback when set; otherwise ranking uses Ollama. |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | No | Public GA4 measurement ID. Build-time inlined, so changing it needs a rebuild; unset disables analytics and the consent banner. |

`CLAUDE.md` holds the authoritative environment table; this one mirrors it.

## Build and Deployment

The production build is `next build --webpack` (see `npm run build`). It runs in a Docker `node:20-slim` builder; the deps stage installs `python3`, `make`, and `g++` so the native `better-sqlite3` module can build.

Deployment is Fly.io in region `lax`, single machine with the `curate_data` volume mounted at `/data` and `DATABASE_PATH=/data/curate.db`. On boot, `instrumentation.ts` runs migrations, seeds default Categories and Sources, and starts the in-process scheduler. Use `flyctl logs` to watch the `[ingest]`, `[curate]`, and `[scheduler]` lines.

## How Ingestion Works

`POST /api/ingest?category=<slug>` (admin-only; omit `category` or pass `all` for every Category) runs an Ingest Run serially, with per-Source-Type throttle gaps, via `runIngest` in `src/lib/ingest.ts`. The scheduler calls `runIngest` directly — there is no HTTP self-call.

Each Source Type has its own adapter in `src/lib/sources/`:

- **Hacker News** — Firebase API; takes the top 30 story IDs and fetches their items.
- **Reddit** — one unauthenticated combined `hot/.rss` request per Category (`/r/a+b+c/hot/.rss?limit=100`), split back into per-subreddit items (up to 25 per subreddit). Requests are paced by `x-ratelimit-remaining`/`x-ratelimit-reset` with a 5-second minimum gap. Reddit is not retried within a run.
- **RSS** — plain `fetch` (20-second timeout) plus `rss-parser` `parseString`, not `parseURL`. Non-OK responses and empty bodies are errors; up to 25 entries per feed.
- **YouTube** — resolves `@handle`, `/c/`, and `/user/` inputs to a channel, then reads the channel's uploads playlist (`UC…` → `UU…`, 1 quota unit) instead of the search endpoint, and fetches `videos` for duration/statistics. HTTP 429 and 5xx responses get up to 3 attempts, honoring delta-seconds `Retry-After` capped at 30 seconds, otherwise a 2s/4s backoff. Network failures are not retried.
- **Bluesky** — public `searchPosts` or `getAuthorFeed`. A 400 response (bad actor or query) fails the Source with the API's error message and a hint to check the Source config.

### Ingest Run observability

`runIngest` returns an `IngestResult`:

- `ingested` — items returned by the Sources and submitted for insert; rows whose external ID already exists are skipped by the insert but still counted.
- `errors` — one `"<slug>: <message>"` string per failed Source.
- `errorSummary` — `{ rateLimited, notFound, parse, other }` counts derived from those messages.
- `skipped` — Sources skipped because no adapter exists for their type.
- `empty` — Sources that returned no items.

It also writes one structured line per run:

```text
[ingest] category=tech ingested=12 skipped=0 empty=1 errors=3 rate_limited=1 not_found=1 parse=0 other=1
```

The scheduler logs the same result object. The HTTP response includes `errorSummary` alongside the existing fields.

**Counts are per Source, not per HTTP request.** The four `errorSummary` counts always sum to `errors.length`. A Category's subreddit Sources all await the same combined Reddit request, so if that single request fails (for example `Status code 429`), each awaiting subreddit Source records its own error. `errors` and `rateLimited` can therefore exceed the number of failed HTTP requests; the per-Source entries are kept because they show which Sources produced nothing.

## Curation in Brief

The curation pipeline starts with a recent-first candidate window (7 days, with older backfill when needed), builds an interest profile from Saves, Clicks, and Topics that weights newer interactions more heavily, ranks candidates by embedding similarity and then the LLM, and applies a freshness multiplier and diversity caps. See `src/lib/curation/`.

## Where to Look

- `src/lib/sources/` — Source adapters
- `src/lib/ingest.ts` — Ingest Run orchestration
- `src/lib/curation/` — ranking and Digest assembly
- `src/app/api/` — HTTP routes (thin `withRouteAccess` wrappers)
- [CLAUDE.md](CLAUDE.md), [AGENTS.md](AGENTS.md), [GLOSSARY.md](GLOSSARY.md), [docs/curated-sources.md](docs/curated-sources.md)