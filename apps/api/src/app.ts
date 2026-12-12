import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import cors from "cors";
import { DEFAULT_SCHEDULES } from "@samaride/fare-engine";
import { z } from "zod";
import { buildQuote } from "./quote.js";
import type { RideRepository } from "./repository.js";
import type { Router } from "./routing.js";
import { QuoteRequestSchema, RideIdSchema } from "./schemas.js";
import { openApiDocument } from "./openapi.js";

export interface AppDeps {
  router: Router;
  rides: RideRepository;
  corsOrigins: string[];
  /** Extra middleware such as security headers or rate limiting (added by server.ts). */
  middleware?: RequestHandler[];
  /** Mounts extra routes (such as the API docs page) before the 404 handler. */
  mount?: (app: express.Express) => void;
}

class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function createApp({ router, rides, corsOrigins, middleware = [], mount }: AppDeps) {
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
