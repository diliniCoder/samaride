import { fareFor } from "./fare.js";
import { roundShares, roundTo as round } from "./rounding.js";
import { bestRoute, validateMatrix } from "./routing.js";
import { permutations, popcount, shapley } from "./shapley.js";
import type { DistanceMatrix, FareSchedule, JoinStep, Leg, Rider, RiderShare, SplitResult } from "./types.js";

export const MAX_RIDERS = 8;
const EXPLAIN_UP_TO = 4; // 4! = 24 orders is still readable

export interface SplitInput {
  riders: Rider[];
  /** (n + 1) x (n + 1) km matrix: index 0 = shared pickup, index i + 1 = rider i's drop-off. */
  distances: DistanceMatrix;
  schedule: FareSchedule;
  /** Currency step for rounding, e.g. 1 or 10 rupees. */
  roundTo?: number;
}

/**
 * Splits the fare of one shared ride fairly.
 *
 * The cost of any sub-group of riders is the fare of the shortest route that drops all of
 * them. Each rider then pays their Shapley value: the average extra fare they add over all
 * orders in which the group could have been formed. Equal and distance-proportional splits
 * are returned for comparison.
 */
export function splitRide({ riders, distances, schedule, roundTo = 1 }: SplitInput): SplitResult {
  const n = riders.length;
  if (n < 1 || n > MAX_RIDERS) throw new RangeError(`A shared ride needs 1 to ${MAX_RIDERS} riders`);
  if (new Set(riders.map((r) => r.id)).size !== n) throw new RangeError("Rider ids must be unique");
  validateMatrix(distances, n + 1);

  const routes = new Map<number, ReturnType<typeof bestRoute>>();
  const route = (mask: number) => {
    let r = routes.get(mask);
    if (!r) routes.set(mask, (r = bestRoute(distances, mask)));
    return r;
  };
  const cost = (mask: number) => fareFor(route(mask).km, popcount(mask), schedule);

  const full = (1 << n) - 1;
  const exact = shapley(n, cost);
  const totalExact = cost(full);
  const totalFare = round(totalExact, roundTo);
  const pays = roundShares(exact, roundTo);

  const soloKm = riders.map((_, i) => route(1 << i).km);
  const soloFare = soloKm.map((km) => fareFor(km, 1, schedule));
  const equal = roundShares(riders.map(() => totalExact / n), roundTo);
  const sumSoloKm = soloKm.reduce((a, b) => a + b, 0);
  const byDistance = roundShares(
    soloKm.map((km) => (sumSoloKm > 0 ? (totalExact * km) / sumSoloKm : totalExact / n)),
    roundTo,
  );

  const shares: RiderShare[] = riders.map((r, i) => {
    const solo = round(soloFare[i]!, roundTo);
    const saves = solo - pays[i]!;
    return {
      riderId: r.id,
      name: r.name,
      pays: pays[i]!,
      exactShare: round(exact[i]!, 0.01),
      soloFare: solo,
      soloKm: round(soloKm[i]!, 0.01),
      saves: round(saves, roundTo),
      savesPercent: solo > 0 ? round((100 * saves) / solo, 0.1) : 0,
      equalSplit: equal[i]!,
      distanceSplit: byDistance[i]!,
    };
  });

  const { order: dropOrder, km: routeKm } = route(full);
  const legs: Leg[] = [];
  let from = 0;
  const remaining = new Set(dropOrder);
  for (const rider of dropOrder) {
    legs.push({
      fromIndex: from,
      toIndex: rider + 1,
      km: round(distances[from]![rider + 1]!, 0.01),
      onBoard: [...remaining].map((i) => riders[i]!.id),
    });
    remaining.delete(rider);
    from = rider + 1;
  }

  let joinOrders: JoinStep[][] | undefined;
  if (n <= EXPLAIN_UP_TO) {
    joinOrders = permutations(n).map((perm) => {
      let mask = 0;
      return perm.map((i) => {
        const before = mask === 0 ? 0 : cost(mask);
        mask |= 1 << i;
        return { riderId: riders[i]!.id, extra: round(cost(mask) - before, 0.01) };
      });
    });
  }

  return {
    schedule,
    totalFare,
    routeKm: round(routeKm, 0.01),
    dropOrder,
    legs,
    shares,
    everyoneSaves: shares.every((s) => s.saves >= 0),
    joinOrders,
    roundTo,
  };
}
