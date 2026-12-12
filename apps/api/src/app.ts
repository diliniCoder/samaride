import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import cors from "cors";
import { DEFAULT_SCHEDULES } from "@samaride/fare-engine";
import { z } from "zod";
import { buildQuote } from "./quote.js";
import type { RideRepository, TripRepository } from "./repository.js";
import type { Router } from "./routing.js";
import { PaymentRequestSchema, QuoteRequestSchema, RideIdSchema, TripIdSchema, TripQuoteRequestSchema, TripRequestSchema } from "./schemas.js";
import { openApiDocument } from "./openapi.js";
import { buildTrip, HttpError, quoteTrip } from "./trips.js";

export interface AppDeps {
  router: Router;
  rides: RideRepository;
  trips: TripRepository;
  corsOrigins: string[];
  /** Extra middleware such as security headers or rate limiting (added by server.ts). */
  middleware?: RequestHandler[];
  /** Mounts extra routes (such as the API docs page) before the 404 handler. */
  mount?: (app: express.Express) => void;
}

export function createApp({ router, rides, trips, corsOrigins, middleware = [], mount }: AppDeps) {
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

  // Simulated payment at drop-off with the method chosen at booking: a card is "charged", cash is marked
  // as handed to the driver. No money moves. Each passenger pays once, the amount the trip settled.
  app.post("/api/trips/:id/payments", async (req, res) => {
    const input = PaymentRequestSchema.parse(req.body);
    const trip = await findTrip(req.params.id);
    const share = trip.pool.settlement.find((s) => s.passengerId === input.passengerId);
    if (!share) throw new HttpError(404, "That passenger is not on this trip");
    const payment = { passengerId: share.passengerId, method: trip.paymentMethod, amount: share.pays, paidAt: new Date().toISOString() };
    if (!(await trips.addPayment(trip.id, payment))) throw new HttpError(409, `${share.name} has already paid for this trip`);
    res.status(201).json({ payment, trip: await findTrip(trip.id) });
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
