# EV Charging Planner

The planner shows the UK electricity generation forecast, finds the cleanest charging windows, and manages station reservations. The workspace uses React and Vite. Its Express API stores stations and reservations in PostgreSQL.

[Open the live EV Charging Planner](https://ev-charging-platform-omega.vercel.app/)

See the [backend setup](backend/README.md) for Neon, migrations, and seed data, and the [frontend setup](frontend/README.md) for local demo and REST modes.

## Additional Features Beyond the Recruitment Requirements

The recruitment brief requires a three-day UK energy mix view, a duration-based recommendation for the cleanest charging window, and reservation management with a calendar. The features below extend those workflows.

- **Energy Overview dashboard.** Brings the cleanest forecast day, the recommended three-hour window, and upcoming reservations together so drivers can plan from one screen.
- **Forecast analysis and coverage.** A half-hourly chart shows when the clean-energy share rises or falls. Day and source filters, three-day source averages, and coverage indicators help users compare forecasts and interpret incomplete data. The header flags stale forecasts and shows the last successful update time.
- **Availability-aware charging alternatives.** The planner shows ranked windows on a timeline with available charger counts. If the cleanest window has no available chargers, users can see an available alternative or search the forecast for another opening. Selecting an available window pre-fills the reservation time and duration.
- **Charge by Departure.** Select a station, enter battery capacity and current and target charge, and set a departure deadline. The planner estimates charging and booking time, then compares the earliest available window with the lowest-emission window, including potential CO₂ savings. Open either option in the booking form to confirm it. [Charging model and API](backend/README.md#charge-by-departure)
- **Interactive calendar controls.** Day, week, and month views, station filters, and overlays for maintenance and recommended charging periods help users spot conflicts and openings. The day view can open a pre-filled booking for a recommended window when a station is available.
- **Station comparison and booking preview.** Search stations or filter by location, then compare power, connectors, and current availability. The booking form checks the selected period for reservations and maintenance before confirmation.
- **Reservation board and search.** Group bookings by status or station, or search and filter the list to find a specific reservation quickly.
- **Reservation exports.** Download a booking as an iCalendar event (`.ics`) for a personal calendar or as a CSV record for a spreadsheet.
- **Polish and English interface.** Switch the interface language, including date and number formats. The browser remembers the choice between visits.
- **Light and dark themes.** Choose the appearance that is easier to read in your surroundings. The browser remembers the selected theme.
- **Local demo mode.** Try the forecast, planning, and reservation workflows with sample data without setting up a backend. Demo bookings reset on reload.

## Vercel deployment

Use two Vercel projects connected to this repository. For local verification, use Node.js 24.

| Project | Root Directory | Framework Preset | Production settings                                                                                              |
| ------- | -------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------- |
| API     | `backend`      | Express          | Set `DATABASE_URL` to the pooled Neon URL and `CORS_ORIGINS` to `https://ev-charging-platform-omega.vercel.app`. |
| Web     | `frontend`     | Vite             | Set `VITE_API_BASE_URL` to `/api` or leave it unset. Vite builds into `dist`.                                    |

Use the exact frontend origin in `CORS_ORIGINS` without a trailing slash. The [frontend rewrite](frontend/vercel.json) forwards `/api/*` to the API project under the frontend origin, so the browser can persist the anonymous reservation cookie. It also serves `index.html` on direct workspace links such as `/overview`. If your Vercel domains change, update the API rewrite destination and the allowed frontend origin.

The [backend Vercel config](backend/vercel.json) runs the TypeScript build and packages the compiled Express entrypoint from `dist/app.js`.

Apply migrations and seed the stations against your intended Neon database using the [backend instructions](backend/README.md#set-up-neon-and-run-the-api). `DATABASE_URL_DIRECT` is used by those local database commands. The running API uses `DATABASE_URL`.

After redeploying both projects, check that the [direct API health endpoint](https://ev-charging-platform-api.vercel.app/api/health) and [proxied health endpoint](https://ev-charging-platform-omega.vercel.app/api/health) both return `200` with `{"status":"ok"}`. Open the [workspace](https://ev-charging-platform-omega.vercel.app/overview) directly and refresh to verify the route. If the API returns a Vercel function error, open the backend project's **Logs** tab and look for the entry from `/api/health`.

## Testing

See [frontend verification](frontend/README.md#verification) and [backend architecture and tests](backend/README.md#architecture-and-tests) for commands specific to each app. The backend README also describes [third-day coverage, filtering at London midnight and forecast caching](backend/README.md#carbon-intensity-forecast).

| Suite                                     | Why it runs                                                                                                                                                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend Node tests                        | Check forecast normalization, cache coalescing, timeouts, DST, optimizer scoring, reservation validation, and Express response contracts with controlled time and HTTP fixtures.                          |
| Backend PostgreSQL tests                  | Exercise migrations, idempotent seeding, reservation ownership, and competing writes against database constraints.                                                                                        |
| Frontend Vitest and React Testing Library | Check forecast rendering and recovery, request deadlines, and error mapping using injected HTTP fixtures and controlled time.                                                                             |
| Playwright workspace tests                | Cover navigation, accessibility, localization, and booking workflows with predictable REST and demo fixtures.                                                                                             |
| Playwright full-stack tests               | Serve the production frontend and REST API with PostgreSQL and fixed forecasts. Verify overnight booking and cancellation, and confirm that a saved booking changes subsequent departure recommendations. |

Use Node.js 24 LTS for the full suite. Install dependencies and the browser from the repository root.

```sh
npm --prefix backend ci
npm --prefix frontend ci
cd frontend
npx playwright install chromium
cd ..
```

Run the checks that need only Node and the installed browser.

```sh
npm --prefix backend run test:coverage
npm --prefix frontend run test:coverage
npm --prefix frontend test
```

For the remaining suites, put the direct connection URL for a disposable PostgreSQL database or dedicated Neon test branch in `backend/.env.test` as `TEST_DATABASE_URL`, or export it in your shell. The test role needs to create schemas and install the trusted `btree_gist` extension. Test runs apply migrations and seed data in uniquely named schemas and drop their own schemas at teardown. Use a test database and credentials dedicated to this purpose.

```sh
npm --prefix backend run test:coverage:db
npm --prefix frontend run test:e2e
```

The [CI workflow](.github/workflows/ci.yml) starts a PostgreSQL service for each run, uses mock Carbon Intensity responses, runs formatting, lint, type checks, audits, tests, and builds, and uploads coverage artifacts. The older live browser smoke test is opt-in. The automated full-stack test provides repeatable station and booking coverage in CI.

### Coverage scope

- Backend coverage summarizes the source modules imported by the tests. The combined suite reports domain logic, the forecast client, Express routes, and PostgreSQL repositories. The separate server startup and migration/seed CLI entry points fall outside that total. The tests exercise their app, migration, and seed functions directly. Real connection failures during boot are outside the automated suite.
- Frontend coverage measures Vitest runs. Playwright exercises the reservation form, Calendar, and REST integration separately, so a zero in the Vitest report for those screens does not represent their browser coverage.
- The reports are available at `backend/coverage/lcov.info`, `frontend/coverage/lcov.info`, and `frontend/coverage/index.html`. The two backend coverage commands write to the same report. Run the combined suite last for the database-inclusive result.

## Security and reliability

- Express validates query parameters and reservation JSON, uses parameterized SQL, and sends consistent problem responses with a request ID. Logs record the method, status, duration, and request ID. Keep database credentials in server configuration. Vite settings are public.
- Reservation writes require JSON of at most 8 KB and accept only identity encoding. Browser origins are allowlisted. Cross-site requests without an Origin header are rejected. Cancellation requires the owning unexpired session. Production adds HTTPS-only host cookies and HSTS.
- Requests are limited per client IP and API process. The API accepts 120 requests per minute, including up to 20 reservation writes. Successful CORS preflights and readiness checks have separate handling. HTTP 429 responses provide a retry delay. Configure only the proxy IP addresses you control in `TRUST_PROXY` when deploying behind a reverse proxy.
- Carbon Intensity reads use per-attempt timeouts, bounded retries, shared in-flight requests, and a 30-second cooldown after a failed refresh. An eligible stale forecast retains its original retrieval timestamp. PostgreSQL reservation writes retry once after a confirmed serialization failure or deadlock. An interrupted write with an unknown outcome is resolved by refreshing the schedule.

## Screenshots

### Energy Overview

![Energy Overview dashboard](docs/overview.png)

### Energy Mix

![Energy Mix charts and source breakdown](docs/energy_mix.png)

### Charge by Departure

![Charge by Departure planner](docs/charge_by_departure.png)

### Create Reservation

![Create Reservation dialog](docs/create_reservation.png)
