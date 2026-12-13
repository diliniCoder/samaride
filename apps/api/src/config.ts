import { z } from "zod";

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
  /** Requests each client may make per minute. The browser tests raise it, since they all come from one address. */
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(10000).default(60),
  /** Trust one proxy hop for the client's address. On by default on Vercel, which sets VERCEL=1. */
  TRUST_PROXY: z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((v) => v === "true" || v === "1"),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse({ TRUST_PROXY: env.VERCEL ? "true" : undefined, ...env });
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${problems}`);
  }
  return parsed.data;
}
