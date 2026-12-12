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
export const MAX_SHARED_RIDERS = Math.max(...DEFAULT_SCHEDULES.map((s) => s.seats)); // most seats in any vehicle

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
}).superRefine((value, ctx) => {
  const vehicle = DEFAULT_SCHEDULES.find((s) => s.id === value.vehicle);
  if (!vehicle) return;
  if (!vehicle.canShare) {
    ctx.addIssue({ code: "custom", path: ["vehicle"], message: `A ${vehicle.label.toLowerCase()} has one passenger seat, so it can't be shared` });
  } else if (value.riders.length > vehicle.seats) {
    ctx.addIssue({ code: "custom", path: ["riders"], message: `A ${vehicle.label.toLowerCase()} has ${vehicle.seats} passenger seats` });
  }
});

export type QuoteRequest = z.infer<typeof QuoteRequestSchema>;

export const RideIdSchema = z.string().uuid("Not a valid ride id");

const samePlace = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) =>
  Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lng - b.lng) < 1e-4;

export const TripQuoteRequestSchema = z
  .object({ pickup: PointSchema, dropoff: PointSchema })
  .refine((v) => !samePlace(v.pickup, v.dropoff), { path: ["dropoff"], message: "Pickup and drop-off are the same place" });

export type TripQuoteRequest = z.infer<typeof TripQuoteRequestSchema>;

export const TripRequestSchema = z
  .object({
    vehicle: z.enum(vehicleIds),
    mode: z.enum(["solo", "share"]),
    pickup: PointSchema,
    dropoff: PointSchema,
    riderName: z.string().trim().min(1, "Please enter your name").max(40),
    /** Chosen before the ride, as in ride apps: cash to the driver, or Online (PayHere sandbox) at drop-off. */
    paymentMethod: z.enum(["cash", "online"]).default("cash"),
    /** Optional: replays the same simulated co-riders (used by tests and the evaluation). */
    seed: z.number().int().min(0).max(2 ** 32 - 1).optional(),
  })
  .refine((v) => !samePlace(v.pickup, v.dropoff), { path: ["dropoff"], message: "Pickup and drop-off are the same place" });

export type TripRequest = z.infer<typeof TripRequestSchema>;

export const TripIdSchema = z.string().uuid("Not a valid trip id");

export const PaymentRequestSchema = z.object({
  passengerId: z.string().uuid("Not a valid passenger id"),
});

/** What PayHere posts to notify_url (application/x-www-form-urlencoded). Extra fields are ignored. */
export const PayHereNotificationSchema = z.object({
  merchant_id: z.string().max(64),
  order_id: z.string().max(64),
  payment_id: z.string().max(64).optional(),
  payhere_amount: z.string().max(32),
  payhere_currency: z.string().max(8),
  status_code: z.string().max(4),
  md5sig: z.string().max(64),
  method: z.string().max(32).optional(),
  status_message: z.string().max(256).optional(),
});
