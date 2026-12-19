import { withRlsTx } from "../db/pool.js";

/**
 * Automatically assigns all Starter Workout Plans (`workout_schemas.is_starter = TRUE`)
 * for a trainer studio to a newly registered or invited client.
 *
 * Idempotent: skips any plan already assigned to the client.
 */
export async function assignStarterWorkoutsToClient(
  trainerId: string,
  clientId: string
): Promise<number> {
  try {
    return await withRlsTx({ role: "platform_admin" }, async (db) => {
      const starterRes = await db.query<{ id: string }>(
        `SELECT id
         FROM workout_schemas
         WHERE trainer_id = $1 AND is_starter = TRUE
         ORDER BY created_at ASC, id ASC`,
        [trainerId]
      );
      if (starterRes.rows.length === 0) return 0;

      const existingRes = await db.query<{ schema_id: string }>(
        `SELECT schema_id
         FROM client_workout_assignments
         WHERE trainer_id = $1 AND client_id = $2`,
        [trainerId, clientId]
      );
      const existingIds = new Set(existingRes.rows.map((r) => r.schema_id));

      const maxOrderRes = await db.query<{ next_order: number }>(
        `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order
         FROM client_workout_assignments
         WHERE trainer_id = $1 AND client_id = $2 AND is_active = TRUE`,
        [trainerId, clientId]
      );
      let nextOrder = maxOrderRes.rows[0]?.next_order ?? 0;
      let assigned = 0;

      for (const row of starterRes.rows) {
        if (existingIds.has(row.id)) continue;
        await db.query(
          `INSERT INTO client_workout_assignments (trainer_id, client_id, schema_id, sort_order, is_active)
           VALUES ($1, $2, $3, $4, TRUE)`,
          [trainerId, clientId, row.id, nextOrder]
        );
        nextOrder += 1;
        assigned += 1;
      }
      return assigned;
    });
  } catch (err) {
    console.error("[starterWorkouts] Failed assigning starter plans:", err);
    return 0;
  }
}
