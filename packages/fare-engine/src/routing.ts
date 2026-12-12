import type { DistanceMatrix, LatLng } from "./types.js";

const EARTH_RADIUS_KM = 6371;

/** Great-circle distance in kilometres. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Estimated road distances when no routing service is available: straight-line distance
 * multiplied by a detour factor (roads are rarely straight; about 1.3 in towns).
 */
export function estimateMatrix(points: LatLng[], detourFactor = 1.3): DistanceMatrix {
  return points.map((a) => points.map((b) => haversineKm(a, b) * detourFactor));
}

export interface BestRoute {
  km: number;
  /** Order in which the selected riders are dropped (rider indexes). */
  order: number[];
}

/**
 * Shortest route that starts at the pickup (index 0) and drops every rider in `mask`,
 * found exactly with the Held-Karp dynamic programme (O(2^k * k^2) for k riders).
 * The route ends at the last drop-off; the vehicle does not return.
 */
export function bestRoute(distances: DistanceMatrix, mask: number): BestRoute {
  const members: number[] = [];
  for (let i = 0; (1 << i) <= mask; i++) if (mask & (1 << i)) members.push(i);
  const k = members.length;
  if (k === 0) return { km: 0, order: [] };

  const size = 1 << k;
  const dp: Float64Array[] = Array.from({ length: size }, () => new Float64Array(k).fill(Infinity));
  const parent: Int8Array[] = Array.from({ length: size }, () => new Int8Array(k).fill(-1));
  const d = (from: number, to: number) => distances[from]![to]!;

  for (let j = 0; j < k; j++) dp[1 << j]![j] = d(0, members[j]! + 1);
  for (let s = 1; s < size; s++) {
    for (let j = 0; j < k; j++) {
      const here = dp[s]![j]!;
      if (!(s & (1 << j)) || here === Infinity) continue;
      for (let t = 0; t < k; t++) {
        if (s & (1 << t)) continue;
        const next = s | (1 << t);
        const candidate = here + d(members[j]! + 1, members[t]! + 1);
        if (candidate < dp[next]![t]! - 1e-12) {
          dp[next]![t] = candidate;
          parent[next]![t] = j;
        }
      }
    }
  }

  let last = 0;
  for (let j = 1; j < k; j++) if (dp[size - 1]![j]! < dp[size - 1]![last]! - 1e-12) last = j;
  const km = dp[size - 1]![last]!;

  const order: number[] = [];
  let s = size - 1;
  let j = last;
  while (j !== -1) {
    order.push(members[j]!);
    const p = parent[s]![j]!;
    s &= ~(1 << j);
    j = p;
  }
  return { km, order: order.reverse() };
}

export function validateMatrix(distances: DistanceMatrix, points: number): void {
  if (distances.length !== points || distances.some((row) => row.length !== points)) {
    throw new RangeError(`Distance matrix must be ${points} x ${points}`);
  }
  for (const row of distances) {
    for (const v of row) if (!Number.isFinite(v) || v < 0) throw new RangeError("Distances must be finite and not negative");
  }
}
