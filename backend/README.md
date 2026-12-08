# EV Charging Planner backend

The Express API is a separate Node.js application with strict TypeScript and PostgreSQL. It serves database readiness, charging stations, forecasts, charging recommendations, and persistent reservations. Use Node.js 24 or later and npm.

## Set up Neon and run the API

1. In the Neon Console, create or select a project and choose a development branch and database. Select the database owner role or a role allowed to create tables in the `public` schema.
2. From `backend/`, run `npm ci` and copy `.env.example` to `.env`. Open **Connect** in the Neon Console and select the branch, compute, database, and role.
3. Copy the connection string with **Connection pooling** enabled to `DATABASE_URL`. Disable the toggle and copy the direct string for the same database to `DATABASE_URL_DIRECT`. Use `sslmode=verify-full` in the Neon strings and retain the other parameters. Keep both strings in the ignored `backend/.env` file. [Neon connection instructions](https://neon.com/docs/connect/connect-from-any-app)
4. Run the following commands from `backend/`.

```sh
npm run db:migrate
npm run db:seed
npm run dev
```

The migration tracks applied SQL files in `public.schema_migrations` and uses a PostgreSQL advisory lock and a transaction. The seed inserts three example UK stations and preserves any existing rows with the same IDs. Both commands use `DATABASE_URL_DIRECT`. The backend connects through `DATABASE_URL` with a five-connection pool and bounded connection and query waits. A local PostgreSQL database can use the same local connection URL for both variables. [Neon pooling](https://neon.com/docs/connect/connection-pooling) · [node-pg-migrate](https://github.com/salsita/node-pg-migrate)

| Variable                         | Purpose                                                                                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                   | Required by the API. Use the pooled connection string for Neon.                                                                                                                 |
| `DATABASE_URL_DIRECT`            | Required by migrations and seeding. Use the direct connection string for Neon.                                                                                                  |
| `PORT`                           | HTTP port. Defaults to `3000`.                                                                                                                                                  |
| `NODE_ENV`                       | `development`, `test`, or `production`. Defaults to `development`.                                                                                                              |
| `CORS_ORIGINS`                   | Comma-separated frontend origins such as `http://localhost:5173`. Development and test default to port 5173 on `localhost` and `127.0.0.1`. Set explicit origins in production. |
| `CARBON_INTENSITY_TIMEOUT_MS`    | Timeout per upstream attempt, including the response body. Defaults to `5000`.                                                                                                  |
| `FORECAST_CACHE_TTL_SECONDS`     | Fresh cache lifetime after a successful retrieval. Defaults to `1800`.                                                                                                          |
| `FORECAST_CACHE_MAX_AGE_SECONDS` | Maximum age for stale fallback. Defaults to `7200`. Set it equal to the TTL to disable stale fallback.                                                                          |
| `CHARGING_EFFICIENCY`            | Fraction of grid energy delivered to the battery in the departure planner. Defaults to `0.90` and accepts values greater than 0 through 1.                                      |

Use the exact browser origin in `CORS_ORIGINS`, including the port when it is non-default. Run `npm run build` followed by `npm start` to start the compiled API.

Set `TRUST_PROXY` to the comma-separated IPs or CIDR ranges of your reverse proxies. Leave it empty for direct access. The API applies per-IP limits of 120 requests per minute and 20 reservation writes per minute. Limits are held per process and return `429 RATE_LIMITED` with `Retry-After`.

## API and verification

| Endpoint                                   | Successful response                                                                                                                                                                                   |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/health`                          | `200` with `{ "status": "ok" }` when PostgreSQL answers a connectivity check. Returns `503` when the check fails.                                                                                     |
| `GET /api/charging-stations`               | `200` with a JSON array containing `id`, `name`, `location`, `power` in kW, `connector`, and `maintenance`. Maintenance is `null` or an ISO 8601 UTC period.                                          |
| `GET /api/energy-mix?startDate=YYYY-MM-DD` | `200` with three UK dates, daily averages and coverage, available half-hour readings, and forecast freshness. `startDate` is today's date in `Europe/London`.                                         |
| `GET /api/charging-windows/optimal`        | `200` with ranked windows for `duration` (1–6 elapsed hours), `startDate`, and exclusive `endDate`. Returns `422 NO_CHARGING_WINDOW` when the selected range lacks enough consecutive forecast slots. |

Errors use `application/problem+json` and include the request ID for correlation with structured logs. The forecast returns `502` for invalid provider responses, `503` when no forecast is available, and `504` after timeouts if no eligible cache is available. Reservation endpoints and their status codes are documented in the [OpenAPI document](./openapi.yaml). [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)

```sh
curl -fsS http://localhost:3000/api/health
curl -fsS http://localhost:3000/api/charging-stations
```

To verify in the browser, copy `frontend/.env.example` to `frontend/.env.local`, set `VITE_DATA_MODE=rest` and `VITE_API_BASE_URL=http://localhost:3000/api`, then run `npm run dev` from `frontend/`. Use `localhost` for both applications. Open `/charging-stations`, create a future booking, and confirm it persists after refreshing `/my-reservations`. Cancel it and check that the interval becomes available again.

## Carbon Intensity forecast

The client requests `/generation/{from}/{to}` from the current London midnight through the midnight after the third calendar day. The report includes complete half-hour slots ending at or before the current half-hour boundary plus 48 elapsed hours. This usually leaves the third date partially covered. For example, on a winter day at 08:15 in London, the horizon reaches 08:00 on the third date and that date can have up to 16 of 48 slots. The API reports the available and expected counts, coverage percentage and observed range. Temporal uses London day boundaries, so a full day has 46, 48, or 50 expected slots.

The upstream may include the half-hour preceding the requested date. The backend checks that each slot starts at or after the requested London midnight and ends at or before the range end. A slot from 23:30 to 00:00 London time is excluded, and the 00:00 to 00:30 slot is retained. The optimizer applies the same rule to the selected date range even when it reads from the shared cache. During British Summer Time, local midnight is 23:00 UTC on the preceding UTC date. Range comparisons use UTC instants. [NESO API documentation](https://carbon-intensity.github.io/api-definitions/#get-generation-from-to)

The client checks the response schema and filters out out-of-range, off-grid, and incorrectly sized slots. It sorts valid slots, coalesces identical duplicates, and discards conflicting duplicates. Averages use available slots, with all slots weighted equally. Biomass, nuclear, hydro, wind, and solar count as clean. The clean share is capped at 100% to absorb potential rounding in upstream shares. Missing values carry no weight. Empty days have `null` averages, and only complete days qualify for `cleanestDay`.

One in-memory entry is shared across requests for the current three-day range. Concurrent cache misses share one fetch. After expiration, a failed refresh can serve an eligible same-range entry with `forecast.status: stale`, its original `fetchedAt`, and `ageSeconds`. The cache invalidates when the date range changes, when explicitly cleared by the forecast service, or on server restart. Each process owns its own cache. The TTL is measured from retrieval because the generation endpoint does not publish an exact refresh boundary in its response headers or documentation.

The cache waits 30 seconds after a failed refresh before attempting the same range again. During that cooldown it serves an eligible stale forecast or returns the original upstream error.

The client retries transient network errors, attempt timeouts, HTTP 429, and HTTP 5xx up to twice. Backoff starts at 250 ms and doubles. `Retry-After` is honoured within the 2-second delay budget. For a longer requested delay, the client returns an error or the cache serves eligible stale data. Schema failures and other HTTP errors skip retries.

## Charging optimizer

The energy mix and optimizer use the same forecast cache. The query accepts tomorrow, the day after tomorrow, or both, with an exclusive `endDate` in `Europe/London`. Optimization uses UTC timestamps and a sliding sum of twice as many half-hour slots as requested hours. Each gap resets the sum. A window may cross midnight or a clock change while still covering the requested elapsed duration.

The highest average clean-energy share ranks first, with ties going to the earliest start. The API also returns up to three ranked, non-overlapping alternatives for the planner, along with coverage for the selected range and forecast freshness. The frontend shows the no-window response as its empty state. Upstream failures retain their separate error responses.

## Charge by Departure

Send a JSON request to `POST /api/charging-plans/recommendations` with a station ID, battery capacity in kWh, current and target charge percentages, and a future ISO 8601 departure time with an explicit UTC offset.

```json
{
  "stationId": "EV-001",
  "batteryCapacityKWh": 75,
  "currentSoC": 20,
  "targetSoC": 80,
  "departureTime": "2026-12-08T07:00:00Z"
}
```

Battery energy is capacity × (target − current) ÷ 100. Grid energy is battery energy divided by charging efficiency. Estimated active charging time is grid energy divided by the station’s rated power. The reserved duration rounds up to whole hours within the existing one-to-six-hour limit. Actual charging depends on vehicle limits, temperature and the charging curve. The model assumes constant rated power and a fixed efficiency.

The planner checks half-hour starts at the selected station. The full reservation must fit before departure and have complete carbon forecast coverage. Active bookings and maintenance block candidates. The earliest result has the first estimated completion time. The lower-emission result minimizes forecast emissions and uses the earliest completion to break ties.

GB national intensity is read from the provider’s separate `/intensity/{from}/{to}` forecast endpoint. The calculation multiplies grid energy used in each active interval, including any fractional interval, by forecast gCO₂/kWh and sums the result in kg CO₂. The average intensity is energy-weighted. Clean-energy share is optional and comes from the existing generation forecast. All emissions and savings are estimates. [NESO forecast API](https://carbon-intensity.github.io/api-definitions/#get-intensity-from-to)

The response includes the charging estimate, forecast horizon and coverage, both recommendations, and estimated savings when there is a reduction. A `200` with a reason and null recommendations indicates insufficient time, no available booking, or incomplete coverage. The service uses the existing 48-hour horizon and only evaluates periods with reported data. A departure beyond that horizon can still receive a recommendation inside it. Provider failures use the usual forecast problem responses, and stale data is identified in the response. [OpenAPI request and response schemas](openapi.yaml)

Planning does not create a reservation. The booking dialog fills in the station and period, and `POST /api/reservations` rechecks availability when the user confirms. Automated tests cover charging estimates, fractional intervals, forecast gaps, time zones, ranking and API validation. The full-stack browser test checks that a confirmed booking persists in PostgreSQL and changes subsequent recommendations.

## Reservations and anonymous sessions

| Endpoint                                       | Behavior                                                                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `GET /api/charging-stations/{id}/availability` | `200` with `{ availability, clean }` for explicit `start` and `end` timestamps.                                     |
| `GET /api/reservations`                        | `200` with the browser session's reservations. `?scope=schedule` also includes other sessions' active reservations. |
| `POST /api/reservations`                       | `201` with the booking for `{ stationId, start, duration }`. An overlap or station maintenance returns `409`.       |
| `PATCH /api/reservations/{id}`                 | `204` for `{ "cancelled": true }`. A different browser session receives `403`.                                      |

Bookings use elapsed durations from one to six hours. Both availability and the database use half-open `[start, end)` ranges. The `reservations_no_overlap` GiST exclusion constraint blocks overlapping active reservations on the same station, including concurrent writes. Adjacent reservations and simultaneous bookings on different stations are allowed. The cancellation timestamp removes the reservation from that constraint. The migration enables `btree_gist` and will fail if existing active rows overlap. [Neon `btree_gist` documentation](https://neon.com/docs/extensions/btree_gist) · [PostgreSQL range constraints](https://www.postgresql.org/docs/current/rangetypes.html#RANGETYPES-CONSTRAINT)

A first successful booking sets an opaque HttpOnly, SameSite=Lax cookie. Production adds Secure and uses a `__Host-` cookie. PostgreSQL stores the token hash and its one-year expiry. Creating a session and its first booking is atomic. The owner cookie is required for cancellation and owned listings. Losing the cookie or switching browsers loses access to past bookings, while the booked periods stay in the schedule. [Cookie attributes](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie)

For browser use, serve the apps on the same site, or proxy the API under the frontend origin. For separate origins on the same site, include the exact frontend origin in `CORS_ORIGINS`. The frontend sends credentials on reservation requests. The server requires JSON for writes, caps bodies at 8 KB, and rejects mutations from origins outside its allowlist. Public schedule rows contain booking periods, station IDs, and opaque reservation IDs. Available periods receive a time-weighted clean-energy estimate when the forecast covers the entire booking. New bookings store that estimate. Upcoming bookings without a stored estimate can show one from the current forecast. When data is missing or the provider is unavailable, the estimate is `null` and booking remains available.

## Architecture and tests

`create-app.ts` configures Express routes and middleware. `runtime.ts` validates runtime settings and wires up the pool and services. `app.ts` exports the configured Express app for Vercel, and `server.ts` manages the standalone listener. Controllers handle HTTP, services implement business rules, and repositories own SQL. Reservation writes and cancellation checks use parameterized statements and database constraints. Migration `002_reservation_integrity.sql` applies the session and overlap constraints to the existing schema.

```sh
npm run lint
npm run typecheck
npm run format:check
npm test
npm run test:coverage
npm run build
```

The Node test runner covers configuration, Express response contracts, CORS, and sanitized failures. Forecast tests mock upstream HTTP and control the clock to cover filtering, missing and duplicate slots, DST, retries, cache expiration and coalescing, and stale fallback. Optimizer tests cover each duration, ties, date boundaries, gaps, and cache reuse across endpoints. The coverage report lists modules loaded by those tests.

To run the PostgreSQL tests, provision a disposable local database or a dedicated Neon test branch and database. Set `TEST_DATABASE_URL` to its **direct** connection URL in an ignored `backend/.env.test` file or in your shell, then run `npm run test:db`. Use a role that can create schemas and install trusted extensions in that database. The suite creates and removes uniquely named test schemas and checks real migrations, seed idempotency, persisted reservations, session isolation, and concurrent conflict handling through the PostgreSQL repository. Run `npm run test:coverage:db` to include these tests in the coverage summary and `coverage/lcov.info`.

For the browser smoke test, start both applications with the REST settings above, set `EV_TEST_STAGE4_FRONTEND_URL` to the running frontend origin, and run `npm test -- tests/stage-four-live.spec.ts` from `frontend/`. Browser setup is documented in the [frontend README](../frontend/README.md).
