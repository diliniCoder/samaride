import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import cors from "cors";
import { DEFAULT_SCHEDULES } from "@samaride/fare-engine";
import { z } from "zod";
import { buildQuote } from "./quote.js";
import type { RideRepository, TripRepository } from "./repository.js";
import type { Router } from "./routing.js";
import { checkoutFields, formatAmount, isGenuineNotification, PAYHERE_SANDBOX_CHECKOUT_URL, PAYHERE_SUCCESS, type PayHereConfig } from "./payhere.js";
import { PaymentRequestSchema, PayHereNotificationSchema, QuoteRequestSchema, RideIdSchema, TripIdSchema, TripQuoteRequestSchema, TripRequestSchema } from "./schemas.js";
import { openApiDocument } from "./openapi.js";
import { buildTrip, HttpError, quoteTrip } from "./trips.js";

export interface AppDeps {
  router: Router;
  rides: RideRepository;
  trips: TripRepository;
  corsOrigins: string[];
  /** PayHere sandbox settings. Without them, Online payment is simulated. */
  payhere?: PayHereConfig;
  /** Extra middleware such as security headers or rate limiting (added by server.ts). */
  middleware?: RequestHandler[];
  /** Mounts extra routes (such as the API docs page) before the 404 handler. */
  mount?: (app: express.Express) => void;
}

export function createApp({ router, rides, trips, corsOrigins, payhere, middleware = [], mount }: AppDeps) {
  const app = express();
  app.disable("x-powered-by");
  for (const m of middleware) app.use(m);
  app.use(cors({ origin: corsOrigins }));
  app.use(express.json({ limit: "50kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/openapi.json", (_req, res) => {
    res.json(openApiDocument);
  });

  app.get("/api/vehicles", (_req, res) => {
    res.json({ vehicles: DEFAULT_SCHEDULES });
  });

  // Price a shared ride without saving it.
  app.post("/api/quotes", async (req, res) => {
    const input = QuoteRequestSchema.parse(req.body);
    res.json({ quote: await buildQuote(input, router) });
  });

  // Price and save a shared ride; the id gives each rider a receipt link.
  app.post("/api/rides", async (req, res) => {
    const input = QuoteRequestSchema.parse(req.body);
    const ride = await rides.create(await buildQuote(input, router));
    res.status(201).location(`/api/rides/${ride.id}`).json({ ride });
  });

  app.get("/api/rides/:id", async (req, res) => {
    const id = RideIdSchema.safeParse(req.params.id);
    if (!id.success) throw new HttpError(404, "Ride not found");
    const ride = await rides.findById(id.data);
    if (!ride) throw new HttpError(404, "Ride not found");
    res.json({ ride });
  });

  // Ride flow: price every vehicle for a pickup and drop-off.
  app.post("/api/trips/quote", async (req, res) => {
    const input = TripQuoteRequestSchema.parse(req.body);
    res.json(await quoteTrip(input, router, DEFAULT_SCHEDULES.map((s) => s.id)));
  });

  // Book a solo or shared ride. Shared rides get simulated co-riders along the route.
  app.post("/api/trips", async (req, res) => {
    const input = TripRequestSchema.parse(req.body);
    const trip = await trips.create(await buildTrip(input, router));
    res.status(201).location(`/api/trips/${trip.id}`).json({ trip });
  });

  const findTrip = async (rawId: string) => {
    const id = TripIdSchema.safeParse(rawId);
    const trip = id.success ? await trips.findById(id.data) : null;
    if (!trip) throw new HttpError(404, "Trip not found");
    return trip;
  };

  app.get("/api/trips/:id", async (req, res) => {
    res.json({ trip: await findTrip(req.params.id) });
  });

  // Payment at drop-off with the method chosen at booking. Cash is marked as handed to the driver.
  // Online is simulated here only when PayHere is not set up; with PayHere, only its signed notification counts.
  // No real money moves either way. Each passenger pays once, the amount the trip settled.
  app.post("/api/trips/:id/payments", async (req, res) => {
    const input = PaymentRequestSchema.parse(req.body);
    const trip = await findTrip(req.params.id);
    const share = trip.pool.settlement.find((s) => s.passengerId === input.passengerId);
    if (!share) throw new HttpError(404, "That passenger is not on this trip");
    if (trip.paymentMethod === "online" && payhere) {
      throw new HttpError(409, "Online payments for this trip are confirmed by PayHere");
    }
    const payment = {
      passengerId: share.passengerId,
      method: trip.paymentMethod,
      amount: share.pays,
      paidAt: new Date().toISOString(),
      provider: "simulated" as const,
    };
    if (!(await trips.addPayment(trip.id, payment))) throw new HttpError(409, `${share.name} has already paid for this trip`);
    res.status(201).json({ payment, trip: await findTrip(trip.id) });
  });

  // Online payment: the signed form fields for PayHere's sandbox checkout page, for the rider who booked.
  // The hash is made here so the merchant secret never reaches the browser.
  app.post("/api/trips/:id/payhere/checkout", async (req, res) => {
    const trip = await findTrip(req.params.id);
    if (trip.paymentMethod !== "online") throw new HttpError(409, "This trip is paid in cash");
    if (trip.payments.some((p) => p.passengerId === trip.riderId)) throw new HttpError(409, "This trip is already paid");
    if (!payhere) {
      res.json({ mode: "simulated" });
      return;
    }
    const share = trip.pool.settlement.find((s) => s.passengerId === trip.riderId);
    if (!share) throw new HttpError(404, "That passenger is not on this trip");
    const [firstName, ...rest] = share.name.trim().split(/\s+/);
    const fields = checkoutFields(
      payhere,
      { orderId: trip.id, amount: share.pays, items: `SamaRide ${trip.mode} ${trip.vehicle} ride`, tripPath: `/trip/${trip.id}` },
      { firstName: firstName || "Rider", lastName: rest.join(" ") || "-" },
    );
    res.json({ mode: "payhere", action: PAYHERE_SANDBOX_CHECKOUT_URL, fields });
  });

  // PayHere calls this server to server (form-encoded) with the result. It is trusted only when md5sig
  // matches, the status is success, and the amount and currency match what the rider owes.
  app.post("/api/payhere/notify", express.urlencoded({ extended: false, limit: "10kb" }), async (req, res) => {
    if (!payhere) throw new HttpError(404, "PayHere is not set up");
    const note = PayHereNotificationSchema.parse(req.body);
    if (!isGenuineNotification(note, payhere)) throw new HttpError(400, "Signature does not match");
    if (note.status_code !== PAYHERE_SUCCESS) {
      res.json({ ok: true, recorded: false }); // pending, cancelled, failed or charged back: nothing to record
      return;
    }
    const trip = await findTrip(note.order_id);
    const share = trip.pool.settlement.find((s) => s.passengerId === trip.riderId);
    if (!share || trip.paymentMethod !== "online") throw new HttpError(400, "This trip does not take online payment");
    if (note.payhere_currency !== "LKR" || note.payhere_amount !== formatAmount(share.pays)) {
      throw new HttpError(400, "Amount does not match the fare");
    }
    const recorded = await trips.addPayment(trip.id, {
      passengerId: share.passengerId,
      method: "online",
      amount: share.pays,
      paidAt: new Date().toISOString(),
      provider: "payhere",
      ...(note.payment_id ? { reference: note.payment_id } : {}),
    });
    res.json({ ok: true, recorded }); // a repeat notification is fine: the passenger is recorded once
  });

  mount?.(app);

  app.use((req, res) => {
    res.status(404).json({ message: `No route for ${req.method} ${req.path}` });
  });

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        message: "Please check the ride details",
        issues: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      });
      return;
    }
    if (error?.type === "entity.parse.failed") {
      res.status(400).json({ message: "The request body is not valid JSON" });
      return;
    }
    const status = typeof error?.status === "number" && error.status >= 400 && error.status < 500 ? error.status : 500;
    if (status === 500) console.error(error);
    res.status(status).json({ message: status === 500 ? "Something went wrong. Please try again." : error.message });
  };
  app.use(onError);

  return app;
}
