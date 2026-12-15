# FarmTrack

A responsive, full-stack farm management workspace for recording field details, farming activities, crop income, expenses, and financial reports. Built by extending the original FarmTrack HTML/CSS/JavaScript project rather than migrating it to a new frontend framework.

## Features

- **Account authentication:** register, sign in and sign out. Passwords are salted and hashed with scrypt; expiring server-side sessions use HttpOnly, SameSite cookies.
- **Land management:** create, view, edit, search and delete land records (area, crop, soil type, irrigation, location and notes). Lands with linked ledger entries cannot be deleted until the entries are removed or reassigned.
- **Activity ledger:** record sowing, irrigation, fertilizing, harvesting, inspections, income and expenses. Edit/delete records, filter by date, land or type, and paginate results.
- **Dashboard and profit/loss:** server-calculated income, expenses and net profit, monthly cash-flow comparison, expense breakdowns and per-land profitability. Financial amounts are stored in integer paise (INR).
- **Reporting:** filtered CSV exports with spreadsheet formula-injection protection, plus private per-account records and parameterized SQL.
- **Existing data:** optional, explicit import of legacy browser localStorage land records into a signed-in account. Original browser data is not deleted.
- **Offline shell:** public HTML, CSS and JavaScript are cached so an offline screen is available. Account and financial records are never cached by the service worker. Reading live records and saving changes require a server connection. No offline write synchronization is claimed.

## Run locally

Install **Node.js 24+**. The application uses Node's built-in HTTP, crypto and SQLite modules, so it needs no npm runtime dependencies or separate database server.

```bash
npm start
```

Open **http://127.0.0.1:3000** and create an account. The database is created under `data/`. It persists across server restarts; no demo accounts or real user records are committed.

```bash
npm run dev      # auto-restart server
npm run check    # JavaScript syntax checks
npm test         # Node test runner: API/database and rendering/worker tests
```

Optional real-browser smoke test (Python 3.10+):

```bash
python -m pip install playwright==1.62.0
python -m playwright install chromium
python tests/browser_smoke.py
```

On Linux, use `python -m playwright install --with-deps chromium` if browser system libraries are missing. To use your installed Chromium executable, set `CHROMIUM_EXECUTABLE`. Set `FARMTRACK_SCREENSHOTS` to an output directory for screenshots. Browser tests use temporary synthetic accounts and a temporary SQLite database and do not touch real records.

## Architecture

```text
Browser
  HTML/CSS pages + shared JavaScript + service worker (public files only)
      | same-origin JSON REST API / session cookie
      v
Node.js HTTP server (server.mjs)
  input validation, authentication, authorization, static files
      |
      v
SQLite repository (src/db.mjs)
  users -> sessions; users -> per-user lands -> activity & financial entries
```

- `index.js` — shared UI, navigation, auth forms, CRUD, filters, reports and network status
- `dashboard.js` — accessible, data-driven dashboard charts and tables
- `src/domain.mjs` — validators, integer-paise conversion and CSV serialization
- `src/db.mjs` — relational schema, parameterized SQL, ownership-scoped queries, aggregate reporting
- `server.mjs` — static routes, JSON API, session handling, HTTP security headers
- `service-worker.js` — scope-specific public asset caching and network-first fallback
- `tests/` — automated API and database integration tests, rendering/worker tests and optional browser journey
- `.github/workflows/ci.yml` — syntax, Node test suite and Chromium browser smoke checks on pushes/PRs

### API overview

Authenticated routes determine owner identity from the server-side session; callers do not supply user IDs.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/health | Health check |
| POST | /api/auth/register | Create account and session |
| POST | /api/auth/login | Authenticate |
| POST | /api/auth/logout | Revoke current session |
| GET | /api/auth/me | Current user |
| GET, POST | /api/lands | List, create lands |
| GET, PUT, DELETE | /api/lands/:id | Read, update, remove own land |
| GET, POST | /api/entries | Filter/paginate, create entries |
| PUT, DELETE | /api/entries/:id | Update/remove own entry |
| GET | /api/summary | Totals, monthly, expense and land breakdowns |
| GET | /api/reports.csv | Export matching ledger records, up to 10,000 rows |

Filters are `land`, `from`, `to`, and `kind` (activity, income, expense). The entry list supports `page` and `limit`. Dates use YYYY-MM-DD; amounts use INR with at most two decimal places. Entries are date-based, not cash-basis accounting advice.

## Deployment

The repository includes a Dockerfile. For a local container:

```bash
docker build -t farmtrack .
docker run --rm -p 127.0.0.1:3000:3000 -v farmtrack-data:/app/data farmtrack
```

For a public deployment, use a Node.js or Docker host with **persistent storage** for the SQLite database; static-only hosting such as GitHub Pages will not execute the backend. Configure `HOST=0.0.0.0`, `PORT` to match the host, `DATABASE_PATH` on a persistent volume, `COOKIE_SECURE=1` and `APP_ORIGIN=https://your-actual-domain` when serving behind HTTPS. Keep database files outside the static allowlist and backup with SQLite-aware tools (or stop the server for a file-level backup).

This is a single-instance portfolio application. Before public production use, add monitored backups, account recovery/email verification, a shared rate limiter if running multiple instances, and independent security/load testing. No public deployment, user adoption, or benchmark is implied by the repository alone.

## License and data

Project source and sample/manual test data contain no private farm records. Use your own data only in an appropriately secured deployment.
