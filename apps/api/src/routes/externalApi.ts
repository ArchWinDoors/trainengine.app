import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { withRlsTx } from "../db/pool.js";
import { estimateMealWithGemini, isGeminiConfigured } from "../lib/gemini.js";
import { searchOpenFoodFacts, type NormalizedFoodResult } from "../lib/openFoodFacts.js";
import { requireRole } from "../middleware/auth.js";

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

function getRequestOrigin(req: FastifyRequest): string {
  const fwdProto = (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim();
  const proto = fwdProto === "http" ? "http" : "https";
  const host =
    (req.headers["x-dev-host"] as string | undefined) ||
    (req.headers["x-forwarded-host"] as string | undefined)?.split(",")[0]?.trim() ||
    req.headers.host ||
    "trainengine.app";
  return `${proto}://${host}`;
}

function toIsoDate(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function parseDateRange(query: Record<string, unknown>): { from: string; to: string } {
  const now = new Date();
  const daysNum = Number(query.days);
  const lookbackDays = Number.isFinite(daysNum) && daysNum >= 1 && daysNum <= 90 ? Math.round(daysNum) : 14;

  const defaultFrom = new Date(now.getTime() - lookbackDays * 86_400_000);
  const defaultTo = new Date(now.getTime() + 7 * 86_400_000);

  const isoRe = /^\d{4}-\d{2}-\d{2}$/;
  const from = typeof query.from === "string" && isoRe.test(query.from) ? query.from : toIsoDate(defaultFrom);
  const to = typeof query.to === "string" && isoRe.test(query.to) ? query.to : toIsoDate(defaultTo);
  return { from, to };
}

function extractApiToken(req: FastifyRequest): string | null {
  const auth = (req.headers.authorization || "").trim();
  if (auth.toLowerCase().startsWith("bearer ")) {
    const val = auth.slice(7).trim();
    if (val) return val;
  }
  const xApiKey = String(req.headers["x-api-key"] || "").trim();
  if (xApiKey) return xApiKey;
  return null;
}

export interface ResolvedApiPrincipal {
  trainerId: string;
  clientId: string;
  tokenTable?: "client_api_tokens" | "client_health_sync_tokens";
  tokenId?: string;
}

/**
 * Resolves the owning client for external REST API calls.
 * Supports:
 * 1. Dedicated personal API token (`te_api_...`) in Authorization: Bearer or X-API-Key
 * 2. Existing Health Sync token (`te_hs_...`) as convenient fallback
 * 3. Logged-in client session cookie / Bearer token
 */
export async function resolveExternalClient(req: FastifyRequest): Promise<ResolvedApiPrincipal | null> {
  if (req.authUser?.role === "client" && req.authUser.trainerId) {
    return {
      trainerId: req.authUser.trainerId,
      clientId: req.authUser.id,
    };
  }

  const rawToken = extractApiToken(req);
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);

  if (rawToken.startsWith("te_api_")) {
    const row = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query<{ id: string; trainer_id: string; client_id: string }>(
        `SELECT t.id, t.trainer_id, t.client_id
         FROM client_api_tokens t
         JOIN users u ON u.id = t.client_id
         WHERE t.token_hash = $1 AND u.is_active = TRUE
         LIMIT 1`,
        [tokenHash]
      );
      if (res.rows[0]) {
        await db.query(`UPDATE client_api_tokens SET last_used_at = now() WHERE id = $1`, [res.rows[0].id]);
      }
      return res.rows[0] ?? null;
    });
    if (row) {
      return {
        trainerId: row.trainer_id,
        clientId: row.client_id,
        tokenTable: "client_api_tokens",
        tokenId: row.id,
      };
    }
    return null;
  }

  if (rawToken.startsWith("te_hs_")) {
    const row = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query<{ id: string; trainer_id: string; client_id: string }>(
        `SELECT t.id, t.trainer_id, t.client_id
         FROM client_health_sync_tokens t
         JOIN users u ON u.id = t.client_id
         WHERE t.token_hash = $1 AND u.is_active = TRUE
         LIMIT 1`,
        [tokenHash]
      );
      return res.rows[0] ?? null;
    });
    if (row) {
      return {
        trainerId: row.trainer_id,
        clientId: row.client_id,
        tokenTable: "client_health_sync_tokens",
        tokenId: row.id,
      };
    }
    return null;
  }

  return null;
}

function mapHabitCategory(iconKey: string, title: string): "health" | "family" | "mind" | "fitness" {
  const s = `${iconKey} ${title}`.toLowerCase();
  if (s.includes("run") || s.includes("walk") || s.includes("step") || s.includes("stretch") || s.includes("mobility") || s.includes("gym") || s.includes("workout")) {
    return "fitness";
  }
  if (s.includes("read") || s.includes("meditat") || s.includes("journal") || s.includes("sleep") || s.includes("mind")) {
    return "mind";
  }
  if (s.includes("family") || s.includes("dinner") || s.includes("kid")) {
    return "family";
  }
  return "health";
}

function mapHabitColor(category: "health" | "family" | "mind" | "fitness"): string {
  switch (category) {
    case "fitness":
      return "#186966";
    case "family":
      return "#882B00";
    case "mind":
      return "#004E7D";
    default:
      return "#2E8A78";
  }
}

function mapActivityCategory(activityType: string): "strength" | "cardio" | "mobility" | "sport" | "walk" {
  const t = activityType.toLowerCase();
  if (t.includes("walk") || t.includes("hike")) return "walk";
  if (t.includes("yoga") || t.includes("stretch") || t.includes("mobility") || t.includes("pilates")) return "mobility";
  if (t.includes("swim") || t.includes("sport") || t.includes("soccer") || t.includes("tennis")) return "sport";
  if (t.includes("cardio") || t.includes("run") || t.includes("cycl") || t.includes("hiit")) return "cardio";
  return "strength";
}

function mapIntensity(raw: string | null | undefined): "low" | "medium" | "high" {
  const s = (raw || "").toLowerCase();
  if (s === "light" || s === "low") return "low";
  if (s === "vigorous" || s === "high") return "high";
  return "medium";
}

function defaultMealTimeMinutes(slot: string): number {
  switch (slot) {
    case "breakfast":
      return 7 * 60 + 30;
    case "lunch":
      return 12 * 60 + 30;
    case "dinner":
      return 18 * 60 + 30;
    default:
      return 15 * 60;
  }
}

export async function fetchHabitsForClient(principal: ResolvedApiPrincipal, from: string, to: string) {
  return withRlsTx({ role: "client", trainerId: principal.trainerId, userId: principal.clientId }, async (db) => {
    const habitsRes = await db.query<{
      id: string;
      title: string;
      icon_key: string;
      target_value: string;
      unit: string;
      frequency: string;
    }>(
      `SELECT id, title, icon_key, target_value, unit, frequency
       FROM client_habits
       WHERE client_id = $1 AND is_active = TRUE
       ORDER BY created_at ASC`,
      [principal.clientId]
    );

    const logsRes = await db.query<{
      habit_id: string;
      logged_date: string;
      completed: boolean;
      value: string;
    }>(
      `SELECT habit_id, to_char(logged_date, 'YYYY-MM-DD') AS logged_date, completed, value
       FROM habit_logs
       WHERE client_id = $1
         AND logged_date >= $2::date
         AND logged_date <= $3::date
         AND completed = TRUE
       ORDER BY logged_date ASC`,
      [principal.clientId, from, to]
    );

    const datesByHabit = new Map<string, string[]>();
    for (const log of logsRes.rows) {
      const list = datesByHabit.get(log.habit_id) ?? [];
      list.push(log.logged_date);
      datesByHabit.set(log.habit_id, list);
    }

    return habitsRes.rows.map((h) => {
      const category = mapHabitCategory(h.icon_key, h.title);
      const targetPerWeek = h.frequency === "weekly" ? 1 : 7;
      return {
        id: h.id,
        name: h.title,
        title: h.title,
        iconKey: h.icon_key,
        targetValue: Number(h.target_value),
        unit: h.unit,
        frequency: h.frequency,
        targetPerWeek,
        completedDates: datesByHabit.get(h.id) ?? [],
        category,
        color: mapHabitColor(category),
      };
    });
  });
}

export async function fetchMealsForClient(principal: ResolvedApiPrincipal, from: string, to: string) {
  return withRlsTx({ role: "client", trainerId: principal.trainerId, userId: principal.clientId }, async (db) => {
    const logsRes = await db.query<{
      id: string;
      logged_date: string;
      meal_slot: string;
      item_name: string;
      calories: number;
      protein_g: string;
      carbs_g: string;
      fat_g: string;
      fiber_g: string | null;
      servings: string | null;
      serving_desc: string | null;
    }>(
      `SELECT id,
              to_char(logged_date, 'YYYY-MM-DD') AS logged_date,
              meal_slot,
              item_name,
              calories,
              protein_g,
              carbs_g,
              fat_g,
              fiber_g,
              servings,
              serving_desc
       FROM nutrition_logs
       WHERE client_id = $1
         AND logged_date >= $2::date
         AND logged_date <= $3::date
       ORDER BY logged_date DESC, created_at ASC`,
      [principal.clientId, from, to]
    );

    const targetsRes = await db.query<{
      calories: number | null;
      protein_g: number | null;
      carbs_g: number | null;
      fat_g: number | null;
    }>(
      `SELECT calories, protein_g, carbs_g, fat_g
       FROM client_nutrition_targets
       WHERE client_id = $1
       LIMIT 1`,
      [principal.clientId]
    );

    const meals = logsRes.rows.map((m) => ({
      id: m.id,
      date: m.logged_date,
      mealType: m.meal_slot === "snacks" ? "snack" : (m.meal_slot as "breakfast" | "lunch" | "dinner"),
      title: m.item_name,
      calories: Number(m.calories),
      proteinGrams: Math.round(Number(m.protein_g || 0)),
      carbsGrams: Math.round(Number(m.carbs_g || 0)),
      fatGrams: Math.round(Number(m.fat_g || 0)),
      fiberGrams: Math.round(Number(m.fiber_g || 0)),
      servings: m.servings ? Number(m.servings) : 1,
      servingDesc: m.serving_desc ?? undefined,
      plannedTimeMinutes: defaultMealTimeMinutes(m.meal_slot),
    }));

    return {
      meals,
      targets: targetsRes.rows[0] ?? null,
    };
  });
}

export async function fetchWorkoutsForClient(principal: ResolvedApiPrincipal, from: string, to: string) {
  return withRlsTx({ role: "client", trainerId: principal.trainerId, userId: principal.clientId }, async (db) => {
    const sessionsRes = await db.query<{
      id: string;
      schema_id: string | null;
      routine_title: string;
      status: string;
      session_date: string;
      start_minutes: number;
      duration_seconds: number | null;
      client_notes: string | null;
    }>(
      `SELECT id,
              schema_id,
              routine_title,
              status,
              to_char(COALESCE(completed_at, started_at), 'YYYY-MM-DD') AS session_date,
              (EXTRACT(HOUR FROM started_at)::int * 60 + EXTRACT(MINUTE FROM started_at)::int) AS start_minutes,
              duration_seconds,
              client_notes
       FROM workout_sessions
       WHERE client_id = $1
         AND status IN ('completed', 'in_progress')
         AND COALESCE(completed_at, started_at)::date >= $2::date
         AND COALESCE(completed_at, started_at)::date <= $3::date
       ORDER BY started_at DESC`,
      [principal.clientId, from, to]
    );

    const activitiesRes = await db.query<{
      id: string;
      activity_type: string;
      title: string;
      duration_minutes: number;
      intensity: string;
      notes: string | null;
      logged_date: string;
    }>(
      `SELECT id, activity_type, title, duration_minutes, intensity, notes,
              to_char(logged_date, 'YYYY-MM-DD') AS logged_date
       FROM client_activity_logs
       WHERE client_id = $1
         AND logged_date >= $2::date
         AND logged_date <= $3::date
       ORDER BY logged_date DESC, created_at DESC`,
      [principal.clientId, from, to]
    );

    const profileRes = await db.query<{ program_current_week: number }>(
      `SELECT COALESCE(program_current_week, 1)::int AS program_current_week
       FROM client_profiles
       WHERE user_id = $1
       LIMIT 1`,
      [principal.clientId]
    );
    const currentWeek = profileRes.rows[0]?.program_current_week ?? 1;

    const assignmentsRes = await db.query<{
      assignment_id: string;
      schema_id: string;
      title: string;
      schedule_days: number[] | null;
      schedule_weeks: number[] | null;
    }>(
      `SELECT a.id AS assignment_id, ws.id AS schema_id, ws.title, a.schedule_days, a.schedule_weeks
       FROM client_workout_assignments a
       JOIN workout_schemas ws ON ws.id = a.schema_id
       WHERE a.client_id = $1
         AND a.is_active = TRUE
         AND (
           a.schedule_weeks IS NULL
           OR cardinality(a.schedule_weeks) = 0
           OR $2::smallint = ANY(a.schedule_weeks)
         )
       ORDER BY a.sort_order ASC`,
      [principal.clientId, currentWeek]
    );

    const completedKeySet = new Set<string>();
    const workouts: Array<{
      id: string;
      date: string;
      title: string;
      category: "strength" | "cardio" | "mobility" | "sport" | "walk";
      durationMinutes: number;
      intensity: "low" | "medium" | "high";
      completed: boolean;
      scheduledStartMinutes: number;
      notes?: string;
      source: "session" | "activity" | "scheduled";
    }> = [];

    for (const s of sessionsRes.rows) {
      if (s.schema_id) completedKeySet.add(`${s.schema_id}:${s.session_date}`);
      workouts.push({
        id: `session-${s.id}`,
        date: s.session_date,
        title: s.routine_title,
        category: "strength",
        durationMinutes: s.duration_seconds ? Math.max(15, Math.round(s.duration_seconds / 60)) : 45,
        intensity: "high",
        completed: s.status === "completed",
        scheduledStartMinutes: Number.isFinite(s.start_minutes) ? s.start_minutes : 7 * 60,
        notes: s.client_notes ?? undefined,
        source: "session",
      });
    }

    for (const act of activitiesRes.rows) {
      workouts.push({
        id: `activity-${act.id}`,
        date: act.logged_date,
        title: act.title,
        category: mapActivityCategory(act.activity_type),
        durationMinutes: Math.max(10, act.duration_minutes || 30),
        intensity: mapIntensity(act.intensity),
        completed: true,
        scheduledStartMinutes: 17 * 60,
        notes: act.notes ?? undefined,
        source: "activity",
      });
    }

    // Expand scheduled assigned workouts across [from..to] for days not yet completed
    const fromDate = new Date(`${from}T12:00:00Z`);
    const toDate = new Date(`${to}T12:00:00Z`);
    const todayIso = toIsoDate(new Date());

    for (let cursor = new Date(fromDate); cursor <= toDate; cursor = new Date(cursor.getTime() + 86_400_000)) {
      const iso = toIsoDate(cursor);
      // Only project scheduled uncompleted workouts for today and future dates
      if (iso < todayIso) continue;
      // JS getUTCDay(): 0=Sun..6=Sat -> ISODOW: 1=Mon..7=Sun
      const jsDay = cursor.getUTCDay();
      const isoDow = jsDay === 0 ? 7 : jsDay;

      for (const a of assignmentsRes.rows) {
        if (!a.schedule_days || a.schedule_days.length === 0) continue;
        if (!a.schedule_days.includes(isoDow)) continue;
        if (completedKeySet.has(`${a.schema_id}:${iso}`)) continue;

        workouts.push({
          id: `sched-${a.assignment_id}-${iso}`,
          date: iso,
          title: a.title,
          category: "strength",
          durationMinutes: 45,
          intensity: "medium",
          completed: false,
          scheduledStartMinutes: 7 * 60,
          notes: "Scheduled TrainEngine program workout",
          source: "scheduled",
        });
      }
    }

    workouts.sort((a, b) => (a.date === b.date ? a.scheduledStartMinutes - b.scheduledStartMinutes : a.date.localeCompare(b.date)));
    return workouts;
  });
}

export async function registerExternalApiRoutes(app: FastifyInstance) {
  const clientOnly = { preHandler: [requireRole("client")] };

  // =========================================================================
  // 1. CLIENT PERSONAL API KEY MANAGEMENT (used from Client Profile UI)
  // =========================================================================
  app.get("/api/client/personal-api/status", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const row = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query<{
        token_prefix: string;
        label: string;
        last_used_at: string | null;
        created_at: string;
      }>(
        `SELECT token_prefix, label, last_used_at, created_at
         FROM client_api_tokens
         WHERE client_id = $1
         LIMIT 1`,
        [clientId]
      );
      return res.rows[0] ?? null;
    });

    const origin = getRequestOrigin(req);
    return reply.send({
      enabled: Boolean(row),
      baseUrl: origin,
      endpoints: {
        habits: "/api/v1/habits",
        meals: "/api/v1/meals",
        workouts: "/api/v1/workouts",
        summary: "/api/v1/summary",
      },
      tokenPrefix: row?.token_prefix ?? null,
      label: row?.label ?? null,
      lastUsedAt: row?.last_used_at ?? null,
      createdAt: row?.created_at ?? null,
    });
  });

  app.post("/api/client/personal-api/token", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const rawToken = `te_api_${randomBytes(24).toString("base64url")}`;
    const tokenHash = sha256Hex(rawToken);
    const tokenPrefix = rawToken.slice(0, 15);

    await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      await db.query(
        `INSERT INTO client_api_tokens (trainer_id, client_id, token_hash, token_prefix, updated_at)
         VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (client_id) DO UPDATE
         SET token_hash = EXCLUDED.token_hash,
             token_prefix = EXCLUDED.token_prefix,
             updated_at = now()`,
        [trainerId, clientId, tokenHash, tokenPrefix]
      );
    });

    return reply.code(201).send({
      token: rawToken,
      tokenPrefix,
      baseUrl: getRequestOrigin(req),
    });
  });

  app.delete("/api/client/personal-api/token", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      await db.query(`DELETE FROM client_api_tokens WHERE client_id = $1`, [clientId]);
    });
    return reply.send({ ok: true });
  });

  // =========================================================================
  // 2. EXTERNAL REST API (Token-Authenticated: Bearer te_api_... or X-API-Key)
  // =========================================================================
  async function requireExternalPrincipal(
    req: FastifyRequest,
    reply: FastifyReply
  ): Promise<ResolvedApiPrincipal | null> {
    const principal = await resolveExternalClient(req);
    if (!principal) {
      reply.code(401).send({
        error: "Unauthorized: pass Authorization: Bearer te_api_... or X-API-Key header",
      });
      return null;
    }
    return principal;
  }

  // --- GET Habits (/api/v1/habits & /api/habits) ---
  const handleGetHabits = async (req: FastifyRequest, reply: FastifyReply) => {
    const principal = await requireExternalPrincipal(req, reply);
    if (!principal) return;
    const { from, to } = parseDateRange((req.query as Record<string, unknown>) ?? {});
    const habits = await fetchHabitsForClient(principal, from, to);
    return reply.send({ habits, range: { from, to } });
  };
  app.get("/api/v1/habits", handleGetHabits);
  app.get("/api/habits", handleGetHabits);

  // --- POST Toggle Habit (/api/v1/habits/:habitId/toggle & /api/habits/:habitId/toggle) ---
  const ToggleHabitSchema = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    completed: z.boolean().optional(),
    value: z.coerce.number().min(0).max(100000).optional(),
  });

  const handleToggleHabit = async (
    req: FastifyRequest<{ Params: { habitId: string } }>,
    reply: FastifyReply
  ) => {
    const principal = await requireExternalPrincipal(req, reply);
    if (!principal) return;

    const parsed = ToggleHabitSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid habit toggle payload", details: parsed.error.flatten() });
    }

    const habitId = req.params.habitId;
    const targetDate = parsed.data.date ?? toIsoDate(new Date());

    const result = await withRlsTx(
      { role: "client", trainerId: principal.trainerId, userId: principal.clientId },
      async (db) => {
        const habitRes = await db.query<{ id: string; target_value: string }>(
          `SELECT id, target_value FROM client_habits WHERE id = $1 AND client_id = $2 LIMIT 1`,
          [habitId, principal.clientId]
        );
        if (!habitRes.rows[0]) return null;

        const existingRes = await db.query<{ completed: boolean; value: string }>(
          `SELECT completed, value FROM habit_logs WHERE habit_id = $1 AND logged_date = $2::date LIMIT 1`,
          [habitId, targetDate]
        );
        const currentlyCompleted = existingRes.rows[0]?.completed ?? false;
        const nextCompleted = parsed.data.completed ?? !currentlyCompleted;
        const targetVal = Number(habitRes.rows[0].target_value) || 1;
        const nextVal = parsed.data.value ?? (nextCompleted ? targetVal : 0);

        await db.query(
          `INSERT INTO habit_logs (trainer_id, habit_id, client_id, logged_date, value, completed, updated_at)
           VALUES ($1, $2, $3, $4::date, $5, $6, now())
           ON CONFLICT (habit_id, logged_date) DO UPDATE
           SET value = EXCLUDED.value,
               completed = EXCLUDED.completed,
               updated_at = now()`,
          [principal.trainerId, habitId, principal.clientId, targetDate, nextVal, nextCompleted]
        );

        return { habitId, date: targetDate, completed: nextCompleted, value: nextVal };
      }
    );

    if (!result) return reply.code(404).send({ error: "Habit not found" });
    return reply.send(result);
  };
  app.post("/api/v1/habits/:habitId/toggle", handleToggleHabit);
  app.post("/api/habits/:habitId/toggle", handleToggleHabit);

  // --- GET Meals (/api/v1/meals & /api/meals) ---
  const handleGetMeals = async (req: FastifyRequest, reply: FastifyReply) => {
    const principal = await requireExternalPrincipal(req, reply);
    if (!principal) return;
    const { from, to } = parseDateRange((req.query as Record<string, unknown>) ?? {});
    const data = await fetchMealsForClient(principal, from, to);
    return reply.send({ ...data, range: { from, to } });
  };
  app.get("/api/v1/meals", handleGetMeals);
  app.get("/api/meals", handleGetMeals);

  // --- POST Log Meal (/api/v1/meals & /api/meals) ---
  const CreateMealSchema = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    mealType: z.enum(["breakfast", "lunch", "dinner", "snack", "snacks"]).default("lunch"),
    title: z.string().trim().min(1).max(160),
    calories: z.coerce.number().min(0).max(10000).default(0),
    proteinGrams: z.coerce.number().min(0).max(500).default(0),
    carbsGrams: z.coerce.number().min(0).max(1000).default(0),
    fatGrams: z.coerce.number().min(0).max(500).default(0),
    fiberGrams: z.coerce.number().min(0).max(200).default(0),
    servings: z.coerce.number().min(0.05).max(50).default(1),
    servingDesc: z.string().trim().max(120).optional(),
  });

  const handleCreateMeal = async (req: FastifyRequest, reply: FastifyReply) => {
    const principal = await requireExternalPrincipal(req, reply);
    if (!principal) return;

    const parsed = CreateMealSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid meal payload", details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const slot = d.mealType === "snack" ? "snacks" : d.mealType;
    const date = d.date ?? toIsoDate(new Date());

    const row = await withRlsTx(
      { role: "client", trainerId: principal.trainerId, userId: principal.clientId },
      async (db) => {
        const res = await db.query<{ id: string }>(
          `INSERT INTO nutrition_logs (
             trainer_id, client_id, logged_date, meal_slot, item_name, calories, protein_g, carbs_g, fat_g, fiber_g, servings, serving_desc
           ) VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           RETURNING id`,
          [
            principal.trainerId,
            principal.clientId,
            date,
            slot,
            d.title,
            Math.round(d.calories),
            d.proteinGrams,
            d.carbsGrams,
            d.fatGrams,
            d.fiberGrams,
            d.servings,
            d.servingDesc ?? null,
          ]
        );
        return res.rows[0];
      }
    );

    return reply.code(201).send({
      id: row.id,
      date,
      mealType: slot === "snacks" ? "snack" : slot,
      title: d.title,
      calories: Math.round(d.calories),
      proteinGrams: d.proteinGrams,
      carbsGrams: d.carbsGrams,
      fatGrams: d.fatGrams,
      servingDesc: d.servingDesc,
    });
  };
  app.post("/api/v1/meals", handleCreateMeal);
  app.post("/api/meals", handleCreateMeal);

  // --- GET Food Database Search (/api/v1/foods/search) ---
  app.get<{ Querystring: { q?: string; category?: string; external?: string } }>(
    "/api/v1/foods/search",
    async (req, reply) => {
      const principal = await requireExternalPrincipal(req, reply);
      if (!principal) return;

      const q = (req.query.q ?? "").trim();
      const category = (req.query.category ?? "all").trim().toLowerCase();
      const includeExternal =
        req.query.external !== "0" && q.length >= 2 && (category === "all" || category === "packaged");

      const localRows = await withRlsTx(
        { role: "client", trainerId: principal.trainerId, userId: principal.clientId },
        async (db) => {
          const params: unknown[] = [principal.clientId, principal.trainerId];
          const clauses: string[] = [
            `(trainer_id IS NULL OR (trainer_id = $2 AND (client_id IS NULL OR client_id = $1)))`,
          ];
          if (category && category !== "all") {
            params.push(category);
            clauses.push(`LOWER(category) = $${params.length}`);
          }
          if (q.length > 0) {
            const qLower = q.toLowerCase();
            const qNoApos = qLower.replace(/['’]/g, "");
            params.push(`%${qLower}%`);
            const likeIdx = params.length;
            params.push(`%${qNoApos}%`);
            const noAposIdx = params.length;
            params.push(q.replace(/\D/g, "") || "__none__");
            const codeIdx = params.length;
            clauses.push(
              `(LOWER(name) LIKE $${likeIdx} OR LOWER(COALESCE(brand, '')) LIKE $${likeIdx} OR REPLACE(LOWER(name), '''', '') LIKE $${noAposIdx} OR REPLACE(LOWER(COALESCE(brand, '')), '''', '') LIKE $${noAposIdx} OR COALESCE(barcode, '') = $${codeIdx})`
            );
          }

          const sql = `
            SELECT id, name, brand, barcode, category, serving_desc, serving_grams,
                   calories, protein_g, carbs_g, fat_g, fiber_g, is_verified, source
            FROM foods
            WHERE ${clauses.join(" AND ")}
            ORDER BY (client_id = $1) DESC, (source = 'curated') DESC, name ASC
            LIMIT 30
          `;
          const res = await db.query(sql, params);
          return res.rows;
        }
      );

      const localItems: NormalizedFoodResult[] = localRows.map((r) => ({
        id: r.id,
        name: r.name,
        brand: r.brand ?? null,
        barcode: r.barcode ?? null,
        category: r.category ?? "general",
        servingDesc: r.serving_desc,
        servingGrams: Number(r.serving_grams ?? 100),
        calories: Number(r.calories),
        proteinG: Number(r.protein_g),
        carbsG: Number(r.carbs_g),
        fatG: Number(r.fat_g),
        fiberG: Number(r.fiber_g ?? 0),
        isVerified: Boolean(r.is_verified),
        source: (r.source as "curated" | "openfoodfacts" | "custom") || "curated",
      }));

      let externalItems: NormalizedFoodResult[] = [];
      if (includeExternal) {
        const offHits = await searchOpenFoodFacts(q, 12);
        const existingNames = new Set(
          localItems.map((i) => `${i.name.toLowerCase()}|${(i.brand || "").toLowerCase()}`)
        );
        externalItems = offHits.filter(
          (hit) => !existingNames.has(`${hit.name.toLowerCase()}|${(hit.brand || "").toLowerCase()}`)
        );
      }

      return reply.send({
        local: localItems,
        external: externalItems,
        items: [...localItems, ...externalItems],
      });
    }
  );

  // --- POST AI Meal Estimator (/api/v1/meals/ai-estimate) ---
  app.post("/api/v1/meals/ai-estimate", async (req, reply) => {
    const principal = await requireExternalPrincipal(req, reply);
    if (!principal) return;

    const parsed = z
      .object({
        description: z.string().trim().max(1000).optional(),
        imageBase64: z.string().max(6_500_000).optional(),
        imageMimeType: z.enum(["image/jpeg", "image/png", "image/webp", "image/heic"]).optional(),
      })
      .safeParse(req.body ?? {});

    if (!parsed.success || (!parsed.data.description && !parsed.data.imageBase64)) {
      return reply.code(400).send({ error: "Describe your meal or attach a photo first." });
    }
    if (!isGeminiConfigured()) {
      return reply.code(503).send({ error: "AI meal estimation is not configured on this server." });
    }

    try {
      const estimate = await estimateMealWithGemini(parsed.data);
      return reply.send({ estimate });
    } catch (err) {
      return reply.code(422).send({
        error: err instanceof Error ? err.message : "Could not estimate meal right now.",
      });
    }
  });

  // --- GET Workouts (/api/v1/workouts & /api/workouts) ---
  const handleGetWorkouts = async (req: FastifyRequest, reply: FastifyReply) => {
    const principal = await requireExternalPrincipal(req, reply);
    if (!principal) return;
    const { from, to } = parseDateRange((req.query as Record<string, unknown>) ?? {});
    const workouts = await fetchWorkoutsForClient(principal, from, to);
    return reply.send({ workouts, range: { from, to } });
  };
  app.get("/api/v1/workouts", handleGetWorkouts);
  app.get("/api/workouts", handleGetWorkouts);

  // --- POST Log Workout / Activity (/api/v1/workouts & /api/workouts) ---
  const CreateWorkoutSchema = z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    title: z.string().trim().min(1).max(160),
    category: z.enum(["strength", "cardio", "mobility", "sport", "walk"]).default("strength"),
    durationMinutes: z.coerce.number().min(1).max(600).default(45),
    intensity: z.enum(["low", "medium", "high"]).default("medium"),
    notes: z.string().trim().max(500).optional(),
  });

  const handleCreateWorkout = async (req: FastifyRequest, reply: FastifyReply) => {
    const principal = await requireExternalPrincipal(req, reply);
    if (!principal) return;

    const parsed = CreateWorkoutSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid workout payload", details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const date = d.date ?? toIsoDate(new Date());
    const dbIntensity = d.intensity === "low" ? "light" : d.intensity === "high" ? "vigorous" : "moderate";
    const activityType =
      d.category === "walk"
        ? "walking"
        : d.category === "mobility"
          ? "yoga"
          : d.category === "cardio"
            ? "cardio"
            : "custom";

    const row = await withRlsTx(
      { role: "client", trainerId: principal.trainerId, userId: principal.clientId },
      async (db) => {
        const res = await db.query<{ id: string }>(
          `INSERT INTO client_activity_logs (
             trainer_id, client_id, activity_type, title, duration_minutes, intensity, notes, logged_date
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::date)
           RETURNING id`,
          [
            principal.trainerId,
            principal.clientId,
            activityType,
            d.title,
            Math.round(d.durationMinutes),
            dbIntensity,
            d.notes ?? null,
            date,
          ]
        );
        return res.rows[0];
      }
    );

    return reply.code(201).send({
      id: `activity-${row.id}`,
      date,
      title: d.title,
      category: d.category,
      durationMinutes: Math.round(d.durationMinutes),
      intensity: d.intensity,
      completed: true,
      source: "activity",
    });
  };
  app.post("/api/v1/workouts", handleCreateWorkout);
  app.post("/api/workouts", handleCreateWorkout);

  // --- GET Unified Summary (/api/v1/summary & /api/summary) ---
  const handleGetSummary = async (req: FastifyRequest, reply: FastifyReply) => {
    const principal = await requireExternalPrincipal(req, reply);
    if (!principal) return;
    const { from, to } = parseDateRange((req.query as Record<string, unknown>) ?? {});
    const [habits, mealData, workouts] = await Promise.all([
      fetchHabitsForClient(principal, from, to),
      fetchMealsForClient(principal, from, to),
      fetchWorkoutsForClient(principal, from, to),
    ]);

    return reply.send({
      habits,
      meals: mealData.meals,
      targets: mealData.targets,
      workouts,
      range: { from, to },
      syncedAt: new Date().toISOString(),
    });
  };
  app.get("/api/v1/summary", handleGetSummary);
  app.get("/api/summary", handleGetSummary);
}
