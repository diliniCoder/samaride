import { randomUUID } from "node:crypto";
import { DEFAULT_SCHEDULES, splitRide, type LatLng, type SplitResult } from "@samaride/fare-engine";
import type { QuoteRequest } from "./schemas.js";
import type { Router, RoutingSource } from "./routing.js";

export interface QuotePoint extends LatLng {
  label?: string;
}

export interface Quote {
  vehicle: string;
  pickup: QuotePoint;
  riders: { id: string; name: string; dropoff: QuotePoint }[];
  split: SplitResult;
  routingSource: RoutingSource;
  /** Road geometry of the shared route, as [lat, lng] pairs, in drop-off order. */
  path: [number, number][];
}

export async function buildQuote(input: QuoteRequest, router: Router): Promise<Quote> {
  const schedule = DEFAULT_SCHEDULES.find((s) => s.id === input.vehicle);
  if (!schedule) throw Object.assign(new Error("Unknown vehicle type"), { status: 400 });

  const riders = input.riders.map((r) => ({ id: randomUUID(), name: r.name, dropoff: r.dropoff }));
  const points: LatLng[] = [input.pickup, ...riders.map((r) => r.dropoff)];
  const { distances, source } = await router.matrix(points);

  const split = splitRide({
    riders: riders.map(({ id, name }) => ({ id, name })),
    distances,
    schedule,
    roundTo: input.roundTo,
  });
  const path = await router.path([input.pickup, ...split.dropOrder.map((i) => riders[i]!.dropoff)]);

  return { vehicle: schedule.id, pickup: input.pickup, riders, split, routingSource: source, path };
}
