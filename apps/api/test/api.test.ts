import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MemoryRideRepository, MemoryTripRepository } from "../src/repository.js";
import { estimateRouter, osrmRouter } from "../src/routing.js";

// Real places in Colombo used as test data.
const campus = { lat: 6.9022, lng: 79.8607, label: "University of Colombo" };
const borella = { lat: 6.9147, lng: 79.8778, label: "Borella" };
const nugegoda = { lat: 6.8649, lng: 79.8997, label: "Nugegoda" };
const maharagama = { lat: 6.8481, lng: 79.9265, label: "Maharagama" };

const body = {
  vehicle: "tuk",
  pickup: campus,
  riders: [
    { name: "Dilini", dropoff: borella },
    { name: "Kasun", dropoff: nugegoda },
    { name: "Nethmi", dropoff: maharagama },
  ],
  roundTo: 10,
};

let server: Server;
let base = "";
const post = (path: string, data: unknown) =>
  fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

beforeAll(async () => {
  const app = createApp({ router: estimateRouter, rides: new MemoryRideRepository(), trips: new MemoryTripRepository(), corsOrigins: ["http://localhost:5173"] });
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
});

describe("SamaRide API", () => {
  it("reports health and lists vehicle types", async () => {
    expect((await fetch(base + "/api/health")).status).toBe(200);
    const { vehicles } = (await (await fetch(base + "/api/vehicles")).json()) as { vehicles: { id: string }[] };
    expect(vehicles.map((v) => v.id)).toEqual(["bike", "tuk", "mini", "car"]);
  });

  it("quotes a shared ride with a fair split that adds up", async () => {
    const res = await post("/api/quotes", body);
    expect(res.status).toBe(200);
    const { quote } = (await res.json()) as { quote: any };
    const shares = quote.split.shares as { name: string; pays: number; soloFare: number }[];
    expect(shares.map((s) => s.name)).toEqual(["Dilini", "Kasun", "Nethmi"]);
    expect(shares.reduce((a, s) => a + s.pays, 0)).toBe(quote.split.totalFare);
    expect(quote.split.totalFare % 10).toBe(0);
    expect(quote.routingSource).toBe("estimate");
    expect(quote.path.length).toBe(4);
    // Borella is closest, Maharagama farthest: the nearer rider pays least.
    expect(shares[0]!.pays).toBeLessThan(shares[2]!.pays);
  });

  it("saves a ride and returns it by id for receipt links", async () => {
    const res = await post("/api/rides", body);
    expect(res.status).toBe(201);
    const { ride } = (await res.json()) as { ride: { id: string; split: { totalFare: number } } };
    expect(res.headers.get("location")).toBe(`/api/rides/${ride.id}`);
    const again = (await (await fetch(`${base}/api/rides/${ride.id}`)).json()) as { ride: { split: { totalFare: number } } };
    expect(again.ride.split.totalFare).toBe(ride.split.totalFare);
  });

  it("returns 404 for unknown or malformed ride ids", async () => {
    expect((await fetch(`${base}/api/rides/00000000-0000-4000-8000-000000000000`)).status).toBe(404);
    expect((await fetch(`${base}/api/rides/not-an-id`)).status).toBe(404);
  });

  it("explains invalid input", async () => {
    const res = await post("/api/quotes", { ...body, riders: [body.riders[0]] });
    expect(res.status).toBe(400);
    const data = (await res.json()) as { issues: { path: string; message: string }[] };
    expect(data.issues[0]!.path).toBe("riders");
  });

  it("rejects places outside Sri Lanka and unknown vehicles", async () => {
    const london = { lat: 51.5, lng: -0.12 };
    expect((await post("/api/quotes", { ...body, pickup: london })).status).toBe(400);
    expect((await post("/api/quotes", { ...body, vehicle: "helicopter" })).status).toBe(400);
  });

  it("does not split a bike, and keeps to the seats a vehicle has", async () => {
    const bike = await post("/api/quotes", { ...body, vehicle: "bike" });
    expect(bike.status).toBe(400);
    expect(((await bike.json()) as { issues: { path: string }[] }).issues[0]!.path).toBe("vehicle");
    const fourInTuk = { ...body, riders: [...body.riders, { name: "Sahan", dropoff: borella }] };
    expect((await post("/api/quotes", fourInTuk)).status).toBe(400);
    expect((await post("/api/quotes", { ...fourInTuk, vehicle: "car" })).status).toBe(200);
  });

  it("rejects broken JSON without leaking details", async () => {
    const res = await fetch(base + "/api/quotes", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{oops" });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { message: string }).message).toMatch(/not valid JSON/);
  });
});

describe("OSRM router", () => {
  const points = [campus, borella];

  it("converts OSRM metres to kilometres", async () => {
    const fake = async () => ({ ok: true, status: 200, json: async () => ({ code: "Ok", distances: [[0, 2500], [2600, 0]] }) });
    const result = await osrmRouter("http://osrm.test", 1000, fake).matrix(points);
    expect(result).toEqual({ source: "osrm", distances: [[0, 2.5], [2.6, 0]] });
  });

  it("falls back to the estimate when the service fails", async () => {
    const failing = async () => ({ ok: false, status: 503, json: async () => ({}) });
    const result = await osrmRouter("http://osrm.test", 1000, failing).matrix(points);
    expect(result.source).toBe("estimate");
    expect(result.distances[0]![1]).toBeGreaterThan(0);
  });

  it("returns road geometry as lat/lng pairs", async () => {
    const fake = async () => ({ ok: true, status: 200, json: async () => ({ code: "Ok", routes: [{ geometry: { coordinates: [[79.86, 6.9], [79.87, 6.91]] } }] }) });
    expect(await osrmRouter("http://osrm.test", 1000, fake).path(points)).toEqual([[6.9, 79.86], [6.91, 79.87]]);
  });
});

describe("config", () => {
  it("limits each client to 60 requests a minute unless told otherwise", async () => {
    const { loadConfig } = await import("../src/config.js");
    expect(loadConfig({}).RATE_LIMIT_PER_MINUTE).toBe(60);
    expect(loadConfig({ RATE_LIMIT_PER_MINUTE: "1000" }).RATE_LIMIT_PER_MINUTE).toBe(1000);
    expect(() => loadConfig({ RATE_LIMIT_PER_MINUTE: "0" })).toThrow();
  });

  it("trusts the hosting proxy only on Vercel or when asked", async () => {
    const { loadConfig } = await import("../src/config.js");
    expect(loadConfig({}).TRUST_PROXY).toBe(false);
    expect(loadConfig({ VERCEL: "1" }).TRUST_PROXY).toBe(true);
    expect(loadConfig({ VERCEL: "1", TRUST_PROXY: "false" }).TRUST_PROXY).toBe(false);
    expect(loadConfig({ TRUST_PROXY: "true" }).TRUST_PROXY).toBe(true);
  });
});

describe("production app", () => {
  it("needs a database in production", async () => {
    const { buildApp } = await import("../src/production.js");
    const { loadConfig } = await import("../src/config.js");
    await expect(buildApp(loadConfig({ NODE_ENV: "production" }))).rejects.toThrow("DATABASE_URL is required");
  });

  it("counts each client behind the hosting proxy for the rate limit", async () => {
    const { buildApp } = await import("../src/production.js");
    const { loadConfig } = await import("../src/config.js");
    const app = await buildApp(loadConfig({ VERCEL: "1", ROUTING: "estimate", RATE_LIMIT_PER_MINUTE: "1" }));
    expect(app.get("trust proxy")).toBe(1);
    const proxied = app.listen(0);
    await new Promise((r) => proxied.once("listening", r));
    const url = `http://127.0.0.1:${(proxied.address() as AddressInfo).port}/api/health`;
    const from = (ip: string) => fetch(url, { headers: { "X-Forwarded-For": ip } }).then((r) => r.status);
    try {
      expect([await from("203.0.113.1"), await from("203.0.113.1"), await from("203.0.113.2")]).toEqual([200, 429, 200]);
    } finally {
      proxied.close();
    }
  });
});
