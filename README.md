# SamaRide: Fair Share Ride

[![Tests](https://github.com/diliniCoder/samaride/actions/workflows/ci.yml/badge.svg)](https://github.com/diliniCoder/samaride/actions/workflows/ci.yml)

SamaRide is a ride app idea with one extra button: **Share**. People going the same way ride
together, and the fare is split fairly the moment each person gets on. Two rules hold on every
shared ride:

1. **Every passenger pays less than riding alone.**
2. **The driver earns at least the normal meter fare** for the route, plus a small fee for each extra pickup.

**Live demo:** https://samaride-beta.vercel.app (API docs: https://samaride-beta.vercel.app/api/docs)

> Student portfolio project. SamaRide is not affiliated with any ride-hailing company. Drivers and
> the other riders are simulated, and the app takes no payments. Tuk fares follow the Western
> Province meter rate from 24 March 2026 (Rs 110 first km, Rs 90 per km after); bike, mini car and
> car rates are examples (`packages/fare-engine/src/fare.ts`).

## Case study

### The problem

In Sri Lanka a tuk is often the easiest way to get somewhere, but riding alone is expensive, and
people already share tuks informally with friends going the same way. Ride apps only let one
person book a vehicle. When strangers do share, nobody knows a fair price: the person who got on
first feels they are paying for everyone, and the driver worries about losing money on the detour.

### Where the idea came from

The idea came from a comment on Facebook: someone wished their ride app let strangers share a tuk
and split the fare. SamaRide is my answer to that comment. It does not copy any app's brand or
design; it shows how a Share option could work inside a normal booking flow.

### Who it is for

- **Riders** who travel short city trips and want to pay less without bargaining.
- **Drivers** who need to know a shared ride never pays less than the meter.
- **Friends riding together** who want to split one fare fairly at the end (the Split a fare tool).

### What I built

**Ride flow** (`/`): choose pickup and drop-off on the map, pick a bike, tuk, mini car or car,
then Solo or Share. A bike has one passenger seat, so it is solo only; a tuk takes 3 passengers,
and a mini car and a car take 4. The trip screen shows your fare dropping as people get on, and you
can cancel before the ride starts. At your stop you get a **slip** with your share, how much you
saved against riding alone, and how it was worked out. A **driver's view** (`/trip/<id>/driver`)
shows how the driver's total adds up from each stretch of road. **Your rides** (`/rides`) keeps
your slips on your device.

**Split a fare** (`/split`): friends already riding together from one pickup split the fare with
the **Shapley value** from cooperative game theory (explained below).

### Design decisions

- **Split each stretch of road, not the whole trip.** Each stretch costs the normal meter fare,
  split equally among the people on board at that time. This is easy to explain on a slip and it
  is the Shapley value for a fixed route, so it is provably fair.
- **A newcomer can join only if nobody loses.** Their pickup and stop must be within 500 m of the
  route, nobody's ride may get more than 20% (and 1.5 km) longer, nobody's fare may go up, and
  everyone on board must save at least Rs 2. This keeps both rules true as people join one by one.
- **No payments in the app.** I first built cash, card and a payment gateway sandbox, then took
  them out. Riders already settle with the driver at the stop, and handling money would bring
  refunds and disputes that a student project cannot handle responsibly. Each rider gets a slip
  instead.
- **Shares are rounded to whole rupees** with the largest-remainder method, so they still add up
  exactly to what the driver is owed.
- **Free map services.** OpenStreetMap tiles and OSRM road distances, with a straight-line
  estimate (x 1.3) if routing is down, so the app still works.

### Usability review and fixes

I reviewed every screen against usability heuristics and accessibility basics on desktop and
phone, then fixed what I found:

- A bottom tab bar on phones, so the main pages are one tap away.
- A Cancel ride button before the trip starts, so a booking can be undone.
- The vehicle list shows the most a shared seat can cost, not only the solo fare.
- Every input has a proper label, errors are announced to screen readers, and buttons are at
  least 44 px for touch.
- Dates are shown in a local, readable format on slips, history and receipts.
- A "You saved Rs X" badge on the slip, next to the struck-out solo price.
- One consistent card, button and input style across all pages.

### Results

I simulated 1,000 rides per vehicle in Colombo through the same code the app uses
([evaluation/RESULTS.md](evaluation/RESULTS.md)):

| Vehicle | Someone joined | Sharer saving (median) | Driver earns over meter (median) | Rules broken |
|---|---|---|---|---|
| Tuk | 98.4% | 48.4% | +13% | 0 |
| Mini car | 99% | 61.5% | +13.4% | 0 |
| Car | 98.4% | 62.4% | +13.8% | 0 |

Both rules held on every one of the 3,000 shared rides. Co-riders are simulated, so real demand
would decide how often a ride is actually shared.

#### On real ride-sharing demand (Chicago)

No public Sri Lankan ride-hail trip data exists, so I tested the matching and the fare rules on real
demand from the City of Chicago's open ride-hail data: all **5,348 riders who agreed to share** on a
weekday morning (16 Oct 2019, 7-10 am). The app's own fare engine decided who could ride together
([evaluation/CHICAGO_RESULTS.md](evaluation/CHICAGO_RESULTS.md)):

| Vehicle | Riders who shared | Vehicle-km saved | Sharer saving (median) | Equal split: sharers who would pay more than riding alone | SamaRide rules broken |
|---|---|---|---|---|---|
| Tuk (3 seats) | 77.4% | 25.7% | 38.7% | 28.9% | 0 |
| Car (4 seats) | 80% | 28.9% | 45.9% | 26.7% | 0 |

- Splitting each shared fare **equally** would have made about **1 in 4 sharers pay as much as or more
  than riding alone**. With SamaRide's split, nobody did, and every driver earned at least the meter.
- Limits: Chicago is not Colombo; places are area centres and roads are estimated, so the share rate
  is an upper estimate (Uber/Lyft actually matched 66% of these riders).

### What I learned

- Fairness has to be defined before it can be coded. Writing the two rules first made every later
  decision (who may join, how to round) a yes or no question.
- Removing a feature can improve a product. Taking payments out made the app simpler and safer.
- Tests that check the rules on thousands of random rides found edge cases that hand-made examples
  missed.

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
| Delivery | Vercel (web + API as one serverless function) with Neon Postgres; Docker Compose for local; GitHub Actions CI (lint, type-check, tests, e2e) |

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

## Put it live (free)

The repo deploys to [Vercel](https://vercel.com) as one project: the web app is served as static
files and the API runs as one serverless function (`api/index.mjs`). Trips are stored in a free
[Neon](https://neon.com) Postgres database.

1. In Vercel, **Add New Project** and import this repository. Leave the settings as they are:
   `vercel.json` sets the build.
2. In the project's **Storage** tab, create a Neon Postgres database and connect it to the project.
   This adds `DATABASE_URL`.
3. **Deploy** (or redeploy). The build creates the database tables, then builds the API and the web app.

If the database is missing, the build stops with a message saying so.

## Running the tests

You need Node.js 20 or newer. No database is needed: the tests use an in-memory store.

```bash
npm install     # also builds the fare engine
npm test        # 88 tests: fare engine, API and web helpers
```

What the 88 tests check:

- **Fare engine (42):** the worked example below, meter fares and rounding (shares always add up
  to the fare), who may join a shared ride, the Shapley split, and 1,000 random rides per vehicle
  checking that every sharer pays less than riding alone and the driver earns at least the meter fare.
- **API (29):** booking solo and shared rides, saving them and reading them back, input checks,
  places outside Sri Lanka, unknown ids, road routing with a fallback, the rate limit and the
  production settings.
- **Web (17):** the trip, ride history and formatting helpers behind the screens.

More checks:

```bash
npm run typecheck
npm run lint
npx playwright install chromium   # once
npm run test:e2e    # 13 browser tests on desktop and phone: book, ride, slip, cancel, driver's view, split
npm run evaluate    # 1,000 simulated rides per vehicle, writes evaluation/RESULTS.md
npm run evaluate:chicago  # real Chicago ride-sharing demand, writes evaluation/CHICAGO_RESULTS.md
```

GitHub Actions runs the lint, type checks, all tests and the browser tests on every push to
`main` and every pull request; the badge at the top shows the latest result. See
[evaluation/RESULTS.md](evaluation/RESULTS.md) for the larger simulation.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Health check |
| GET | `/api/vehicles` | Vehicle types, seats, whether they can share, fare rates and their source |
| POST | `/api/trips/quote` | Solo fare for every vehicle and the most a shared seat can cost |
| POST | `/api/trips` | Book a solo or shared ride (co-riders simulated along the route) |
| GET | `/api/trips/:id` | A booked trip, used by the slip (`/trip/<id>`) and the driver's view (`/trip/<id>/driver`) |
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

![Fair split for three riders](docs/sr-quote.png)

For riders N = {1..n}, let c(S) be the fare of the shortest route from the pickup that drops
every rider in S. Rider i pays

    φ_i = Σ over S ⊆ N\{i} of  |S|! (n-|S|-1)! / n!  ×  ( c(S ∪ {i}) − c(S) )

that is, the average of rider i's extra cost over all n! join orders. With 2 to 4 riders this
is computed exactly in well under a millisecond. Shares are rounded (Rs 1, 5 or 10) with the
largest-remainder method so they still add up to the fare.

## Limitations and next steps

- Other riders and drivers are simulated in the app: there is no matching of real bookings or GPS.
  The matching rules were tested offline on real Chicago demand, not on Sri Lankan trips.
- SamaRide handles no money on purpose: riders settle with the driver, so there are no refunds or
  disputes to handle. In a real product, payment would sit after the slip: each rider pays their own
  share through a local gateway such as PayHere, with the server signing the request and recording a
  payment only from the gateway's signed confirmation.
- The group split uses one shared pickup point.
- Fare rates are examples; a real service would load them from configuration.
- The public OSRM demo server is for light use only; production would host OSRM itself.
