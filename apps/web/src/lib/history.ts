import type { Trip } from "./api";

/**
 * Your rides, kept on this device only (like the trip list in a ride app, but without an account).
 * Only a short summary is stored; opening a ride loads it from the server.
 */
export interface RideSummary {
  id: string;
  createdAt: string;
  vehicle: string;
  mode: "solo" | "share";
  from: string;
  to: string;
  /** Your share, once you reached your stop and got your slip. */
  share?: number;
  soloFare: number;
}

export const HISTORY_KEY = "samaride.rides";
const MAX_RIDES = 50;

type Store = Pick<Storage, "getItem" | "setItem">;

const defaultStore = (): Store | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

export function loadRides(store: Store | null = defaultStore()): RideSummary[] {
  try {
    const parsed: unknown = JSON.parse(store?.getItem(HISTORY_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((r): r is RideSummary => typeof r?.id === "string" && typeof r?.createdAt === "string") : [];
  } catch {
    return [];
  }
}

/** True once this device has shown the rider their slip for the trip. */
export function isFinished(tripId: string, store: Store | null = defaultStore()): boolean {
  return loadRides(store).some((r) => r.id === tripId && r.share !== undefined);
}

export function summarise(trip: Trip, finished = false): RideSummary {
  const me = trip.pool.settlement.find((s) => s.passengerId === trip.riderId)!;
  const mine = trip.pool.passengers.find((p) => p.id === trip.riderId)!;
  return {
    id: trip.id,
    createdAt: trip.createdAt,
    vehicle: trip.vehicle,
    mode: trip.mode,
    from: trip.points[mine.pickup]?.label ?? "Map point",
    to: trip.points[mine.dropoff]?.label ?? "Map point",
    soloFare: me.soloFare,
    ...(finished ? { share: me.pays } : {}),
  };
}

/** Adds or updates a ride, newest first. */
export function saveRide(summary: RideSummary, store: Store | null = defaultStore()): RideSummary[] {
  const rides = [summary, ...loadRides(store).filter((r) => r.id !== summary.id)]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, MAX_RIDES);
  try {
    store?.setItem(HISTORY_KEY, JSON.stringify(rides));
  } catch {
    /* storage full or blocked: the ride still works, it just isn't listed */
  }
  return rides;
}

/** Takes a ride off this device's list, for example when the rider cancels before it starts. */
export function removeRide(tripId: string, store: Store | null = defaultStore()): RideSummary[] {
  const rides = loadRides(store).filter((r) => r.id !== tripId);
  try {
    store?.setItem(HISTORY_KEY, JSON.stringify(rides));
  } catch {
    /* storage blocked: nothing to remove */
  }
  return rides;
}
