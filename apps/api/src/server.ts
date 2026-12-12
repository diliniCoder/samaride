import "dotenv/config";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import swaggerUi from "swagger-ui-express";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { openApiDocument } from "./openapi.js";
import { MemoryRideRepository, type RideRepository } from "./repository.js";
import { estimateRouter, osrmRouter } from "./routing.js";

const config = loadConfig();

async function rideRepository(): Promise<RideRepository> {
  if (config.DATABASE_URL) {
    const { PrismaRideRepository } = await import("./prismaRepository.js");
    return new PrismaRideRepository();
  }
  if (config.NODE_ENV === "production") throw new Error("DATABASE_URL is required in production");
  console.warn("DATABASE_URL not set: rides are stored in memory and lost on restart.");
  return new MemoryRideRepository();
}

const app = createApp({
  router: config.ROUTING === "osrm" ? osrmRouter(config.OSRM_URL, config.OSRM_TIMEOUT_MS) : estimateRouter,
  rides: await rideRepository(),
  corsOrigins: config.CORS_ORIGIN.split(",").map((o) => o.trim()),
  middleware: [
    helmet(),
    // Quotes call the routing service: limit each client to 60 requests a minute.
    rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false }),
  ],
  mount: (a) => a.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument)),
});

app.listen(config.PORT, () => {
  console.log(`SamaRide API on http://localhost:${config.PORT} (docs: /api/docs, routing: ${config.ROUTING})`);
});
