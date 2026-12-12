import { z } from "zod";
import { DEFAULT_SCHEDULES } from "@samaride/fare-engine";

/** Service area: Sri Lanka. Keeps requests sensible and stops misuse of the routing service. */
export const SRI_LANKA = { minLat: 5.8, maxLat: 9.9, minLng: 79.5, maxLng: 82.0 } as const;

export const PointSchema = z.object({
  lat: z.number().min(SRI_LANKA.minLat, "Location must be in Sri Lanka").max(SRI_LANKA.maxLat, "Location must be in Sri Lanka"),
  lng: z.number().min(SRI_LANKA.minLng, "Location must be in Sri Lanka").max(SRI_LANKA.maxLng, "Location must be in Sri Lanka"),
  label: z.string().trim().max(120).optional(),
});

const vehicleIds = DEFAULT_SCHEDULES.map((s) => s.id) as [string, ...string[]];

export const MIN_RIDERS = 2;
export const MAX_SHARED_RIDERS = 4; // seats in a tuk or a small car

export const QuoteRequestSchema = z.object({
  vehicle: z.enum(vehicleIds),
  pickup: PointSchema,
  riders: z
    .array(
      z.object({
        name: z.string().trim().min(1, "Every rider needs a name").max(40),
        dropoff: PointSchema,
      }),
    )
    .min(MIN_RIDERS, `A shared ride needs at least ${MIN_RIDERS} riders`)
    .max(MAX_SHARED_RIDERS, `At most ${MAX_SHARED_RIDERS} riders can share one vehicle`),
  roundTo: z.union([z.literal(1), z.literal(5), z.literal(10)]).default(10),
});

export type QuoteRequest = z.infer<typeof QuoteRequestSchema>;

export const RideIdSchema = z.string().uuid("Not a valid ride id");
