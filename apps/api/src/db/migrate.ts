import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { config } from "../config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, "../../db/migrations");

async function migrate() {
  const client = new pg.Client({ connectionString: config.DATABASE_MIGRATOR_URL });
  await client.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const appliedRes = await client.query<{ version: string }>(
      "SELECT version FROM schema_migrations ORDER BY version"
    );
    const applied = new Set(appliedRes.rows.map((r) => r.version));

    const files = (await fs.readdir(MIGRATIONS_DIR))
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`[migrate] skip ${file} (already applied)`);
        continue;
      }
      const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), "utf8");
      console.log(`[migrate] applying ${file}...`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (version) VALUES ($1)", [file]);
        await client.query("COMMIT");
        console.log(`[migrate] applied ${file}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }

    // Ensure runtime app role always has grants on all tables/sequences/functions
    await client.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainengine_app') THEN
          GRANT USAGE ON SCHEMA public TO trainengine_app;
          GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO trainengine_app;
          GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO trainengine_app;
          GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO trainengine_app;
        END IF;
      END $$;
    `);

    console.log("[migrate] all migrations complete.");
  } finally {
    await client.end();
  }
}

migrate().catch((err) => {
  console.error("[migrate] FAILED:", err);
  process.exit(1);
});
