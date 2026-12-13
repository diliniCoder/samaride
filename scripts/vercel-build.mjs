// Build step for Vercel: API, database tables, then the web app. Run with `npm run vercel-build`.
import { spawnSync } from "node:child_process";

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { stdio: "inherit", shell: process.platform === "win32", ...options });
  if (result.status !== 0) process.exit(result.status ?? 1);
};

if (!process.env.DATABASE_URL) {
  console.error(
    "\nDATABASE_URL is not set. In Vercel, open the project's Storage tab, create a free Neon Postgres database " +
      "and connect it to this project, then redeploy.\n",
  );
  process.exit(1);
}

// The API: Prisma client and the compiled server code that api/index.mjs loads.
run("npm", ["run", "build", "-w", "@samaride/api"]);

// Create or update the tables. Neon's pooled address can't run migrations, so use the direct one when Vercel gives it.
run("npx", ["prisma", "migrate", "deploy"], {
  cwd: "apps/api",
  env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL },
});

// The web app calls the API on the same address, so it needs no API URL.
run("npm", ["run", "build", "-w", "@samaride/web"]);
