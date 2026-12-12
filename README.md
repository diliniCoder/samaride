# SamaRide: Fair Share Ride

Friends often share one tuk or taxi but get off at different places. The usual ways of
splitting the fare are unfair: an equal split makes the rider who gets off first pay for the
far end of the trip, and a split by distance ignores that the first part of the road was shared
and that some stops add a detour.

SamaRide splits a shared fare with the **Shapley value** from cooperative game theory. For each
group of riders it computes the cost of the shortest route that drops all of them (exact
Held-Karp routing), then charges each rider the **average extra fare they add over every order
in which the group could have formed**. This is the only split that

- adds up exactly to the fare (efficiency),
- charges riders with identical trips the same (symmetry),
- charges nothing to a rider who adds no cost (null player), and
- treats each part of the fare consistently (additivity).

The app shows each rider's share, what they would pay alone, how much they save, a comparison
with equal and distance splits, who was in the vehicle on each leg, and the full table of
extra costs for every join order, so the split can be checked by hand. A warning appears when
a detour makes sharing worse than riding alone for someone.

> Student project. SamaRide is not affiliated with any ride-hailing company; fare rates in
> `packages/fare-engine/src/fare.ts` are examples.

![Fair split for three riders](docs/sr-quote.png)

## Architecture

```
samaride/
├── packages/fare-engine   TypeScript library: Shapley value, Held-Karp routing, fares, rounding (no dependencies)
├── apps/api               Node.js + Express 5 REST API, Zod validation, Prisma + PostgreSQL, OpenAPI docs
└── apps/web               React 19 + Vite + Tailwind CSS 4 + React-Leaflet (OpenStreetMap)
```

| Concern | Choice |
|---|---|
| Language | TypeScript everywhere (strict, `noUncheckedIndexedAccess`) |
| API | REST, validated with Zod, documented with OpenAPI 3.1 at `/api/docs` |
| Storage | PostgreSQL through Prisma (repository pattern; in-memory repository for tests) |
| Road distances | OSRM (OpenStreetMap routing); falls back to straight-line x 1.3 if unavailable |
| Security | Helmet headers, rate limiting, CORS allow-list, request size limit, service area limited to Sri Lanka, no internal errors leaked |
| Tests | Vitest (engine, API, web helpers), Playwright end-to-end (desktop + mobile) |
| Delivery | Docker Compose (Postgres + API + Nginx web), GitHub Actions CI (lint, type-check, tests, e2e) |

## Run it

Requirements: Node.js 20+ (22 recommended); Docker Desktop for the database.

```bash
npm install                      # also builds the fare engine
docker compose up -d db          # PostgreSQL on localhost:5432
cp apps/api/.env.example apps/api/.env
npm run db:migrate -w @samaride/api   # create the tables
npm run dev                      # API on :4000, web on http://localhost:5173
```

No Docker? Leave `DATABASE_URL` empty in `apps/api/.env`: rides are then kept in memory.

Everything in containers: `docker compose up --build`, then open http://localhost:8080
(API docs: http://localhost:8080/api/docs).

## Test

```bash
npm test            # unit + API tests (Vitest)
npm run typecheck
npm run lint
npx playwright install chromium   # once
npm run test:e2e    # browser tests (starts API + web)
```

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Health check |
| GET | `/api/vehicles` | Vehicle types and fare schedules |
| POST | `/api/quotes` | Price a shared ride (not saved) |
| POST | `/api/rides` | Price and save a ride; returns its id |
| GET | `/api/rides/:id` | A saved ride (receipt links: `/ride/<id>?rider=<riderId>`) |

Example body for `/api/quotes`:

```json
{
  "vehicle": "tuk",
  "pickup": { "lat": 6.9022, "lng": 79.8607, "label": "University of Colombo" },
  "riders": [
    { "name": "Dilini", "dropoff": { "lat": 6.9147, "lng": 79.8778 } },
    { "name": "Kasun",  "dropoff": { "lat": 6.8649, "lng": 79.8997 } }
  ],
  "roundTo": 10
}
```

## How the split works

For riders N = {1..n}, let c(S) be the fare of the shortest route from the pickup that drops
every rider in S. Rider i pays

    φ_i = Σ over S ⊆ N\{i} of  |S|! (n-|S|-1)! / n!  ×  ( c(S ∪ {i}) − c(S) )

that is, the average of rider i's extra cost over all n! join orders. With 2 to 4 riders this
is computed exactly in well under a millisecond. Shares are rounded (Rs 1, 5 or 10) with the
largest-remainder method so they still add up to the fare.

## Limitations and next steps

- One shared pickup point; pooling riders with different pickups is the next step.
- Fare rates are examples; a real service would load them from configuration.
- The public OSRM demo server is for light use only; production would host OSRM itself.
