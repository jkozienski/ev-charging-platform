# EV Charging Planner backend

The Express API is a separate Node.js application with strict TypeScript and PostgreSQL. Stage 4 serves database readiness and the charging station list. Use Node.js 24 or later and npm.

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

| Variable              | Purpose                                                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | Required by the API. Use the pooled connection string for Neon.                                                                                                                 |
| `DATABASE_URL_DIRECT` | Required by migrations and seeding. Use the direct connection string for Neon.                                                                                                  |
| `PORT`                | HTTP port. Defaults to `3000`.                                                                                                                                                  |
| `NODE_ENV`            | `development`, `test`, or `production`. Defaults to `development`.                                                                                                              |
| `CORS_ORIGINS`        | Comma-separated frontend origins such as `http://localhost:5173`. Development and test default to port 5173 on `localhost` and `127.0.0.1`. Set explicit origins in production. |

Use the exact browser origin in `CORS_ORIGINS`, including the port when it is non-default. Run `npm run build` followed by `npm start` to start the compiled API.

## API and verification

| Endpoint                     | Successful response                                                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/health`            | `200` with `{ "status": "ok" }` when PostgreSQL answers a connectivity check. Returns `503` when the check fails.                                            |
| `GET /api/charging-stations` | `200` with a JSON array containing `id`, `name`, `location`, `power` in kW, `connector`, and `maintenance`. Maintenance is `null` or an ISO 8601 UTC period. |

Both endpoints accept requests without query parameters. Errors use `application/problem+json` and include the request ID for correlation with structured logs. See the [OpenAPI document](./openapi.yaml) and [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457).

```sh
curl -fsS http://localhost:3000/api/health
curl -fsS http://localhost:3000/api/charging-stations
```

To verify in the browser, copy `frontend/.env.example` to `frontend/.env.local`, set `VITE_DATA_MODE=rest` and `VITE_API_BASE_URL=http://localhost:3000/api`, then run `npm run dev` from `frontend/`. Open `/charging-stations` and confirm that `EV-001`, `EV-002`, and `EV-003` appear. During Stage 4, the page displays the stations with **Not verified** availability because the reservation schedule is still pending. Energy and reservation endpoints arrive in later stages.

## Architecture and tests

`app.ts` configures Express routes and middleware. `server.ts` validates runtime settings, wires up the pool and services, and manages the listener. Controllers handle HTTP, the station service maps records to the frontend contract, and repositories own SQL. The reservation table establishes the station relationship, an elapsed duration of one to six hours, and indexes for station and owner lookups. Overlap prevention and reservation ownership enforcement belong to Stage 7.

```sh
npm run lint
npm run typecheck
npm run format:check
npm test
npm run test:coverage
npm run build
```

The Node test runner covers configuration, Express response contracts, CORS, and sanitized failures without a database. The coverage report lists modules loaded by those tests.

To run the PostgreSQL tests, provision a disposable local database or a dedicated Neon test branch and database. Set `TEST_DATABASE_URL` to its **direct** connection URL in an ignored `backend/.env.test` file or in your shell, then run `npm run test:db`. Use a role that can create schemas in that database. The suite creates and removes a uniquely named test schema and checks real migrations, seed idempotency, constraints, and HTTP responses through the PostgreSQL repository.

For the browser smoke test, start both applications with the REST settings above, set `EV_TEST_STAGE4_FRONTEND_URL` to the running frontend origin, and run `npm test -- tests/stage-four-live.spec.ts` from `frontend/`. Browser setup is documented in the [frontend README](../frontend/README.md).
