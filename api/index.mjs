// Vercel runs this file as one function for every /api request (see vercel.json).
// It is the same Express API as `npm run dev`, built to apps/api/dist by scripts/vercel-build.mjs.
export { default } from "../apps/api/dist/vercel.js";
