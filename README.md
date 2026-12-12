# SamaRide: Fair Share Ride

Ride apps let you book a tuk or a car alone. SamaRide adds a **Share** option: people going the
same way ride together, and the fare is split fairly the moment each person gets on. Two rules
hold on every shared ride:

1. **Every passenger pays less than riding alone.**
2. **The driver earns at least the normal meter fare** for the route, plus a small fee for each extra pickup.

The idea came from a Facebook comment wishing a Sri Lankan ride app let strangers share a tuk and split the fare.

**Ride flow** (`/`): choose pickup and drop-off, pick a bike, tuk, mini car or car, then Solo or
Share (a bike has one passenger seat, so it is solo only). In a shared ride each stretch of road
costs the normal meter fare, split equally among the people in the vehicle at that time. A person
can join only if their pickup and stop are within 500 m of the route, nobody's ride gets more than
20% (and 1.5 km) longer, nobody's fare goes up and everyone on board saves money. The trip screen
shows the fare dropping as people get on. As in ride apps, you choose Cash or Online before the ride:
at your drop-off you pay the driver in cash, or pay online through the **PayHere sandbox** (Sri Lanka's
payment gateway in test mode, no real money). Without PayHere keys, Online is simulated. The trip
summary shows your part of each stretch, and **Your rides** (`/rides`) lists past rides on your device.

**Split a fare** (`/split`): friends already riding together from one pickup split the fare with
the **Shapley value** from cooperative game theory. For each group of riders it computes the cost
of the shortest route that drops all of them (exact Held-Karp routing), then charges each rider the
**average extra fare they add over every order in which the group could have formed**. This is the
only split that

- adds up exactly to the fare (efficiency),
- charges riders with identical trips the same (symmetry),
- charges nothing to a rider who adds no cost (null player), and
- treats each part of the fare consistently (additivity).

> Student project. SamaRide is not affiliated with any ride-hailing company. Drivers, other riders
> and payments are simulated. Tuk fares follow the Western Province meter rate from 24 March 2026
> (Rs 110 first km, Rs 90 per km after); bike, mini car and car rates are examples
> (`packages/fare-engine/src/fare.ts`).

![Fair split for three riders](docs/sr-quote.png)

## Architecture

```
samaride/
├── packages/fare-engine   TypeScript library: shared-ride pricing, Shapley value, Held-Karp routing, fares, rounding (no dependencies)
├── apps/api               Node.js + Express 5 REST API, Zod validation, Prisma + PostgreSQL, OpenAPI docs
├── apps/web               React 19 + Vite + Tailwind CSS 4 + React-Leaflet (OpenStreetMap)
└── evaluation             Simulation of thousands of rides checking both rules (npm run evaluate)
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
npm run evaluate    # 1,000 simulated rides per vehicle, writes evaluation/RESULTS.md
```

The fare engine's tests include the worked example below and 1,000 random rides per vehicle,
checking that every sharer pays less than riding alone, the driver earns at least the meter fare,
and the fares add up to the driver's pay. See [evaluation/RESULTS.md](evaluation/RESULTS.md) for the larger run.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Health check |
| GET | `/api/vehicles` | Vehicle types, seats, whether they can share, fare rates and their source |
| POST | `/api/trips/quote` | Solo fare for every vehicle and the most a shared seat can cost |
| POST | `/api/trips` | Book a solo or shared ride (co-riders simulated along the route) |
| GET | `/api/trips/:id` | A booked trip (trip and receipt page: `/trip/<id>`) |
| POST | `/api/trips/:id/payments` | Cash payment at drop-off (or simulated Online when PayHere is not set up), once per passenger |
| POST | `/api/trips/:id/payhere/checkout` | Signed form fields for PayHere's sandbox checkout page (hash made on the server) |
| POST | `/api/payhere/notify` | PayHere's server-to-server result; recorded only if `md5sig`, status, amount and currency all check out |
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

## How a shared ride is priced

Example on one road (tuk, stops 1 km apart): you get on at A going to H (7 km), Kasun gets on at B
going to E, and Nethmi gets on at D going to K.

| Stretch | km | Meter fare | On board | Each pays |
|---|---|---|---|---|
| A to B | 1 | Rs 110 | You | Rs 110 |
| B to D | 2 | Rs 180 | You, Kasun | Rs 90 |
| D to E | 1 | Rs 90 | You, Kasun, Nethmi | Rs 30 |
| E to H | 3 | Rs 270 | You, Nethmi | Rs 135 |
| H to K | 3 | Rs 270 | Nethmi | Rs 270 |

Kasun and Nethmi also pay Rs 30 each, the driver's fee for the extra pickup. Your fare drops from
Rs 650 (alone) to Rs 515 when Kasun gets on and Rs 365 when Nethmi gets on. Kasun pays Rs 150
instead of Rs 290 and Nethmi Rs 465 instead of Rs 650. The driver gets Rs 980, more than the
Rs 920 meter fare for the 10 km driven.

Splitting each stretch equally among the people on board is the Shapley value for a route that is
already fixed, so it fits the group split below. A newcomer is accepted only if nobody's price goes
up, which keeps both rules true as people join one by one.

## How the group split works

For riders N = {1..n}, let c(S) be the fare of the shortest route from the pickup that drops
every rider in S. Rider i pays

    φ_i = Σ over S ⊆ N\{i} of  |S|! (n-|S|-1)! / n!  ×  ( c(S ∪ {i}) − c(S) )

that is, the average of rider i's extra cost over all n! join orders. With 2 to 4 riders this
is computed exactly in well under a millisecond. Shares are rounded (Rs 1, 5 or 10) with the
largest-remainder method so they still add up to the fare.

## Online payment with the PayHere sandbox

Built from PayHere's [Checkout API docs](https://support.payhere.lk/api-&-mobile-sdk/checkout-api) and
[Sandbox & Testing](https://support.payhere.lk/sandbox-and-testing) page.

1. At the drop-off, the app asks the API for the checkout fields. The API makes
   `hash = UPPER(MD5(merchant_id + order_id + amount + currency + UPPER(MD5(merchant_secret))))`, so the
   secret never reaches the browser. The amount is the rider's share, as `1234.00`.
2. The browser posts the form to `https://sandbox.payhere.lk/pay/checkout`, where the rider pays with a
   PayHere test card.
3. PayHere calls `notify_url` (form-encoded). The API recomputes
   `md5sig = UPPER(MD5(merchant_id + order_id + payhere_amount + payhere_currency + status_code + UPPER(MD5(merchant_secret))))`,
   compares it in constant time, and records the payment only for `status_code` 2 with the exact fare in LKR.
   A repeated notification is recorded once.
4. PayHere sends the rider back to `/trip/<id>?payhere=return`. The page waits until the API has the payment.
   `return_url` carries no payment result, so the page never trusts it.

To turn it on, set `PAYHERE_MERCHANT_ID`, `PAYHERE_MERCHANT_SECRET` and `PUBLIC_API_URL` in `apps/api/.env`
(see `.env.example`). Keep them out of Git. PayHere can't reach `localhost`, so `PUBLIC_API_URL` must be a
public https address: the deployed API, or a tunnel to your laptop. The merchant secret is tied to the
domain you register in the PayHere portal, so register the domain the web app runs on.

## Limitations and next steps

- Other riders and drivers are simulated: there is no matching of real bookings or GPS.
- Online payment uses PayHere's sandbox only. The checkout uses demo contact details, since there are no rider accounts yet.
- The group split uses one shared pickup point.
- Fare rates are examples; a real service would load them from configuration.
- The public OSRM demo server is for light use only; production would host OSRM itself.
