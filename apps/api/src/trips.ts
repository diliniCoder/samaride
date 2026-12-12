import { randomUUID } from "node:crypto";
import {
  haversineKm,
  meterFare,
  seededRandom,
  simulatePoolTrip,
  vehicleById,
  MIN_SAVING,
  type LatLng,
  type PoolPassenger,
  type PoolTrip,
} from "@samaride/fare-engine";
import type { Router, RoutingSource } from "./routing.js";
import { SRI_LANKA, type TripQuoteRequest, type TripRequest } from "./schemas.js";

export interface TripPoint extends LatLng {
  label?: string;
}

export type PaymentMethod = "cash" | "online";

export interface TripPayment {
  passengerId: string;
  method: PaymentMethod;
  amount: number;
  paidAt: string;
  /** "payhere" when PayHere's sandbox confirmed it; "simulated" otherwise (cash, or Online without keys). */
  provider: "simulated" | "payhere";
  /** PayHere's payment id, when it came from PayHere. */
  reference?: string;
}

/** A booked ride: the rider who booked, any simulated co-riders who joined, and the fares. */
export interface Trip {
  vehicle: string;
  mode: "solo" | "share";
  /** How the rider who booked pays, chosen before the ride. */
  paymentMethod: PaymentMethod;
  /** The passenger who booked this trip (the person using the app). */
  riderId: string;
  /** Places used by the trip; passengers' pickup and dropoff are indexes into this list. */
  points: TripPoint[];
  pool: PoolTrip;
  routingSource: RoutingSource;
  /** Road geometry through every stop, as [lat, lng] pairs. */
  path: [number, number][];
  /** For each stop, the index in `path` where the vehicle reaches it. */
  stopPathIndex: number[];
  /** Seed for the simulated co-riders, so a trip can be replayed exactly. */
  seed: number;
}

export interface StoredTrip extends Trip {
  id: string;
  createdAt: string;
  payments: TripPayment[];
}

export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

// Common Sri Lankan first names for the simulated co-riders.
const CO_RIDER_NAMES = ["Kasun", "Nethmi", "Tharindu", "Ishara", "Sahan", "Dulani", "Nuwan", "Hiruni", "Ravindu", "Sachini", "Amaya", "Chamod", "Fathima", "Arjun", "Kavindi", "Rizwan"];

/** Walks `km` along a polyline; past the end it carries on in the direction of the last piece. */
export function pointAlong(path: [number, number][], km: number): LatLng {
  if (path.length === 0) throw new RangeError("Empty path");
  if (path.length === 1 || km <= 0) return { lat: path[0]![0], lng: path[0]![1] };
  let walked = 0;
  for (let i = 1; i < path.length; i++) {
    const a = { lat: path[i - 1]![0], lng: path[i - 1]![1] };
    const b = { lat: path[i]![0], lng: path[i]![1] };
    const piece = haversineKm(a, b);
    const last = i === path.length - 1;
    if (walked + piece >= km || last) {
      const t = piece > 0 ? (km - walked) / piece : 0; // above 1 only on the last piece
      return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    }
    walked += piece;
  }
  return { lat: path[path.length - 1]![0], lng: path[path.length - 1]![1] };
}

export function pathKm(path: [number, number][]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += haversineKm({ lat: path[i - 1]![0], lng: path[i - 1]![1] }, { lat: path[i]![0], lng: path[i]![1] });
  return total;
}

/** Moves a point up to `maxKm` in a random direction, staying inside Sri Lanka. */
function jitter(p: LatLng, maxKm: number, random: () => number): LatLng {
  const distance = maxKm * Math.sqrt(random());
  const angle = 2 * Math.PI * random();
  const dLat = (distance * Math.cos(angle)) / 111.32;
  const dLng = (distance * Math.sin(angle)) / (111.32 * Math.cos((p.lat * Math.PI) / 180));
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return { lat: clamp(p.lat + dLat, SRI_LANKA.minLat, SRI_LANKA.maxLat), lng: clamp(p.lng + dLng, SRI_LANKA.minLng, SRI_LANKA.maxLng) };
}

/**
 * People who ask to join a shared ride. In a real app these come from other bookings;
 * here they are simulated along the rider's own route so the shared ride can be shown.
 * Each starts somewhere along the route and gets off further on (some beyond the rider's stop).
 */
export function simulatedCoRiders(route: [number, number][], seats: number, random: () => number, riderName: string): { name: string; pickup: LatLng; dropoff: LatLng }[] {
  const total = pathKm(route);
  if (total < 1) return []; // too short for anyone to share
  const names = CO_RIDER_NAMES.filter((n) => n.toLowerCase() !== riderName.trim().toLowerCase());
  const count = seats + 1; // one more than fits, so a full vehicle can be shown
  const starts = Array.from({ length: count }, () => 0.05 + 0.6 * random()).sort((a, b) => a - b);
  return starts.map((start, i) => {
    const end = Math.min(1.25, start + 0.2 + 0.8 * random());
    const name = names.splice(Math.floor(random() * names.length), 1)[0] ?? `Rider ${i + 2}`;
    return { name, pickup: jitter(pointAlong(route, start * total), 0.3, random), dropoff: jitter(pointAlong(route, end * total), 0.3, random) };
  });
}

/** For each stop, the nearest path index at or after the previous stop's index. */
export function stopIndexes(path: [number, number][], stops: LatLng[]): number[] {
  const result: number[] = [];
  let from = 0;
  for (const s of stops) {
    let best = from;
    let bestKm = Infinity;
    for (let i = from; i < path.length; i++) {
      const d = haversineKm(s, { lat: path[i]![0], lng: path[i]![1] });
      if (d < bestKm) {
        bestKm = d;
        best = i;
      }
    }
    result.push(best);
    from = best;
  }
  return result;
}

function vehicleOrFail(id: string) {
  const vehicle = vehicleById(id);
  if (!vehicle) throw new HttpError(400, "Unknown vehicle type");
  return vehicle;
}

/** Solo fare for every vehicle, and the most a shared seat could cost. */
export async function quoteTrip(input: TripQuoteRequest, router: Router, vehicleIds: string[]) {
  const { distances, source } = await router.matrix([input.pickup, input.dropoff]);
  const km = distances[0]![1]!;
  return {
    routeKm: Math.round(km * 100) / 100,
    routingSource: source,
    options: vehicleIds.map((id) => {
      const v = vehicleOrFail(id);
      const solo = Math.round(meterFare(km, v));
      return {
        vehicle: v.id,
        soloFare: solo,
        canShare: v.canShare,
        seats: v.seats,
        // Sharing only happens if it saves you money, so this is the most a shared seat costs.
        sharedAtMost: v.canShare ? Math.max(0, solo - MIN_SAVING) : null,
      };
    }),
  };
}

export async function buildTrip(input: TripRequest, router: Router): Promise<Trip> {
  const vehicle = vehicleOrFail(input.vehicle);
  if (input.mode === "share" && !vehicle.canShare) {
    throw new HttpError(400, `A ${vehicle.label.toLowerCase()} has one passenger seat, so it can't be shared. Choose Solo or another vehicle.`);
  }
  const seed = input.seed ?? Math.floor(Math.random() * 2 ** 32);
  const random = seededRandom(seed);

  const points: TripPoint[] = [input.pickup, input.dropoff];
  let candidates: PoolPassenger[] = [];
  if (input.mode === "share") {
    const route = await router.path([input.pickup, input.dropoff]);
    const others = simulatedCoRiders(route, vehicle.seats, random, input.riderName);
    candidates = others.map((o) => {
      const pickup = points.push({ ...o.pickup, label: `Near ${o.name}'s pickup` }) - 1;
      const dropoff = points.push({ ...o.dropoff, label: `${o.name}'s stop` }) - 1;
      return { id: randomUUID(), name: o.name, pickup, dropoff };
    });
  }

  const { distances, source } = await router.matrix(points);
  const rider: PoolPassenger = { id: randomUUID(), name: input.riderName, pickup: 0, dropoff: 1 };
  const pool = simulatePoolTrip({ vehicle, distances, rider, candidates });

  // Keep only the places the trip actually uses, and renumber them.
  const used = [...new Set(pool.stops.map((s) => s.point))];
  const remap = new Map(used.map((old, i) => [old, i]));
  const keptPoints = used.map((i) => points[i]!);
  const renumbered: PoolTrip = {
    ...pool,
    stops: pool.stops.map((s) => ({ ...s, point: remap.get(s.point)! })),
    passengers: pool.passengers.map((p) => ({ ...p, pickup: remap.get(p.pickup)!, dropoff: remap.get(p.dropoff)! })),
  };

  const stopPoints = renumbered.stops.map((s) => keptPoints[s.point]!);
  const path = await router.path(stopPoints);
  return {
    vehicle: vehicle.id,
    mode: input.mode,
    paymentMethod: input.paymentMethod,
    riderId: rider.id,
    points: keptPoints,
    pool: renumbered,
    routingSource: source,
    path,
    stopPathIndex: stopIndexes(path, stopPoints),
    seed,
  };
}
