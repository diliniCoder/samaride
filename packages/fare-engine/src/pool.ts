import { meterFare } from "./fare.js";
import { roundShares, roundTo as round } from "./rounding.js";
import type { DistanceMatrix, VehicleType } from "./types.js";

/**
 * Ride pooling: passengers board and get off at different places along one route.
 *
 * Money rules:
 * - The driver is paid the normal meter for every km driven, plus a stop fee for each
 *   passenger after the first. So sharing never pays the driver less than the meter.
 * - Each road leg's fare is split equally among the passengers on board for that leg. For a
 *   fixed route this is the Shapley value (everyone on a leg needs it equally), and a
 *   passenger's share is final the moment they get off.
 * - A newcomer joins only if nobody already on board pays more, everyone who shares pays
 *   less than riding alone, a seat is free and the detour stays within the limits.
 */

/** A passenger; `pickup` and `dropoff` are indexes into the distance matrix. */
export interface PoolPassenger {
  id: string;
  name: string;
  pickup: number;
  dropoff: number;
}

export interface PoolStop {
  passengerId: string;
  kind: "pickup" | "dropoff";
  /** Index into the distance matrix. */
  point: number;
}

export interface PoolRules {
  /** How far (km) a newcomer's pickup or drop-off may be from the route already planned. */
  maxOffRouteKm: number;
  /** How much longer than riding alone a passenger's trip may become, as a share (0.2 = 20%). */
  maxDetourShare: number;
  /** ...and at most this many extra km. */
  maxDetourKm: number;
}

export const DEFAULT_POOL_RULES: PoolRules = { maxOffRouteKm: 0.5, maxDetourShare: 0.2, maxDetourKm: 1.5 };

/**
 * Smallest saving (Rs) a sharing passenger must get. Shares are rounded to Rs 1 so they add
 * up exactly; this margin keeps a rounded share strictly below the rounded solo fare.
 */
export const MIN_SAVING = 2;

export interface PlanLeg {
  /** Indexes into the stop list. */
  from: number;
  to: number;
  km: number;
  /** Meter fare for this stretch of road. */
  fare: number;
  onBoard: string[];
  /** What each passenger on board pays for this leg. */
  each: number;
}

export interface PassengerPrice {
  passengerId: string;
  /** Sum of this passenger's part of each leg. */
  legFare: number;
  /** Stop fee: every passenger except the first to board pays one. */
  stopFee: number;
  /** legFare + stopFee, not rounded. */
  total: number;
  soloKm: number;
  soloFare: number;
  /** km this passenger spends in the vehicle. */
  rideKm: number;
  /** True when the passenger shares at least one leg with someone. */
  shared: boolean;
}

export interface PlanPrice {
  legs: PlanLeg[];
  prices: Record<string, PassengerPrice>;
  routeKm: number;
  /** Meter fare for the whole route. */
  meter: number;
  stopFees: number;
  /** meter + stopFees: what the driver receives, and what the shares add up to. */
  driverPay: number;
}

export type JoinRefusal = "not-shareable" | "full" | "off-route" | "detour" | "no-saving" | "raises-price";

export type JoinDecision =
  | { accepted: true; stops: PoolStop[]; price: PlanPrice }
  | { accepted: false; reason: JoinRefusal };

const EPS = 1e-9;

/** Checks that every passenger is picked up once, then dropped once, and the vehicle is never empty or over full. */
export function validatePlan(stops: PoolStop[], passengers: PoolPassenger[], seats: number): JoinRefusal | null {
  const seen = new Map<string, "pickup" | "dropoff">();
  let onBoard = 0;
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i]!;
    const state = seen.get(s.passengerId);
    if (s.kind === "pickup") {
      if (state) throw new RangeError(`Passenger ${s.passengerId} is picked up twice`);
      onBoard++;
    } else {
      if (state !== "pickup") throw new RangeError(`Passenger ${s.passengerId} is dropped before being picked up`);
      onBoard--;
    }
    seen.set(s.passengerId, s.kind);
    if (onBoard > seats) return "full";
    // An empty vehicle between stops would mean driving with nobody to pay: not allowed.
    if (onBoard === 0 && i < stops.length - 1) return "off-route";
  }
  for (const p of passengers) if (seen.get(p.id) !== "dropoff") throw new RangeError(`Passenger ${p.id} is not dropped`);
  return null;
}

/** Prices a stop list: leg fares from the meter, split equally among those on board. */
export function pricePlan(stops: PoolStop[], passengers: PoolPassenger[], distances: DistanceMatrix, vehicle: VehicleType): PlanPrice {
  if (stops.length < 2) throw new RangeError("A trip needs at least a pickup and a drop-off");
  const byId = new Map(passengers.map((p) => [p.id, p]));
  const onBoard = new Set<string>();
  const legs: PlanLeg[] = [];
  let cum = 0;
  onBoard.add(stops[0]!.passengerId);
  for (let i = 1; i < stops.length; i++) {
    const km = distances[stops[i - 1]!.point]![stops[i]!.point]!;
    const fare = meterFare(cum + km, vehicle) - meterFare(cum, vehicle);
    const riders = [...onBoard];
    legs.push({ from: i - 1, to: i, km, fare, onBoard: riders, each: riders.length ? fare / riders.length : 0 });
    cum += km;
    const s = stops[i]!;
    if (s.kind === "pickup") onBoard.add(s.passengerId);
    else onBoard.delete(s.passengerId);
  }

  const first = stops[0]!.passengerId;
  const prices: Record<string, PassengerPrice> = {};
  for (const p of passengers) {
    const soloKm = distances[p.pickup]![p.dropoff]!;
    let legFare = 0;
    let rideKm = 0;
    let shared = false;
    for (const leg of legs) {
      if (!leg.onBoard.includes(p.id)) continue;
      legFare += leg.each;
      rideKm += leg.km;
      if (leg.onBoard.length > 1) shared = true;
    }
    const stopFee = p.id === first ? 0 : vehicle.perExtraStop;
    prices[p.id] = {
      passengerId: p.id,
      legFare,
      stopFee,
      total: legFare + stopFee,
      soloKm,
      soloFare: meterFare(soloKm, vehicle),
      rideKm,
      shared,
    };
  }
  for (const id of onBoard) if (!byId.has(id)) throw new RangeError(`Unknown passenger ${id}`);

  const meter = meterFare(cum, vehicle);
  const stopFees = vehicle.perExtraStop * Math.max(0, passengers.length - 1);
  return { legs, prices, routeKm: cum, meter, stopFees, driverPay: meter + stopFees };
}

const allowedRideKm = (soloKm: number, rules: PoolRules) => soloKm + Math.min(rules.maxDetourShare * soloKm, rules.maxDetourKm);

/**
 * Tries to add a newcomer to a trip. Stops up to `fixedUntil` (inclusive) are already driven
 * and cannot change; the newcomer's pickup and drop-off are inserted after them, keeping the
 * order of the stops already planned. The cheapest route that keeps every rule wins.
 */
export function tryJoin(args: {
  stops: PoolStop[];
  passengers: PoolPassenger[];
  fixedUntil: number;
  newcomer: PoolPassenger;
  distances: DistanceMatrix;
  vehicle: VehicleType;
  rules?: PoolRules;
}): JoinDecision {
  const { stops, passengers, fixedUntil, newcomer, distances, vehicle, rules = DEFAULT_POOL_RULES } = args;
  if (!vehicle.canShare) return { accepted: false, reason: "not-shareable" };
  const d = (a: number, b: number) => distances[a]![b]!;
  const current = pricePlan(stops, passengers, distances, vehicle);
  const everyone = [...passengers, newcomer];
  const dropIndex = new Map(stops.map((s, i) => [s.kind === "dropoff" ? s.passengerId : "", i]));
  const stillRiding = passengers.filter((p) => (dropIndex.get(p.id) ?? -1) > fixedUntil);

  const pickupStop: PoolStop = { passengerId: newcomer.id, kind: "pickup", point: newcomer.pickup };
  const dropStop: PoolStop = { passengerId: newcomer.id, kind: "dropoff", point: newcomer.dropoff };
  const offRoute = (x: number, at: number) => {
    const a = stops[at - 1];
    const b = stops[at];
    if (!a || !b) return 0; // going beyond the current end is a detour, checked below
    return (d(a.point, x) + d(x, b.point) - d(a.point, b.point)) / 2;
  };

  let best: { stops: PoolStop[]; price: PlanPrice } | null = null;
  let nearestRefusal: { reason: JoinRefusal; km: number } | null = null;
  const refuse = (reason: JoinRefusal, km: number) => {
    if (!nearestRefusal || km < nearestRefusal.km) nearestRefusal = { reason, km };
  };

  for (let i = fixedUntil + 1; i <= stops.length; i++) {
    for (let j = i; j <= stops.length; j++) {
      const plan = [...stops.slice(0, i), pickupStop, ...stops.slice(i, j), dropStop, ...stops.slice(j)];
      let routeKm = 0;
      for (let k = 1; k < plan.length; k++) routeKm += d(plan[k - 1]!.point, plan[k]!.point);

      const invalid = validatePlan(plan, everyone, vehicle.seats);
      if (invalid) {
        refuse(invalid, routeKm);
        continue;
      }
      if (offRoute(newcomer.pickup, i) > rules.maxOffRouteKm + EPS || offRoute(newcomer.dropoff, j) > rules.maxOffRouteKm + EPS) {
        refuse("off-route", routeKm);
        continue;
      }
      const price = pricePlan(plan, everyone, distances, vehicle);
      const riders = [...stillRiding, newcomer];
      if (riders.some((p) => price.prices[p.id]!.rideKm > allowedRideKm(price.prices[p.id]!.soloKm, rules) + EPS)) {
        refuse("detour", routeKm);
        continue;
      }
      if (stillRiding.some((p) => price.prices[p.id]!.total > current.prices[p.id]!.total + EPS)) {
        refuse("raises-price", routeKm);
        continue;
      }
      if (riders.some((p) => price.prices[p.id]!.total > price.prices[p.id]!.soloFare - MIN_SAVING + EPS)) {
        refuse("no-saving", routeKm);
        continue;
      }
      const better =
        !best ||
        routeKm < best.price.routeKm - EPS ||
        (Math.abs(routeKm - best.price.routeKm) <= EPS && price.prices[newcomer.id]!.total < best.price.prices[newcomer.id]!.total);
      if (better) best = { stops: plan, price };
    }
  }
  if (best) return { accepted: true, ...best };
  return { accepted: false, reason: (nearestRefusal as { reason: JoinRefusal } | null)?.reason ?? "full" };
}

export interface PoolRequestLog {
  passengerId: string;
  name: string;
  accepted: boolean;
  reason?: JoinRefusal;
  /** Index in the final stop list of the stop where the request was answered. */
  atStop: number;
}

export interface PoolSettlement {
  passengerId: string;
  name: string;
  /** Rounded to Rs 1; all shares add up to `driverPay`. */
  pays: number;
  exact: number;
  legFare: number;
  stopFee: number;
  soloFare: number;
  soloKm: number;
  rideKm: number;
  saves: number;
  savesPercent: number;
  shared: boolean;
  /** Index in the stop list where this passenger gets off and settles with the driver. */
  getsOffAtStop: number;
}

export interface PoolTrip {
  vehicleId: string;
  stops: PoolStop[];
  /** Accepted passengers, in boarding order. The first one booked the ride. */
  passengers: PoolPassenger[];
  requests: PoolRequestLog[];
  legs: PlanLeg[];
  /**
   * Each passenger's expected fare from each stop on: `estimates[k]` applies from stop k.
   * It changes when someone boards, and never goes up for anyone.
   */
  estimates: Record<string, number>[];
  settlement: PoolSettlement[];
  routeKm: number;
  meter: number;
  stopFees: number;
  /** Rounded to Rs 1. */
  driverPay: number;
  checks: {
    /** Everyone who shared a leg pays less than riding alone; nobody pays more. */
    everyonePaysLess: boolean;
    /** The driver gets at least the meter for the km driven. */
    driverGetsMeter: boolean;
    /** Shares add up exactly to the driver's pay. */
    sharesAddUp: boolean;
    /** Nobody's expected fare ever went up during the trip. */
    pricesNeverRose: boolean;
  };
}

/**
 * Runs one trip: the rider who booked, then newcomers asking to join in the given order.
 * Each request is answered when the previous joiner has boarded (the first one at the start).
 */
export function simulatePoolTrip(args: {
  vehicle: VehicleType;
  distances: DistanceMatrix;
  rider: PoolPassenger;
  /** People asking to join, in the order they ask. Ignored for vehicles that cannot share. */
  candidates?: PoolPassenger[];
  rules?: PoolRules;
}): PoolTrip {
  const { vehicle, distances, rider, candidates = [], rules = DEFAULT_POOL_RULES } = args;
  const ids = new Set([rider.id, ...candidates.map((c) => c.id)]);
  if (ids.size !== candidates.length + 1) throw new RangeError("Passenger ids must be unique");
  const n = distances.length;
  for (const p of [rider, ...candidates]) {
    if (!(p.pickup >= 0 && p.pickup < n && p.dropoff >= 0 && p.dropoff < n)) throw new RangeError("Passenger point outside the distance matrix");
  }

  let stops: PoolStop[] = [
    { passengerId: rider.id, kind: "pickup", point: rider.pickup },
    { passengerId: rider.id, kind: "dropoff", point: rider.dropoff },
  ];
  let passengers: PoolPassenger[] = [rider];
  let price = pricePlan(stops, passengers, distances, vehicle);
  // Snapshots of expected fares, each starting at the pickup of the passenger who joined.
  const snapshots: { fromPickupOf: string; totals: Record<string, number> }[] = [{ fromPickupOf: rider.id, totals: totals(price) }];
  const pending: (Omit<PoolRequestLog, "atStop"> & { askedAtPickupOf: string })[] = [];
  let lastPickupOf = rider.id;

  if (vehicle.canShare) {
    for (const c of candidates) {
      const fixedUntil = stops.findIndex((s) => s.kind === "pickup" && s.passengerId === lastPickupOf);
      const decision = tryJoin({ stops, passengers, fixedUntil, newcomer: c, distances, vehicle, rules });
      if (decision.accepted) {
        pending.push({ passengerId: c.id, name: c.name, accepted: true, askedAtPickupOf: lastPickupOf });
        stops = decision.stops;
        passengers = [...passengers, c];
        price = decision.price;
        // Fares change for everyone the moment the newcomer actually boards.
        snapshots.push({ fromPickupOf: c.id, totals: totals(price) });
        lastPickupOf = c.id;
      } else {
        pending.push({ passengerId: c.id, name: c.name, accepted: false, reason: decision.reason, askedAtPickupOf: lastPickupOf });
      }
    }
  }

  const pickupAt = (id: string) => stops.findIndex((s) => s.kind === "pickup" && s.passengerId === id);
  const dropAt = (id: string) => stops.findIndex((s) => s.kind === "dropoff" && s.passengerId === id);

  // Expected fares from each stop on. A later snapshot replaces an earlier one at its stop.
  const estimates: Record<string, number>[] = stops.map(() => ({}));
  for (let k = 0; k < stops.length; k++) {
    let snap = snapshots[0]!;
    for (const s of snapshots) if (pickupAt(s.fromPickupOf) <= k) snap = s;
    for (const p of passengers) {
      if (pickupAt(p.id) > k || dropAt(p.id) < k) continue;
      const value = snap.totals[p.id];
      if (value !== undefined) estimates[k]![p.id] = round(value, 0.01);
    }
  }

  const exact = passengers.map((p) => price.prices[p.id]!.total);
  const driverPay = Math.round(price.driverPay);
  const pays = roundShares(exact, 1);
  const settlement: PoolSettlement[] = passengers.map((p, i) => {
    const pr = price.prices[p.id]!;
    const solo = Math.round(pr.soloFare);
    const paid = pays[i]!;
    return {
      passengerId: p.id,
      name: p.name,
      pays: paid,
      exact: round(pr.total, 0.01),
      legFare: round(pr.legFare, 0.01),
      stopFee: pr.stopFee,
      soloFare: solo,
      soloKm: round(pr.soloKm, 0.01),
      rideKm: round(pr.rideKm, 0.01),
      saves: solo - paid,
      savesPercent: solo > 0 ? round((100 * (solo - paid)) / solo, 0.1) : 0,
      shared: pr.shared,
      getsOffAtStop: dropAt(p.id),
    };
  });

  let pricesNeverRose = true;
  for (const p of passengers) {
    let last = Infinity;
    for (const e of estimates) {
      const v = e[p.id];
      if (v === undefined) continue;
      if (v > last + 0.005) pricesNeverRose = false;
      last = v;
    }
  }

  return {
    vehicleId: vehicle.id,
    stops,
    passengers,
    requests: pending.map(({ askedAtPickupOf, ...r }) => ({ ...r, atStop: pickupAt(askedAtPickupOf) })),
    legs: price.legs.map((l) => ({ ...l, km: round(l.km, 0.001), fare: round(l.fare, 0.01), each: round(l.each, 0.01) })),
    estimates,
    settlement,
    routeKm: round(price.routeKm, 0.01),
    meter: round(price.meter, 0.01),
    stopFees: price.stopFees,
    driverPay,
    checks: {
      everyonePaysLess: settlement.every((s) => (s.shared ? s.pays < s.soloFare : s.pays <= s.soloFare)),
      driverGetsMeter: driverPay >= Math.round(price.meter),
      sharesAddUp: settlement.reduce((a, s) => a + s.pays, 0) === driverPay,
      pricesNeverRose,
    },
  };
}

function totals(price: PlanPrice): Record<string, number> {
  return Object.fromEntries(Object.values(price.prices).map((p) => [p.passengerId, p.total]));
}
