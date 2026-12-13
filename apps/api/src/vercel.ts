import { buildApp } from "./production.js";

/**
 * Entry for Vercel: the whole API runs as one function, and vercel.json sends every /api request to it.
 * Vercel sets VERCEL=1, which turns on TRUST_PROXY so the rate limit sees each client's address.
 */
const app = await buildApp();
export default app;
