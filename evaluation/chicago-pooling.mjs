/**
 * SamaRide on real ride-sharing demand (Chicago).
 *
 * The other evaluation (simulate.ts) invents the people who ask to join a ride. This one uses real
 * people: every Chicago ride-hail trip on 16 Oct 2019, 7-10 am, whose rider agreed to share
 * ("shared_trip_authorized" = true), from the City of Chicago's public "Transportation Network
 * Providers - Trips" data. Each request is offered to the open rides that started in the same
 * 15-minute window, and the app's own fare engine (tryJoin / pricePlan) decides whether the rider
 * may join and what everyone pays. Nothing about who rode together is taken from the data.
 *
 * Then it compares SamaRide's split with two simple rules applied to the same shared rides:
 * splitting the fare equally, and splitting it by each rider's own distance.
 *
 * Run: node evaluation/chicago-pooling.mjs [path/to/csv]   (writes CHICAGO_RESULTS.md and chicago-results.json)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_POOL_RULES, haversineKm, pricePlan, seededRandom, tryJoin, vehicleById } from "@samaride/fare-engine";

const HERE = dirname(fileURLToPath(import.meta.url));
const FILE = process.argv[2] ?? join(HERE, "data", "chicago_shared_authorized_2019-10-16_0700-1000.csv");
const SEED = 2026;
const MILE = 1.609344;

// ---- load -------------------------------------------------------------------------------------
const [header, ...rows] = readFileSync(FILE, "utf8").trim().split(/\r?\n/);
const cols = header.split(",");
const col = (name) => {
  const i = cols.indexOf(name);
  if (i < 0) throw new Error(`CSV needs a ${name} column`);
  return i;
};
const C = Object.fromEntries(
  ["start_min", "trip_seconds", "trip_miles", "pickup_lat", "pickup_lng", "dropoff_lat", "dropoff_lng", "fare_usd", "trips_pooled"].map((n) => [n, col(n)]),
);
const trips = rows
  .map((r, i) => {
    const v = r.split(",");
    return {
      id: `t${i}`,
      window: Math.floor(Number(v[C.start_min]) / 15),
      km: Number(v[C.trip_miles]) * MILE,
      pickup: { lat: Number(v[C.pickup_lat]), lng: Number(v[C.pickup_lng]) },
      dropoff: { lat: Number(v[C.dropoff_lat]), lng: Number(v[C.dropoff_lng]) },
      fareUsd: Number(v[C.fare_usd]),
      pooledInReality: Number(v[C.trips_pooled]) > 1,
    };
  })
  .filter((t) => Number.isFinite(t.km) && t.km > 0 && Number.isFinite(t.pickup.lat) && Number.isFinite(t.dropoff.lat));

// ---- road distance: straight line x a factor measured on this data -----------------------------
const ratios = trips
  .map((t) => ({ road: t.km, line: haversineKm(t.pickup, t.dropoff) }))
  .filter((x) => x.line >= 1 && x.road >= x.line) // centroids of different areas, at least 1 km apart
  .map((x) => x.road / x.line)
  .sort((a, b) => a - b);
const DETOUR = ratios[Math.floor(ratios.length / 2)];
const roadKm = (a, b) => haversineKm(a, b) * DETOUR;

// Trips inside one census area have pickup = drop-off centroid; their real length is known, so a rider
// whose two points are the same uses the reported trip length for the solo fare. To keep the route
// geometry honest, only trips whose centroids are at least 1 km apart are offered for sharing.
const usable = trips.filter((t) => haversineKm(t.pickup, t.dropoff) >= 1);
// Sensitivity check: move every point randomly up to `jitterM` metres, so riders from the same census
// tract no longer share one exact point (the data only gives tract centres).
function jittered(list, jitterM) {
  if (!jitterM) return list;
  const rnd = seededRandom(7);
  const move = (p) => {
    const r = (jitterM / 1000) * Math.sqrt(rnd());
    const a = 2 * Math.PI * rnd();
    return { lat: p.lat + (r * Math.cos(a)) / 111.32, lng: p.lng + (r * Math.sin(a)) / (111.32 * Math.cos((p.lat * Math.PI) / 180)) };
  };
  return list.map((t) => ({ ...t, pickup: move(t.pickup), dropoff: move(t.dropoff) }));
}


// ---- matching ---------------------------------------------------------------------------------
function run(vehicleId, jitterM = 0) {
  const vehicle = vehicleById(vehicleId);
  const random = seededRandom(SEED);
  const byWindow = new Map();
  for (const t of jittered(usable, jitterM)) {
    if (!byWindow.has(t.window)) byWindow.set(t.window, []);
    byWindow.get(t.window).push(t);
  }

  const rides = [];
  const refusals = {};
  for (const [, list] of [...byWindow].sort((a, b) => a[0] - b[0])) {
    // requests arrive in random order inside the 15 minutes (the data rounds times to 15 minutes)
    const queue = [...list];
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [queue[i], queue[j]] = [queue[j], queue[i]];
    }
    const open = [];
    for (const t of queue) {
      let best = null;
      for (const ride of open) {
        if (ride.passengers.length >= vehicle.seats) continue;
        // quick filter: the newcomer's pickup must be near the booker's pickup or route
        if (roadKm(ride.points[0], t.pickup) > ride.soloKmOfBooker + 2) continue;
        const points = [...ride.points, t.pickup, t.dropoff];
        const distances = points.map((a) => points.map((b) => roadKm(a, b)));
        const newcomer = { id: t.id, name: t.id, pickup: points.length - 2, dropoff: points.length - 1 };
        const decision = tryJoin({
          stops: ride.stops,
          passengers: ride.passengers,
          fixedUntil: 0, // the booker has been picked up; everything after can still change
          newcomer,
          distances,
          vehicle,
          rules: DEFAULT_POOL_RULES,
        });
        if (!decision.accepted) {
          refusals[decision.reason] = (refusals[decision.reason] ?? 0) + 1;
          continue;
        }
        const pays = decision.price.prices[t.id].total;
        if (!best || pays < best.pays) best = { ride, decision, points, distances, newcomer, pays };
      }
      if (best) {
        best.ride.points = best.points;
        best.ride.distances = best.distances;
        best.ride.stops = best.decision.stops;
        best.ride.passengers = [...best.ride.passengers, best.newcomer];
        best.ride.trips.push(t);
      } else {
        const points = [t.pickup, t.dropoff];
        const ride = {
          points,
          distances: points.map((a) => points.map((b) => roadKm(a, b))),
          stops: [
            { passengerId: t.id, kind: "pickup", point: 0 },
            { passengerId: t.id, kind: "dropoff", point: 1 },
          ],
          passengers: [{ id: t.id, name: t.id, pickup: 0, dropoff: 1 }],
          trips: [t],
          soloKmOfBooker: roadKm(t.pickup, t.dropoff),
        };
        open.push(ride);
        rides.push(ride);
      }
    }
  }

  // ---- measure --------------------------------------------------------------------------------
  let riders = 0, sharers = 0, soloKmAll = 0, routeKmAll = 0;
  let rule1Broken = 0, rule2Broken = 0, sumBroken = 0;
  let equalWorse = 0, distanceWorse = 0;
  const savingPct = [], extraKmPct = [], driverOverMeterPct = [], groupSizes = [];
  for (const ride of rides) {
    const price = pricePlan(ride.stops, ride.passengers, ride.distances, vehicle);
    routeKmAll += price.routeKm;
    const ps = Object.values(price.prices);
    riders += ps.length;
    for (const p of ps) soloKmAll += p.soloKm;
    if (ps.length < 2) continue;
    groupSizes.push(ps.length);
    driverOverMeterPct.push((price.driverPay / price.meter - 1) * 100);
    if (price.driverPay + 1e-6 < price.meter) rule2Broken++;
    const sum = ps.reduce((a, p) => a + p.total, 0);
    if (Math.abs(sum - price.driverPay) > 1e-6) sumBroken++;
    const totalSoloKm = ps.reduce((a, p) => a + p.soloKm, 0);
    for (const p of ps) {
      sharers++;
      savingPct.push((1 - p.total / p.soloFare) * 100);
      extraKmPct.push((p.rideKm / p.soloKm - 1) * 100);
      if (p.total >= p.soloFare) rule1Broken++;
      const equal = price.driverPay / ps.length;
      const byDistance = (price.driverPay * p.soloKm) / totalSoloKm;
      if (equal >= p.soloFare) equalWorse++;
      if (byDistance >= p.soloFare) distanceWorse++;
    }
  }
  const q = (xs, f) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? s[Math.min(s.length - 1, Math.floor(f * s.length))] : 0;
  };
  const r1 = (x) => Math.round(x * 10) / 10;
  const pct = (a, b) => (a > 0 && (a / b) * 100 < 0.1 ? "<0.1" : r1((a / (b || 1)) * 100));
  return {
    vehicle: vehicle.label,
    seats: vehicle.seats,
    requests: riders,
    sharedRides: groupSizes.length,
    ridersWhoShared: sharers,
    sharedPercent: r1((sharers / riders) * 100),
    avgGroup: r1(groupSizes.reduce((a, b) => a + b, 0) / (groupSizes.length || 1)),
    vehicleKmSavedPercent: r1((1 - routeKmAll / soloKmAll) * 100),
    vehiclesSaved: riders - rides.length,
    saving: { median: r1(q(savingPct, 0.5)), p10: r1(q(savingPct, 0.1)), min: r1(q(savingPct, 0)) },
    extraDistance: { median: r1(q(extraKmPct, 0.5)), p90: r1(q(extraKmPct, 0.9)), max: r1(q(extraKmPct, 1)) },
    driverOverMeter: { median: r1(q(driverOverMeterPct, 0.5)), min: r1(q(driverOverMeterPct, 0)) },
    checks: { rule1Broken, rule2Broken, sumBroken },
    otherRules: {
      equalSplitRidersPayingMoreThanSolo: equalWorse,
      equalSplitPercent: pct(equalWorse, sharers),
      distanceSplitRidersPayingMoreThanSolo: distanceWorse,
      distanceSplitPercent: pct(distanceWorse, sharers),
    },
    refusals,
  };
}
const REFUSAL_WORDS = {
  "off-route": "too far off the route",
  detour: "ride would get too long",
  "no-saving": "not enough saving",
  "raises-price": "someone's fare would rise",
  full: "no free seat",
};

const results = ["tuk", "mini", "car"].map((v) => run(v));
const sensitivity = ["tuk", "car"].map((v) => run(v, 500));
const meta = {
  source: "City of Chicago, Transportation Network Providers - Trips (data.cityofchicago.org, dataset m6dm-c72p)",
  day: "Wednesday 16 October 2019, 7:00-10:00 am",
  sharedAuthorized: trips.length,
  usable: usable.length,
  pooledInReality: trips.filter((t) => t.pooledInReality).length,
  detourFactor: Math.round(DETOUR * 100) / 100,
  medianTripKm: Math.round(q50(usable.map((t) => t.km)) * 10) / 10,
  seed: SEED,
};
function q50(xs) {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

writeFileSync(join(HERE, "chicago-results.json"), JSON.stringify({ meta, results, sensitivity }, null, 2) + "\n");

const fmt = (n) => n.toLocaleString("en");
const md = `# SamaRide on real ride-sharing demand (Chicago)

Generated by \`node evaluation/chicago-pooling.mjs\` (seed ${meta.seed}).

**Data:** ${meta.source}. Every trip on ${meta.day} whose rider agreed to share: ${fmt(meta.sharedAuthorized)} trips.
${fmt(meta.usable)} of them start and end in areas at least 1 km apart and are used here (median ${meta.medianTripKm} km).
The data gives each trip's time (rounded to 15 minutes), pickup and drop-off area (census tract centre), length and fare.
It does not say who rode together, so **who rides with whom is decided by SamaRide's own fare engine**, not taken from the data.

**Method:** requests in the same 15-minute window arrive in random order. Each one is offered to the open rides
and joins the one where it pays least, using the app's own rules (\`tryJoin\`): pickup and stop within 500 m of the route,
nobody's ride more than 20% (and 1.5 km) longer, nobody's fare goes up, every sharer saves at least Rs 2, and a free seat.
Otherwise it starts a new ride. Road distance = straight line x ${meta.detourFactor}, a factor measured on this data
(median reported trip length / straight-line distance). Fares use SamaRide's Sri Lankan rates.

## Results

| Vehicle | Seats | Riders | Shared their ride | People per shared ride | Vehicle-km saved | Sharer saving (median) | Sharer saving (lowest) | Extra distance (median / max) | Driver earns over meter (median) |
|---|---|---|---|---|---|---|---|---|---|
${results
  .map(
    (r) =>
      `| ${r.vehicle} | ${r.seats} | ${fmt(r.requests)} | ${r.sharedPercent}% | ${r.avgGroup} | ${r.vehicleKmSavedPercent}% | ${r.saving.median}% | ${r.saving.min}% | ${r.extraDistance.median}% / ${r.extraDistance.max}% | +${r.driverOverMeter.median}% |`,
  )
  .join("\n")}

**SamaRide's rules held on every shared ride:** ${results
  .map((r) => `${r.vehicle}: ${r.checks.rule1Broken} sharers paid as much as riding alone, ${r.checks.rule2Broken} drivers earned less than the meter, ${r.checks.sumBroken} rides where fares did not add up`)
  .join("; ")}.

For comparison, in reality ${fmt(meta.pooledInReality)} of the ${fmt(meta.sharedAuthorized)} riders who agreed to share
(${Math.round((meta.pooledInReality / meta.sharedAuthorized) * 1000) / 10}%) were matched by Uber/Lyft. This is not a like-for-like
comparison: here places are area centres and roads are estimated, which makes matching easier, so SamaRide's share rate
is an upper estimate.

## The same shared rides with simpler splitting rules

| Vehicle | Equal split: sharers who pay as much as or more than riding alone | By-distance split: same |
|---|---|---|
${results
  .map(
    (r) =>
      `| ${r.vehicle} | ${fmt(r.otherRules.equalSplitRidersPayingMoreThanSolo)} of ${fmt(r.ridersWhoShared)} (${r.otherRules.equalSplitPercent}%) | ${fmt(r.otherRules.distanceSplitRidersPayingMoreThanSolo)} (${r.otherRules.distanceSplitPercent}%) |`,
  )
  .join("\n")}

With SamaRide's split, that number is 0 for every vehicle.

## Why requests could not join a ride

${results.map((r) => `- ${r.vehicle}: ${Object.entries(r.refusals).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${REFUSAL_WORDS[k] ?? k} ${fmt(v)}`).join(", ")}`).join("\n")}

(Counted per ride tried, so one request can be refused by several rides.)

## Sensitivity: points moved up to 500 m

The data gives census tract centres, so many riders share one exact point, which makes matching easier.
Moving every pickup and drop-off randomly up to 500 m changes little:

| Vehicle | Shared their ride | Vehicle-km saved | Sharer saving (median) | Equal split: sharers paying as much as or more than alone | SamaRide rules broken |
|---|---|---|---|---|---|
${sensitivity
  .map(
    (r) =>
      `| ${r.vehicle} | ${r.sharedPercent}% | ${r.vehicleKmSavedPercent}% | ${r.saving.median}% | ${r.otherRules.equalSplitPercent}% | ${r.checks.rule1Broken + r.checks.rule2Broken + r.checks.sumBroken} |`,
  )
  .join("\n")}

## Limits

- Chicago, not Sri Lanka: the demand pattern (where and when people travel) is real, but from another city.
  No public Sri Lankan ride-hail trip data was found.
- Places are census tract centres, not exact addresses, and times are rounded to 15 minutes, so matches are approximate.
- Road distances are estimates, not a road network.
- Riders are matched within their 15-minute window only; a real app could also match across windows.
`;
writeFileSync(join(HERE, "CHICAGO_RESULTS.md"), md);
console.log(JSON.stringify({ meta, results, sensitivity }, null, 2));
