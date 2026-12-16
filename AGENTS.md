<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# CurateAI

Single-user Next.js 16 app: aggregates content from source adapters, ranks it with a two-stage AI pipeline (embeddings → LLM), serves a daily digest. Detailed architecture notes (data flow, pipeline stages, categories, deployment) live in `CLAUDE.md` — read it before touching `src/lib/`.

## Commands

```bash
npm run dev        # dev server on :3000
npm run lint
npm test           # vitest run
npm run build      # note: webpack (--webpack flag), NOT Turbopack; build:turbopack is the Turbopack variant
npx vitest run src/lib/curation/similarity.test.ts   # single test file
```

CI (`.github/workflows/`) runs lint → test → build on pushes/PRs to `main`, plus non-blocking `npm audit` and CodeQL.

## Gotchas

- **Schema changes have a dual migration path.** `runMigrations()` (`src/lib/db/migrate.ts`, runs on boot via `instrumentation.ts`) applies the full Drizzle migration set *only if the `sources` table doesn't exist`. On an existing DB it only runs hand-coded idempotent backfills. So after changing `src/lib/db/schema.ts`: run `npx drizzle-kit generate` (fresh installs) **and** add a matching hand-coded backfill in `migrate.ts` (existing DBs, including production). Never run `npx drizzle-kit migrate` or `npx drizzle-kit push` against the existing dev `curate.db` — `migrate` would execute checked-in migrations (including table rebuilds) on the populated DB, and `push` silently rewrites existing DDL; that DB migrates only via boot-time `runMigrations()`. Expression defaults must be `sql\`…\`` fragments, never plain strings (#14: a string default made drizzle write the literal text `(datetime('now'))` into every row).
- **Scheduler is in-process `node-cron`**, one ingest + one curate job per row in the `categories` table (`src/lib/scheduler.ts`). Jobs call `runIngest()` (`src/lib/ingest.ts`) and `runCurationPipeline()` **directly**, importing them at fire time with a dynamic `import()` so the boot path never loads the embeddings/LLM stack — never reintroduce HTTP self-calls or a scheduler secret. The task handle list lives on `globalThis` (`__curateScheduledTasks`), so a second module evaluation reuses it instead of double-registering. Category CRUD routes call `reconcileSchedules()` (no arguments) so changes apply without restart — keep that call when adding new category mutations.
- **Admin access control is default-deny and test-enforced.** Every exported handler in `src/app/api/**/route.ts` must be `export const METHOD = withRouteAccess(...)` from `@/lib/auth`, and the route+method must be classified in `src/lib/access.ts` (`PUBLIC_ROUTE_METHODS` for the public allowlist, bodyless mutations listed there too). `src/lib/access.test.ts` walks every route file and fails on an unclassified route, a stale entry, or an unwrapped export. `src/lib/access.ts` and `src/lib/auth-core.ts` are pure — no `next/*` imports, so tests and `instrumentation.ts` can load them; `next/headers` belongs in `src/lib/auth.ts` only.
- **Admin UI is gated in both layout and page.** `/admin` has a server layout (UX) and a server page (UI boundary) that each call `getAdminSession()` and redirect to `/login`; Next 16 layouts do not rerender on navigation, so the page check is required. `/settings` is a `next.config.ts` 307 redirect to `/admin`. The public `DigestHeader` has no Refresh/Curate/Settings/Logout controls — at most an authenticated-only Admin link. The settings/ingest/curate API routes remain the enforcement boundary.
- **All API routes hardcode `USER_ID = 1`.** Multi-user is schema-ready but not wired up.
- **LLM ranking falls back by env**: Anthropic if `ANTHROPIC_API_KEY` is set, else Ollama (`OLLAMA_URL`, `OLLAMA_MODEL`, `OLLAMA_API_KEY`). Production intentionally uses hosted Ollama (`glm-5.2:cloud`), not Anthropic.
- **Embeddings use a lazy-loaded local `all-MiniLM-L6-v2` model** (via `@huggingface/transformers` → onnxruntime-node). One model load per process: the extractor promise is kept in a `globalThis` slot (`src/lib/curation/embeddings.ts`), shared by routes and the scheduler alike.
- **Native deps need `outputFileTracingIncludes` route keys.** `next.config.ts` lists `onnxruntime-node/bin/**/*` for `/api/curate` and `/api/preferences/topic-scores` (the routes that consume embeddings today) plus a global `'/*'` key for future routes. Tracing is route-keyed: `'/*'` does not independently trace the scheduler (`instrumentation.ts` is not a route), so keep at least one key matching a native-deps-consuming route if `/api/curate` is ever moved or renamed, and check `onnxruntime-node/bin` is present in `.next/standalone` after a build.
- **Tests are pure-logic only** (`src/**/*.test.ts`, colocated, node environment): no DB, no network. Don't write tests that hit SQLite or fetch.
- SQLite via `better-sqlite3` + Drizzle; DB file at `DATABASE_PATH` (default `./curate.db` at repo root — it's a real dev database with data, don't delete or commit changes to it). WAL mode + foreign keys enabled.
- `sources.category` references `categories.slug` by convention only — no DB FK (SQLite can't add one without a table rebuild); enforce at the API layer.
- **xml2js 0.5 builds every node with `Object.create(null)` and rss-parser only unwraps text nodes**, so any field parsed from a feed (`guid`, `link`, `title`, `pubDate`, `feed.title`, …) can arrive as a null-prototype object. Never pass parsed fields directly into `db.insert().values()` — drizzle's entity-kind check crashes on null prototypes with the misleading `Cannot read properties of null (reading 'constructor')`, failing the whole Source ingest; reduce to strings first (`textOf`/`authorFromEntry` in `src/lib/sources/rss.ts`, #16/#31).

## Conventions

- Source adapters live in `src/lib/sources/`, implement `SourceAdapter` (`id` + `fetch(config)`), and must be registered in `src/lib/sources/index.ts`.
- Frontend: App Router, client components fetching via SWR hooks (`src/hooks/`), Tailwind CSS v4, icons from `lucide-react`.
