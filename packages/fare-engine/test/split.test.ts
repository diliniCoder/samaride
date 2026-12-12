import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCHEDULES,
  bestRoute,
  estimateMatrix,
  fareFor,
  haversineKm,
  permutations,
  roundShares,
  shapley,
  splitRide,
  type FareSchedule,
} from "../src/index.js";

const perKmOnly: FareSchedule = { id: "t", label: "Test", baseFare: 0, baseKm: 0, perKm: 100, perExtraStop: 0 };
const tuk = DEFAULT_SCHEDULES.find((v) => v.id === "tuk")!;

/** Points on one straight road: pickup at 0 km, drop-offs at the given km. */
const lineMatrix = (kms: number[]) => {
  const pos = [0, ...kms];
  return pos.map((a) => pos.map((b) => Math.abs(a - b)));
};
const riders = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${i}`, name: `Rider ${i + 1}` }));

describe("shapley", () => {
  it("matches the classic airport-runway game (shares per road stretch)", () => {
    // Riders on one road at 2, 4 and 8 km, Rs 100/km. Stretch 0-2 shared by 3, 2-4 by 2, 4-8 alone.
    const s = splitRide({ riders: riders(3), distances: lineMatrix([2, 4, 8]), schedule: perKmOnly, roundTo: 0.01 });
    expect(s.shares.map((r) => r.exactShare)).toEqual([66.67, 166.67, 566.67]);
    expect(s.totalFare).toBe(800);
  });

  it("is efficient: shares add up to the total fare", () => {
    const s = splitRide({ riders: riders(4), distances: lineMatrix([3, 3.5, 7, 12]), schedule: tuk });
    expect(s.shares.reduce((a, r) => a + r.pays, 0)).toBe(s.totalFare);
  });

  it("is symmetric: riders with the same drop-off pay the same", () => {
    const s = splitRide({ riders: riders(3), distances: lineMatrix([5, 5, 9]), schedule: tuk, roundTo: 0.01 });
    expect(s.shares[0]!.exactShare).toBe(s.shares[1]!.exactShare);
  });

  it("gives zero to a player who adds no cost", () => {
    const shares = shapley(3, (mask) => ((mask & 0b011) ? 300 : 0));
    expect(shares[2]).toBeCloseTo(0, 9);
    expect(shares[0]).toBeCloseTo(150, 9);
  });

  it("rejects too many players", () => {
    expect(() => shapley(13, () => 1)).toThrow();
  });
});

describe("routing", () => {
  it("finds the shortest drop-off order with Held-Karp", () => {
    // Drop-offs at 9 km, 3 km and 6 km on one road: best order is 3, 6, 9.
    const r = bestRoute(lineMatrix([9, 3, 6]), 0b111);
    expect(r.order).toEqual([1, 2, 0]);
    expect(r.km).toBeCloseTo(9, 9);
  });

  it("matches brute force on random matrices", () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let trial = 0; trial < 200; trial++) {
      const n = 1 + Math.floor(rand() * 5);
      const m = Array.from({ length: n + 1 }, () => Array.from({ length: n + 1 }, () => 1 + rand() * 20));
      const brute = Math.min(
        ...permutations(n).map((p) => p.reduce((acc, r, k) => acc + m[k === 0 ? 0 : p[k - 1]! + 1]![r + 1]!, 0)),
      );
      expect(bestRoute(m, (1 << n) - 1).km).toBeCloseTo(brute, 9);
    }
  });

  it("estimates distance from coordinates", () => {
    // Colombo Fort to Kandy is about 94 km in a straight line.
    const km = haversineKm({ lat: 6.9344, lng: 79.8428 }, { lat: 7.2906, lng: 80.6337 });
    expect(km).toBeGreaterThan(90);
    expect(km).toBeLessThan(98);
    expect(estimateMatrix([{ lat: 0, lng: 0 }, { lat: 0, lng: 1 }], 1.3)[0]![1]).toBeCloseTo(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }) * 1.3, 9);
  });
});

describe("fares and rounding", () => {
  it("charges the base fare for the first kilometre and per km after it", () => {
    expect(fareFor(0.5, 1, tuk)).toBe(110);
    expect(fareFor(3, 1, tuk)).toBe(110 + 2 * 90);
    expect(fareFor(3, 3, tuk)).toBe(110 + 2 * 90 + 2 * 30);
  });

  it("rounds shares without losing or creating money", () => {
    expect(roundShares([33.333, 33.333, 33.334], 1)).toEqual([33, 33, 34]);
    expect(roundShares([101.4, 98.6], 10)).toEqual([100, 100]);
    expect(roundShares([0.5, 0.5, 0.5, 0.5], 1).reduce((a, b) => a + b, 0)).toBe(2);
  });
});

describe("splitRide", () => {
  const s = splitRide({ riders: riders(3), distances: lineMatrix([2, 4, 8]), schedule: tuk });

  it("returns the drop order, legs and who is on board", () => {
    expect(s.dropOrder).toEqual([0, 1, 2]);
    expect(s.legs.map((l) => l.onBoard.length)).toEqual([3, 2, 1]);
    expect(s.legs.reduce((a, l) => a + l.km, 0)).toBeCloseTo(s.routeKm, 6);
  });

  it("makes every rider better off than riding alone in a typical shared ride", () => {
    expect(s.everyoneSaves).toBe(true);
    for (const r of s.shares) expect(r.pays).toBeLessThanOrEqual(r.soloFare);
  });

  it("charges the farthest rider more than an equal split would", () => {
    expect(s.shares[2]!.pays).toBeGreaterThan(s.shares[2]!.equalSplit);
    expect(s.shares[0]!.pays).toBeLessThan(s.shares[0]!.equalSplit);
  });

  it("explains every join order for small groups", () => {
    expect(s.joinOrders).toHaveLength(6);
    for (const order of s.joinOrders!) {
      expect(order.reduce((a, j) => a + j.extra, 0)).toBeCloseTo(fareFor(8, 3, tuk), 6);
    }
  });

  it("flags a detour that makes sharing worse than riding alone", () => {
    // Rider 2 lives in the opposite direction: the shared route is much longer.
    const pos = [0, 10, -10];
    const m = pos.map((a) => pos.map((b) => Math.abs(a - b)));
    const out = splitRide({ riders: riders(2), distances: m, schedule: tuk });
    expect(out.everyoneSaves).toBe(false);
  });

  it("validates its input", () => {
    expect(() => splitRide({ riders: [], distances: [[0]], schedule: tuk })).toThrow();
    expect(() => splitRide({ riders: riders(2), distances: lineMatrix([1]), schedule: tuk })).toThrow();
    expect(() => splitRide({ riders: [{ id: "a", name: "A" }, { id: "a", name: "B" }], distances: lineMatrix([1, 2]), schedule: tuk })).toThrow();
    expect(() => splitRide({ riders: riders(1), distances: [[0, -1], [1, 0]], schedule: tuk })).toThrow();
  });
});
