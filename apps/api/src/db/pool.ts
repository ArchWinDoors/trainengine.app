import pg from "pg";
import { config } from "../config.js";

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

export type RlsRole = "platform_admin" | "auth_system" | "trainer" | "client" | "public";

export interface RlsContext {
  role: RlsRole;
  trainerId?: string | null;
  userId?: string | null;
}

/**
 * Runs a callback inside a PostgreSQL transaction with transaction-local
 * Row-Level Security (RLS) variables set (`app.role`, `app.trainer_id`, `app.user_id`).
 * Because `set_config(..., true)` is local to the transaction, connection pooling
 * never leaks tenant context between requests.
 */
export async function withRlsTx<T>(
  ctx: RlsContext,
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `SELECT
        set_config('app.role',       $1, true),
        set_config('app.trainer_id', $2, true),
        set_config('app.user_id',    $3, true)`,
      [ctx.role, ctx.trainerId ?? "", ctx.userId ?? ""]
    );
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
