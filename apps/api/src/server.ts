import "dotenv/config";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import swaggerUi from "swagger-ui-express";
import { createApp } from "./app.js";
import { loadConfig, payHereConfig } from "./config.js";
import { openApiDocument } from "./openapi.js";
import { MemoryRideRepository, MemoryTripRepository, type RideRepository, type TripRepository } from "./repository.js";
import { estimateRouter, osrmRouter } from "./routing.js";

const config = loadConfig();

async function repositories(): Promise<{ rides: RideRepository; trips: TripRepository }> {
  if (config.DATABASE_URL) {
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaRideRepository } = await import("./prismaRepository.js");
    const { PrismaTripRepository } = await import("./prismaTripRepository.js");
    const prisma = new PrismaClient(); // one connection pool for both
    return { rides: new PrismaRideRepository(prisma), trips: new PrismaTripRepository(prisma) };
  }
  if (config.NODE_ENV === "production") throw new Error("DATABASE_URL is required in production");
  console.warn("DATABASE_URL not set: rides and trips are stored in memory and lost on restart.");
  return { rides: new MemoryRideRepository(), trips: new MemoryTripRepository() };
}

const { rides, trips } = await repositories();
const payhere = payHereConfig(config);
console.log(payhere ? "Online payment: PayHere sandbox" : "Online payment: simulated (PayHere keys not set)");

const app = createApp({
  router: config.ROUTING === "osrm" ? osrmRouter(config.OSRM_URL, config.OSRM_TIMEOUT_MS) : estimateRouter,
  rides,
  trips,
  payhere,
  corsOrigins: config.CORS_ORIGIN.split(",").map((o) => o.trim()),
  middleware: [
    helmet(),
    // Quotes and trips call the routing service: limit each client to 60 requests a minute.
    rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false }),
  ],
  mount: (a) => a.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiDocument)),
});

app.listen(config.PORT, () => {
  console.log(`SamaRide API on http://localhost:${config.PORT} (docs: /api/docs, routing: ${config.ROUTING})`);
});
