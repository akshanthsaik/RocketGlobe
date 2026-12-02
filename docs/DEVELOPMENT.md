# Development

RocketGlobe is three programs:

- a React + CesiumJS interface;
- a Tauri (Rust) shell that hosts the interface and starts the backend;
- a FastAPI backend that syncs [Launch Library 2](https://thespacedevs.com/llapi) (LL2) into a local SQLite file and serves it to the interface.

This guide covers running, changing and releasing them. To use the app, see the [README](../README.md).

## Setup

You need Bun, Node 20.19+ (or 22.12+), a Rust toolchain and Python 3.

```powershell
cd backend
python -m venv venv
venv\Scripts\pip install -r requirements.txt
cd ..
bun install
bun run tauri dev
```

`tauri dev` starts the backend from `backend/venv`. If something is already listening on port 8000, it uses that instead, so you can run the backend yourself while working on it:

```powershell
cd backend
venv\Scripts\python -m uvicorn app.main:app --port 8000
```

`bun run dev` serves the interface alone at http://localhost:1420, for working in a browser.

There is no database setup. On start, the backend copies the bundled seed database into place if `DATABASE_URL` (default `backend/rocketglobe.db`) doesn't exist yet, then migrates it.

These are the checks CI runs. The pre-commit hook runs most of them too.

```powershell
bun run check; bun run lint; bun run test; bun run format:check
cd backend; venv\Scripts\ruff check .; venv\Scripts\ruff format --check .; venv\Scripts\pytest tests/
```

## Layout

```
src/
  api/          the only code that talks to the backend
  domain/       pure logic: launch stages, filters, search, formatting
  store/        the Zustand store
  entities/     one folder per entity kind (list, detail view, registry entry)
  features/     globe, sidebar, timeline, sync, shell, palette, update
  ui/, hooks/   shared components and hooks
  styles/       design tokens (theme.css)
src-tauri/      Rust shell: window, backend process, updater
backend/app/    FastAPI app: routes, LL2 client, sync, models, migrations
backend/tools/  seed snapshot crawler, backend exe build
scripts/        release and build helpers
```

New features usually plug into a registry:

- **An entity kind** is a folder under `src/entities/` plus one entry in `src/entities/registry.ts`. The sidebar, header, breadcrumbs and search pick it up from there.
- **A launch filter** is a field on `LaunchFilters` and an entry in `LAUNCH_FILTERS` (`src/domain/launches/filters.ts`). `getFilteredLaunches` is the only filtering code, so the list and the globe stay in agreement.
- **A Ctrl+K command** is an entry in `COMMANDS` (`src/features/palette/commands.ts`).

Colours come from tokens in `src/styles/theme.css`. The globe's colours live in `src/features/globe/palette.ts` instead, because WebGL can't read CSS variables. The globe loads no imagery: country outlines come from a vendored GeoJSON file, so it works offline and needs no Cesium Ion token.

## How it works

```mermaid
flowchart LR
  UI["Interface (React, Cesium)"] <-->|HTTP| API["Backend (FastAPI)"]
  Shell["Tauri shell (Rust)"] -->|starts| API
  API <--> DB["SQLite file"]
  API <--> LL2["Launch Library 2"]
```

**The shell owns the backend.**

- A debug build runs uvicorn from `backend/venv`.
- A release build runs the bundled `run_backend.exe`, pointing `DATABASE_URL` at the user's app data folder so their data survives updates.
- The backend is killed when the window closes. On Windows it also sits in a Job Object, so it dies however the app exits.

**The interface loads everything up front.** It reads each collection in pages, retrying for a few seconds while the backend starts, then filters and searches on the client. So the API is small:

| Route | Purpose |
| --- | --- |
| `GET /api/launches/`, `/api/pads/`, `/api/agencies/`, `/api/rockets/` | Collections, paged with `skip` and `limit`. Keep the trailing slash. |
| `POST /admin/sync` | Starts a sync. Returns `202` (started), `409` (one is already running) or `429` (LL2 cooldown). |
| `GET /admin/sync-status` | A run's progress, when data was last synced, and any cooldown. |

Admin routes only answer requests from the same machine, and also require `X-Admin-Token` when `ADMIN_TOKEN` is set. Interactive API docs are at http://127.0.0.1:8000/docs.

### Syncing

LL2 allows anonymous clients 15 requests an hour, and the sync is built around that limit.

1. `POST /admin/sync` recovers any stale state, then starts the sync in a separate process (`app.workers.run_sync_once`), so a slow sync never blocks the API.
2. The sync asks LL2's `/api-throttle/` how many requests are left. That call is free. It allows itself one fewer than that.
3. It fetches launches changed since its bookmark (`last_updated__gte`), saving after every page. A sync that stops early resumes from there next time. Each launch embeds its pad, rocket and agency, so those are kept current along the way.
4. Agencies, pads and rocket configurations can't be fetched by change date. They are read in full at most once a week, and only when enough requests are left to finish the read.
5. The run ends `success`, or `partial` if the quota ran out. When LL2 answers 429, its wait is stored, the interface shows a cooldown, and `POST /admin/sync` refuses until it passes.

Bookmarks and the lock live in the `sync_state` table. Each run's status and progress live in `sync_runs`, which the interface polls.

The app also syncs on its own when the last finished sync is more than 6 hours old. It checks at startup, after the update check, and every 30 minutes after that. These runs show no messages and retry at most hourly. Dev builds never sync on their own, so working on the app never spends the real quota.

To try a sync without using the real quota, set `LL2_BASE_URL=https://lldev.thespacedevs.com/2.3.0`. That server has older data and no strict limit.

If syncs keep ending `partial`, the hourly quota is spent; the next sync after the wait continues. The weekly reads only happen on a sync with requests to spare. The backend logs its effective LL2 settings at startup (`LL2 config: …`), which shows whether a stale `backend/.env` is overriding yours.

### The database

SQLite, with Alembic migrations in `backend/alembic/versions`.

- **Startup:** the backend seeds a missing database, runs `alembic upgrade head`, and VACUUMs if a migration freed a lot of space. Schema changes reach installed apps on their next launch.
- **Model changes:** every one needs a migration. CI runs the migrations against a fresh database, which catches a missing one.

| Table | Holds |
| --- | --- |
| `launches` | One row per launch, with links to its pad, rocket and agency. `status_abbrev` is the value the interface sorts launches by. |
| `pads`, `agencies`, `rockets` | Reference data. Rockets are LL2's launcher configurations. |
| `sync_state` | Per-resource bookmarks, plus the row that acts as the sync lock |
| `sync_runs` | One row per sync run |

The column definitions are in `backend/app/models`.

### The seed database

A new install starts from `backend/seed_data/rocketglobe_seed.db` instead of a first sync, which would take hours at 15 requests an hour. There are two ways to refresh it:

- **Bring it up to date:** run a normal sync against a copy of it. Its bookmarks make that incremental, so it takes minutes.
- **Rebuild from scratch:** run `python tools/build_seed_snapshot.py --out seed_data/rocketglobe_seed.db` from `backend/`. It always targets the real LL2, waits out rate limits instead of failing, and resumes if interrupted. Expect it to take hours.

After a schema change, migrate the seed (`alembic upgrade head` with `DATABASE_URL` pointing at it) and VACUUM it, so new installs start on the current schema.

## Configuration

Copy `.env.example` (interface) and `backend/.env.example` (backend). Environment variables override `.env`, which overrides the defaults in `backend/app/core/config.py`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./rocketglobe.db` | The SQLite file. Release builds set their own. |
| `LL2_BASE_URL` | `https://ll.thespacedevs.com/2.3.0` | LL2 server; use lldev for experiments |
| `LL2_API_KEY` | empty | A Patreon key for a higher LL2 limit |
| `LL2_STATIC_RESOURCES_MIN_INTERVAL` | `604800` | Seconds between full reads of agencies, pads and rockets |
| `LL2_LAUNCHES_SYNC_WINDOW_DAYS` | `90` | How far back a first sync, with no bookmark, fetches launches |
| `LL2_EXISTING_DATA_LOOKBACK_HOURS` | `24` | Lookback when launches exist but the bookmark is missing (capped at 6 hours) |
| `LL2_ALLOW_PARTIAL_SYNC_ON_RATE_LIMIT` | `True` | End a rate-limited run as `partial` rather than `failed` |
| `LL2_SYNC_PAGE_LIMIT` | `100` | Page size; LL2's maximum is 100 |
| `ADMIN_TOKEN` | empty | Require this as `X-Admin-Token` on admin routes |
| `API_HOST`, `API_PORT` | `127.0.0.1`, `8000` | Where `run_backend.py` serves |
| `SQL_ECHO` | `False` | Log SQL statements |
| `SYNC_SUBPROCESS_INHERIT_STDERR` | `False` | Show sync output in the uvicorn terminal |

These rarely need changing:

- **Request pacing and retries:** `LL2_MIN_REQUEST_INTERVAL`, `LL2_MAX_RETRIES`, `LL2_MAX_WAIT_SECONDS`, `LL2_MAX_REQUEST_DURATION`, `LL2_BASE_BACKOFF` and `LL2_MAX_BACKOFF`.
- **Launch-specific versions of the same:** `LL2_LAUNCHES_MIN_REQUEST_INTERVAL`, `LL2_LAUNCHES_MAX_RETRIES`, `LL2_LAUNCHES_MAX_WAIT_SECONDS` and `LL2_LAUNCHES_MAX_REQUEST_DURATION`.

Their defaults are in `config.py`.

The interface reads two variables:

- `VITE_API_BASE_URL` (default `http://127.0.0.1:8000/api`);
- `VITE_ADMIN_TOKEN`, which must match `ADMIN_TOKEN`.

Vite reads `.env`, but the Tauri shell doesn't. For the backend to get the matching `ADMIN_TOKEN`, set it in the shell that starts the app.

The shell reads two variables of its own:

- `ROCKETGLOBE_DISABLE_BACKEND` starts no backend.
- `ROCKETGLOBE_FORCE_SPAWN_BACKEND` starts one even when port 8000 is taken. It only works in debug builds.

## Testing

**Frontend tests** use Vitest and sit next to the code as `*.test.ts(x)`. Build test data with `src/test/factories.ts`, and set up the store with `src/test/store.ts`. Anything that needs WebGL can't run under Vitest, so check it in the running app: the viewer, layers, camera and picking.

**Backend tests** use pytest. `tests/conftest.py` points the app at a throwaway database before anything imports it, so tests never touch yours. LL2 is faked by `tests/fake_ll2.py` behind the real client. A test queues the pages LL2 would return, sets the remaining quota, and checks which requests the sync made.

**CI** (`.github/workflows/ci.yml`) runs the checks from [Setup](#setup), the web build and the migrations. The web build includes the Cesium patch described under [Packaged builds](#packaged-builds), so a Cesium upgrade that would blank the released app fails CI first.

## Releasing

1. Bump `version` in `package.json` and `src-tauri/Cargo.toml`. `tauri.conf.json` reads it from `package.json`.
2. Commit and push, then push a tag `v<version>`.
3. `.github/workflows/release.yml` checks the tag matches the version, builds the signed installer, and publishes a GitHub release with it and `latest.json`.
4. Don't mark the release as a draft or pre-release. Installed apps look for `latest.json` under `releases/latest`.

To build an installer locally:

```powershell
bun run release:windows            # signed, as published; needs the signing key (below)
bun run release:windows:unsigned   # same installer without update signing, for testing
```

The installer lands in `src-tauri/target/release/bundle/nsis/`. A signed build also writes `latest.json` and a `.sig` file. Only the NSIS installer is built, so every install updates the same way. Never publish an unsigned installer: those installs can't update.

If you changed only `src-tauri/`, `bun run tauri build` is enough. It skips rebuilding the backend exe.

### Updates and the signing key

At startup, release builds check `releases/latest/download/latest.json`. If it lists a newer version, the app offers "Install now" or "Later". Installing:

1. downloads the installer;
2. stops the backend so its exe can be replaced;
3. runs the installer, which restarts the app.

Updates must be signed with the private key that matches `plugins.updater.pubkey` in `src-tauri/tauri.conf.json` (key ID `C4B629330C8930C1`):

- **Where it lives:** outside the repo, and in the repository secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
- **Building locally:** a signed build needs the same two as environment variables, holding the key's path or contents and its password. `.env` files aren't read for these.
- **If it's lost:** installed copies can never update again. Keep a backup.
- **Replacing it:** ship the new public key in a release signed with the old key first.

Installs of 0.3.0 and earlier have no updater, so they need one manual update.

## Packaged builds

Some things only break in an installed build, because `tauri dev` doesn't exercise them.

- **CORS:** the backend must allow the origin `http://tauri.localhost` (`allow_origins` in `backend/app/main.py`). Without it, every request succeeds on the backend, but the interface never sees the response.
- **CSP:** the release CSP (`app.security.csp` in `tauri.conf.json`) needs `'wasm-unsafe-eval'` and `blob:` in `script-src`. Cesium's geometry workers load their code from `blob:` URLs. Without this, pad markers draw but country outlines don't.
- **No `'unsafe-eval'`:** the CSP withholds it. Cesium bundles Knockout, which calls `eval("this")` on load and would leave the window blank. `scripts/patch-cesium-eval.mjs` rewrites that call after every `vite build`, and fails the build if Cesium's code changes shape. Cesium's other `eval`-style code is unreachable only because no 3D models load and every Cesium widget that uses `data-bind` is disabled (`src/features/globe/viewer/createViewer.ts`). Enabling one of those means granting `'unsafe-eval'` again.
- **Bundled files:** the backend exe and the seed are bundled from `src-tauri/resources/`, which is gitignored and filled by `bun run release:windows`. Their paths must match `resolve_backend_dir()` in `src-tauri/src/backend.rs`, or the app fails at launch with "Bundled backend executable not found".
- **Paths in the backend exe:** inside the PyInstaller-frozen exe, `__file__` points into a temporary folder. So the backend resolves the seed path from its working directory.
- **Single instance:** `tauri-plugin-single-instance` must stay the first plugin registered in `src-tauri/src/lib.rs`. Otherwise a second launch during the backend's slow first start opens a second app, whose backend fights the first for port 8000.

To debug the interface of an installed build:

1. Start it with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222` set.
2. Open http://127.0.0.1:9222/json in Chrome and attach to the listed target.
