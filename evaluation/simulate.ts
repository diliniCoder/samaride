/**
 * SamaRide evaluation: books many simulated rides through the same code the app uses
 * (apps/api/src/trips.ts with straight-line road estimates) and checks the two rules:
 *   1. every passenger who shares pays less than riding alone;
 *   2. the driver earns at least the normal meter fare for the route driven.
 * It also measures how much people save, how much longer rides get, and why joins are refused.
 *
 * Run: npm run evaluate            (writes evaluation/RESULTS.md and evaluation/results.json)
 * Trip lengths: real Chicago ride-hail trip lengths if evaluation/data/chicago-trips.csv exists
 * (see evaluation/README.md), otherwise simulated Colombo trip lengths.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_SCHEDULES, seededRandom, type JoinRefusal } from "@samaride/fare-engine";
import { buildTrip } from "../apps/api/src/trips.js";
import { estimateRouter } from "../apps/api/src/routing.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const TRIPS_PER_VEHICLE = Number(process.env.TRIPS ?? 1000);
const SEED = 2026;
const DETOUR = 1.3; // the estimate router's road factor

// Colombo and its suburbs, where the demo places are.
const AREA = { minLat: 6.84, maxLat: 6.95, minLng: 79.85, maxLng: 79.93 };

/** Road trip lengths in km: from the Chicago file when present, otherwise a simulated mix. */
function tripLengths(random: () => number): { source: string; next: () => number } {
  const file = join(HERE, "data", "chicago-trips.csv");
  if (existsSync(file)) {
    const [header, ...rows] = readFileSync(file, "utf8").trim().split(/\r?\n/);
    const col = header!.split(",").findIndex((h) => h.trim().replace(/"/g, "").toLowerCase() === "trip miles");
    if (col < 0) throw new Error('chicago-trips.csv needs a "Trip Miles" column');
    const kms = rows
      .map((r) => Number(r.split(",")[col]) * 1.609344)
      .filter((k) => Number.isFinite(k) && k >= 1 && k <= 20); // same range as a city ride here
    if (kms.length < 100) throw new Error("chicago-trips.csv has fewer than 100 usable trips");
    return { source: `${kms.length.toLocaleString("en")} real Chicago ride-hail trip lengths (1 to 20 km)`, next: () => kms[Math.floor(random() * kms.length)]! };
  }
  // Log-normal with a median of 5 km, kept between 1.2 and 20 km: many short trips, a few long ones.
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  return { source: "simulated Colombo trip lengths (median 5 km, 1.2 to 20 km)", next: () => Math.min(20, Math.max(1.2, Math.exp(Math.log(5) + 0.6 * normal()))) };
}

/** A pickup in the area and a drop-off about `roadKm` away by road. */
function placeTrip(random: () => number, roadKm: number) {
  for (;;) {
    const pickup = { lat: AREA.minLat + random() * (AREA.maxLat - AREA.minLat), lng: AREA.minLng + random() * (AREA.maxLng - AREA.minLng) };
    const straight = roadKm / DETOUR;
    const angle = 2 * Math.PI * random();
    const dropoff = {
      lat: pickup.lat + (straight * Math.cos(angle)) / 111.32,
      lng: pickup.lng + (straight * Math.sin(angle)) / (111.32 * Math.cos((pickup.lat * Math.PI) / 180)),
    };
    // Keep inside Sri Lanka's west coast area (the sea is west of 79.84).
    if (dropoff.lng > 79.84 && dropoff.lat > 6.7 && dropoff.lat < 7.15 && dropoff.lng < 80.1) return { pickup, dropoff };
  }
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const quantile = (xs: number[], q: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};
const r1 = (x: number) => Math.round(x * 10) / 10;

interface VehicleResult {
  vehicle: string;
  label: string;
  trips: number;
  sharedTrips: number;
  avgPassengersWhenShared: number;
  sharerSavingPercent: { mean: number; median: number; min: number };
  bookerSavingRs: { mean: number; median: number };
  extraKmForBooker: { mean: number; max: number };
  driverExtraPercent: { mean: number; min: number };
  refusals: Partial<Record<JoinRefusal, number>>;
  rule1Broken: number;
  rule2Broken: number;
  sharesDontAddUp: number;
}

async function main() {
  const random = seededRandom(SEED);
  const lengths = tripLengths(random);
  const results: VehicleResult[] = [];

  for (const v of DEFAULT_SCHEDULES) {
    const savingsPct: number[] = [];
    const bookerSaves: number[] = [];
    const extraKm: number[] = [];
    const driverExtra: number[] = [];
    const passengers: number[] = [];
    const refusals: Partial<Record<JoinRefusal, number>> = {};
    let shared = 0;
    let rule1 = 0;
    let rule2 = 0;
    let sums = 0;

    for (let i = 0; i < TRIPS_PER_VEHICLE; i++) {
      const { pickup, dropoff } = placeTrip(random, lengths.next());
      const trip = await buildTrip(
        { vehicle: v.id, mode: v.canShare ? "share" : "solo", pickup, dropoff, riderName: "Booker", paymentMethod: "cash", seed: Math.floor(random() * 2 ** 32) },
        estimateRouter,
      );
      const pool = trip.pool;
      const others = pool.passengers.length - 1;
      for (const r of pool.requests) if (!r.accepted && r.reason) refusals[r.reason] = (refusals[r.reason] ?? 0) + 1;
      if (others > 0) {
        shared++;
        passengers.push(pool.passengers.length);
      }
      for (const s of pool.settlement) {
        if (s.shared) {
          savingsPct.push(s.savesPercent);
          if (s.pays >= s.soloFare) rule1++;
        } else if (s.pays > s.soloFare) rule1++;
      }
      const me = pool.settlement.find((s) => s.passengerId === trip.riderId)!;
      if (others > 0) {
        bookerSaves.push(me.saves);
        extraKm.push(me.rideKm - me.soloKm);
        driverExtra.push((100 * (pool.driverPay - pool.meter)) / pool.meter);
      }
      // The engine compares with the exact meter fare; fares are paid in whole rupees.
      if (!pool.checks.driverGetsMeter) rule2++;
      if (pool.settlement.reduce((a, s) => a + s.pays, 0) !== pool.driverPay) sums++;
    }

    results.push({
      vehicle: v.id,
      label: v.label,
      trips: TRIPS_PER_VEHICLE,
      sharedTrips: shared,
      avgPassengersWhenShared: r1(mean(passengers)),
      sharerSavingPercent: { mean: r1(mean(savingsPct)), median: r1(quantile(savingsPct, 0.5)), min: r1(savingsPct.length ? Math.min(...savingsPct) : 0) },
      bookerSavingRs: { mean: Math.round(mean(bookerSaves)), median: Math.round(quantile(bookerSaves, 0.5)) },
      extraKmForBooker: { mean: Math.round(mean(extraKm) * 100) / 100, max: Math.round((extraKm.length ? Math.max(...extraKm) : 0) * 100) / 100 },
      driverExtraPercent: { mean: r1(mean(driverExtra)), min: r1(driverExtra.length ? Math.min(...driverExtra) : 0) },
      refusals,
      rule1Broken: rule1,
      rule2Broken: rule2,
      sharesDontAddUp: sums,
    });
  }

  writeFileSync(join(HERE, "results.json"), JSON.stringify({ seed: SEED, tripLengths: lengths.source, results }, null, 2) + "\n");
  writeFileSync(join(HERE, "RESULTS.md"), report(lengths.source, results));
  console.log(report(lengths.source, results));
}

const REFUSAL_NAMES: Record<JoinRefusal, string> = {
  "not-shareable": "vehicle can't share",
  full: "no free seat",
  "off-route": "too far off the route",
  detour: "ride would get too long",
  "no-saving": "nobody would save",
  "raises-price": "someone's fare would rise",
};

function report(source: string, results: VehicleResult[]): string {
  const rows = results.map((r) => {
    const sharing = r.sharedTrips > 0;
    return `| ${r.label} | ${r.trips.toLocaleString("en")} | ${sharing ? `${r1((100 * r.sharedTrips) / r.trips)}%` : "solo only"} | ${sharing ? r.avgPassengersWhenShared : "-"} | ${sharing ? `${r.sharerSavingPercent.median}% (lowest ${r.sharerSavingPercent.min}%)` : "-"} | ${sharing ? `Rs ${r.bookerSavingRs.median}` : "-"} | ${sharing ? `${r.extraKmForBooker.mean} km (most ${r.extraKmForBooker.max} km)` : "-"} | ${sharing ? `+${r.driverExtraPercent.mean}% (lowest +${r.driverExtraPercent.min}%)` : "-"} | ${r.rule1Broken} | ${r.rule2Broken} |`;
  });
  const refusalLines = results
    .filter((r) => Object.keys(r.refusals).length)
    .map((r) => `- ${r.label}: ${Object.entries(r.refusals).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${REFUSAL_NAMES[k as JoinRefusal]} ${n}`).join(", ")}`);
  const allGood = results.every((r) => r.rule1Broken === 0 && r.rule2Broken === 0 && r.sharesDontAddUp === 0);

  return `# SamaRide evaluation results

Generated by \`npm run evaluate\` (seed ${SEED}). Each ride is booked through the same code the app uses, with
people asking to join along the route, so these numbers describe the app itself, not a separate model.

- Trip lengths: ${source}.
- Pickups: random points in Colombo and its suburbs. Road distance = straight line x 1.3.
- Co-riders: one more person than the seats asks to join each shared ride, at random points along the route.
- Rules for joining: pickup and stop within 500 m of the route, nobody's ride more than 20% (and 1.5 km) longer,
  nobody's fare goes up, and every sharer saves at least Rs 2.
- Rates: tuk Rs 110 first km and Rs 90 per km after (Western Province, from 24 March 2026); bike, mini car and car are example rates.

## Results

| Vehicle | Rides | Someone joined | People per shared ride | Sharer saving (median) | Booker saves (median) | Extra distance for booker | Driver earns over meter | Rule 1 broken | Rule 2 broken |
|---|---|---|---|---|---|---|---|---|---|
${rows.join("\n")}

Rule 1: every sharer pays less than riding alone. Rule 2: the driver earns at least the meter fare for the route.
${allGood ? "Both rules held on every ride, and every ride's fares added up exactly to the driver's pay." : "**Some rides broke a rule: see results.json.**"}

## Why people could not join

${refusalLines.join("\n") || "- Nobody was refused."}

## Limits

- Co-riders are simulated; real demand would decide how often a ride is shared.
- Road distances are estimates (straight line x 1.3), not real roads.
- Only the tuk rate is an official rate.
`;
}

await main();
