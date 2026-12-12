import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MemoryRideRepository, MemoryTripRepository } from "../src/repository.js";
import { estimateRouter } from "../src/routing.js";
import { pointAlong, simulatedCoRiders, stopIndexes } from "../src/trips.js";
import { seededRandom } from "@samaride/fare-engine";

// Real places in Colombo used as test data.
const campus = { lat: 6.9022, lng: 79.8607, label: "University of Colombo" };
const maharagama = { lat: 6.8481, lng: 79.9265, label: "Maharagama" };
const borella = { lat: 6.9147, lng: 79.8778, label: "Borella" };

let server: Server;
let base = "";
const post = (path: string, data: unknown) =>
  fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

interface Settlement { passengerId: string; name: string; pays: number; soloFare: number; shared: boolean }
interface TripBody {
  id: string;
  mode: string;
  riderId: string;
  points: unknown[];
  path: [number, number][];
  stopPathIndex: number[];
  payments: { passengerId: string; amount: number; method: string }[];
  pool: {
    stops: { passengerId: string; kind: string; point: number }[];
    passengers: { id: string }[];
    settlement: Settlement[];
    driverPay: number;
    meter: number;
    checks: Record<string, boolean>;
    requests: { accepted: boolean }[];
  };
}

const book = async (data: Record<string, unknown>) => {
  const res = await post("/api/trips", { vehicle: "tuk", mode: "share", pickup: campus, dropoff: maharagama, riderName: "Dilini", ...data });
  return { res, trip: res.ok ? ((await res.json()) as { trip: TripBody }).trip : null };
};

beforeAll(async () => {
  const app = createApp({ router: estimateRouter, rides: new MemoryRideRepository(), trips: new MemoryTripRepository(), corsOrigins: ["http://localhost:5173"] });
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
});

describe("ride flow API", () => {
  it("prices every vehicle for a trip, with the most a shared seat can cost", async () => {
    const res = await post("/api/trips/quote", { pickup: campus, dropoff: maharagama });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { routeKm: number; options: { vehicle: string; soloFare: number; canShare: boolean; sharedAtMost: number | null }[] };
    expect(data.options.map((o) => o.vehicle)).toEqual(["bike", "tuk", "mini", "car"]);
    const bike = data.options[0]!;
    expect(bike.canShare).toBe(false);
    expect(bike.sharedAtMost).toBeNull();
    for (const o of data.options.slice(1)) expect(o.sharedAtMost).toBe(o.soloFare - 2);
    expect(data.routeKm).toBeGreaterThan(5);
  });

  it("books a solo ride at the meter fare", async () => {
    const { res, trip } = await book({ mode: "solo" });
    expect(res.status).toBe(201);
    expect(trip!.pool.passengers).toHaveLength(1);
    const me = trip!.pool.settlement[0]!;
    expect(me.name).toBe("Dilini");
    expect(me.pays).toBe(me.soloFare);
    expect(trip!.pool.driverPay).toBe(me.pays);
  });

  it("books a shared ride where every sharer pays less and the driver earns at least the meter", async () => {
    const { trip } = await book({ seed: 7 });
    const pool = trip!.pool;
    expect(trip!.mode).toBe("share");
    expect(pool.settlement[0]!.passengerId).toBe(trip!.riderId);
    expect(pool.requests.length).toBe(4); // tuk: 3 seats, so one more person than fits asks
    expect(Object.values(pool.checks).every(Boolean)).toBe(true);
    for (const s of pool.settlement) if (s.shared) expect(s.pays).toBeLessThan(s.soloFare);
    expect(pool.driverPay).toBeGreaterThanOrEqual(Math.round(pool.meter));
    expect(pool.settlement.reduce((a, s) => a + s.pays, 0)).toBe(pool.driverPay);
    // Every stop is on the drawn route, in order.
    expect(trip!.stopPathIndex).toHaveLength(pool.stops.length);
    expect([...trip!.stopPathIndex].sort((a, b) => a - b)).toEqual(trip!.stopPathIndex);
    // Only the places the trip uses are kept.
    expect(Math.max(...pool.stops.map((s) => s.point))).toBe(trip!.points.length - 1);
  });

  it("replays the same co-riders for the same seed", async () => {
    const a = (await book({ seed: 42 })).trip!;
    const b = (await book({ seed: 42 })).trip!;
    expect(b.pool.settlement.map((s) => [s.name, s.pays])).toEqual(a.pool.settlement.map((s) => [s.name, s.pays]));
  });

  it("finds a shared ride with at least one co-rider for most seeds", async () => {
    let shared = 0;
    for (let seed = 1; seed <= 20; seed++) if ((await book({ seed })).trip!.pool.passengers.length > 1) shared++;
    expect(shared).toBeGreaterThanOrEqual(12);
  });

  it("refuses to share a bike and explains why", async () => {
    const { res } = await book({ vehicle: "bike" });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { message: string }).message).toMatch(/one passenger seat/);
    expect((await book({ vehicle: "bike", mode: "solo" })).res.status).toBe(201);
  });

  it("validates the booking", async () => {
    expect((await book({ riderName: "  " })).res.status).toBe(400);
    expect((await book({ dropoff: campus })).res.status).toBe(400);
    expect((await book({ mode: "pool" })).res.status).toBe(400);
    expect((await book({ pickup: { lat: 51.5, lng: -0.12 } })).res.status).toBe(400);
  });

  it("pays cash by default, as most tuk rides are paid", async () => {
    const { trip } = await book({ mode: "solo" });
    expect((trip as unknown as { paymentMethod: string }).paymentMethod).toBe("cash");
    expect((await book({ paymentMethod: "qr" })).res.status).toBe(400);
  });

  it("takes one simulated payment per passenger, for the settled amount, with the method chosen at booking", async () => {
    const { trip } = await book({ seed: 7, paymentMethod: "online" });
    const me = trip!.pool.settlement[0]!;
    const pay = (passengerId: string) => post(`/api/trips/${trip!.id}/payments`, { passengerId });

    const first = await pay(me.passengerId);
    expect(first.status).toBe(201);
    const { payment } = (await first.json()) as { payment: { amount: number; method: string } };
    expect(payment).toMatchObject({ amount: me.pays, method: "online", provider: "simulated" }); // the method chosen at booking
    expect((await pay(me.passengerId)).status).toBe(409);
    expect((await pay("00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await pay("not-an-id")).status).toBe(400);

    const again = (await (await fetch(`${base}/api/trips/${trip!.id}`)).json()) as { trip: TripBody };
    expect(again.trip.payments).toEqual([expect.objectContaining({ passengerId: me.passengerId, method: "online", amount: me.pays })]);
  });

  it("returns 404 for unknown or malformed trip ids", async () => {
    expect((await fetch(`${base}/api/trips/00000000-0000-4000-8000-000000000000`)).status).toBe(404);
    expect((await fetch(`${base}/api/trips/nope`)).status).toBe(404);
  });
});

describe("simulated co-riders", () => {
  const route: [number, number][] = [[campus.lat, campus.lng], [maharagama.lat, maharagama.lng]];

  it("walks along a route and carries on past its end", () => {
    const mid = pointAlong(route, 0);
    expect(mid).toEqual({ lat: campus.lat, lng: campus.lng });
    const beyond = pointAlong(route, 20); // longer than the route
    expect(beyond.lat).toBeLessThan(maharagama.lat);
  });

  it("puts one more person than the seats along the route, each getting off after getting on", () => {
    const riders = simulatedCoRiders(route, 3, seededRandom(1), "Dilini");
    expect(riders).toHaveLength(4);
    expect(new Set(riders.map((r) => r.name)).size).toBe(4);
    expect(riders.map((r) => r.name)).not.toContain("Dilini");
  });

  it("finds nobody for very short trips", () => {
    const short: [number, number][] = [[campus.lat, campus.lng], [campus.lat + 0.002, campus.lng]];
    expect(simulatedCoRiders(short, 3, seededRandom(1), "Dilini")).toEqual([]);
  });

  it("finds each stop on the path in order", () => {
    const path: [number, number][] = [[campus.lat, campus.lng], [borella.lat, borella.lng], [maharagama.lat, maharagama.lng]];
    expect(stopIndexes(path, [campus, borella, maharagama])).toEqual([0, 1, 2]);
  });
});
