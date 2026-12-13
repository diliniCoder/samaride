import "dotenv/config";
import { loadConfig } from "./config.js";
import { buildApp } from "./production.js";

const config = loadConfig();
const app = await buildApp(config);

app.listen(config.PORT, () => {
  console.log(`SamaRide API on http://localhost:${config.PORT} (docs: /api/docs, routing: ${config.ROUTING})`);
});
