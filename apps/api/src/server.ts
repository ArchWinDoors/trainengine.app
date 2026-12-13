import { buildApp } from "./app.js";
import { config } from "./config.js";
import { pool } from "./db/pool.js";

async function start() {
  const app = await buildApp();

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));

  await app.listen({ host: config.HOST, port: config.PORT });
  app.log.info(`TrainEngine API listening on http://${config.HOST}:${config.PORT}`);
}

start().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
