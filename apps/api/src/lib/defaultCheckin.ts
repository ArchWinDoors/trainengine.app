import type { PoolClient } from "pg";

export const DEFAULT_POST_WORKOUT_TITLE = "Post Workout Check In";

export const DEFAULT_POST_WORKOUT_QUESTIONS = [
  {
    id: "difficulty",
    order: 1,
    label: "How difficult was the workout today?",
    type: "slider",
    required: true,
  },
  {
    id: "completed_prescribed",
    order: 2,
    label: "Did you complete all prescribed sets/reps?",
    type: "boolean",
    required: true,
    flagAttentionOn: { equals: false },
  },
  {
    id: "pain_discomfort",
    order: 3,
    label: "Any pain/discomfort/unusual sensations?",
    type: "text",
    required: true,
    flagAttentionOn: { nonEmptyText: true },
  },
  {
    id: "energy_levels",
    order: 4,
    label: "Rate your energy levels for the workout",
    type: "slider",
    required: true,
    flagAttentionOn: { lte: 4 },
  },
  {
    id: "pump_connection",
    order: 5,
    label: "What was your pump/muscle connection quality?",
    type: "radio",
    required: true,
    options: ["Poor", "Good", "Excellent"],
    flagAttentionOn: { equals: "Poor" },
  },
  {
    id: "too_hard_or_easy",
    order: 6,
    label: "Anything feel too hard or easy today?",
    type: "text",
    required: true,
  },
  {
    id: "session_highlight",
    order: 7,
    label: "What went well or felt strongest today?",
    type: "text",
    required: false,
  },
  {
    id: "coach_notes",
    order: 8,
    label: "Any other notes or questions for your coach?",
    type: "text",
    required: false,
  },
];

/**
 * Ensures a trainer has at least the default 8-question Post Workout Check-In template.
 * Must be called inside an RLS transaction with role 'platform_admin' or 'trainer'.
 */
export async function ensureDefaultCheckinTemplate(db: PoolClient, trainerId: string): Promise<string> {
  const existing = await db.query<{ id: string }>(
    `SELECT id FROM checkin_templates WHERE trainer_id = $1 ORDER BY created_at ASC LIMIT 1`,
    [trainerId]
  );
  if (existing.rowCount && existing.rows[0]) {
    return existing.rows[0].id;
  }
  const inserted = await db.query<{ id: string }>(
    `INSERT INTO checkin_templates (trainer_id, title, questions)
     VALUES ($1, $2, $3::jsonb)
     RETURNING id`,
    [trainerId, DEFAULT_POST_WORKOUT_TITLE, JSON.stringify(DEFAULT_POST_WORKOUT_QUESTIONS)]
  );
  return inserted.rows[0].id;
}
