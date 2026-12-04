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

## Stage 1 scope

The application has a shared light workspace, seven placeholder routes, sidebar navigation, and a reusable dialog. The global reservation action opens the dialog shell. The Energy API indicator shows that no connection is configured. The theme and language controls are disabled at this stage.

The shell follows the Stitch HTML exports under `stitch_ev_charging_planner_ui/`. The frontend uses shared CSS tokens and bundles Inter and Lucide assets locally.
