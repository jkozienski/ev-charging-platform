# EV Charging Planner frontend

The React and TypeScript workspace lives in `frontend/`. Run the following commands from that directory.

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
npx playwright install chromium
npm test
```

Playwright starts and stops its own Vite server. Set `PLAYWRIGHT_CHANNEL=msedge` to use an installed Microsoft Edge browser instead of Playwright's Chromium.

## Demo workspace

Stage 2 includes Energy Mix, Charging Planner, Charging Stations, My Reservations (list and board), and the Reservation Calendar. The header, planner, station table, and calendar can open the same booking dialog. The header labels the data as **Demo data**. Creating or cancelling a reservation changes an in-memory demo schedule across workspace pages. A full reload resets that schedule. Energy Overview, language and theme settings, and REST integration are deferred.

Energy reports use synthetic half-hour intervals anchored to the current UK date. Today deliberately has one missing interval so the incomplete-forecast state can be checked. The schedule includes sample completed, active, upcoming, cancelled, and other-user reservations. One station is under maintenance. Forecast and reservation interfaces are in `src/services/contracts.ts`, and the implementations are in `src/mocks/`.

The workspace displays UK time (`Europe/London`) and models bookings as ISO 8601 instants. Durations are elapsed hours. Manual times that are skipped or repeated during a clock change require a different selection. A recommended window already identifies a specific instant. The calendar's Day view shows two complete local dates so overnight reservations can be inspected.

The screens follow the Stitch HTML exports under `stitch_ev_charging_planner_ui/`. The frontend uses shared CSS tokens and bundles Inter and Lucide assets locally.
