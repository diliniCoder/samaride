import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCHEDULES,
  meterFare,
  seededRandom,
  simulatePoolTrip,
  tryJoin,
  vehicleById,
  type DistanceMatrix,
  type PoolPassenger,
  type VehicleType,
} from "../src/index.js";

const tuk = vehicleById("tuk")!;
const car = vehicleById("car")!;
const bike = vehicleById("bike")!;

/** Points on one straight road, by km from the start. */
const line = (kms: number[]): DistanceMatrix => kms.map((a) => kms.map((b) => Math.abs(a - b)));

// Dil's example: stops 1 km apart on one road. A=0, B=1, D=3, E=4, H=7, K=10.
const road = line([0, 1, 3, 4, 7, 10]);
const P1: PoolPassenger = { id: "p1", name: "Passenger 1", pickup: 0, dropoff: 4 }; // A to H
const P2: PoolPassenger = { id: "p2", name: "Passenger 2", pickup: 1, dropoff: 3 }; // B to E
const P3: PoolPassenger = { id: "p3", name: "Passenger 3", pickup: 2, dropoff: 5 }; // D to K
const abc = (vehicle: VehicleType) => simulatePoolTrip({ vehicle, distances: road, rider: P1, candidates: [P2, P3] });
const pays = (trip: ReturnType<typeof abc>) => Object.fromEntries(trip.settlement.map((s) => [s.passengerId, s.pays]));

describe("rates", () => {
  it("uses the Western Province tuk meter rate: Rs 110 first km, Rs 90 after", () => {
    expect(meterFare(1, tuk)).toBe(110);
    expect(meterFare(7, tuk)).toBe(110 + 6 * 90);
    expect(meterFare(0.4, tuk)).toBe(110);
  });

  it("lets every vehicle but the bike share, with its own seats", () => {
    expect(DEFAULT_SCHEDULES.map((v) => [v.id, v.canShare, v.seats])).toEqual([
      ["bike", false, 1],
      ["tuk", true, 3],
      ["mini", true, 3],
      ["car", true, 4],
    ]);
  });
});

describe("the A/B/C example", () => {
  it("by tuk: Rs 365, 150 and 465, and the driver gets Rs 980", () => {
    const trip = abc(tuk);
    expect(trip.stops.map((s) => `${s.kind[0]}${s.passengerId}`)).toEqual(["pp1", "pp2", "pp3", "dp2", "dp1", "dp3"]);
    expect(pays(trip)).toEqual({ p1: 365, p2: 150, p3: 465 });
    expect(trip.settlement.map((s) => s.soloFare)).toEqual([650, 290, 650]);
    expect(trip.driverPay).toBe(980);
    expect(trip.meter).toBe(920);
    expect(Object.values(trip.checks).every(Boolean)).toBe(true);
  });

  it("by tuk: passenger 1's price drops as each person boards", () => {
    const trip = abc(tuk);
    const p1 = trip.estimates.map((e) => e.p1).filter((v) => v !== undefined);
    expect(p1).toEqual([650, 515, 365, 365, 365]);
  });

  it("by car: Rs 762, 276 and 872, and the driver gets Rs 1,910", () => {
    const trip = abc(car);
    expect(pays(trip)).toEqual({ p1: 762, p2: 276, p3: 872 });
    expect(trip.driverPay).toBe(1910);
    expect(trip.meter).toBe(1810);
  });

  it("each leg is split equally among the passengers on board", () => {
    const legs = abc(tuk).legs.map((l) => [l.km, l.fare, l.onBoard.length, l.each]);
    expect(legs).toEqual([
      [1, 110, 1, 110],
      [2, 180, 2, 90],
      [1, 90, 3, 30],
      [3, 270, 2, 135],
      [3, 270, 1, 270],
    ]);
  });
});

describe("joining", () => {
  it("a bike never shares", () => {
    const trip = simulatePoolTrip({ vehicle: bike, distances: road, rider: P1, candidates: [P2, P3] });
    expect(trip.passengers).toHaveLength(1);
    expect(trip.requests).toEqual([]);
    expect(trip.settlement[0]!.pays).toBe(trip.settlement[0]!.soloFare);
  });

  it("nobody joins: the rider pays the normal solo fare", () => {
    const trip = simulatePoolTrip({ vehicle: tuk, distances: road, rider: P1 });
    expect(trip.settlement[0]!.pays).toBe(650);
    expect(trip.driverPay).toBe(650);
  });

  it("refuses a newcomer when the seats are full", () => {
    const m = line([0, 0.5, 1, 1.5, 8, 9, 9.5, 9.8, 10]);
    const rider = { id: "a", name: "A", pickup: 0, dropoff: 8 };
    const others = [1, 2, 3].map((k) => ({ id: `n${k}`, name: `N${k}`, pickup: k, dropoff: 4 + k }));
    const trip = simulatePoolTrip({ vehicle: tuk, distances: m, rider, candidates: others });
    expect(trip.passengers).toHaveLength(3);
    expect(trip.requests.at(-1)).toMatchObject({ accepted: false, reason: "full" });
  });

  it("refuses a newcomer whose pickup is far off the route", () => {
    // Points: start, end, a pickup well away from the road, and a drop-off on it.
    const m: DistanceMatrix = [
      [0, 10, 5, 6],
      [10, 0, 8, 4],
      [5, 8, 0, 5],
      [6, 4, 5, 0],
    ];
    const decision = tryJoin({
      stops: [
        { passengerId: "a", kind: "pickup", point: 0 },
        { passengerId: "a", kind: "dropoff", point: 1 },
      ],
      passengers: [{ id: "a", name: "A", pickup: 0, dropoff: 1 }],
      fixedUntil: 0,
      newcomer: { id: "b", name: "B", pickup: 2, dropoff: 3 },
      distances: m,
      vehicle: tuk,
    });
    expect(decision).toEqual({ accepted: false, reason: "off-route" });
  });
});

/** A random trip on a 12 x 12 km plane: a rider and up to six people nearby asking to join. */
function randomTrip(rand: () => number, vehicle: VehicleType) {
  const pts: [number, number][] = [];
  const add = (x: number, y: number) => pts.push([x, y]) - 1;
  const sx = rand() * 12;
  const sy = rand() * 12;
  const angle = rand() * Math.PI * 2;
  const len = 1.5 + rand() * 10;
  const ex = sx + Math.cos(angle) * len;
  const ey = sy + Math.sin(angle) * len;
  const rider = { id: "r0", name: "Rider", pickup: add(sx, sy), dropoff: add(ex, ey) };
  const near = (t: number) => {
    const off = (rand() - 0.5) * 1.4;
    return add(sx + (ex - sx) * t - Math.sin(angle) * off, sy + (ey - sy) * t + Math.cos(angle) * off);
  };
  const candidates = Array.from({ length: Math.floor(rand() * 7) }, (_, k) => {
    const t1 = rand() * 0.9;
    const t2 = t1 + 0.1 + rand() * 0.6;
    return { id: `r${k + 1}`, name: `Joiner ${k + 1}`, pickup: near(t1), dropoff: near(t2) };
  }).sort((a, b) => a.pickup - b.pickup);
  // Road distances: straight line x 1.3, as the app's offline estimate.
  const distances = pts.map(([ax, ay]) => pts.map(([bx, by]) => Math.hypot(ax - bx, ay - by) * 1.3));
  return simulatePoolTrip({ vehicle, distances, rider, candidates });
}

describe.each(DEFAULT_SCHEDULES.map((v) => [v.label, v] as const))("1,000 random trips by %s", (_label, vehicle) => {
  const rand = seededRandom(20261212 + vehicle.seats * 7 + vehicle.baseFare);
  const trips = Array.from({ length: 1000 }, () => randomTrip(rand, vehicle));

  it("every passenger who shares pays less than solo, and nobody pays more", () => {
    for (const t of trips) {
      for (const s of t.settlement) {
        expect(s.pays).toBeGreaterThan(0);
        if (s.shared) expect(s.pays).toBeLessThan(s.soloFare);
        else expect(s.pays).toBeLessThanOrEqual(s.soloFare);
      }
    }
  });

  it("the driver gets at least the meter for the km driven, and the shares add up exactly", () => {
    for (const t of trips) {
      expect(t.driverPay).toBeGreaterThanOrEqual(Math.round(meterFare(t.routeKm, vehicle)) - 1);
      expect(t.settlement.reduce((a, s) => a + s.pays, 0)).toBe(t.driverPay);
      expect(Math.abs(t.driverPay - (t.meter + vehicle.perExtraStop * (t.passengers.length - 1)))).toBeLessThanOrEqual(0.51);
    }
  });

  it("nobody's expected fare ever goes up, and seats are never exceeded", () => {
    for (const t of trips) {
      expect(t.checks).toEqual({ everyonePaysLess: true, driverGetsMeter: true, sharesAddUp: true, pricesNeverRose: true });
      let onBoard = 0;
      for (const s of t.stops) {
        onBoard += s.kind === "pickup" ? 1 : -1;
        expect(onBoard).toBeLessThanOrEqual(vehicle.seats);
      }
      for (const s of t.settlement) expect(t.estimates[s.getsOffAtStop]![s.passengerId]).toBeCloseTo(s.exact, 2);
    }
  });

  it(vehicle.canShare ? "some trips are actually shared" : "never shares", () => {
    const shared = trips.filter((t) => t.passengers.length > 1).length;
    if (vehicle.canShare) expect(shared).toBeGreaterThan(100);
    else expect(shared).toBe(0);
  });
});
