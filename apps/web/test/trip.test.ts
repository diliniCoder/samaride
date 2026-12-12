import { describe, expect, it } from "vitest";
import { simulatePoolTrip, vehicleById, type DistanceMatrix } from "@samaride/fare-engine";
import type { Trip } from "../src/lib/api";
import { myLegs, myStops, onBoardAfter, positionAt, shareText, stopLabel, tripEvents, whatsappUrl } from "../src/lib/trip";

// Dil's A/B/C example on one straight road: A=0, B=1, D=3, E=4, H=7, K=10 km.
const kms = [0, 1, 3, 4, 7, 10];
const road: DistanceMatrix = kms.map((a) => kms.map((b) => Math.abs(a - b)));
const pool = simulatePoolTrip({
  vehicle: vehicleById("tuk")!,
  distances: road,
  rider: { id: "me", name: "Dilini", pickup: 0, dropoff: 4 },
  candidates: [
    { id: "k", name: "Kasun", pickup: 1, dropoff: 3 },
    { id: "n", name: "Nethmi", pickup: 2, dropoff: 5 },
  ],
});
// A straight path with one point per stop, 1 degree of latitude per km (only ratios matter).
const path = pool.stops.map((s) => [6 + kms[s.point]! / 100, 80] as [number, number]);
const trip: Trip = {
  id: "t1",
  createdAt: "2026-12-12T10:00:00.000Z",
  vehicle: "tuk",
  mode: "share",
  riderId: "me",
  points: kms.map((k) => ({ lat: 6 + k / 100, lng: 80 })),
  pool,
  routingSource: "estimate",
  path,
  stopPathIndex: path.map((_, i) => i),
  seed: 1,
  payments: [],
};

describe("trip helpers", () => {
  it("names each stop for the rider who booked", () => {
    expect(pool.stops.map((_, k) => stopLabel(trip, k))).toEqual([
      "Your pickup",
      "Kasun gets on",
      "Nethmi gets on",
      "Kasun gets off",
      "Your drop-off",
      "Nethmi gets off",
    ]);
  });

  it("finds the rider's own stops", () => {
    expect(myStops(trip)).toEqual({ pickup: 0, dropoff: 4 });
  });

  it("tells the rider how the fare drops as people get on", () => {
    expect(tripEvents(trip).map((e) => e.text)).toEqual([
      "Kasun got on. Your fare is now Rs 515.",
      "Nethmi got on. Your fare is now Rs 365.",
      "Kasun got off. Your fare stays the same.",
    ]);
  });

  it("shows who is on board between stops", () => {
    expect(onBoardAfter(trip, 0)).toEqual(["me"]);
    expect(onBoardAfter(trip, 2).sort()).toEqual(["k", "me", "n"]);
  });

  it("lists the rider's stretches, which add up to their leg fare", () => {
    const legs = myLegs(trip);
    expect(legs.map((l) => [l.from, l.to, l.sharedWith])).toEqual([
      ["Your pickup", "Kasun gets on", 1],
      ["Kasun gets on", "Nethmi gets on", 2],
      ["Nethmi gets on", "Kasun gets off", 3],
      ["Kasun gets off", "Your drop-off", 2],
    ]);
    const me = pool.settlement.find((s) => s.passengerId === "me")!;
    expect(legs.reduce((a, l) => a + l.part, 0)).toBeCloseTo(me.legFare, 2);
  });

  it("moves the vehicle along the road between stops", () => {
    expect(positionAt(trip, 0, 0)).toEqual(path[0]);
    expect(positionAt(trip, 0, 1)).toEqual(path[1]);
    expect(positionAt(trip, 1, 0.5)[0]).toBeCloseTo(6.02, 6); // halfway from 1 km to 3 km
  });

  it("writes a WhatsApp message with the saving and the receipt link", () => {
    const text = shareText(trip, "Tuk", "https://example.test/trip/t1");
    expect(text).toBe(
      "My SamaRide tuk trip: I paid Rs 365.\nRiding alone would have been Rs 650, so sharing saved me Rs 285.\nReceipt: https://example.test/trip/t1",
    );
    expect(whatsappUrl("a b")).toBe("https://wa.me/?text=a%20b");
  });
});
