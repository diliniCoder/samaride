# SamaRide evaluation

A separate check that the shared-ride rules hold, run on many rides instead of a few examples.

```bash
npm run evaluate          # 1,000 rides per vehicle, writes RESULTS.md and results.json
TRIPS=5000 npm run evaluate
```

It books every ride through the app's own code (`apps/api/src/trips.ts`), so the results describe the app,
not a copy of it. The run is seeded, so it gives the same numbers every time.

## What it checks

1. Every passenger who shares pays less than riding alone.
2. The driver earns at least the normal meter fare for the route they drive.
3. Each ride's fares add up exactly to what the driver gets.

It also reports how often someone joins, how much sharers save, how much longer the booker's ride gets,
and why people could not join.

## Using real trip lengths (Chicago)

The City of Chicago publishes ride-hail trips ("Transportation Network Providers - Trips") on its open data
portal. It does not say who rode together, so it is used only for realistic trip lengths; joins are still simulated.

1. Open the dataset on data.cityofchicago.org, filter to one day, and export it as CSV.
2. Save it as `evaluation/data/chicago-trips.csv` (it needs the `Trip Miles` column).
3. Run `npm run evaluate` again. The report then says it used the Chicago trip lengths.

The CSV is not committed (see `.gitignore`), because it is large and belongs to the City of Chicago.

## Rates

Tuk: Rs 110 for the first km and Rs 90 per km after, the Western Province meter rate from 24 March 2026.
Bike, mini car and car rates are examples. All rates live in `packages/fare-engine/src/fare.ts` with their source.
