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

/**
 * Links any previously sent/completed onboarding forms matching this client's email
 * to their newly created client account, and copies basic profile stats (sex, height, goal)
 * if not yet set on client_profiles.
 */
export async function linkOnboardingToClient(
  trainerId: string,
  clientId: string,
  email: string
): Promise<number> {
  try {
    return await withRlsTx({ role: "platform_admin" }, async (db) => {
      const linkedRes = await db.query<{
        id: string;
        status: string;
        responses: Record<string, unknown> | null;
      }>(
        `UPDATE client_onboarding_requests
         SET client_id = $2, updated_at = now()
         WHERE trainer_id = $1 AND LOWER(email) = LOWER($3) AND client_id IS NULL
         RETURNING id, status, responses`,
        [trainerId, clientId, email]
      );
      const completed = linkedRes.rows.find((r) => r.status === "completed" && r.responses);
      if (completed?.responses) {
        const r = completed.responses;
        const sex = r.sex === "male" || r.sex === "female" ? r.sex : null;
        const heightCm = typeof r.heightCm === "number" && r.heightCm >= 100 && r.heightCm <= 250 ? r.heightCm : null;
        const reasons = Array.isArray(r.mainReasons) ? r.mainReasons.filter((x) => typeof x === "string") : [];
        const goalSummary = reasons.length > 0 ? reasons.slice(0, 3).join(", ") : null;

        await db.query(
          `UPDATE client_profiles
           SET sex = COALESCE(sex, $3),
               height_cm = COALESCE(height_cm, $4),
               goal_summary = COALESCE(goal_summary, $5)
           WHERE user_id = $1 AND trainer_id = $2`,
          [clientId, trainerId, sex, heightCm, goalSummary]
        );
      }
      return linkedRes.rowCount ?? 0;
    });
  } catch (err) {
    console.error("[onboarding] Failed linking onboarding forms to new client:", err);
    return 0;
  }
}
