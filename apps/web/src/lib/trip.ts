import type { JoinRefusal } from "@samaride/fare-engine";
import type { Trip } from "./api";
import { lkr } from "./format";

/** Pure helpers for the trip screen, kept out of the components so they can be unit tested. */

export const passengerName = (trip: Trip, id: string) => trip.pool.passengers.find((p) => p.id === id)?.name ?? "A rider";

export function myStops(trip: Trip) {
  const stops = trip.pool.stops;
  return {
    pickup: stops.findIndex((s) => s.kind === "pickup" && s.passengerId === trip.riderId),
    dropoff: stops.findIndex((s) => s.kind === "dropoff" && s.passengerId === trip.riderId),
  };
}

export function stopLabel(trip: Trip, k: number): string {
  const stop = trip.pool.stops[k];
  if (!stop) return "";
  if (stop.passengerId === trip.riderId) return stop.kind === "pickup" ? "Your pickup" : "Your drop-off";
  const name = passengerName(trip, stop.passengerId);
  return stop.kind === "pickup" ? `${name} gets on` : `${name} gets off`;
}

/** People in the vehicle while it drives from stop k to stop k + 1. */
export function onBoardAfter(trip: Trip, k: number): string[] {
  return trip.pool.legs[k]?.onBoard ?? [];
}

const REFUSAL_TEXT: Record<JoinRefusal, string> = {
  "not-shareable": "this vehicle can't be shared",
  full: "every seat was taken",
  "off-route": "their pickup or stop was too far off the route",
  detour: "it would make someone's ride too long",
  "no-saving": "sharing wouldn't save everyone money",
  "raises-price": "it would raise someone's fare",
};

export const refusalText = (reason: JoinRefusal | undefined) => (reason ? REFUSAL_TEXT[reason] : "it didn't fit");

export interface TripEvent {
  stop: number;
  text: string;
  /** "join" and "leave" change the fare; "info" doesn't. */
  kind: "join" | "leave" | "info";
}

/** What happens at each stop, written for the rider who booked. */
export function tripEvents(trip: Trip): TripEvent[] {
  const { pickup, dropoff } = myStops(trip);
  const myFare = (k: number) => trip.pool.estimates[k]?.[trip.riderId];
  const events: TripEvent[] = [];
  trip.pool.stops.forEach((stop, k) => {
    if (k < pickup || k > dropoff) return;
    for (const r of trip.pool.requests) {
      if (r.atStop !== k || r.accepted) continue;
      events.push({ stop: k, kind: "info", text: `${r.name} asked to join, but ${refusalText(r.reason)}.` });
    }
    if (stop.passengerId === trip.riderId) return;
    const name = passengerName(trip, stop.passengerId);
    if (stop.kind === "pickup") {
      const fare = myFare(k);
      events.push({ stop: k, kind: "join", text: fare !== undefined ? `${name} got on. Your fare is now ${lkr(Math.round(fare))}.` : `${name} got on.` });
    } else {
      events.push({ stop: k, kind: "leave", text: `${name} got off. Your fare stays the same.` });
    }
  });
  return events;
}

export interface MyLeg {
  from: string;
  to: string;
  km: number;
  /** People on board for this stretch, the rider included. */
  sharedWith: number;
  part: number;
}

/** The stretches of road the rider was on, and their part of each. */
export function myLegs(trip: Trip): MyLeg[] {
  return trip.pool.legs
    .filter((l) => l.onBoard.includes(trip.riderId))
    .map((l) => ({ from: stopLabel(trip, l.from), to: stopLabel(trip, l.to), km: l.km, sharedWith: l.onBoard.length, part: l.each }));
}

export const mySettlement = (trip: Trip) => trip.pool.settlement.find((s) => s.passengerId === trip.riderId)!;

/** Cumulative distance along the path (any unit, only ratios are used). */
function cumulative(path: [number, number][]): number[] {
  const out = [0];
  for (let i = 1; i < path.length; i++) {
    const [a1, b1] = path[i - 1]!;
    const [a2, b2] = path[i]!;
    out.push(out[i - 1]! + Math.hypot(a2 - a1, (b2 - b1) * Math.cos((a1 * Math.PI) / 180)));
  }
  return out;
}

/** Where the vehicle is when it has done fraction t (0 to 1) of the drive from stop k to stop k + 1. */
export function positionAt(trip: Trip, k: number, t: number): [number, number] {
  const { path, stopPathIndex } = trip;
  const startIndex = stopPathIndex[k] ?? 0;
  const endIndex = stopPathIndex[Math.min(k + 1, stopPathIndex.length - 1)] ?? startIndex;
  if (path.length === 0) return [0, 0];
  if (endIndex <= startIndex || t <= 0) return path[startIndex]!;
  const cum = cumulative(path);
  const target = cum[startIndex]! + (cum[endIndex]! - cum[startIndex]!) * Math.min(1, t);
  for (let i = startIndex + 1; i <= endIndex; i++) {
    if (cum[i]! >= target) {
      const span = cum[i]! - cum[i - 1]!;
      const f = span > 0 ? (target - cum[i - 1]!) / span : 1;
      const [a1, b1] = path[i - 1]!;
      const [a2, b2] = path[i]!;
      return [a1 + (a2 - a1) * f, b1 + (b2 - b1) * f];
    }
  }
  return path[endIndex]!;
}

/** A short message the rider can send on WhatsApp. */
export function shareText(trip: Trip, vehicleLabel: string, receiptUrl: string): string {
  const me = mySettlement(trip);
  const lines = [`My SamaRide ${vehicleLabel.toLowerCase()} trip: I paid ${lkr(me.pays)}.`];
  if (me.shared && me.saves > 0) lines.push(`Riding alone would have been ${lkr(me.soloFare)}, so sharing saved me ${lkr(me.saves)}.`);
  lines.push(`Receipt: ${receiptUrl}`);
  return lines.join("\n");
}

export const whatsappUrl = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
