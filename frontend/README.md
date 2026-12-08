# EV Charging Planner frontend

The React and TypeScript workspace lives in `frontend/`. Use Node.js 24 LTS and run the following commands from that directory.

```sh
npm ci
npm run dev
```

Vite prints the local URL. Deployments using this client-side router need to serve `index.html` for direct requests to workspace routes.

## Verification

```sh
npm run typecheck
npm run lint
npm run format:check
npm run build
npm run test:coverage
npx playwright install chromium
npm test
```

Playwright starts and stops its own Vite server. Set `PLAYWRIGHT_CHANNEL=msedge` to use an installed Microsoft Edge browser instead of Playwright's Chromium.

`npm run test:unit` runs Vitest without coverage. `npm run test:coverage` writes HTML and LCOV reports to `coverage/`. Run `npm run test:e2e` with the isolated `TEST_DATABASE_URL` described in the [root README](../README.md#testing) to test the production build against the Express API and PostgreSQL.

## Workspace

The workspace includes Energy Overview, Energy Mix, Charging Planner, Charging Stations, My Reservations, the Reservation Calendar, and Settings. Change the interface language or appearance in the header or Settings. The browser remembers both preferences.

Forecast periods and reservations use UK time (`Europe/London`). The API update time in the header and the Energy Overview chart labels use the time zone reported by the browser. Dates and numbers follow the selected language. API timestamps are ISO 8601 instants with an explicit offset. Charging durations are elapsed hours. Manual times that are skipped or repeated during a clock change require a different selection. A recommendation already identifies a specific instant. The calendar's Day view shows two complete UK dates so overnight reservations can be inspected.

## Data modes

The development server starts in **Demo data** mode without an environment file or a backend. The forecast is synthetic and today deliberately has one missing half-hour interval. Demo bookings use an in-memory schedule that resets on a full reload.

On the Charging Planner page, **Charge by Departure** uses REST mode and the live carbon intensity forecast. Select one station, enter battery capacity and current and target charge, then choose a departure date and time in Europe/London. Compare estimated completion times and emissions, and open a recommendation in the existing reservation dialog to confirm the booking. The duration-based planner remains available in both data modes.

The backend serves the energy mix, charging recommendations, charging stations, and persistent reservations. Follow the [backend setup](../backend/README.md) to start it with PostgreSQL. Copy `.env.example` to `.env.local`, set `VITE_DATA_MODE=rest`, configure `VITE_API_BASE_URL`, and restart Vite. Use an HTTP(S) URL or a path served by a same-origin proxy. For local REST reservations, use the same hostname for both apps, such as frontend `http://localhost:5173` and backend `http://localhost:3000`. Add the frontend origin to `CORS_ORIGINS` for the backend. All Vite environment variables are public browser configuration.

Production builds always use REST. Set `VITE_API_BASE_URL` when running `npm run build` if the deployed API uses a different origin or prefix. The default is `/api` on the frontend origin. With separate origins, serve both apps on the same site so the anonymous reservation cookie can be sent.

The Charging Stations page can show the live station list while the reservation schedule is unavailable. Availability is marked **Not verified** and the reserve action is disabled until a schedule loads. The first successful booking sets an anonymous owner cookie, which allows the same browser to see and cancel its bookings after a reload.

Forecast reads refresh every half hour in REST mode. The Energy API indicator marks stale data and shows the server's last successful retrieval time, including after a later request fails. The third London date usually has partial coverage because the backend forecast horizon is 48 hours. Partial days show available and expected interval counts, coverage percentage, and the range of available data. The overview chart leaves gaps for missing intervals and plots reported zeros. [Backend forecast and cache behavior](../backend/README.md#carbon-intensity-forecast)

REST requests have a 25-second deadline. If a write cannot be confirmed, refresh the schedule before trying again. The app preserves confirmed changes while the schedule reloads and shows an error if that refresh fails. Ownership depends on the browser receiving and retaining its session cookie after the first booking.

To check the workflow against a running backend, start at `/energy-mix` and look for the interval counts on an incomplete day. Open `/charging-planner`, choose a duration, and reserve a station from the recommendation. Check the booking in `/my-reservations` and `/reservation-calendar`, reload, then cancel it. The booking should remain in your list as cancelled and disappear from the station's calendar.

### REST contract

The base URL includes the API prefix. The following paths are relative to that base. Dates are UK calendar dates in `YYYY-MM-DD` format.

| Method and path                            | Request and successful response                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /energy-mix`                          | `startDate` is the first of three days. Returns `{days, average, cleanestDay, intervals}`. Each day has `day`, `mix`, `clean`, `reportedIntervals` and `expectedIntervals`. Each interval has `start`, `clean` and `mix`. A generation mix object uses `wind`, `nuclear`, `solar`, `hydro`, `biomass`, `gas`, `coal`, `imports` and `other` as keys. Percentage values are numbers from 0 to 100. Use `null` for missing values and `[]` when no rows or intervals are available. |
| `GET /charging-windows/optimal`            | Accepts `duration` from 1 to 6, `startDate`, and exclusive `endDate`. Returns the best window and up to three alternatives with `start`, `end`, `clean`, `duration`, forecast freshness, and range coverage. `422 NO_CHARGING_WINDOW` produces the planner's empty state.                                                                                                                                                                                                         |
| `GET /charging-stations`                   | Returns station objects with `id`, `name`, `location`, `power` in kW, `connector` (`CCS2` or `Type 2`), and `maintenance` (`null` or `{start, end}`).                                                                                                                                                                                                                                                                                                                             |
| `GET /reservations?scope=schedule`         | Returns reservation objects with `id`, `stationId`, `start`, `end`, `duration`, `clean` (number or null), `owner` (`self` or `other`), and `cancelled`. Include all blocking periods in the schedule. Other-user rows only need opaque IDs and the fields required to display the reservation period.                                                                                                                                                                             |
| `GET /charging-stations/{id}/availability` | Accepts ISO `start` and `end` timestamps. Returns `{availability, clean}` with an availability of `available`, `occupied`, or `unavailable`. Use `null` if no clean-energy estimate is available.                                                                                                                                                                                                                                                                                 |
| `POST /reservations`                       | Accepts `{stationId, start, duration}`. Returns the confirmed reservation with `201`. A booking conflict returns `409`.                                                                                                                                                                                                                                                                                                                                                           |
| `PATCH /reservations/{id}`                 | Accepts `{cancelled: true}`. Returns the cancelled reservation with `200` or an empty `204` response.                                                                                                                                                                                                                                                                                                                                                                             |

Identifiers start with an alphanumeric character and may contain hyphens and underscores. Schedule availability uses half-open periods `[start, end)`. The backend owns authorization, overlap detection, forecast calculations, and durable writes. The frontend validates payloads, refreshes the schedule after confirmed writes, and never retries a write automatically.

The energy mix endpoint uses today's London date for `startDate`. The optimizer accepts tomorrow, the day after tomorrow, or both. Its ranked array remains compatible with existing consumers of `start`, `end`, and `clean`. Playwright checks REST behavior against controlled responses. [OpenAPI contract](../backend/openapi.yaml)
