# Development Guide

Architecture, data model, API surface, sync internals, and local setup for working on RocketGlobe's code. Looking to just download and run the app instead? See the [main README](../README.md).

RocketGlobe is a Tauri desktop application that renders global launch activity on a Cesium globe. It ships with a local FastAPI backend that ingests Launch Library 2 (LL2) data and serves a read-only API for the UI.

**Architecture**

```mermaid
flowchart LR
  subgraph Desktop["Tauri Desktop App"]
    UI["React 19 + Vite 7\nCesiumJS + Zustand"]
    Rust["Tauri (Rust)"]
  end

  API["FastAPI + SQLAlchemy"]
  DB["SQLite (local file)"]
  LL2["Launch Library 2 API\nhttps://ll.thespacedevs.com/2.3.0"]

  UI <-->|HTTP JSON| API
  Rust -->|spawns backend process| API
  API <--> DB
  API <--> LL2
```

**Sync Pipeline**

```mermaid
sequenceDiagram
  actor Admin
  Admin->>API: POST /admin/sync
  API->>DB: recover stale lock/run state
  alt sync already active
    API-->>Admin: 409 Conflict (+ run_id)
  else new sync accepted
    API->>DB: create sync_runs row (queued)
    API-->>Admin: 202 Accepted (+ run_id)
    API->>SyncWorker: sync_all(run_id)
  end
  SyncWorker->>DB: acquire SyncState lock
  SyncWorker->>LL2: GET /api-throttle/ (free)
  alt quota spent
    SyncWorker->>DB: mark sync_runs partial + wait seconds
  else budget = limit - used - 1
    loop launch pages, ordering=last_updated
      SyncWorker->>LL2: GET /launches/?last_updated__gte=bookmark
      SyncWorker->>DB: upsert launches + embedded pads, configs, agencies
      SyncWorker->>DB: advance bookmark to the page's newest last_updated
    end
    opt static resource due weekly and budget covers a full read
      SyncWorker->>LL2: GET /agencies/, /pads/, /launcher_configurations/
    end
    SyncWorker->>DB: mark sync_runs success, or partial on 429 / spent budget
  end
  SyncWorker->>DB: release lock
```

**Process Model**

```mermaid
flowchart TB
  subgraph Host["Host OS"]
    Tauri["Tauri app (Rust)"]

    subgraph Dev["Debug/Dev mode"]
      Uvicorn["backend/venv Python\npython -m uvicorn app.main:app"]
    end

    subgraph Release["Release mode"]
      Runner["bundled run_backend.exe"]
    end

    Tauri --> Uvicorn
    Tauri --> Runner
  end

  BrowserUI["WebView UI (React)"]
  Tauri --> BrowserUI
  BrowserUI -->|HTTP| Uvicorn
  BrowserUI -->|HTTP| Runner
```

## Components

**Frontend**

- React 19 + Vite 7 + TypeScript, CesiumJS for the globe, Zustand for state.
- API base URL is `VITE_API_BASE_URL` and defaults to `http://127.0.0.1:8000/api`.
- Initial data bootstrap retries API reads (up to 8 attempts) to tolerate backend startup lag.
- Dev server runs on `http://localhost:1420` in Tauri dev mode.
- Layout (imports flow downward): `src/api/` (the only code that calls the backend), `src/domain/` (pure logic: launch stages, filters, schedule, history, formatting, sync stats), `src/store/` (one Zustand store from four slices), `src/hooks/`, `src/ui/` (design-system primitives), `src/entities/<kind>/` (each entity's list, detail view and registry module), `src/features/` (`sidebar`, `globe`, `timeline`, `sync`, `shell`, `palette` for Ctrl+K search, `update` for the auto-updater).
- ESLint (`eslint.config.js`) + Prettier + `tsc --noEmit` for static checks; Vitest for tests (see Testing below).

**Backend**

- FastAPI app assembled in `backend/app/main.py`; routes in `backend/app/api/routes/`, admin access check in `backend/app/api/deps.py`.
- SQLAlchemy ORM with synchronous sessions.
- Startup seeds a missing DB from the snapshot, then runs `alembic upgrade head` (`backend/app/db/migrate.py`), so schema changes reach installed apps; an unversioned DB with tables is stamped at the baseline first.
- LL2 sync in `backend/app/services/sync/`: one generic crawl (`crawl.py`) driven by a per-resource `ResourceSpec` (`resources.py`) and pure payload mappers (`mappers.py`); `runner.py` orchestrates a run.
- Rate limiting and retry logic in `backend/app/services/ll2/client.py`.
- Sync lock state is stored in `sync_state` and run/progress state is stored in `sync_runs`.
- Startup and admin endpoints recover stale lock/run state before accepting new sync work.

**Database**

- SQLite, stored as a single file (`DATABASE_URL=sqlite:///./rocketglobe.db` by default in dev). In packaged release builds it lives under the app's local data directory so each user's synced data persists across app updates.
- Migrations exist under `backend/alembic/versions`. Alembic runs with `render_as_batch=True` on SQLite so future column changes go through the temp-table-rebuild path SQLite requires.
- `seed_if_missing()` (`backend/app/db/seed.py`) runs at backend startup and at the top of `alembic/env.py`: if the `DATABASE_URL` sqlite file doesn't exist yet, it's copied from the committed offline snapshot (`backend/seed_data/rocketglobe_seed.db`) rather than starting from an empty schema; a file that already exists is never touched. It runs in both dev and packaged builds, so a fresh install has real data without a live first sync (LL2's anonymous tier is ~15 requests/hour). The seed path (`_SEED_DB_PATH`) must resolve against the process's working directory, not `__file__`, which is meaningless inside a frozen PyInstaller exe.
- `pads.latitude`/`pads.longitude` are plain floats; there is no PostGIS/geospatial extension in use.

## Extension points

Add features by registering them, not by editing switch statements:

- **Entity kind** (e.g. astronauts): add `src/entities/<kind>/` with its list view, detail view and an `EntityModule`, then register it in `src/entities/registry.ts`. The sidebar, breadcrumbs, header navigation, globe stats and the Ctrl+K search read from the registry; the module's `search` field maps an item to its title, subtitle and search terms.
- **Launch filter**: add a field to `LaunchFilters` and one entry to `LAUNCH_FILTERS` in `src/domain/launches/filters.ts`. The filter bar, active-filter count, list and globe markers all pick it up, because `getFilteredLaunches` is the single filtering implementation.
- **Palette command**: add one entry to `COMMANDS` in `src/features/palette/commands.ts` (label, keywords, `run`, and optionally `unavailable` to grey it out with a reason).
- **LL2 resource**: add a mapper in `backend/app/services/sync/mappers.py` and a `ResourceSpec` in `backend/app/services/sync/resources.py`.
- **Canvas colours** live in `src/features/globe/palette.ts` (WebGL cannot read CSS variables); everything else uses the tokens in `src/styles/theme.css`.

## Data Model (Backend)

Tables are defined under `backend/app/models`.

**agencies**

- `ll2_id`, `name`, `abbrev`, `type`, `country_code`, `description`, `founding_year`, `administrator`, `logo_url`, `is_active`

**pads**

- `ll2_id`, `name`, `latitude`, `longitude`, `country_code`, `map_url`, `total_launch_count`

**rockets**

- `ll2_id`, `name`, `family`, `full_name`, `variant`, `description`, `length`, `diameter`, `leo_capacity`, `gto_capacity`, `launch_mass`, `thrust`, `is_reusable`, `is_active`, `manufacturer_id`

**launches**

- `ll2_id`, `name`, `status` (LL2 display name), `status_id`, `status_abbrev` (the stable identifier the UI classifies by), `net`, `window_start`, `window_end`, `mission_name`, `mission_description`, `mission_type`, `orbit`, `webcast_live`, `video_url` (from detailed-mode `vid_urls`), `pad_id`, `rocket_id`, `agency_id`, `image_url`

**sync_state**

- `resource`, `last_synced_at`, `is_locked`, `lock_owner`, `locked_at`

**sync_runs**

- `run_id`, `status`, `is_active`, `current_resource`, `progress_done`, `progress_total`, `stats`, `message`, `error`, `started_at`, `finished_at`

All tables include `created_at` and `updated_at` from `TimestampMixin`, except `sync_state`.

## API Surface

The UI loads every collection in pages and filters on the client, so the read API is deliberately small. All routes are read-only except the admin sync utilities.

**Collections** (`skip`, `limit`; ordered so paging is stable)

- `GET /api/launches/`: newest NET first, `id` as the tiebreak; `limit` up to 10000
- `GET /api/pads/`, `GET /api/agencies/`, `GET /api/rockets/`: by `id`; `limit` up to 1000
- `GET /api/<collection>/{id}`: one row, or 404 with `{"status": "error", "message": "<Thing> not found"}`

**Admin** (loopback only; `X-Admin-Token` required when `ADMIN_TOKEN` is set)

- `POST /admin/sync`: starts a sync in a subprocess. 202 with `run_id`; 409 with the active `run_id` if one is running; 429 with `retry_after_seconds` during a launches cooldown when static resources are fresh.
- `GET /admin/sync-status`: run status and progress for `run_id` (else the active or latest run), lock state, `last_synced_at` (when the last `success` or `partial` run finished; the header shows it next to Sync), and row counts unless `lightweight=true`.
- `GET /admin/api-throttle`: LL2's `/api-throttle/` (free; does not use the quota).

**Health**

- `GET /health`: row counts, or 503 when the database cannot be read.

Swagger UI is at `/docs`. Use trailing slashes on collection routes to avoid `307 Temporary Redirect` responses.

## Sync and Rate Limiting

LL2's anonymous tier allows 15 requests per hour (more with a Patreon key, `LL2_API_KEY`), and every sync is planned around that quota:

- **Quota first.** A run reads `/api-throttle/`, which does not count against the quota, and gives the client a budget of `limit - used - 1`. With nothing left it records LL2's wait and sends no requests. The client refuses to send past its budget (`LL2BudgetExhausted`) rather than spend the last request.
- **Launches are incremental.** They are the only resource LL2 can filter by change time: `last_updated__gte=<bookmark>&ordering=last_updated`. The bookmark advances after every committed page, so a run stopped by a 429, a spent budget or a crash resumes where it stopped. A first sync with no bookmark is bounded to `LL2_LAUNCHES_SYNC_WINDOW_DAYS` of launches by NET.
- **References come with launches.** Each launch embeds its pad (complete, upserted), rocket configuration and provider agency (stubs, inserted only when missing), so a launch never points at a pad the pads crawl has not reached.
- **Static resources are full reads.** LL2 has no change filter for agencies, pads or launcher configurations and silently ignores unknown ones, so they are re-read in full at most every `LL2_STATIC_RESOURCES_MIN_INTERVAL` (a week), after launches, and only when the remaining budget covers the read.
- **A 429 stops the run.** Waits longer than the client's maximum fail fast with the real LL2 wait, which is stored in `run.stats._rate_limited` and shown as a cooldown; bookmarks are left where the last committed page put them.
- **Automatic sync.** The app starts a sync on its own when the last `success` or `partial` run finished more than 6 hours ago (`src/domain/sync/schedule.ts`): once the backend has reported that time, and again every 30 minutes. It waits for the startup update check, never runs in dev builds (so `tauri dev` never spends the production quota), and skips while a sync runs or a cooldown is active. A 429 on an automatic sync only starts the cooldown, without a banner (`src/features/sync/useAutoSync.ts`).
- A DB-level lock (`sync_state`) prevents concurrent syncs; stale locks and runs are recovered on startup and before admin sync actions. `GET /admin/sync-status?lightweight=true` skips the row counts for cheap polling.

Run status values (`sync_runs.status`):

- `queued`: accepted and waiting for the worker.
- `running`: syncing.
- `success`: everything due was synced.
- `partial`: stopped by the quota; `_rate_limited` holds LL2 waits, `_skipped` holds `<resource>:budget` entries. The next sync continues.
- `failed`: aborted by an unexpected error.
- `blocked`: another run held the lock.

`run.run_id` identifies a run across polls; the full response shape is at `/docs`. `POST /admin/sync` returns 429 with `retry_after_seconds` when a recent run recorded a launches cooldown and the static resources are fresh.

**Testing against LL2.** `https://lldev.thespacedevs.com/2.3.0` serves the same API with stale data and no meaningful rate limit; point `LL2_BASE_URL` at it to try a sync without spending the production quota. The test suite never calls LL2: `backend/tests/fake_ll2.py` scripts the pages and the quota.

**Seed snapshot (`backend/tools/build_seed_snapshot.py`)**

LL2's anonymous tier (~15 requests/hour) can't sustain a fresh install's first full-history sync, so the app ships a snapshot crawled once and cached — the pattern The Space Devs expect. This tool builds that snapshot; run it by hand and unattended, for as long as a full crawl takes:

```bash
cd backend
python tools/build_seed_snapshot.py --out seed_data/rocketglobe_seed.db
```

- Defaults to production LL2 regardless of `backend/.env` (a seed built from the dev sandbox's small dataset would be useless).
- Sleeps through rate-limit windows instead of failing fast, and checkpoints progress to disk after every page, so it's safe to Ctrl+C and re-run to resume.
- Resulting `.db` ships with the app as the historical seed; the live per-user sync then only fetches new/changed data.
- The snapshot is migrated like any database (about 7 MB at head). After a schema change, run `alembic upgrade head` with `DATABASE_URL` pointing at the snapshot file, then `VACUUM` it, so fresh installs start current.

## Sync Troubleshooting

**Symptom: sync ends `partial` with a cooldown ("Try sync again in about ...")**

The hourly quota is spent, or ran out partway. The run kept everything it fetched and its bookmarks, and the next sync after the reported wait continues from there. `GET /admin/api-throttle` shows the current quota; an `LL2_API_KEY` raises it. If the backend startup log's `LL2 config: ...` line doesn't reflect the values you set, your local backend `.env` has stale overrides.

**Symptom: the static resources never refresh**

They are skipped while fresh (`LL2_STATIC_RESOURCES_MIN_INTERVAL`) and whenever the remaining quota cannot cover a full read (`_skipped` shows `pads:budget` and so on). They are read after launches, so on the anonymous tier they refresh on a sync where few launches changed.

**Symptom: `POST /admin/sync` returns 409**

A run is already active; use the returned `run_id` to poll `GET /admin/sync-status?run_id=...` instead of starting a new one.

## Configuration

Environment templates:

- Root frontend template: `.env.example`
- Backend template: `backend/.env.example`

**Backend env vars** (read via `pydantic_settings`, `.env` in the backend working directory):

Environment variables override code defaults. Confirm effective values from backend startup logs (`LL2 config: ...`).

| Variable                               | Default                             | Purpose                                                            |
| -------------------------------------- | ----------------------------------- | ------------------------------------------------------------------ |
| `DATABASE_URL`                         | `sqlite:///./rocketglobe.db`        | SQLite file; the packaged app passes its own under app data        |
| `LL2_BASE_URL`                         | `https://ll.thespacedevs.com/2.3.0` | LL2 API root                                                       |
| `LL2_SYNC_PAGE_LIMIT`                  | `100`                               | Page size for LL2 sync requests (LL2 caps it at 100)               |
| `LL2_API_KEY`                          | `""`                                | Optional LL2 Patreon key, sent as `Authorization: Token`           |
| `LL2_MIN_REQUEST_INTERVAL`             | `2.0`                               | Minimum seconds between LL2 requests                               |
| `LL2_BASE_BACKOFF`                     | `1.0`                               | Base backoff seconds                                               |
| `LL2_MAX_BACKOFF`                      | `60.0`                              | Max backoff seconds                                                |
| `LL2_MAX_RETRIES`                      | `8`                                 | Max retries per non-launch request                                 |
| `LL2_MAX_WAIT_SECONDS`                 | `120`                               | Max allowed throttle wait before fail-fast                         |
| `LL2_MAX_REQUEST_DURATION`             | `300`                               | Max total retry budget (seconds) per request                       |
| `LL2_LAUNCHES_MIN_REQUEST_INTERVAL`    | `2.5`                               | Launches-only minimum request spacing (seconds)                    |
| `LL2_LAUNCHES_MAX_RETRIES`             | `20`                                | Launches-only max retries                                          |
| `LL2_LAUNCHES_MAX_WAIT_SECONDS`        | `300`                               | Launches-only max allowed throttle wait                            |
| `LL2_LAUNCHES_MAX_REQUEST_DURATION`    | `1800`                              | Launches-only max retry budget (seconds)                           |
| `LL2_STATIC_RESOURCES_MIN_INTERVAL`    | `604800`                            | Seconds between full reads of agencies, pads and rocket configs    |
| `LL2_EXISTING_DATA_LOOKBACK_HOURS`     | `24`                                | Launches lookback when rows exist but the bookmark is missing (capped at 6h) |
| `LL2_LAUNCHES_SYNC_WINDOW_DAYS`        | `90`                                | How far back by NET a first launches sync (no bookmark) reaches    |
| `LL2_ALLOW_PARTIAL_SYNC_ON_RATE_LIMIT` | `True`                              | On a 429, finish the run as `partial` instead of `failed`          |
| `SQL_ECHO`                             | `False`                             | SQLAlchemy SQL echo                                                |
| `API_HOST`                             | `127.0.0.1`                         | Host uvicorn binds to (`run_backend.py` and `python app/main.py`)  |
| `API_PORT`                             | `8000`                              | Port uvicorn binds to (`run_backend.py` and `python app/main.py`)  |
| `ADMIN_TOKEN`                          | `""`                                 | If set, required as `X-Admin-Token` on every `/admin/*` request (loopback-only regardless) |
| `SYNC_SUBPROCESS_INHERIT_STDERR`       | `False`                             | Dev convenience: `true` shows the sync subprocess's stderr in the uvicorn terminal instead of only the log file |

**Frontend env vars**

| Variable            | Default                     | Purpose                |
| ------------------- | --------------------------- | ---------------------- |
| `VITE_API_BASE_URL` | `http://127.0.0.1:8000/api` | Base URL for API calls |
| `VITE_ADMIN_TOKEN`  | unset                       | Sent as `X-Admin-Token` on admin calls via `adminFetch` (`src/api/http.ts`); must match the backend's `ADMIN_TOKEN`. |

The globe renders without imagery tiles: a flat ground with country outlines
drawn from GeoJSON, so no Cesium Ion token is required and the globe works
with no network.

`VITE_ADMIN_TOKEN` only reaches the backend if the process spawning it sees the same variable: Vite bakes it into the frontend bundle from `.env`, but `src-tauri` doesn't parse `.env` files, so export it in your shell before `bun run tauri dev` (dev) or before launching the installed app (release); `spawn_backend` in `src-tauri/src/backend.rs` forwards it as `ADMIN_TOKEN` identically in both modes. The release pipeline (`scripts/release-windows.ps1`) never sets it, so `ADMIN_TOKEN` protection is effectively dev-only unless done by hand.

**Tauri env vars**

| Variable                          | Default | Purpose                                                                                 |
| ---------------------------------- | ------- | ----------------------------------------------------------------------------------------- |
| `ROCKETGLOBE_DISABLE_BACKEND`     | unset   | If truthy, do not spawn backend                                                         |
| `ROCKETGLOBE_FORCE_SPAWN_BACKEND` | unset   | Debug mode only: spawn the embedded uvicorn even if `127.0.0.1:8000` is already in use   |

## Development

**Prerequisites**

- Node.js (Vite 7 requires Node `>=20.19` or `22.12+`)
- Bun
- Rust toolchain (for Tauri)
- Python 3.x (for backend dev/build tooling)

No separate database server is required: the backend uses SQLite, a single local file.

**Database setup**

```bash
cd backend
alembic upgrade head
```

The backend also does this itself on every start.

**Backend only**

```bash
cd backend
python -m venv venv
venv\Scripts\pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

`DATABASE_URL` defaults to `sqlite:///./rocketglobe.db` (relative to `backend/`) if unset.

For long-running sync debugging, prefer running without `--reload`.

**Frontend only**

```bash
bun install
bun run dev
bun run check    # tsc --noEmit
bun run lint     # eslint
bun run format   # prettier --write
bun run test     # vitest run
```

**Tauri dev**

```bash
# ensure backend/venv exists (Tauri debug mode uses this interpreter)
cd backend
python -m venv venv
venv\Scripts\pip install -r requirements.txt

# from repo root
cd ..
bun run tauri dev
```

## Testing

Every test guards a behaviour that would hurt if it broke; there is no coverage target.

```bash
bun run test                                   # frontend (Vitest + jsdom)
cd backend && venv\Scripts\pytest tests/       # backend
```

**Frontend.** Tests sit next to the code as `*.test.ts(x)`. Build data with `src/test/factories.ts` (`makeLaunch`, `makePad`, `makeSyncRun`, ...) and drive the store with `src/test/store.ts` (`resetStore`, `seedStore`). Covered: everything in `src/domain/`, the store slices, data loading and paging retries, sync polling (`useSync`), the entity lists, the launch filter bar, breadcrumbs, and the globe's Cesium-free modules. Anything needing WebGL (the viewer, layers, camera flights, picking) is verified by running the app.

**Backend.** `tests/conftest.py` points `DATABASE_URL` at a throwaway file before the app is imported, so tests can never touch a developer's database. Fixtures: `db` (a private in-memory session), `app_db` and `api` (the app's own database, emptied per test, and a `TestClient`), and `ll2`, a scripted LL2 (`tests/fake_ll2.py`) behind the real `LL2Client`: tests queue the pages LL2 would return, set its quota, and assert on the requests the sync made. Payload builders are in `tests/factories.py`. Covered: the client's retry and budget rules, launch crawl resume and tie paging, reference upserts, static reads, whole runs under each quota outcome, run recovery, migrations including the status backfill, and the API and admin access.

**Manual checks.** For a real sync without spending the production quota, set `LL2_BASE_URL=https://lldev.thespacedevs.com/2.3.0`. For the UI, run the backend and `bun run dev` in a browser; the globe needs WebGL.

**CI** (`.github/workflows/ci.yml`) runs `bun run check` + `format:check` for the frontend and `ruff check`/`ruff format --check`/`alembic upgrade head`/`pytest` for the backend on every push/PR to `main`/`develop`. `bun run lint` and `bun run test` are not run in CI; run them locally before considering frontend work done.

## Packaging Notes

Tauri bundle resources are configured in `src-tauri/tauri.conf.json` (object form, so a resource can be pulled in from outside `src-tauri/`):

- `resources/backend/run_backend.exe`: the PyInstaller-frozen backend, built by `backend/tools/build_backend_exe.ps1`. `run_backend.spec` bundles `backend/alembic/` into it, because the backend applies migrations to the user's database on every start.
- `../backend/seed_data/rocketglobe_seed.db` → `resources/backend/seed_data/rocketglobe_seed.db`: the offline snapshot `seed_if_missing()` copies into place on a fresh install.

Important behavior:

- Debug build: Tauri starts backend via `backend/venv` Python + `uvicorn`. `DATABASE_URL` comes from `backend/.env`, defaulting to `sqlite:///./rocketglobe.db`.
- Release build: Tauri starts bundled `run_backend.exe` with `DATABASE_URL` pointed at `<app_local_data_dir>/rocketglobe.db` (`resolve_release_database_url` in `src-tauri/src/backend.rs`), so each user's data persists across updates. `resolve_backend_dir()` resolves `resources/backend` under `BaseDirectory::Resource` in release; it must match the resource paths above exactly, or the app panics on launch with "Bundled backend executable not found".
- `src-tauri/resources/` is gitignored, so those artifacts must exist locally before `tauri build`: `bun run release:windows` builds them (see Windows Release below); a bare `bun run tauri build` does not.
- `tauri-plugin-single-instance` must be registered first in the builder chain (`lib.rs`). It makes a second launch focus the existing window; without it, a second launch during cold PyInstaller extraction spawns a second app + backend racing for port 8000.

### CORS and CSP for the packaged webview

Neither of these is exercised by `tauri dev`; both apply only to a packaged build.

- **CORS** (`CORSMiddleware.allow_origins` in `backend/app/main.py`) must include `http://tauri.localhost`, the packaged Tauri v2 origin on Windows (not `tauri://localhost`). Miss it and requests from the packaged UI log a real `200` in the backend while the browser withholds the response from JS.
- **CSP** (`app.security.csp` in `src-tauri/tauri.conf.json`) needs `'wasm-unsafe-eval'` and `blob:` in `script-src`, not just `worker-src`, for Cesium's geometry workers: they spawn under `worker-src`, but each then loads its code via `importScripts()` on a `blob:` URL, which `script-src` governs. With only `worker-src` granted, markers render and the globe's country outlines do not.
- **`'unsafe-eval'` is not granted**, which depends on a build step. `Cesium.js` bundles Knockout 3.5.1, whose first statement is `var t = this || (0, eval)("this")`; under the release CSP that throws `EvalError` at the top of the file, leaving `window.Cesium` undefined and the window entirely blank. `scripts/patch-cesium-eval.mjs` rewrites that expression to `globalThis` (identical semantics) after `vite build` and is wired into the `build` script, so `tauri build` gets it too. It fails the build if the expression is missing or if Cesium's `new Function(` count changes, so a Cesium upgrade surfaces as a build error rather than a blank app. The surviving `new Function(` sites are unreachable here: two are embind glue for the draco/basis decoders (no models or 3D Tiles are loaded), one is Knockout's `JSON.parse` fallback, and one is Knockout's binding parser, which runs only for Cesium widgets carrying `data-bind` — every such widget is disabled in `src/features/globe/viewer/createViewer.ts`. Enabling one of those widgets, or loading a glTF model or tileset, requires restoring `'unsafe-eval'`.
- Debug either one in a packaged build via WebView2 remote debugging: launch the installed exe with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`, then attach to `http://127.0.0.1:9222/json` for CDP targets.

## Windows Release

```powershell
bun run release:windows
```

`DATABASE_URL`, if set in the environment, is written into the build machine's `backend/.env`; the installed app always uses its own file under the app data directory.

What `scripts/release-windows.ps1` does:

- writes `backend/.env` and root `.env`
- creates `backend/venv` if missing
- installs backend dependencies
- migrates the build machine's backend DB via `run_migrations()`
- installs frontend dependencies with `bun install --frozen-lockfile`
- runs frontend type-check (`bun run check`) unless skipped
- builds `run_backend.exe` via `backend/tools/build_backend_exe.ps1 -Force` and copies it to `src-tauri/resources/backend/run_backend.exe`
- runs `bun run tauri build`

Output artifacts are placed under:

- `src-tauri/target/release/bundle/nsis` (the NSIS `-setup.exe`, plus its `.sig` and `latest.json` on a signed release build). Only NSIS is built: one installer type keeps one update path.

If only `src-tauri/` changed (no frontend or backend edits), `bun run tauri build` alone is enough: it re-runs `beforeBuildCommand` (`bun run build`) and re-bundles, but skips the backend venv/exe rebuild steps above.

Pushing a `v*` tag runs this same pipeline on GitHub Actions (`.github/workflows/release.yml`) and publishes the installer and `latest.json` to a GitHub Release. Updater signing is switched on by `src-tauri/tauri.release.conf.json`, which only the release script passes, so a plain `bun run tauri build` works without the key.

Target machines need no system Python (bundled `run_backend.exe`) and no database server (SQLite is a single file managed entirely by the app).

### Auto-update

Release builds check `https://github.com/akshanthsaik/RocketGlobe/releases/latest/download/latest.json` once at startup (`src/features/update/`). If a newer version is listed, a dialog offers "Install now" or "Later". Installing downloads the NSIS installer, calls the `stop_backend` command so the installer can replace `run_backend.exe`, then runs the installer in passive mode. The updater exits the app and the installer relaunches it. A failed check is only logged. Dev builds never check.

**One-time setup.**

1. Generate the signing key pair: `bun tauri signer generate -w <path outside the repo>\rocketglobe-updater.key`. This writes the private key to that path and the public key to `<path>.pub`.
2. Paste the contents of the `.pub` file into `plugins.updater.pubkey` in `src-tauri/tauri.conf.json`, replacing `REPLACE_WITH_UPDATER_PUBLIC_KEY`. It must be the key text itself, not a file path.
3. Keep the private key and its password out of the repo, for example in a password manager. Every install trusts only updates signed with this key. If the key is lost, existing installs can never update again and their users have to reinstall manually.
4. Add two repository secrets on GitHub (Settings → Secrets and variables → Actions): `TAURI_SIGNING_PRIVATE_KEY` (the private key's contents) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` (empty if the key has none).

**Each release.**

1. Bump `version` in `package.json` and `src-tauri/Cargo.toml`. `tauri.conf.json` reads its version from `package.json`.
2. Commit, then push a tag `v<version>`. `.github/workflows/release.yml` checks that the tag matches `package.json`, runs `release-windows.ps1` with the signing secrets, and publishes the release with the installers and `latest.json`. The installed apps read that file through the `releases/latest/download` URL, so the release must not be a draft or a pre-release.

**Local release builds** need the same two values as shell environment variables; `.env` files are not read for them. `release-windows.ps1` refuses to start without the key, or while the pubkey is still the placeholder. It writes `latest.json` next to the NSIS installer, pointing at `https://github.com/akshanthsaik/RocketGlobe/releases/download/v<version>/<installer>`.

Installs of 0.3.0 and earlier have no updater, so they must be updated manually once. Every later version updates itself.
