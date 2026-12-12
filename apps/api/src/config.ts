import { z } from "zod";
import type { PayHereConfig } from "./payhere.js";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  /** Comma-separated list of allowed browser origins. */
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  /** PostgreSQL connection string. Without it, rides are kept in memory (development only). */
  DATABASE_URL: z.string().optional(),
  /** "osrm" uses real road distances; "estimate" uses straight-line distance x 1.3. */
  ROUTING: z.enum(["osrm", "estimate"]).default("osrm"),
  OSRM_URL: z.string().url().default("https://router.project-osrm.org"),
  OSRM_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(8000),
  /** PayHere sandbox (test mode). Leave these empty and Online payment stays simulated. */
  PAYHERE_MERCHANT_ID: z.string().trim().optional(),
  PAYHERE_MERCHANT_SECRET: z.string().trim().optional(),
  /** Public https address of this API, so PayHere can call /api/payhere/notify. */
  PUBLIC_API_URL: z.string().url().optional().or(z.literal("")),
  /** Public address of the web app, where PayHere sends the rider back. */
  PUBLIC_WEB_URL: z.string().url().default("http://localhost:5173"),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${problems}`);
  }
  return parsed.data;
}

/** PayHere is on only when the merchant id, secret and a public API address are all set. */
export function payHereConfig(config: Config): PayHereConfig | undefined {
  const { PAYHERE_MERCHANT_ID: merchantId, PAYHERE_MERCHANT_SECRET: merchantSecret, PUBLIC_API_URL: publicApiUrl } = config;
  if (!merchantId || !merchantSecret || !publicApiUrl) return undefined;
  return { merchantId, merchantSecret, publicApiUrl, publicWebUrl: config.PUBLIC_WEB_URL };
}
