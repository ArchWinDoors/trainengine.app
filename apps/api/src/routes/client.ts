import { createHash, randomBytes } from "node:crypto";
import { deriveBrandTokens, HexColorSchema } from "@trainengine/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { isProtectedDemoEmail } from "../config.js";
import { withRlsTx } from "../db/pool.js";
import { ensureDefaultCheckinTemplate } from "../lib/defaultCheckin.js";
import { estimateMealWithGemini, isGeminiConfigured } from "../lib/gemini.js";
import {
  cacheOpenFoodFactsFood,
  lookupOpenFoodFactsBarcode,
  searchOpenFoodFacts,
  type NormalizedFoodResult,
} from "../lib/openFoodFacts.js";
import { resolveCdnUrl } from "../lib/s3.js";
import { resolveTechniqueVideoPayload } from "../lib/techniqueVideo.js";
import { clearSessionCookie, requireRole } from "../middleware/auth.js";

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

function getWebhookOrigin(req: FastifyRequest): string {
  const fwdProto = (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim();
  const proto = fwdProto === "https" ? "https" : req.protocol === "https" ? "https" : "https";
  const host =
    (req.headers["x-dev-host"] as string | undefined) ||
    (req.headers["x-forwarded-host"] as string | undefined)?.split(",")[0]?.trim() ||
    req.headers.host ||
    "trainengine.app";
  return `${proto}://${host}`;
}

function normalizeIsoDate(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const m = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  const d = new Date(parsed);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function mapHealthActivityType(name: string): { activityType: string; iconKey: string } {
  const n = name.toLowerCase();
  if (n.includes("walk") || n.includes("hike")) return { activityType: "walking", iconKey: "directions_walk" };
  if (n.includes("swim")) return { activityType: "swimming", iconKey: "pool" };
  if (n.includes("cycl") || n.includes("bike")) return { activityType: "cycling", iconKey: "directions_bike" };
  if (n.includes("run") || n.includes("cardio") || n.includes("ellip") || n.includes("row") || n.includes("hiit")) {
    return { activityType: "cardio", iconKey: "directions_run" };
  }
  if (n.includes("yoga") || n.includes("stretch") || n.includes("pilates") || n.includes("mind")) {
    return { activityType: "yoga", iconKey: "self_improvement" };
  }
  if (n.includes("yard") || n.includes("garden")) return { activityType: "yardwork", iconKey: "yard" };
  if (n.includes("house") || n.includes("clean")) return { activityType: "housework", iconKey: "cleaning_services" };
  return { activityType: "custom", iconKey: "bolt" };
}

function pickExerciseThumb(
  maleKey: string | null | undefined,
  femaleKey: string | null | undefined,
  preferFemale: boolean
): string | null {
  return resolveCdnUrl(preferFemale ? (femaleKey ?? maleKey ?? null) : (maleKey ?? femaleKey ?? null));
}

function pickExerciseMedia(
  ex: {
    thumbnail_key?: string | null;
    poster_key?: string | null;
    demo_video_key?: string | null;
    demo_video_webm_key?: string | null;
    female_thumbnail_key?: string | null;
    female_poster_key?: string | null;
    female_demo_video_key?: string | null;
    female_demo_video_webm_key?: string | null;
  },
  preferFemale: boolean
) {
  const hasMale = Boolean(ex.demo_video_key || ex.thumbnail_key);
  const hasFemale = Boolean(ex.female_demo_video_key || ex.female_thumbnail_key);
  const useFemale = hasFemale && (preferFemale || !hasMale);
  return {
    preferredGender: (useFemale ? "female" : "male") as "female" | "male",
    thumbnailUrl: resolveCdnUrl(
      useFemale
        ? (ex.female_thumbnail_key ?? ex.thumbnail_key ?? null)
        : (ex.thumbnail_key ?? ex.female_thumbnail_key ?? null)
    ),
    posterUrl: resolveCdnUrl(
      useFemale
        ? (ex.female_poster_key ?? ex.poster_key ?? null)
        : (ex.poster_key ?? ex.female_poster_key ?? null)
    ),
    demoVideoUrl: resolveCdnUrl(
      useFemale
        ? (ex.female_demo_video_key ?? ex.demo_video_key ?? null)
        : (ex.demo_video_key ?? ex.female_demo_video_key ?? null)
    ),
    demoVideoWebmUrl: resolveCdnUrl(
      useFemale
        ? (ex.female_demo_video_webm_key ?? ex.demo_video_webm_key ?? null)
        : (ex.demo_video_webm_key ?? ex.female_demo_video_webm_key ?? null)
    ),
  };
}

export async function registerClientRoutes(app: FastifyInstance) {
  const clientOnly = { preHandler: [requireRole("client")] };

  // ============================================================
  // 1. HOME DASHBOARD (Tasks, Resources Counts, Coach Notes)
  // ============================================================
  app.get("/api/client/home", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;

    const data = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const habits = await db.query(
        `SELECT h.id, h.title, h.icon_key, h.target_value, h.unit,
                COALESCE(hl.value, 0) AS logged_value,
                COALESCE(hl.completed, FALSE) AS completed
         FROM client_habits h
         LEFT JOIN habit_logs hl ON hl.habit_id = h.id AND hl.logged_date = CURRENT_DATE
         WHERE h.client_id = $1 AND h.is_active = TRUE
         ORDER BY h.created_at ASC`,
        [clientId]
      );
      const checkins = await db.query(
        `SELECT a.id AS assignment_id, a.cadence, ct.id AS template_id, ct.title, ct.banner_image_url,
                ct.trigger_mode, ct.reminder_enabled, ct.reminder_time,
                jsonb_array_length(ct.questions) AS question_count,
                a.next_due_date,
                EXISTS (
                  SELECT 1 FROM checkin_submissions cs
                  WHERE cs.template_id = ct.id AND cs.client_id = $1 AND cs.submitted_date = CURRENT_DATE
                ) AS completed_today
         FROM client_checkin_assignments a
         JOIN checkin_templates ct ON ct.id = a.template_id
         WHERE a.client_id = $1 AND a.is_active = TRUE
         ORDER BY (a.cadence = 'daily') DESC, (a.cadence = 'weekly') DESC, ct.created_at ASC`,
        [clientId]
      );
      const resources = await db.query<{ bucket: string; count: number }>(
        `SELECT bucket, COUNT(*)::int AS count FROM resources GROUP BY bucket`
      );
      const notes = await db.query<{
        id: string;
        title: string | null;
        body: string;
        is_pinned: boolean;
        read_at: string | null;
        created_at: string;
        author_id: string;
      }>(
        `SELECT cn.id, cn.title, cn.body, cn.is_pinned, cn.read_at, cn.created_at, cn.author_id
         FROM coach_notes cn
         WHERE cn.client_id = $1
         ORDER BY cn.is_pinned DESC, cn.created_at DESC
         LIMIT 5`,
        [clientId]
      );

      const schedRes = await db.query<{
        program_current_week: number;
        program_total_weeks: number;
        program_start_date: string | null;
      }>(
        `SELECT COALESCE(program_current_week, 1)::int AS program_current_week,
                COALESCE(program_total_weeks, 4)::int AS program_total_weeks,
                to_char(program_start_date, 'YYYY-MM-DD') AS program_start_date
         FROM client_profiles
         WHERE user_id = $1
         LIMIT 1`,
        [clientId]
      );
      const currentWeek = schedRes.rows[0]?.program_current_week ?? 1;
      const totalWeeks = schedRes.rows[0]?.program_total_weeks ?? 4;
      const startDate = schedRes.rows[0]?.program_start_date ?? null;

      const workoutsToday = await db.query(
        `SELECT a.id AS assignment_id, ws.id AS schema_id, ws.title, a.schedule_days, a.schedule_weeks,
                (a.schedule_days IS NULL OR cardinality(a.schedule_days) = 0) AS is_any_day,
                EXISTS (
                  SELECT 1 FROM workout_sessions s
                  WHERE s.client_id = $1 AND s.schema_id = ws.id
                    AND s.status = 'completed'
                    AND (s.started_at::date = CURRENT_DATE OR s.completed_at::date = CURRENT_DATE)
                ) AS completed_today
         FROM client_workout_assignments a
         JOIN workout_schemas ws ON ws.id = a.schema_id
         WHERE a.client_id = $1
           AND a.is_active = TRUE
           AND (
             a.schedule_days IS NULL
             OR cardinality(a.schedule_days) = 0
             OR EXTRACT(ISODOW FROM CURRENT_DATE)::smallint = ANY(a.schedule_days)
           )
           AND (
             a.schedule_weeks IS NULL
             OR cardinality(a.schedule_weeks) = 0
             OR $2::smallint = ANY(a.schedule_weeks)
           )
         ORDER BY (a.schedule_days IS NULL OR cardinality(a.schedule_days) = 0) ASC, a.sort_order ASC`,
        [clientId, currentWeek]
      );

      const resourceCounts = { vault: 0, collection: 0 };
      for (const r of resources.rows) {
        if (r.bucket === "vault") resourceCounts.vault = r.count;
        if (r.bucket === "collection") resourceCounts.collection = r.count;
      }

      const totalTasks = habits.rows.length + checkins.rows.length + workoutsToday.rows.length;
      const completedTasks =
        habits.rows.filter((h) => h.completed).length +
        checkins.rows.filter((c) => c.completed_today).length +
        workoutsToday.rows.filter((w) => w.completed_today).length;

      return {
        tasksSummary: { completed: completedTasks, total: totalTasks },
        programSchedule: { currentWeek, totalWeeks, startDate },
        todayWorkouts: workoutsToday.rows,
        checkins: checkins.rows,
        habits: habits.rows,
        resources: resourceCounts,
        notes: notes.rows,
      };
    });

    // Resolve coach display names for notes (client RLS restricts users table to own row)
    const authorIds = Array.from(new Set(data.notes.map((n) => n.author_id).filter(Boolean)));
    const authorNames = new Map<string, string>();
    if (authorIds.length > 0) {
      await withRlsTx({ role: "auth_system" }, async (db) => {
        const res = await db.query<{ id: string; full_name: string }>(
          `SELECT id, full_name FROM users WHERE trainer_id = $1 AND id = ANY($2::uuid[])`,
          [trainerId, authorIds]
        );
        for (const r of res.rows) authorNames.set(r.id, r.full_name);
      });
    }

    const fallbackCoachName = req.tenant?.brandName ?? "Your Coach";
    return reply.send({
      ...data,
      notes: data.notes.map(({ author_id, ...rest }) => ({
        ...rest,
        coach_name: authorNames.get(author_id) ?? fallbackCoachName,
      })),
    });
  });

  // ============================================================
  // 2. ASSIGNED WORKOUTS, ACTIVE SESSION & SET LOGGING
  // ============================================================
  app.get("/api/client/workouts", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;

    const data = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const schedRes = await db.query<{
        program_current_week: number;
        program_total_weeks: number;
        program_start_date: string | null;
      }>(
        `SELECT COALESCE(program_current_week, 1)::int AS program_current_week,
                COALESCE(program_total_weeks, 4)::int AS program_total_weeks,
                to_char(program_start_date, 'YYYY-MM-DD') AS program_start_date
         FROM client_profiles
         WHERE user_id = $1
         LIMIT 1`,
        [clientId]
      );
      const res = await db.query(
        `SELECT a.id AS assignment_id, a.schedule_days, a.schedule_weeks, ws.id AS schema_id, ws.title,
                ws.hero_image_url, ws.workout_notes,
                (SELECT COUNT(*)::int FROM workout_schema_exercises wse
                 JOIN workout_schema_sections wss ON wss.id = wse.section_id
                 WHERE wss.schema_id = ws.id) AS exercise_count,
                EXISTS (
                  SELECT 1 FROM workout_sessions s
                  WHERE s.client_id = $1 AND s.schema_id = ws.id
                    AND s.status = 'completed'
                    AND (s.started_at::date = CURRENT_DATE OR s.completed_at::date = CURRENT_DATE)
                ) AS completed_today,
                (SELECT MAX(COALESCE(s.completed_at, s.started_at))
                 FROM workout_sessions s
                 WHERE s.client_id = $1 AND s.schema_id = ws.id AND s.status = 'completed') AS last_completed_at
         FROM client_workout_assignments a
         JOIN workout_schemas ws ON ws.id = a.schema_id
         WHERE a.client_id = $1 AND a.is_active = TRUE
         ORDER BY a.sort_order ASC`,
        [clientId]
      );
      return {
        workouts: res.rows,
        programSchedule: {
          currentWeek: schedRes.rows[0]?.program_current_week ?? 1,
          totalWeeks: schedRes.rows[0]?.program_total_weeks ?? 4,
          startDate: schedRes.rows[0]?.program_start_date ?? null,
        },
      };
    });
    return reply.send(data);
  });

  // Post-Workout History + Automated Progress Report (weight increases, active minutes delta, volume trends)
  app.get("/api/client/workouts/history", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;

    const result = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      // 1. Recent completed workout sessions (last 30)
      const sessionsRes = await db.query<{
        id: string;
        schema_id: string | null;
        routine_title: string;
        started_at: string;
        completed_at: string | null;
        duration_seconds: number | null;
        client_notes: string | null;
      }>(
        `SELECT id, schema_id, routine_title, started_at, completed_at, duration_seconds, client_notes
         FROM workout_sessions
         WHERE client_id = $1 AND status = 'completed'
         ORDER BY COALESCE(completed_at, started_at) DESC
         LIMIT 30`,
        [clientId]
      );

      const sessionIds = sessionsRes.rows.map((s) => s.id);
      const setsBySession = new Map<
        string,
        Map<
          string,
          {
            exerciseId: string;
            exerciseName: string;
            thumbnailUrl: string | null;
            sets: Array<{
              setNumber: number;
              reps: number | null;
              weightKg: number | null;
              timeSeconds: number | null;
              rir: number | null;
              volumeKg: number | null;
              estOneRmKg: number | null;
            }>;
          }
        >
      >();

      if (sessionIds.length > 0) {
        const profSexRes = await db.query<{ sex: string | null }>(
          `SELECT sex FROM client_profiles WHERE user_id = $1 LIMIT 1`,
          [clientId]
        );
        const preferFemaleHist = (profSexRes.rows[0]?.sex || "").toLowerCase() === "female";

        const setsRes = await db.query<{
          session_id: string;
          exercise_id: string;
          exercise_name: string;
          thumbnail_key: string | null;
          female_thumbnail_key: string | null;
          set_number: number;
          reps: number | null;
          weight_kg: string | null;
          time_seconds: number | null;
          rir: string | null;
          volume_kg: string | null;
          est_one_rm_kg: string | null;
        }>(
          `SELECT l.session_id, l.exercise_id, e.name AS exercise_name, e.thumbnail_key, e.female_thumbnail_key,
                  l.set_number, l.reps, l.weight_kg, l.time_seconds, l.rir,
                  l.volume_kg, l.est_one_rm_kg
           FROM workout_set_logs l
           JOIN exercises e ON e.id = l.exercise_id
           WHERE l.client_id = $1
             AND l.session_id = ANY($2::uuid[])
             AND l.is_completed = TRUE
           ORDER BY l.logged_at ASC, l.set_number ASC`,
          [clientId, sessionIds]
        );

        for (const r of setsRes.rows) {
          let exMap = setsBySession.get(r.session_id);
          if (!exMap) {
            exMap = new Map();
            setsBySession.set(r.session_id, exMap);
          }
          let entry = exMap.get(r.exercise_id);
          if (!entry) {
            entry = {
              exerciseId: r.exercise_id,
              exerciseName: r.exercise_name,
              thumbnailUrl: pickExerciseThumb(r.thumbnail_key, r.female_thumbnail_key, preferFemaleHist),
              sets: [],
            };
            exMap.set(r.exercise_id, entry);
          }
          entry.sets.push({
            setNumber: r.set_number,
            reps: r.reps,
            weightKg: r.weight_kg !== null ? Number(r.weight_kg) : null,
            timeSeconds: r.time_seconds,
            rir: r.rir !== null ? Number(r.rir) : null,
            volumeKg: r.volume_kg !== null ? Number(r.volume_kg) : null,
            estOneRmKg: r.est_one_rm_kg !== null ? Number(r.est_one_rm_kg) : null,
          });
        }
      }

      const sessions = sessionsRes.rows.map((s) => {
        const exercises = Array.from(setsBySession.get(s.id)?.values() ?? []);
        let totalSets = 0;
        let totalVolumeKg = 0;
        for (const ex of exercises) {
          totalSets += ex.sets.length;
          for (const st of ex.sets) {
            totalVolumeKg += st.volumeKg ?? 0;
          }
        }
        return {
          id: s.id,
          schemaId: s.schema_id,
          routineTitle: s.routine_title,
          startedAt: s.started_at,
          completedAt: s.completed_at,
          durationSeconds: s.duration_seconds ?? 0,
          clientNotes: s.client_notes,
          totalSets,
          totalVolumeKg: Math.round(totalVolumeKg),
          exercises,
        };
      });

      // 2. Active Minutes & Workout Counts (Current 7d vs Previous 7d)
      const wkStatsRes = await db.query<{
        workouts_this_7d: number;
        workouts_prev_7d: number;
        workout_mins_this_7d: number;
        workout_mins_prev_7d: number;
      }>(
        `SELECT
           COUNT(*) FILTER (WHERE COALESCE(completed_at, started_at) >= now() - interval '7 days')::int AS workouts_this_7d,
           COUNT(*) FILTER (WHERE COALESCE(completed_at, started_at) >= now() - interval '14 days'
                              AND COALESCE(completed_at, started_at) < now() - interval '7 days')::int AS workouts_prev_7d,
           COALESCE(ROUND(SUM(COALESCE(duration_seconds, 0)) FILTER (WHERE COALESCE(completed_at, started_at) >= now() - interval '7 days') / 60.0), 0)::int AS workout_mins_this_7d,
           COALESCE(ROUND(SUM(COALESCE(duration_seconds, 0)) FILTER (WHERE COALESCE(completed_at, started_at) >= now() - interval '14 days'
                                                                       AND COALESCE(completed_at, started_at) < now() - interval '7 days') / 60.0), 0)::int AS workout_mins_prev_7d
         FROM workout_sessions
         WHERE client_id = $1 AND status = 'completed'`,
        [clientId]
      );

      const actStatsRes = await db.query<{
        act_mins_this_7d: number;
        act_mins_prev_7d: number;
      }>(
        `SELECT
           COALESCE(SUM(duration_minutes) FILTER (WHERE logged_date >= CURRENT_DATE - 6), 0)::int AS act_mins_this_7d,
           COALESCE(SUM(duration_minutes) FILTER (WHERE logged_date >= CURRENT_DATE - 13 AND logged_date < CURRENT_DATE - 6), 0)::int AS act_mins_prev_7d
         FROM client_activity_logs
         WHERE client_id = $1`,
        [clientId]
      );

      const volStatsRes = await db.query<{
        vol_this_7d: number;
        vol_prev_7d: number;
      }>(
        `SELECT
           COALESCE(SUM(volume_kg) FILTER (WHERE logged_at >= now() - interval '7 days'), 0)::float AS vol_this_7d,
           COALESCE(SUM(volume_kg) FILTER (WHERE logged_at >= now() - interval '14 days'
                                             AND logged_at < now() - interval '7 days'), 0)::float AS vol_prev_7d
         FROM workout_set_logs
         WHERE client_id = $1 AND is_completed = TRUE`,
        [clientId]
      );

      // 3. Per-Exercise Weight Progression (Compare each exercise's latest session max weight vs earlier best/previous session)
      const weightProgRes = await db.query<{
        exercise_id: string;
        exercise_name: string;
        latest_max_kg: number;
        prev_max_kg: number;
        delta_kg: number;
      }>(
        `WITH per_session AS (
           SELECT l.exercise_id, e.name AS exercise_name, l.session_id,
                  MAX(l.weight_kg)::float AS max_kg,
                  MAX(COALESCE(ws.completed_at, ws.started_at, l.logged_at)) AS session_ts
           FROM workout_set_logs l
           JOIN workout_sessions ws ON ws.id = l.session_id
           JOIN exercises e ON e.id = l.exercise_id
           WHERE l.client_id = $1
             AND l.is_completed = TRUE
             AND l.weight_kg IS NOT NULL
             AND l.weight_kg > 0
           GROUP BY l.exercise_id, e.name, l.session_id
         ),
         ranked AS (
           SELECT *, ROW_NUMBER() OVER (PARTITION BY exercise_id ORDER BY session_ts DESC) AS rn
           FROM per_session
         )
         SELECT cur.exercise_id,
                cur.exercise_name,
                cur.max_kg AS latest_max_kg,
                prev.max_kg AS prev_max_kg,
                ROUND((cur.max_kg - prev.max_kg)::numeric, 1)::float AS delta_kg
         FROM ranked cur
         JOIN ranked prev ON prev.exercise_id = cur.exercise_id AND prev.rn = 2
         WHERE cur.rn = 1 AND cur.max_kg > prev.max_kg
         ORDER BY (cur.max_kg - prev.max_kg) DESC
         LIMIT 5`,
        [clientId]
      );

      const wk = wkStatsRes.rows[0];
      const act = actStatsRes.rows[0];
      const vol = volStatsRes.rows[0];

      const activeMinutesThis7d = (wk?.workout_mins_this_7d ?? 0) + (act?.act_mins_this_7d ?? 0);
      const activeMinutesPrev7d = (wk?.workout_mins_prev_7d ?? 0) + (act?.act_mins_prev_7d ?? 0);
      const activeMinutesDelta = activeMinutesThis7d - activeMinutesPrev7d;

      const volumeThis7d = Math.round(vol?.vol_this_7d ?? 0);
      const volumePrev7d = Math.round(vol?.vol_prev_7d ?? 0);
      const volumeDeltaKg = volumeThis7d - volumePrev7d;

      const weightGains = weightProgRes.rows.map((r) => ({
        exerciseId: r.exercise_id,
        exerciseName: r.exercise_name,
        latestMaxKg: r.latest_max_kg,
        prevMaxKg: r.prev_max_kg,
        deltaKg: r.delta_kg,
      }));

      // Build human-friendly training highlights for the Progress Report card
      const highlights: Array<{
        kind: "weight" | "activity" | "volume" | "workouts";
        icon: string;
        message: string;
        detail: string;
      }> = [];

      if (weightGains.length > 0) {
        const top = weightGains[0];
        highlights.push({
          kind: "weight",
          icon: "trending_up",
          message: `You increased your ${top.exerciseName} weight by +${top.deltaKg} kg — well done!`,
          detail: `${top.prevMaxKg} kg → ${top.latestMaxKg} kg${weightGains.length > 1 ? ` · Plus ${weightGains.length - 1} other lift gain${weightGains.length - 1 === 1 ? "" : "s"}` : ""}`,
        });
      }

      if (activeMinutesDelta > 0) {
        highlights.push({
          kind: "activity",
          icon: "bolt",
          message: `You were ${activeMinutesDelta} minute${activeMinutesDelta === 1 ? "" : "s"} more active this week!`,
          detail: `${activeMinutesThis7d} active mins over the last 7 days (up from ${activeMinutesPrev7d} mins)`,
        });
      } else if (activeMinutesThis7d > 0) {
        highlights.push({
          kind: "activity",
          icon: "timer",
          message: `You logged ${activeMinutesThis7d} active minute${activeMinutesThis7d === 1 ? "" : "s"} this week — keep it going!`,
          detail: `${wk?.workouts_this_7d ?? 0} completed workout${(wk?.workouts_this_7d ?? 0) === 1 ? "" : "s"} in the last 7 days`,
        });
      }

      if (volumeDeltaKg > 0 && volumePrev7d > 0) {
        const pct = Math.round((volumeDeltaKg / volumePrev7d) * 100);
        highlights.push({
          kind: "volume",
          icon: "fitness_center",
          message: `Total weight lifted is up +${volumeDeltaKg.toLocaleString()} kg (+${pct}%) this week!`,
          detail: `${volumeThis7d.toLocaleString()} kg total volume across completed sets`,
        });
      } else if ((wk?.workouts_this_7d ?? 0) > (wk?.workouts_prev_7d ?? 0)) {
        const diff = (wk?.workouts_this_7d ?? 0) - (wk?.workouts_prev_7d ?? 0);
        highlights.push({
          kind: "workouts",
          icon: "emoji_events",
          message: `You completed ${diff} more workout${diff === 1 ? "" : "s"} than last week!`,
          detail: `${wk?.workouts_this_7d ?? 0} workouts in the last 7 days`,
        });
      }

      return {
        progressReport: {
          workoutsThis7d: wk?.workouts_this_7d ?? 0,
          workoutsPrev7d: wk?.workouts_prev_7d ?? 0,
          activeMinutesThis7d,
          activeMinutesPrev7d,
          activeMinutesDelta,
          volumeThis7d,
          volumePrev7d,
          volumeDeltaKg,
          weightGains,
          highlights,
        },
        sessions,
      };
    });

    return reply.send(result);
  });

  // Full Training Statistics hub: calendar, streak, exercise history, month-by-month PRs, and Muscle Distribution
  app.get<{
    Querystring: { range?: string; from?: string; to?: string; month?: string };
  }>("/api/client/statistics", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;

    const rawRange = (req.query.range ?? "30d").toLowerCase();
    const range: "30d" | "90d" | "custom" | "all" =
      rawRange === "90d" || rawRange === "custom" || rawRange === "all" ? rawRange : "30d";

    const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
    const customFrom = req.query.from && isoDateRe.test(req.query.from) ? req.query.from : null;
    const customTo = req.query.to && isoDateRe.test(req.query.to) ? req.query.to : null;

    const now = new Date();
    const defaultMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    const monthParam =
      req.query.month && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : defaultMonth;

    type MuscleGroupKey =
      | "core"
      | "back"
      | "glutes"
      | "shoulders"
      | "quads"
      | "hamstrings"
      | "biceps"
      | "calves"
      | "triceps"
      | "chest"
      | "forearms";

    const MUSCLE_META: Array<{ key: MuscleGroupKey; label: string }> = [
      { key: "core", label: "Core" },
      { key: "back", label: "Back" },
      { key: "glutes", label: "Glutes" },
      { key: "shoulders", label: "Shoulders" },
      { key: "quads", label: "Quads" },
      { key: "hamstrings", label: "Hamstrings" },
      { key: "biceps", label: "Biceps" },
      { key: "calves", label: "Calves" },
      { key: "triceps", label: "Triceps" },
      { key: "chest", label: "Chest" },
      { key: "forearms", label: "Forearms" },
    ];

    function mapMuscleTokens(primaryMuscles: string[] | null, exerciseName: string, category: string | null): MuscleGroupKey[] {
      const found = new Set<MuscleGroupKey>();
      const checkText = (raw: string) => {
        const s = raw.toLowerCase();
        if (/(chest|pector|\bpec\b|pecs)/.test(s)) found.add("chest");
        if (/(back|\blat\b|lats|rhomboid|trapez|\btrap\b|traps|erector|spinal|rear delt)/.test(s)) found.add("back");
        if (/(shoulder|deltoid|\bdelt\b|delts|rotator)/.test(s)) found.add("shoulders");
        if (/(bicep|brachialis)/.test(s)) found.add("biceps");
        if (/(tricep)/.test(s)) found.add("triceps");
        if (/(forearm|wrist|grip)/.test(s)) found.add("forearms");
        if (/(core|\babs?\b|abdom|oblique|transverse)/.test(s)) found.add("core");
        if (/(glute|hip|abductor|adductor|piriformis)/.test(s)) found.add("glutes");
        if (/(quad|thigh|rectus femoris|vastus)/.test(s)) found.add("quads");
        if (/(hamstring|posterior chain|biceps femoris)/.test(s)) found.add("hamstrings");
        if (/(calf|calves|gastroc|soleus|tibialis|shin)/.test(s)) found.add("calves");
      };

      for (const m of primaryMuscles ?? []) {
        if (m) checkText(m);
      }

      if (found.size === 0) {
        const n = exerciseName.toLowerCase();
        if (/(bench|push[- ]?up|chest|pec|fly|dip)/.test(n)) found.add("chest");
        if (/(row|pull[- ]?up|pulldown|chin[- ]?up|lat |face pull|back extension|superman)/.test(n)) found.add("back");
        if (/(shoulder|overhead press|military press|arnold|lateral raise|front raise|external rotation|upright)/.test(n)) found.add("shoulders");
        if (/(bicep|hammer curl|preacher|concentration curl|\bcurl\b)/.test(n) && !/leg curl|hamstring/.test(n)) found.add("biceps");
        if (/(tricep|kickback|skull ?crusher|pushdown|overhead extension)/.test(n)) found.add("triceps");
        if (/(forearm|wrist|farmer)/.test(n)) found.add("forearms");
        if (/(plank|crunch|sit[- ]?up|dead bug|bird dog|pallof|hollow|ab |core|twist|leg raise)/.test(n)) found.add("core");
        if (/(glute|clam|bridge|hip thrust|donkey kick|abduction)/.test(n)) found.add("glutes");
        if (/(squat|lunge|leg press|leg extension|step[- ]?up|wall sit|bike|cycling|run|walk)/.test(n)) found.add("quads");
        if (/(hamstring|rdl|romanian|deadlift|leg curl|good morning|hinge)/.test(n)) found.add("hamstrings");
        if (/(calf|calves|heel raise|tibialis)/.test(n)) found.add("calves");
      }

      if (found.size === 0) {
        const c = (category ?? "").toLowerCase();
        if (c === "core") found.add("core");
        else if (c === "cardio") {
          found.add("quads");
          found.add("calves");
        } else {
          found.add("core");
        }
      }

      return Array.from(found);
    }

    const result = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      // 1. Preferred gender for 3D anatomical heat map
      const profRes = await db.query<{ sex: string | null }>(
        `SELECT sex FROM client_profiles WHERE user_id = $1 LIMIT 1`,
        [clientId]
      );
      const rawSex = (profRes.rows[0]?.sex ?? "").trim().toLowerCase();
      const preferredGender: "male" | "female" =
        rawSex === "female" || rawSex === "f" || rawSex === "woman" ? "female" : "male";

      // 2. All completed workout sessions for calendar + weekly streak
      const allSessRes = await db.query<{
        id: string;
        completed_date: string;
        week_start: string;
      }>(
        `SELECT id,
                TO_CHAR(COALESCE(completed_at, started_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS completed_date,
                TO_CHAR(DATE_TRUNC('week', COALESCE(completed_at, started_at) AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS week_start
         FROM workout_sessions
         WHERE client_id = $1 AND status = 'completed'
         ORDER BY COALESCE(completed_at, started_at) DESC`,
        [clientId]
      );

      const sessionCountsByDate: Record<string, number> = {};
      const activeDatesInMonth = new Set<string>();
      const activeWeeks = new Set<string>();

      for (const r of allSessRes.rows) {
        activeWeeks.add(r.week_start);
        if (r.completed_date.startsWith(`${monthParam}-`)) {
          activeDatesInMonth.add(r.completed_date);
          sessionCountsByDate[r.completed_date] = (sessionCountsByDate[r.completed_date] ?? 0) + 1;
        }
      }

      // Compute consecutive-week training streak (ending on current week or immediately prior week)
      function isoWeekStartUtc(d: Date): string {
        const copy = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
        const dow = copy.getUTCDay(); // 0=Sun..6=Sat
        const diffToMon = dow === 0 ? -6 : 1 - dow;
        copy.setUTCDate(copy.getUTCDate() + diffToMon);
        return copy.toISOString().slice(0, 10);
      }
      let streakWeeks = 0;
      const cursor = new Date();
      let cursorWeek = isoWeekStartUtc(cursor);
      if (!activeWeeks.has(cursorWeek)) {
        cursor.setUTCDate(cursor.getUTCDate() - 7);
        cursorWeek = isoWeekStartUtc(cursor);
      }
      while (activeWeeks.has(cursorWeek)) {
        streakWeeks += 1;
        cursor.setUTCDate(cursor.getUTCDate() - 7);
        cursorWeek = isoWeekStartUtc(cursor);
      }

      // 3. Date filter for Muscle Distribution & Weekly Sets
      const filterParams: unknown[] = [clientId];
      let dateFilterSql = "";
      if (range === "30d") {
        dateFilterSql = `AND COALESCE(ws.completed_at, ws.started_at, l.logged_at) >= now() - interval '30 days'`;
      } else if (range === "90d") {
        dateFilterSql = `AND COALESCE(ws.completed_at, ws.started_at, l.logged_at) >= now() - interval '90 days'`;
      } else if (range === "custom") {
        if (customFrom) {
          filterParams.push(customFrom);
          dateFilterSql += ` AND (COALESCE(ws.completed_at, ws.started_at, l.logged_at) AT TIME ZONE 'UTC')::date >= $${filterParams.length}::date`;
        }
        if (customTo) {
          filterParams.push(customTo);
          dateFilterSql += ` AND (COALESCE(ws.completed_at, ws.started_at, l.logged_at) AT TIME ZONE 'UTC')::date <= $${filterParams.length}::date`;
        }
      }

      const rangeSetsRes = await db.query<{
        exercise_id: string;
        exercise_name: string;
        category: string | null;
        primary_muscles: string[] | null;
        volume_kg: string | null;
        week_start: string;
      }>(
        `SELECT l.exercise_id,
                e.name AS exercise_name,
                e.category,
                e.primary_muscles,
                l.volume_kg,
                TO_CHAR(DATE_TRUNC('week', COALESCE(ws.completed_at, ws.started_at, l.logged_at) AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS week_start
         FROM workout_set_logs l
         JOIN workout_sessions ws ON ws.id = l.session_id
         JOIN exercises e ON e.id = l.exercise_id
         WHERE l.client_id = $1
           AND l.is_completed = TRUE
           AND ws.status = 'completed'
           ${dateFilterSql}`,
        filterParams
      );

      const groupCounts = new Map<MuscleGroupKey, { sets: number; volumeKg: number; exercises: Set<string> }>();
      for (const m of MUSCLE_META) {
        groupCounts.set(m.key, { sets: 0, volumeKg: 0, exercises: new Set() });
      }
      const weeklyMap = new Map<string, { sets: number; volumeKg: number }>();

      for (const r of rangeSetsRes.rows) {
        const vol = Number(r.volume_kg ?? 0);
        const w = weeklyMap.get(r.week_start) ?? { sets: 0, volumeKg: 0 };
        w.sets += 1;
        w.volumeKg += vol;
        weeklyMap.set(r.week_start, w);

        const mapped = mapMuscleTokens(r.primary_muscles, r.exercise_name, r.category);
        for (const key of mapped) {
          const entry = groupCounts.get(key)!;
          entry.sets += 1;
          entry.volumeKg += vol;
          entry.exercises.add(r.exercise_id);
        }
      }

      let totalMuscleAssignments = 0;
      let maxGroupSets = 0;
      for (const entry of groupCounts.values()) {
        totalMuscleAssignments += entry.sets;
        if (entry.sets > maxGroupSets) maxGroupSets = entry.sets;
      }

      const groups = MUSCLE_META.map((m) => {
        const entry = groupCounts.get(m.key)!;
        const pct = totalMuscleAssignments > 0 ? Math.round((entry.sets / totalMuscleAssignments) * 100) : 0;
        let heatLevel: 0 | 1 | 2 | 3 | 4 = 0;
        if (entry.sets > 0 && maxGroupSets > 0) {
          const ratio = entry.sets / maxGroupSets;
          heatLevel = ratio > 0.75 ? 4 : ratio > 0.5 ? 3 : ratio > 0.25 ? 2 : 1;
        }
        return {
          key: m.key,
          label: m.label,
          sets: entry.sets,
          volumeKg: Math.round(entry.volumeKg),
          pct,
          heatLevel,
          exerciseCount: entry.exercises.size,
        };
      });

      const sortedBySets = [...groups].sort((a, b) => b.sets - a.sets || a.label.localeCompare(b.label));
      const mostTrained = sortedBySets[0] && sortedBySets[0].sets > 0 ? sortedBySets[0] : null;
      const leastTrained = [...groups].sort((a, b) => a.sets - b.sets || a.label.localeCompare(b.label))[0] ?? null;

      const pushSets =
        (groupCounts.get("chest")?.sets ?? 0) +
        (groupCounts.get("shoulders")?.sets ?? 0) +
        (groupCounts.get("triceps")?.sets ?? 0);
      const pullSets =
        (groupCounts.get("back")?.sets ?? 0) +
        (groupCounts.get("biceps")?.sets ?? 0) +
        (groupCounts.get("forearms")?.sets ?? 0);

      let pushPullRatio = "0 : 0";
      let pushPullLabel = "No upper sets yet";
      if (pushSets > 0 && pullSets > 0) {
        const ratio = Math.round((pushSets / pullSets) * 10) / 10;
        pushPullRatio = `${ratio} : 1`;
        pushPullLabel = ratio > 1.2 ? "Push-heavy" : ratio < 0.8 ? "Pull-heavy" : "Balanced";
      } else if (pushSets > 0) {
        pushPullRatio = `${pushSets} : 0`;
        pushPullLabel = "Push-only";
      } else if (pullSets > 0) {
        pushPullRatio = `0 : ${pullSets}`;
        pushPullLabel = "Pull-only";
      }

      const upperSets = pushSets + pullSets;
      const lowerSets =
        (groupCounts.get("quads")?.sets ?? 0) +
        (groupCounts.get("hamstrings")?.sets ?? 0) +
        (groupCounts.get("glutes")?.sets ?? 0) +
        (groupCounts.get("calves")?.sets ?? 0);
      const upperLowerTotal = upperSets + lowerSets;
      const upperPct = upperLowerTotal > 0 ? Math.round((upperSets / upperLowerTotal) * 100) : 0;
      const lowerPct = upperLowerTotal > 0 ? 100 - upperPct : 0;

      // Build continuous Weekly Sets series (last 8-12 weeks depending on range)
      const numWeeks = range === "30d" ? 6 : range === "90d" ? 12 : Math.max(8, Math.min(16, weeklyMap.size || 8));
      const weeklySets: Array<{ weekStart: string; label: string; sets: number; volumeKg: number }> = [];
      const curMonday = new Date(`${isoWeekStartUtc(now)}T00:00:00Z`);
      for (let i = numWeeks - 1; i >= 0; i--) {
        const d = new Date(curMonday);
        d.setUTCDate(curMonday.getUTCDate() - i * 7);
        const key = d.toISOString().slice(0, 10);
        const entry = weeklyMap.get(key) ?? { sets: 0, volumeKg: 0 };
        weeklySets.push({
          weekStart: key,
          label: `${d.getUTCDate()}/${d.getUTCMonth() + 1}`,
          sets: entry.sets,
          volumeKg: Math.round(entry.volumeKg),
        });
      }
      const totalWeeklySetsSum = weeklySets.reduce((acc, w) => acc + w.sets, 0);
      const avgWeeklySets = weeklySets.length > 0 ? Math.round(totalWeeklySetsSum / weeklySets.length) : 0;

      // 4. Exercise History directory (all exercises this client has logged)
      const exHistRes = await db.query<{
        exercise_id: string;
        name: string;
        category: string | null;
        thumbnail_key: string | null;
        female_thumbnail_key: string | null;
        primary_muscles: string[] | null;
        sessions_count: number;
        total_sets: number;
        best_weight_kg: number;
        best_one_rm_kg: number;
        best_volume_kg: number;
        last_performed_at: string;
      }>(
        `SELECT l.exercise_id,
                e.name,
                e.category,
                e.thumbnail_key,
                e.female_thumbnail_key,
                e.primary_muscles,
                COUNT(DISTINCT l.session_id)::int AS sessions_count,
                COUNT(*)::int AS total_sets,
                COALESCE(MAX(l.weight_kg), 0)::float AS best_weight_kg,
                COALESCE(MAX(l.est_one_rm_kg), 0)::float AS best_one_rm_kg,
                COALESCE(MAX(l.volume_kg), 0)::float AS best_volume_kg,
                MAX(COALESCE(ws.completed_at, ws.started_at, l.logged_at)) AS last_performed_at
         FROM workout_set_logs l
         JOIN workout_sessions ws ON ws.id = l.session_id
         JOIN exercises e ON e.id = l.exercise_id
         WHERE l.client_id = $1
           AND l.is_completed = TRUE
           AND ws.status = 'completed'
         GROUP BY l.exercise_id, e.name, e.category, e.thumbnail_key, e.female_thumbnail_key, e.primary_muscles
         ORDER BY last_performed_at DESC`,
        [clientId]
      );

      const preferFemaleStats = preferredGender === "female";
      const exerciseHistory = exHistRes.rows.map((r) => ({
        exerciseId: r.exercise_id,
        name: r.name,
        category: r.category ?? "strength",
        thumbnailUrl: pickExerciseThumb(r.thumbnail_key, r.female_thumbnail_key, preferFemaleStats),
        muscleGroups: mapMuscleTokens(r.primary_muscles, r.name, r.category),
        sessionsCount: r.sessions_count,
        totalSets: r.total_sets,
        bestWeightKg: Math.round(r.best_weight_kg * 10) / 10,
        bestOneRmKg: Math.round(r.best_one_rm_kg * 10) / 10,
        bestVolumeKg: Math.round(r.best_volume_kg),
        lastPerformedAt: r.last_performed_at,
      }));

      // 5. Personal Records timeline (month by month)
      const prRowsRes = await db.query<{
        exercise_id: string;
        exercise_name: string;
        thumbnail_key: string | null;
        female_thumbnail_key: string | null;
        session_id: string;
        routine_title: string;
        performed_at: string;
        month_key: string;
        max_weight_kg: number;
        max_one_rm_kg: number;
        max_volume_kg: number;
        max_reps: number;
      }>(
        `SELECT l.exercise_id,
                e.name AS exercise_name,
                e.thumbnail_key,
                e.female_thumbnail_key,
                l.session_id,
                ws.routine_title,
                MAX(COALESCE(ws.completed_at, ws.started_at, l.logged_at)) AS performed_at,
                TO_CHAR(MAX(COALESCE(ws.completed_at, ws.started_at, l.logged_at)) AT TIME ZONE 'UTC', 'YYYY-MM') AS month_key,
                COALESCE(MAX(l.weight_kg), 0)::float AS max_weight_kg,
                COALESCE(MAX(l.est_one_rm_kg), 0)::float AS max_one_rm_kg,
                COALESCE(MAX(l.volume_kg), 0)::float AS max_volume_kg,
                COALESCE(MAX(l.reps), 0)::int AS max_reps
         FROM workout_set_logs l
         JOIN workout_sessions ws ON ws.id = l.session_id
         JOIN exercises e ON e.id = l.exercise_id
         WHERE l.client_id = $1
           AND l.is_completed = TRUE
           AND ws.status = 'completed'
         GROUP BY l.exercise_id, e.name, e.thumbnail_key, e.female_thumbnail_key, l.session_id, ws.routine_title
         ORDER BY performed_at ASC`,
        [clientId]
      );

      const runningBest = new Map<
        string,
        { weight: number; oneRm: number; volume: number; reps: number }
      >();
      const prByMonth = new Map<
        string,
        Array<{
          id: string;
          exerciseId: string;
          exerciseName: string;
          thumbnailUrl: string | null;
          routineTitle: string;
          performedAt: string;
          recordType: "Max Weight" | "Max 1RM" | "Best Volume" | "Max Reps";
          valueLabel: string;
          deltaLabel: string | null;
        }>
      >();

      for (const row of prRowsRes.rows) {
        const prev = runningBest.get(row.exercise_id) ?? { weight: 0, oneRm: 0, volume: 0, reps: 0 };
        const items = prByMonth.get(row.month_key) ?? [];
        const thumb = pickExerciseThumb(row.thumbnail_key, row.female_thumbnail_key, preferFemaleStats);

        if (row.max_weight_kg > prev.weight) {
          const delta = prev.weight > 0 ? Math.round((row.max_weight_kg - prev.weight) * 10) / 10 : 0;
          items.push({
            id: `${row.session_id}-${row.exercise_id}-w`,
            exerciseId: row.exercise_id,
            exerciseName: row.exercise_name,
            thumbnailUrl: thumb,
            routineTitle: row.routine_title,
            performedAt: row.performed_at,
            recordType: "Max Weight",
            valueLabel: `${Math.round(row.max_weight_kg * 10) / 10} kg`,
            deltaLabel: delta > 0 ? `+${delta} kg` : "First PR",
          });
          prev.weight = row.max_weight_kg;
        } else if (row.max_one_rm_kg > prev.oneRm) {
          const delta = prev.oneRm > 0 ? Math.round((row.max_one_rm_kg - prev.oneRm) * 10) / 10 : 0;
          items.push({
            id: `${row.session_id}-${row.exercise_id}-1rm`,
            exerciseId: row.exercise_id,
            exerciseName: row.exercise_name,
            thumbnailUrl: thumb,
            routineTitle: row.routine_title,
            performedAt: row.performed_at,
            recordType: "Max 1RM",
            valueLabel: `${Math.round(row.max_one_rm_kg * 10) / 10} kg`,
            deltaLabel: delta > 0 ? `+${delta} kg` : "First PR",
          });
          prev.oneRm = row.max_one_rm_kg;
        } else if (row.max_volume_kg > prev.volume) {
          const delta = prev.volume > 0 ? Math.round(row.max_volume_kg - prev.volume) : 0;
          items.push({
            id: `${row.session_id}-${row.exercise_id}-vol`,
            exerciseId: row.exercise_id,
            exerciseName: row.exercise_name,
            thumbnailUrl: thumb,
            routineTitle: row.routine_title,
            performedAt: row.performed_at,
            recordType: "Best Volume",
            valueLabel: `${Math.round(row.max_volume_kg)} kg`,
            deltaLabel: delta > 0 ? `+${delta} kg` : "First PR",
          });
          prev.volume = row.max_volume_kg;
        } else if (row.max_weight_kg === 0 && row.max_reps > prev.reps) {
          const delta = prev.reps > 0 ? row.max_reps - prev.reps : 0;
          items.push({
            id: `${row.session_id}-${row.exercise_id}-reps`,
            exerciseId: row.exercise_id,
            exerciseName: row.exercise_name,
            thumbnailUrl: thumb,
            routineTitle: row.routine_title,
            performedAt: row.performed_at,
            recordType: "Max Reps",
            valueLabel: `${row.max_reps} reps`,
            deltaLabel: delta > 0 ? `+${delta} reps` : "First PR",
          });
          prev.reps = row.max_reps;
        }

        if (row.max_one_rm_kg > prev.oneRm) prev.oneRm = row.max_one_rm_kg;
        if (row.max_volume_kg > prev.volume) prev.volume = row.max_volume_kg;
        if (row.max_reps > prev.reps) prev.reps = row.max_reps;
        runningBest.set(row.exercise_id, prev);
        if (items.length > 0) prByMonth.set(row.month_key, items);
      }

      const personalRecordsByMonth = Array.from(prByMonth.entries())
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([monthKey, records]) => {
          const [y, m] = monthKey.split("-").map(Number);
          const monthLabel = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          });
          return {
            monthKey,
            monthLabel,
            records: [...records].reverse(),
          };
        });

      return {
        preferredGender,
        streakWeeks,
        totalCompletedWorkouts: allSessRes.rows.length,
        calendar: {
          month: monthParam,
          activeDates: Array.from(activeDatesInMonth).sort(),
          sessionCountsByDate,
        },
        muscleDistribution: {
          range,
          totalSets: rangeSetsRes.rows.length,
          groups: sortedBySets,
          mostTrained: mostTrained ? { key: mostTrained.key, label: mostTrained.label, sets: mostTrained.sets } : null,
          leastTrained: leastTrained ? { key: leastTrained.key, label: leastTrained.label, sets: leastTrained.sets } : null,
          pushPullRatio,
          pushPullLabel,
          upperPct,
          lowerPct,
          weeklySets,
          avgWeeklySets,
        },
        exerciseHistory,
        personalRecordsByMonth,
      };
    });

    return reply.send(result);
  });

  // Full routine detail with sections, exercises, CloudFront animations, and 3-level YouTube priority
  app.get<{ Params: { schemaId: string } }>("/api/client/workouts/:schemaId", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;

    const routine = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const sRes = await db.query(
        `SELECT ws.* FROM workout_schemas ws
         JOIN client_workout_assignments a ON a.schema_id = ws.id
         WHERE ws.id = $1 AND a.client_id = $2 AND a.is_active = TRUE
         LIMIT 1`,
        [req.params.schemaId, clientId]
      );
      const schema = sRes.rows[0];
      if (!schema) return null;

      const profRes = await db.query<{ sex: string | null }>(
        `SELECT sex FROM client_profiles WHERE user_id = $1 LIMIT 1`,
        [clientId]
      );
      const secRes = await db.query(
        `SELECT * FROM workout_schema_sections WHERE schema_id = $1 ORDER BY sort_order ASC`,
        [schema.id]
      );
      const exRes = await db.query(
        `SELECT wse.*, e.name, e.slug, e.thumbnail_key, e.poster_key, e.demo_video_key,
                e.demo_video_webm_key,
                e.female_thumbnail_key, e.female_poster_key, e.female_demo_video_key,
                e.female_demo_video_webm_key,
                e.instructions,
                e.youtube_video_id AS custom_yt_id, e.youtube_start_sec AS custom_yt_start,
                e.technique_video_key AS custom_video_key,
                o.youtube_video_id AS trainer_yt_id, o.youtube_start_sec AS trainer_yt_start,
                o.technique_video_key AS trainer_video_key,
                o.default_coach_cue
         FROM workout_schema_exercises wse
         JOIN workout_schema_sections wss ON wss.id = wse.section_id
         JOIN exercises e ON e.id = wse.exercise_id
         LEFT JOIN trainer_exercise_overrides o
           ON o.exercise_id = e.id AND o.trainer_id = $2
         WHERE wss.schema_id = $1
         ORDER BY wss.sort_order ASC, wse.sort_order ASC`,
        [schema.id, trainerId]
      );

      const preferFemale = (profRes.rows[0]?.sex || "").toLowerCase() === "female";

      // Fetch the client's most recent completed session set logs per exercise so the workout pre-fills last weights/reps
      const exerciseIds = Array.from(new Set(exRes.rows.map((e) => e.exercise_id as string)));
      const lastSetsByExercise = new Map<
        string,
        Array<{ setNumber: number; reps: number | null; weightKg: number | null; timeSeconds: number | null; rir: number | null }>
      >();
      const lastLoggedAtByExercise = new Map<string, string>();
      if (exerciseIds.length > 0) {
        const prevRes = await db.query<{
          exercise_id: string;
          set_number: number;
          reps: number | null;
          weight_kg: string | null;
          time_seconds: number | null;
          rir: string | null;
          logged_at: string;
        }>(
          `WITH latest_sessions AS (
             SELECT DISTINCT ON (exercise_id) exercise_id, session_id
             FROM workout_set_logs
             WHERE client_id = $1 AND exercise_id = ANY($2::uuid[]) AND is_completed = TRUE
             ORDER BY exercise_id, logged_at DESC
           )
           SELECT l.exercise_id, l.set_number, l.reps, l.weight_kg, l.time_seconds, l.rir, l.logged_at
           FROM workout_set_logs l
           JOIN latest_sessions ls ON ls.exercise_id = l.exercise_id AND ls.session_id = l.session_id
           WHERE l.client_id = $1 AND l.is_completed = TRUE
           ORDER BY l.exercise_id, l.set_number ASC`,
          [clientId, exerciseIds]
        );
        for (const r of prevRes.rows) {
          const arr = lastSetsByExercise.get(r.exercise_id) ?? [];
          arr.push({
            setNumber: r.set_number,
            reps: r.reps,
            weightKg: r.weight_kg !== null ? Number(r.weight_kg) : null,
            timeSeconds: r.time_seconds,
            rir: r.rir !== null ? Number(r.rir) : null,
          });
          lastSetsByExercise.set(r.exercise_id, arr);
          const prevTs = lastLoggedAtByExercise.get(r.exercise_id);
          if (!prevTs || new Date(r.logged_at).getTime() > new Date(prevTs).getTime()) {
            lastLoggedAtByExercise.set(r.exercise_id, r.logged_at);
          }
        }
      }

      const sections = secRes.rows.map((sec) => ({
        ...sec,
        exercises: exRes.rows
          .filter((e) => e.section_id === sec.id)
          .map((e) => {
            // 3-level technique video priority: Routine override > Trainer library override > Custom exercise
            const techniqueVideo = resolveTechniqueVideoPayload([
              { videoKey: e.technique_video_key, ytId: e.technique_yt_id, ytStart: e.technique_yt_start },
              { videoKey: e.trainer_video_key, ytId: e.trainer_yt_id, ytStart: e.trainer_yt_start },
              { videoKey: e.custom_video_key, ytId: e.custom_yt_id, ytStart: e.custom_yt_start },
            ]);
            const media = pickExerciseMedia(e, preferFemale);
            return {
              id: e.id,
              exerciseId: e.exercise_id,
              name: e.name,
              prescribedSets: e.prescribed_sets,
              repRangeLabel: e.rep_range_label,
              timeTargetLabel: e.time_target_label,
              rirTarget: e.rir_target,
              targetWeightKg:
                e.target_weight_kg !== null && e.target_weight_kg !== undefined ? Number(e.target_weight_kg) : null,
              goalWeightUpdatedAt: e.goal_weight_updated_at ?? null,
              lastLoggedAt: lastLoggedAtByExercise.get(e.exercise_id) ?? null,
              restSeconds: e.rest_seconds,
              trackingColumns: e.tracking_columns,
              coachCue: e.coach_cue ?? e.default_coach_cue ?? null,
              instructions: e.instructions,
              thumbnailUrl: media.thumbnailUrl,
              posterUrl: media.posterUrl,
              demoVideoUrl: media.demoVideoUrl,
              demoVideoWebmUrl: media.demoVideoWebmUrl,
              techniqueVideo,
              lastSets: lastSetsByExercise.get(e.exercise_id) ?? [],
            };
          }),
      }));

      return { ...schema, sections };
    });

    if (!routine) return reply.code(404).send({ error: "Workout routine not found" });
    return reply.send({ routine });
  });

  // Start an active workout session
  app.post("/api/client/workouts/sessions", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        schemaId: z.string().uuid().optional(),
        routineTitle: z.string().trim().min(1).max(160),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid session payload" });
    }
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;

    const session = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `INSERT INTO workout_sessions (trainer_id, client_id, schema_id, routine_title, status)
         VALUES ($1, $2, $3, $4, 'in_progress')
         RETURNING *`,
        [trainerId, clientId, parsed.data.schemaId ?? null, parsed.data.routineTitle]
      );
      return res.rows[0];
    });
    return reply.code(201).send({ session });
  });

  // Upsert a set log during an active workout (fast idempotent tap-to-check)
  app.put<{ Params: { sessionId: string } }>(
    "/api/client/workouts/sessions/:sessionId/sets",
    clientOnly,
    async (req, reply) => {
      const parsed = z
        .object({
          exerciseId: z.string().uuid(),
          setNumber: z.number().int().min(1).max(50),
          reps: z.number().int().min(0).nullable().optional(),
          weightKg: z.number().min(0).nullable().optional(),
          timeSeconds: z.number().int().min(0).nullable().optional(),
          rir: z.number().min(0).max(10).nullable().optional(),
          isCompleted: z.boolean().default(true),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid set payload", details: parsed.error.flatten() });
      }
      const trainerId = req.authUser!.trainerId!;
      const clientId = req.authUser!.id;
      const d = parsed.data;

      const setLog = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
        const res = await db.query(
          `INSERT INTO workout_set_logs (
             trainer_id, session_id, client_id, exercise_id, set_number,
             reps, weight_kg, time_seconds, rir, is_completed, logged_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
           ON CONFLICT (session_id, exercise_id, set_number) DO UPDATE
           SET reps = EXCLUDED.reps,
               weight_kg = EXCLUDED.weight_kg,
               time_seconds = EXCLUDED.time_seconds,
               rir = EXCLUDED.rir,
               is_completed = EXCLUDED.is_completed,
               logged_at = now()
           RETURNING *`,
          [
            trainerId,
            req.params.sessionId,
            clientId,
            d.exerciseId,
            d.setNumber,
            d.reps ?? null,
            d.weightKg ?? null,
            d.timeSeconds ?? null,
            d.rir ?? null,
            d.isCompleted,
          ]
        );
        return res.rows[0];
      });
      return reply.send({ setLog });
    }
  );

  // Remove a logged set row during an active workout (e.g. swipe-left to delete set)
  app.delete<{ Params: { sessionId: string } }>(
    "/api/client/workouts/sessions/:sessionId/sets",
    clientOnly,
    async (req, reply) => {
      const parsed = z
        .object({
          exerciseId: z.string().uuid(),
          setNumber: z.number().int().min(1).max(50),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid set delete payload" });
      }
      const trainerId = req.authUser!.trainerId!;
      const clientId = req.authUser!.id;
      await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
        await db.query(
          `DELETE FROM workout_set_logs
           WHERE session_id = $1 AND client_id = $2 AND exercise_id = $3 AND set_number = $4`,
          [req.params.sessionId, clientId, parsed.data.exerciseId, parsed.data.setNumber]
        );
      });
      return reply.send({ ok: true });
    }
  );

  // Finish or discard an active workout session
  app.post<{ Params: { sessionId: string } }>(
    "/api/client/workouts/sessions/:sessionId/finish",
    clientOnly,
    async (req, reply) => {
      const parsed = z
        .object({
          durationSeconds: z.number().int().min(0).optional(),
          clientNotes: z.string().trim().max(2000).optional(),
          discard: z.boolean().default(false),
        })
        .safeParse(req.body ?? {});
      if (!parsed.success) return reply.code(400).send({ error: "Invalid payload" });

      const trainerId = req.authUser!.trainerId!;
      const clientId = req.authUser!.id;

      const result = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
        const res = await db.query(
          `UPDATE workout_sessions
           SET status = $2,
               completed_at = now(),
               duration_seconds = COALESCE($3, EXTRACT(EPOCH FROM (now() - started_at))::int),
               client_notes = COALESCE($4, client_notes)
           WHERE id = $1 AND client_id = $5
           RETURNING *`,
          [
            req.params.sessionId,
            parsed.data.discard ? "discarded" : "completed",
            parsed.data.durationSeconds ?? null,
            parsed.data.clientNotes ?? null,
            clientId,
          ]
        );
        const session = res.rows[0] ?? null;
        if (!session) return null;

        let postWorkoutTemplateId: string | null = null;
        let hasAnyAssignedCheckin = false;
        if (!parsed.data.discard) {
          const allAssignedRes = await db.query<{ template_id: string; cadence: string; trigger_mode: string }>(
            `SELECT a.template_id, a.cadence, ct.trigger_mode
             FROM client_checkin_assignments a
             JOIN checkin_templates ct ON ct.id = a.template_id
             WHERE a.client_id = $1 AND a.is_active = TRUE
             ORDER BY ct.created_at ASC`,
            [clientId]
          );
          hasAnyAssignedCheckin = allAssignedRes.rows.length > 0;
          // Only trigger a post-workout popup if the client has an active Post-Workout check-in.
          // Daily & Weekly check-ins stay in Home -> Tasks and never interrupt between workouts.
          const postWorkoutAssigned = allAssignedRes.rows.find(
            (r) => r.cadence === "post_workout"
          );
          if (postWorkoutAssigned) {
            postWorkoutTemplateId = postWorkoutAssigned.template_id;
          } else if (!hasAnyAssignedCheckin) {
            const fallbackRes = await db.query<{ id: string }>(
              `SELECT id FROM checkin_templates
               WHERE trainer_id = $1 AND trigger_mode = 'post_workout'
               ORDER BY created_at ASC LIMIT 1`,
              [trainerId]
            );
            postWorkoutTemplateId = fallbackRes.rows[0]?.id ?? null;
          }
        }
        return { session, postWorkoutTemplateId, hasAnyAssignedCheckin };
      });
      if (!result) return reply.code(404).send({ error: "Session not found" });

      // Ensure legacy trainers with zero check-in templates still provide a post-workout check-in
      if (!parsed.data.discard && !result.postWorkoutTemplateId && !result.hasAnyAssignedCheckin) {
        const hasAnyTrainerTemplate = await withRlsTx({ role: "platform_admin" }, async (db) => {
          const c = await db.query<{ cnt: number }>(
            `SELECT COUNT(*)::int AS cnt FROM checkin_templates WHERE trainer_id = $1`,
            [trainerId]
          );
          return (c.rows[0]?.cnt ?? 0) > 0;
        });
        if (!hasAnyTrainerTemplate) {
          result.postWorkoutTemplateId = await withRlsTx({ role: "platform_admin" }, (db) =>
            ensureDefaultCheckinTemplate(db, trainerId)
          );
        }
      }
      return reply.send({ session: result.session, postWorkoutTemplateId: result.postWorkoutTemplateId });
    }
  );

  // ============================================================
  // 3. EXERCISE DETAIL DRAWER ("How To" + "History" Analytics & PRs)
  // ============================================================
  app.get<{ Params: { exerciseId: string } }>(
    "/api/client/exercises/:exerciseId/detail",
    clientOnly,
    async (req, reply) => {
      const trainerId = req.authUser!.trainerId!;
      const clientId = req.authUser!.id;
      const { exerciseId } = req.params;

      const data = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
        const exRes = await db.query(
          `SELECT e.*,
                  o.youtube_video_id AS trainer_yt_id,
                  o.youtube_start_sec AS trainer_yt_start,
                  o.technique_video_key AS trainer_video_key,
                  o.default_coach_cue
           FROM exercises e
           LEFT JOIN trainer_exercise_overrides o
             ON o.exercise_id = e.id AND o.trainer_id = $2
           WHERE e.id = $1`,
          [exerciseId, trainerId]
        );
        const ex = exRes.rows[0];
        if (!ex) return null;

        const profRes = await db.query<{ sex: string | null }>(
          `SELECT sex FROM client_profiles WHERE user_id = $1 LIMIT 1`,
          [clientId]
        );
        const prsRes = await db.query(
          `SELECT
             COALESCE(MAX(weight_kg), 0)::float AS max_weight_kg,
             COALESCE(MAX(est_one_rm_kg), 0)::float AS max_one_rm_kg,
             COALESCE(MAX(volume_kg), 0)::float AS best_set_volume_kg,
             COUNT(DISTINCT session_id)::int AS sessions_count
           FROM workout_set_logs
           WHERE client_id = $1 AND exercise_id = $2 AND is_completed = TRUE`,
          [clientId, exerciseId]
        );
        const logsRes = await db.query(
          `SELECT ws.id AS session_id, ws.routine_title, ws.completed_at, ws.started_at,
                  json_agg(
                    json_build_object(
                      'setNumber', l.set_number, 'reps', l.reps, 'weightKg', l.weight_kg,
                      'timeSeconds', l.time_seconds, 'rir', l.rir,
                      'estOneRmKg', l.est_one_rm_kg, 'volumeKg', l.volume_kg
                    ) ORDER BY l.set_number ASC
                  ) AS sets,
                  SUM(COALESCE(l.volume_kg, 0))::float AS session_volume_kg,
                  MAX(COALESCE(l.est_one_rm_kg, 0))::float AS session_max_one_rm_kg,
                  AVG(l.reps)::float AS avg_reps,
                  AVG(l.weight_kg)::float AS avg_weight_kg,
                  AVG(l.time_seconds)::float AS avg_time_seconds
           FROM workout_set_logs l
           JOIN workout_sessions ws ON ws.id = l.session_id
           WHERE l.client_id = $1 AND l.exercise_id = $2 AND l.is_completed = TRUE
           GROUP BY ws.id
           ORDER BY COALESCE(ws.completed_at, ws.started_at) DESC
           LIMIT 25`,
          [clientId, exerciseId]
        );

        const techniqueVideo = resolveTechniqueVideoPayload([
          { videoKey: ex.trainer_video_key, ytId: ex.trainer_yt_id, ytStart: ex.trainer_yt_start },
          { videoKey: ex.technique_video_key, ytId: ex.youtube_video_id, ytStart: ex.youtube_start_sec },
        ]);
        const preferFemale = (profRes.rows[0]?.sex || "").toLowerCase() === "female";
        const media = pickExerciseMedia(ex, preferFemale);

        return {
          howTo: {
            id: ex.id,
            name: ex.name,
            instructions: ex.instructions,
            coachCue: ex.default_coach_cue ?? null,
            preferredGender: media.preferredGender,
            thumbnailUrl: media.thumbnailUrl,
            posterUrl: media.posterUrl,
            demoVideoUrl: media.demoVideoUrl,
            demoVideoWebmUrl: media.demoVideoWebmUrl,
            maleMedia: {
              thumbnailUrl: resolveCdnUrl(ex.thumbnail_key),
              posterUrl: resolveCdnUrl(ex.poster_key),
              demoVideoUrl: resolveCdnUrl(ex.demo_video_key),
              demoVideoWebmUrl: resolveCdnUrl(ex.demo_video_webm_key),
            },
            femaleMedia:
              ex.female_demo_video_key || ex.female_thumbnail_key
                ? {
                  thumbnailUrl: resolveCdnUrl(ex.female_thumbnail_key),
                  posterUrl: resolveCdnUrl(ex.female_poster_key),
                  demoVideoUrl: resolveCdnUrl(ex.female_demo_video_key),
                  demoVideoWebmUrl: resolveCdnUrl(ex.female_demo_video_webm_key),
                }
                : null,
            techniqueVideo,
          },
          history: {
            personalRecords: prsRes.rows[0],
            sessions: logsRes.rows,
          },
        };
      });

      if (!data) return reply.code(404).send({ error: "Exercise not found" });
      return reply.send(data);
    }
  );

  // ============================================================
  // 4. HABITS, CHECK-INS, NUTRITION & STEPS
  // ============================================================
  app.get("/api/client/checkins", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    let data = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const assignedRes = await db.query(
        `SELECT a.id AS assignment_id, a.cadence, a.next_due_date,
                ct.id AS template_id, ct.title, ct.banner_image_url, ct.trigger_mode,
                ct.reminder_enabled, ct.reminder_time, ct.questions
         FROM client_checkin_assignments a
         JOIN checkin_templates ct ON ct.id = a.template_id
         WHERE a.client_id = $1 AND a.is_active = TRUE
         ORDER BY (a.cadence = 'daily') DESC, (a.cadence = 'post_workout') DESC, ct.created_at ASC`,
        [clientId]
      );
      const templatesRes = await db.query(
        `SELECT id AS template_id, title, banner_image_url, trigger_mode, reminder_enabled, reminder_time, questions
         FROM checkin_templates
         WHERE trainer_id = $1
         ORDER BY created_at ASC`,
        [trainerId]
      );
      const submissions = await db.query(
        `SELECT cs.id, cs.template_id, ct.title, to_char(cs.submitted_date, 'YYYY-MM-DD') AS submitted_date,
                cs.needs_attention, cs.reviewed_at, cs.trainer_feedback, cs.created_at
         FROM checkin_submissions cs
         JOIN checkin_templates ct ON ct.id = cs.template_id
         WHERE cs.client_id = $1
         ORDER BY cs.created_at DESC LIMIT 10`,
        [clientId]
      );

      const assigned =
        assignedRes.rows.length > 0
          ? assignedRes.rows
          : templatesRes.rows.map((t) => ({
            assignment_id: `default-${t.template_id}`,
            cadence: t.trigger_mode || "post_workout",
            next_due_date: null,
            ...t,
          }));

      return { assigned, submissions: submissions.rows };
    });

    // Provision default Post Workout Check-In automatically for trainers who have none yet
    if (data.assigned.length === 0) {
      await withRlsTx({ role: "platform_admin" }, (db) => ensureDefaultCheckinTemplate(db, trainerId));
      data = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
        const templatesRes = await db.query(
          `SELECT id AS template_id, title, banner_image_url, questions
           FROM checkin_templates WHERE trainer_id = $1 ORDER BY created_at ASC`,
          [trainerId]
        );
        return {
          assigned: templatesRes.rows.map((t) => ({
            assignment_id: `default-${t.template_id}`,
            cadence: "post_workout",
            next_due_date: null,
            ...t,
          })),
          submissions: data.submissions,
        };
      });
    }

    return reply.send(data);
  });

  app.get<{ Querystring: { date?: string } }>("/api/client/nutrition", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const requestedDate =
      req.query.date && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : null;

    const data = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const logsRes = await db.query(
        `SELECT * FROM nutrition_logs
         WHERE client_id = $1 AND logged_date = COALESCE($2::date, CURRENT_DATE)
         ORDER BY created_at ASC`,
        [clientId, requestedDate]
      );
      const targetRes = await db.query(
        `SELECT * FROM client_nutrition_targets WHERE client_id = $1`,
        [clientId]
      );
      const mealsRes = await db.query(
        `SELECT * FROM client_meals WHERE client_id = $1 ORDER BY created_at DESC LIMIT 40`,
        [clientId]
      );
      const foodsRes = await db.query(
        `SELECT id, name, brand, barcode, category, serving_desc, serving_grams,
                calories, protein_g, carbs_g, fat_g, fiber_g, is_verified, source
         FROM foods
         WHERE is_verified = TRUE OR client_id = $1
         ORDER BY (client_id = $1) DESC, name ASC
         LIMIT 40`,
        [clientId]
      );
      const recentRes = await db.query(
        `SELECT DISTINCT ON (LOWER(item_name))
                item_name, food_id, calories, protein_g, carbs_g, fat_g, fiber_g,
                servings, serving_desc, created_at
         FROM nutrition_logs
         WHERE client_id = $1 AND logged_date >= CURRENT_DATE - INTERVAL '30 days'
         ORDER BY LOWER(item_name), created_at DESC`,
        [clientId]
      );
      const dateRes = await db.query<{ d: string }>(
        `SELECT to_char(COALESCE($1::date, CURRENT_DATE), 'YYYY-MM-DD') AS d`,
        [requestedDate]
      );

      const recentFoods = recentRes.rows
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 20);

      return {
        date: dateRes.rows[0]?.d ?? requestedDate ?? new Date().toISOString().slice(0, 10),
        logs: logsRes.rows,
        foods: foodsRes.rows,
        recentFoods,
        savedMeals: mealsRes.rows,
        target: targetRes.rows[0] ?? null,
        aiEnabled: isGeminiConfigured(),
      };
    });
    return reply.send(data);
  });

  // Search curated/custom local Postgres foods + live Open Food Facts packaged foods
  app.get<{ Querystring: { q?: string; category?: string; external?: string } }>(
    "/api/client/nutrition/foods/search",
    clientOnly,
    async (req, reply) => {
      const trainerId = req.authUser!.trainerId!;
      const clientId = req.authUser!.id;
      const q = (req.query.q ?? "").trim();
      const category = (req.query.category ?? "all").trim().toLowerCase();
      const includeExternal = req.query.external !== "0" && q.length >= 2 && (category === "all" || category === "packaged");

      const localRows = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
        const params: unknown[] = [clientId];
        const clauses: string[] = [
          `(trainer_id IS NULL OR (trainer_id = $2 AND (client_id IS NULL OR client_id = $1)))`,
        ];
        params.push(trainerId);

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
                 calories, protein_g, carbs_g, fat_g, fiber_g, is_verified, source,
                 (client_id = $1) AS is_mine
          FROM foods
          WHERE ${clauses.join(" AND ")}
          ORDER BY
            (client_id = $1) DESC,
            ${q.length > 0 ? `(LOWER(name) LIKE '${q.toLowerCase().replace(/'/g, "''")}%') DESC,` : ""}
            (source = 'curated') DESC,
            name ASC
          LIMIT 30
        `;
        const res = await db.query(sql, params);
        return res.rows;
      });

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
        const existingBarcodes = new Set(localItems.map((i) => i.barcode).filter(Boolean));
        const existingNames = new Set(
          localItems.map((i) => `${i.name.toLowerCase()}|${(i.brand || "").toLowerCase()}`)
        );
        externalItems = offHits.filter((hit) => {
          if (hit.barcode && existingBarcodes.has(hit.barcode)) return false;
          const key = `${hit.name.toLowerCase()}|${(hit.brand || "").toLowerCase()}`;
          return !existingNames.has(key);
        });
      }

      return reply.send({
        local: localItems,
        external: externalItems,
        items: [...localItems, ...externalItems],
      });
    }
  );

  // Barcode lookup: local Postgres cache first -> Open Food Facts API (auto-cached on hit)
  app.get<{ Params: { code: string } }>(
    "/api/client/nutrition/barcode/:code",
    clientOnly,
    async (req, reply) => {
      const trainerId = req.authUser!.trainerId!;
      const clientId = req.authUser!.id;
      const cleanCode = req.params.code.replace(/\D/g, "");
      if (cleanCode.length < 6 || cleanCode.length > 18) {
        return reply.code(400).send({ error: "Invalid barcode format (expected 6-18 digits)" });
      }

      const cached = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
        const res = await db.query(
          `SELECT id, name, brand, barcode, category, serving_desc, serving_grams,
                  calories, protein_g, carbs_g, fat_g, fiber_g, is_verified, source
           FROM foods
           WHERE barcode = $1
             AND (trainer_id IS NULL OR (trainer_id = $2 AND (client_id IS NULL OR client_id = $3)))
           ORDER BY (trainer_id IS NULL) DESC
           LIMIT 1`,
          [cleanCode, trainerId, clientId]
        );
        return res.rows[0] ?? null;
      });

      if (cached) {
        return reply.send({
          food: {
            id: cached.id,
            name: cached.name,
            brand: cached.brand ?? null,
            barcode: cached.barcode,
            category: cached.category ?? "packaged",
            servingDesc: cached.serving_desc,
            servingGrams: Number(cached.serving_grams ?? 100),
            calories: Number(cached.calories),
            proteinG: Number(cached.protein_g),
            carbsG: Number(cached.carbs_g),
            fatG: Number(cached.fat_g),
            fiberG: Number(cached.fiber_g ?? 0),
            isVerified: Boolean(cached.is_verified),
            source: cached.source || "openfoodfacts",
          },
          cached: true,
        });
      }

      const offItem = await lookupOpenFoodFactsBarcode(cleanCode);
      if (!offItem) {
        return reply.code(404).send({
          error: `No product found for barcode ${cleanCode}. You can add it manually below!`,
          barcode: cleanCode,
        });
      }

      const saved = await cacheOpenFoodFactsFood(offItem);
      return reply.send({ food: saved, cached: false });
    }
  );

  // Lightweight per-user sliding-window rate limit for Gemini AI meal estimation (protects paid API credits)
  const aiMealHitsByUser = new Map<string, number[]>();
  const AI_MEAL_WINDOW_MS = 60 * 60 * 1000;
  const AI_MEAL_MAX_PER_HOUR = 15;

  // AI Meal Estimator (text description and/or meal photo via Gemini Flash)
  app.post("/api/client/nutrition/ai-estimate", clientOnly, async (req, reply) => {
    const uid = req.authUser!.id;
    const nowMs = Date.now();
    const recent = (aiMealHitsByUser.get(uid) ?? []).filter((ts) => nowMs - ts < AI_MEAL_WINDOW_MS);
    if (recent.length >= AI_MEAL_MAX_PER_HOUR) {
      return reply.code(429).send({
        error: "You've reached the hourly limit for AI meal estimates. Please try again shortly or log manually.",
      });
    }
    recent.push(nowMs);
    aiMealHitsByUser.set(uid, recent);

    const parsed = z
      .object({
        description: z.string().trim().max(1000).optional(),
        imageBase64: z.string().max(6_500_000).optional(),
        imageMimeType: z.enum(["image/jpeg", "image/png", "image/webp", "image/heic"]).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid AI meal payload" });
    }
    if (!parsed.data.description && !parsed.data.imageBase64) {
      return reply.code(400).send({ error: "Describe your meal or attach a photo first." });
    }
    if (!isGeminiConfigured()) {
      return reply.code(503).send({ error: "AI meal estimation is not configured on this server." });
    }

    try {
      const estimate = await estimateMealWithGemini(parsed.data);
      return reply.send({ estimate });
    } catch (err) {
      req.log.error({ err }, "AI meal estimation failed");
      // Use 422 (not 502) so Nginx/Cloudflare never intercept the error body or strip CORS headers
      return reply.code(422).send({
        error: err instanceof Error ? err.message : "Could not estimate meal right now.",
      });
    }
  });

  app.get("/api/client/steps", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const rows = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `SELECT to_char(logged_date, 'YYYY-MM-DD') AS logged_date, steps FROM step_logs WHERE client_id = $1 ORDER BY logged_date DESC LIMIT 14`,
        [clientId]
      );
      return res.rows;
    });
    return reply.send({ steps: rows });
  });

  app.post<{ Params: { habitId: string } }>(
    "/api/client/habits/:habitId/log",
    clientOnly,
    async (req, reply) => {
      const parsed = z
        .object({
          loggedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          value: z.number().min(0),
        })
        .safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({ error: "Invalid habit log payload" });

      const trainerId = req.authUser!.trainerId!;
      const clientId = req.authUser!.id;

      const log = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
        const hRes = await db.query<{ target_value: string }>(
          `SELECT target_value FROM client_habits WHERE id = $1 AND client_id = $2`,
          [req.params.habitId, clientId]
        );
        if (hRes.rowCount === 0) return null;
        const completed = parsed.data.value >= Number(hRes.rows[0].target_value);

        const res = await db.query(
          `INSERT INTO habit_logs (trainer_id, habit_id, client_id, logged_date, value, completed, updated_at)
           VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5, $6, now())
           ON CONFLICT (habit_id, logged_date) DO UPDATE
           SET value = EXCLUDED.value, completed = EXCLUDED.completed, updated_at = now()
           RETURNING *`,
          [trainerId, req.params.habitId, clientId, parsed.data.loggedDate ?? null, parsed.data.value, completed]
        );
        return res.rows[0];
      });

      if (!log) return reply.code(404).send({ error: "Habit not found" });
      return reply.send({ log });
    }
  );

  // Habits list with real 7-day Mon-Sun completion map
  app.get("/api/client/habits", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const data = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const habitsRes = await db.query(
        `SELECT h.id, h.title, h.icon_key, h.target_value, h.unit, h.frequency, h.coach_note, h.created_at,
                COALESCE(hl.value, 0) AS logged_value,
                COALESCE(hl.completed, FALSE) AS completed
         FROM client_habits h
         LEFT JOIN habit_logs hl ON hl.habit_id = h.id AND hl.logged_date = CURRENT_DATE
         WHERE h.client_id = $1 AND h.is_active = TRUE
         ORDER BY h.created_at ASC`,
        [clientId]
      );
      const weekRes = await db.query<{ habit_id: string; logged_date: string; completed: boolean; value: string }>(
        `SELECT habit_id, to_char(logged_date, 'YYYY-MM-DD') AS logged_date, completed, value
         FROM habit_logs
         WHERE client_id = $1 AND logged_date >= CURRENT_DATE - 13`,
        [clientId]
      );
      const logsByHabit = new Map<string, Record<string, { completed: boolean; value: number }>>();
      for (const row of weekRes.rows) {
        const map = logsByHabit.get(row.habit_id) ?? {};
        map[row.logged_date] = { completed: row.completed, value: Number(row.value) };
        logsByHabit.set(row.habit_id, map);
      }
      const templatesRes = await db.query(
        `SELECT ht.id, ht.title, ht.icon_key, ht.target_value, ht.unit, ht.frequency, ht.default_coach_cue,
                gc.name AS category_name
         FROM habit_templates ht
         LEFT JOIN goal_categories gc ON gc.id = ht.category_id
         WHERE ht.is_active = TRUE AND (ht.trainer_id IS NULL OR ht.trainer_id = $1)
         ORDER BY gc.sort_order ASC NULLS LAST, ht.title ASC`,
        [trainerId]
      );
      return {
        habits: habitsRes.rows.map((h) => ({
          ...h,
          recentLogs: logsByHabit.get(h.id) ?? {},
        })),
        habitTemplates: templatesRes.rows,
      };
    });
    return reply.send(data);
  });

  // Client creates a personal daily/weekly habit
  app.post("/api/client/habits", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        title: z.string().trim().min(2).max(120),
        iconKey: z.string().trim().min(1).max(40).default("check_circle"),
        targetValue: z.number().positive(),
        unit: z.string().trim().min(1).max(32),
        frequency: z.string().trim().min(1).max(40).default("daily"),
        coachNote: z.string().trim().max(1000).nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid habit payload", details: parsed.error.flatten() });
    }
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const habit = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `INSERT INTO client_habits (trainer_id, client_id, title, icon_key, target_value, unit, frequency, coach_note)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          trainerId,
          clientId,
          parsed.data.title,
          parsed.data.iconKey,
          parsed.data.targetValue,
          parsed.data.unit,
          parsed.data.frequency,
          parsed.data.coachNote ?? null,
        ]
      );
      return res.rows[0];
    });
    return reply.code(201).send({ habit });
  });

  app.delete<{ Params: { habitId: string } }>("/api/client/habits/:habitId", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const updated = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `UPDATE client_habits SET is_active = FALSE WHERE id = $1 AND client_id = $2 RETURNING id`,
        [req.params.habitId, clientId]
      );
      return res.rowCount ?? 0;
    });
    if (!updated) return reply.code(404).send({ error: "Habit not found" });
    return reply.send({ ok: true });
  });

  // Habit Detail: Monthly calendar + 6 analytics tiles (Total Completed, Rate %, Current/Best Streak, Vol. Total, Average)
  app.get<{ Params: { habitId: string }; Querystring: { month?: string } }>(
    "/api/client/habits/:habitId/detail",
    clientOnly,
    async (req, reply) => {
      const trainerId = req.authUser!.trainerId!;
      const clientId = req.authUser!.id;
      const monthParam = req.query.month && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : new Date().toISOString().slice(0, 7);

      const data = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
        const hRes = await db.query<{
          id: string;
          title: string;
          icon_key: string;
          target_value: string;
          unit: string;
          frequency: string;
          coach_note: string | null;
          created_at: string;
        }>(
          `SELECT id, title, icon_key, target_value, unit, frequency, coach_note, created_at
           FROM client_habits
           WHERE id = $1 AND client_id = $2 AND is_active = TRUE
           LIMIT 1`,
          [req.params.habitId, clientId]
        );
        const habit = hRes.rows[0];
        if (!habit) return null;

        const logsRes = await db.query<{ logged_date: string; value: string; completed: boolean }>(
          `SELECT to_char(logged_date, 'YYYY-MM-DD') AS logged_date, value, completed
           FROM habit_logs
           WHERE habit_id = $1 AND client_id = $2
           ORDER BY logged_date ASC`,
          [habit.id, clientId]
        );

        const logs = logsRes.rows;
        const completedDates = logs.filter((l) => l.completed).map((l) => l.logged_date);
        const completedSet = new Set(completedDates);

        // Compute Best Streak across all completed dates
        let bestStreak = 0;
        let run = 0;
        let prevEpochDay: number | null = null;
        for (const dStr of completedDates) {
          const epochDay = Math.floor(Date.parse(`${dStr}T00:00:00Z`) / 86_400_000);
          if (prevEpochDay !== null && epochDay === prevEpochDay + 1) {
            run += 1;
          } else {
            run = 1;
          }
          if (run > bestStreak) bestStreak = run;
          prevEpochDay = epochDay;
        }

        // Compute Current Streak (ending today or yesterday)
        const todayStr = new Date().toISOString().slice(0, 10);
        const todayEpoch = Math.floor(Date.parse(`${todayStr}T00:00:00Z`) / 86_400_000);
        let currentStreak = 0;
        let cursor = completedSet.has(todayStr) ? todayEpoch : todayEpoch - 1;
        while (true) {
          const iso = new Date(cursor * 86_400_000).toISOString().slice(0, 10);
          if (completedSet.has(iso)) {
            currentStreak += 1;
            cursor -= 1;
          } else {
            break;
          }
        }

        // Compute completion rate since habit creation (or first log, whichever is earlier)
        const createdDayStr = new Date(habit.created_at).toISOString().slice(0, 10);
        const earliestStr =
          logs.length > 0 && logs[0].logged_date < createdDayStr ? logs[0].logged_date : createdDayStr;
        const earliestEpoch = Math.floor(Date.parse(`${earliestStr}T00:00:00Z`) / 86_400_000);
        const totalDaysTracked = Math.max(1, todayEpoch - earliestEpoch + 1);
        const totalCompletedDays = completedDates.length;
        const completionRatePct = Math.min(100, Math.round((totalCompletedDays / totalDaysTracked) * 100));

        const positiveLogs = logs.filter((l) => Number(l.value) > 0);
        const volumeTotal = positiveLogs.reduce((acc, l) => acc + Number(l.value), 0);
        const averageValue =
          positiveLogs.length > 0 ? Math.round((volumeTotal / positiveLogs.length) * 10) / 10 : 0;

        const monthPrefix = `${monthParam}-`;
        const monthLogs: Record<string, { value: number; completed: boolean }> = {};
        for (const l of logs) {
          if (l.logged_date.startsWith(monthPrefix)) {
            monthLogs[l.logged_date] = { value: Number(l.value), completed: l.completed };
          }
        }

        return {
          habit,
          month: monthParam,
          monthLogs,
          stats: {
            totalCompletedDays,
            completionRatePct,
            currentStreakDays: currentStreak,
            bestStreakDays: bestStreak,
            volumeTotal: Math.round(volumeTotal * 10) / 10,
            averageValue,
          },
        };
      });

      if (!data) return reply.code(404).send({ error: "Habit not found" });
      return reply.send(data);
    }
  );

  // ============================================================
  // 5. NON-PLANNED GOALS / FREEFORM ACTIVITIES
  //    (Walking, Swimming, Cardio, Housework, Yardwork, Custom)
  // ============================================================
  app.get("/api/client/activities", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const activities = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `SELECT id, activity_type, title, icon_key, duration_minutes, distance_km, intensity, notes,
                to_char(logged_date, 'YYYY-MM-DD') AS logged_date, created_at
         FROM client_activity_logs
         WHERE client_id = $1
         ORDER BY logged_date DESC, created_at DESC
         LIMIT 40`,
        [clientId]
      );
      return res.rows;
    });
    return reply.send({ activities });
  });

  app.post("/api/client/activities", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        activityType: z.string().trim().min(1).max(40).default("custom"),
        title: z.string().trim().min(2).max(120),
        iconKey: z.string().trim().min(1).max(40).default("directions_walk"),
        durationMinutes: z.number().int().min(1).max(1440),
        distanceKm: z.number().nonnegative().max(500).nullable().optional(),
        intensity: z.enum(["light", "moderate", "vigorous"]).default("moderate"),
        notes: z.string().trim().max(1000).nullable().optional(),
        loggedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid activity payload", details: parsed.error.flatten() });
    }
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const activity = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `INSERT INTO client_activity_logs (
           trainer_id, client_id, activity_type, title, icon_key, duration_minutes, distance_km, intensity, notes, logged_date
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10::date, CURRENT_DATE))
         RETURNING id, activity_type, title, icon_key, duration_minutes, distance_km, intensity, notes,
                   to_char(logged_date, 'YYYY-MM-DD') AS logged_date, created_at`,
        [
          trainerId,
          clientId,
          parsed.data.activityType,
          parsed.data.title,
          parsed.data.iconKey,
          parsed.data.durationMinutes,
          parsed.data.distanceKm ?? null,
          parsed.data.intensity,
          parsed.data.notes ?? null,
          parsed.data.loggedDate ?? null,
        ]
      );
      return res.rows[0];
    });
    return reply.code(201).send({ activity });
  });

  app.delete<{ Params: { id: string } }>("/api/client/activities/:id", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const deleted = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `DELETE FROM client_activity_logs WHERE id = $1 AND client_id = $2 RETURNING id`,
        [req.params.id, clientId]
      );
      return res.rowCount ?? 0;
    });
    if (!deleted) return reply.code(404).send({ error: "Activity not found" });
    return reply.send({ ok: true });
  });

  // Read-only exercise catalog for clients adding an ad-hoc section/exercise during a live workout
  app.get("/api/client/exercises", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const exercises = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const profRes = await db.query<{ sex: string | null }>(
        `SELECT sex FROM client_profiles WHERE user_id = $1 LIMIT 1`,
        [clientId]
      );
      const res = await db.query(
        `SELECT id, name, category, equipment, primary_muscles, thumbnail_key, female_thumbnail_key, default_metrics
         FROM exercises
         WHERE (trainer_id IS NULL AND is_published = TRUE) OR trainer_id = $1
         ORDER BY name ASC
         LIMIT 1000`,
        [trainerId]
      );
      const lastRes = await db.query<{ exercise_id: string; weight_kg: string | null; reps: number | null }>(
        `SELECT DISTINCT ON (exercise_id) exercise_id, weight_kg, reps
         FROM workout_set_logs
         WHERE client_id = $1 AND is_completed = TRUE
         ORDER BY exercise_id, logged_at DESC, set_number ASC`,
        [clientId]
      );
      const preferFemale = (profRes.rows[0]?.sex || "").toLowerCase() === "female";
      const lastByEx = new Map<string, { weightKg: number | null; reps: number | null }>();
      for (const r of lastRes.rows) {
        lastByEx.set(r.exercise_id, {
          weightKg: r.weight_kg !== null ? Number(r.weight_kg) : null,
          reps: r.reps,
        });
      }
      return res.rows.map((e) => {
        const last = lastByEx.get(e.id);
        return {
          id: e.id,
          name: e.name,
          category: e.category,
          equipment: e.equipment,
          primaryMuscles: e.primary_muscles ?? [],
          thumbnailUrl: pickExerciseThumb(e.thumbnail_key, e.female_thumbnail_key, preferFemale),
          defaultMetrics: e.default_metrics,
          lastWeightKg: last?.weightKg ?? null,
          lastReps: last?.reps ?? null,
        };
      });
    });
    return reply.send({ exercises });
  });

  app.post<{ Params: { templateId: string } }>(
    "/api/client/checkins/:templateId/submit",
    clientOnly,
    async (req, reply) => {
      const parsed = z
        .object({
          sessionId: z.string().uuid().optional(),
          submittedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          answers: z.record(z.unknown()),
        })
        .safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({ error: "Invalid check-in answers" });

      const trainerId = req.authUser!.trainerId!;
      const clientId = req.authUser!.id;

      const submission = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
        const tplRes = await db.query<{ questions: Array<{ id: string; flagAttentionOn?: { equals?: unknown; lte?: number; nonEmptyText?: boolean } }> }>(
          `SELECT questions FROM checkin_templates WHERE id = $1`,
          [req.params.templateId]
        );
        if (tplRes.rowCount === 0) return null;

        // Auto-flag check-in for trainer review queue if pain/low-energy rule matches
        let needsAttention = false;
        for (const q of tplRes.rows[0].questions) {
          const rule = q.flagAttentionOn;
          if (!rule) continue;
          const val = parsed.data.answers[q.id];
          if (rule.equals !== undefined && val === rule.equals) needsAttention = true;
          if (rule.lte !== undefined && typeof val === "number" && val <= rule.lte) needsAttention = true;
          if (rule.nonEmptyText && typeof val === "string" && val.trim().length > 0 && val.trim().toLowerCase() !== "none" && val.trim().toLowerCase() !== "no") {
            needsAttention = true;
          }
        }

        const res = await db.query(
          `INSERT INTO checkin_submissions (
             trainer_id, client_id, template_id, session_id, submitted_date, answers, needs_attention
           ) VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE), $6::jsonb, $7)
           RETURNING *`,
          [
            trainerId,
            clientId,
            req.params.templateId,
            parsed.data.sessionId ?? null,
            parsed.data.submittedDate ?? null,
            JSON.stringify(parsed.data.answers),
            needsAttention,
          ]
        );
        return res.rows[0];
      });

      if (!submission) return reply.code(404).send({ error: "Check-in template not found" });
      return reply.code(201).send({ submission });
    }
  );

  const NutritionLogItemInputSchema = z.object({
    loggedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    mealSlot: z.enum(["breakfast", "lunch", "dinner", "snacks"]),
    foodId: z.string().uuid().nullable().optional(),
    itemName: z.string().trim().min(1).max(160),
    calories: z.coerce.number().min(0).max(10000),
    proteinG: z.coerce.number().min(0).max(500).default(0),
    carbsG: z.coerce.number().min(0).max(1000).default(0),
    fatG: z.coerce.number().min(0).max(500).default(0),
    fiberG: z.coerce.number().min(0).max(200).default(0),
    servings: z.coerce.number().min(0.05).max(50).default(1),
    servingDesc: z.string().trim().max(80).nullable().optional(),
    saveToMyFoods: z.boolean().optional().default(false),
    servingGrams: z.coerce.number().min(1).max(3000).optional(),
    barcode: z.string().trim().max(24).nullable().optional(),
    brand: z.string().trim().max(80).nullable().optional(),
    externalFood: z
      .object({
        name: z.string().trim().min(1).max(140),
        brand: z.string().trim().max(80).nullable().optional(),
        barcode: z.string().trim().max(24).nullable().optional(),
        category: z.string().trim().max(40).optional(),
        servingDesc: z.string().trim().max(80),
        servingGrams: z.coerce.number().min(1).max(3000),
        calories: z.coerce.number().min(0).max(5000),
        proteinG: z.coerce.number().min(0).max(400),
        carbsG: z.coerce.number().min(0).max(600),
        fatG: z.coerce.number().min(0).max(300),
        fiberG: z.coerce.number().min(0).max(150).optional().default(0),
      })
      .optional(),
  });

  app.post("/api/client/nutrition/log", clientOnly, async (req, reply) => {
    const parsed = NutritionLogItemInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid nutrition entry", details: parsed.error.flatten() });
    }

    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const d = parsed.data;

    let resolvedFoodId = d.foodId ?? null;
    if (!resolvedFoodId && d.externalFood) {
      const cached = await cacheOpenFoodFactsFood({
        id: null,
        name: d.externalFood.name,
        brand: d.externalFood.brand ?? null,
        barcode: d.externalFood.barcode ?? null,
        category: d.externalFood.category ?? "packaged",
        servingDesc: d.externalFood.servingDesc,
        servingGrams: d.externalFood.servingGrams,
        calories: Math.round(d.externalFood.calories),
        proteinG: d.externalFood.proteinG,
        carbsG: d.externalFood.carbsG,
        fatG: d.externalFood.fatG,
        fiberG: d.externalFood.fiberG ?? 0,
        isVerified: true,
        source: "openfoodfacts",
      });
      resolvedFoodId = cached.id;
    }

    const entry = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      if (!resolvedFoodId && d.saveToMyFoods) {
        const cleanBarcode = d.barcode ? d.barcode.replace(/\D/g, "") || null : null;
        const baseDivisor = d.servings > 0 ? d.servings : 1;
        const savedFood = await db.query<{ id: string }>(
          `INSERT INTO foods (
             trainer_id, client_id, name, brand, barcode, category,
             serving_desc, serving_grams, calories, protein_g, carbs_g, fat_g, fiber_g,
             is_verified, source
           ) VALUES ($1, $2, $3, $4, $5, 'custom', $6, $7, $8, $9, $10, $11, $12, FALSE, 'custom')
           RETURNING id`,
          [
            trainerId,
            clientId,
            d.itemName,
            d.brand ?? null,
            cleanBarcode,
            d.servingDesc || "1 serving",
            d.servingGrams ?? 100,
            Math.round(d.calories / baseDivisor),
            Math.round((d.proteinG / baseDivisor) * 10) / 10,
            Math.round((d.carbsG / baseDivisor) * 10) / 10,
            Math.round((d.fatG / baseDivisor) * 10) / 10,
            Math.round((d.fiberG / baseDivisor) * 10) / 10,
          ]
        );
        resolvedFoodId = savedFood.rows[0]?.id ?? null;
      }

      const res = await db.query(
        `INSERT INTO nutrition_logs (
           trainer_id, client_id, logged_date, meal_slot, food_id, item_name,
           calories, protein_g, carbs_g, fat_g, fiber_g, servings, serving_desc
         ) VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING *`,
        [
          trainerId,
          clientId,
          d.loggedDate ?? null,
          d.mealSlot,
          resolvedFoodId,
          d.itemName,
          Math.round(d.calories),
          Math.round(d.proteinG * 10) / 10,
          Math.round(d.carbsG * 10) / 10,
          Math.round(d.fatG * 10) / 10,
          Math.round(d.fiberG * 10) / 10,
          d.servings,
          d.servingDesc ?? null,
        ]
      );
      return res.rows[0];
    });
    return reply.code(201).send({ entry });
  });

  // Batch log multiple items (e.g. from AI Meal Estimate)
  app.post("/api/client/nutrition/log-batch", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        loggedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        mealSlot: z.enum(["breakfast", "lunch", "dinner", "snacks"]),
        items: z
          .array(
            z.object({
              foodId: z.string().uuid().nullable().optional(),
              itemName: z.string().trim().min(1).max(160),
              calories: z.coerce.number().min(0).max(10000),
              proteinG: z.coerce.number().min(0).max(500).default(0),
              carbsG: z.coerce.number().min(0).max(1000).default(0),
              fatG: z.coerce.number().min(0).max(500).default(0),
              fiberG: z.coerce.number().min(0).max(200).default(0),
              servings: z.coerce.number().min(0.05).max(50).default(1),
              servingDesc: z.string().trim().max(80).nullable().optional(),
            })
          )
          .min(1)
          .max(20),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid batch nutrition payload" });

    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const d = parsed.data;

    const entries = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const inserted = [];
      for (const it of d.items) {
        const res = await db.query(
          `INSERT INTO nutrition_logs (
             trainer_id, client_id, logged_date, meal_slot, food_id, item_name,
             calories, protein_g, carbs_g, fat_g, fiber_g, servings, serving_desc
           ) VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
           RETURNING *`,
          [
            trainerId,
            clientId,
            d.loggedDate ?? null,
            d.mealSlot,
            it.foodId ?? null,
            it.itemName,
            Math.round(it.calories),
            Math.round(it.proteinG * 10) / 10,
            Math.round(it.carbsG * 10) / 10,
            Math.round(it.fatG * 10) / 10,
            Math.round(it.fiberG * 10) / 10,
            it.servings,
            it.servingDesc ?? null,
          ]
        );
        inserted.push(res.rows[0]);
      }
      return inserted;
    });
    return reply.code(201).send({ entries });
  });

  // Edit a logged food entry
  app.patch<{ Params: { id: string } }>("/api/client/nutrition/log/:id", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        mealSlot: z.enum(["breakfast", "lunch", "dinner", "snacks"]).optional(),
        itemName: z.string().trim().min(1).max(160).optional(),
        calories: z.coerce.number().min(0).max(10000).optional(),
        proteinG: z.coerce.number().min(0).max(500).optional(),
        carbsG: z.coerce.number().min(0).max(1000).optional(),
        fatG: z.coerce.number().min(0).max(500).optional(),
        fiberG: z.coerce.number().min(0).max(200).optional(),
        servings: z.coerce.number().min(0.05).max(50).optional(),
        servingDesc: z.string().trim().max(80).nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid update payload" });

    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const d = parsed.data;

    const updated = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `UPDATE nutrition_logs
         SET meal_slot = COALESCE($3, meal_slot),
             item_name = COALESCE($4, item_name),
             calories = COALESCE($5, calories),
             protein_g = COALESCE($6, protein_g),
             carbs_g = COALESCE($7, carbs_g),
             fat_g = COALESCE($8, fat_g),
             fiber_g = COALESCE($9, fiber_g),
             servings = COALESCE($10, servings),
             serving_desc = COALESCE($11, serving_desc)
         WHERE id = $1 AND client_id = $2
         RETURNING *`,
        [
          req.params.id,
          clientId,
          d.mealSlot ?? null,
          d.itemName ?? null,
          d.calories !== undefined ? Math.round(d.calories) : null,
          d.proteinG !== undefined ? Math.round(d.proteinG * 10) / 10 : null,
          d.carbsG !== undefined ? Math.round(d.carbsG * 10) / 10 : null,
          d.fatG !== undefined ? Math.round(d.fatG * 10) / 10 : null,
          d.fiberG !== undefined ? Math.round(d.fiberG * 10) / 10 : null,
          d.servings ?? null,
          d.servingDesc ?? null,
        ]
      );
      return res.rows[0] ?? null;
    });
    if (!updated) return reply.code(404).send({ error: "Nutrition log entry not found" });
    return reply.send({ entry: updated });
  });

  // Delete a logged food entry
  app.delete<{ Params: { id: string } }>("/api/client/nutrition/log/:id", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const deleted = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `DELETE FROM nutrition_logs WHERE id = $1 AND client_id = $2 RETURNING id`,
        [req.params.id, clientId]
      );
      return res.rowCount ?? 0;
    });
    if (!deleted) return reply.code(404).send({ error: "Nutrition log entry not found" });
    return reply.send({ deleted: true });
  });

  // Update client's daily calorie & macro targets
  app.put("/api/client/nutrition/targets", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        calories: z.coerce.number().int().min(800).max(10000).nullable(),
        proteinG: z.coerce.number().int().min(20).max(600).nullable(),
        carbsG: z.coerce.number().int().min(0).max(1200).nullable(),
        fatG: z.coerce.number().int().min(10).max(400).nullable(),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid nutrition targets" });

    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const d = parsed.data;

    const target = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `INSERT INTO client_nutrition_targets (client_id, trainer_id, calories, protein_g, carbs_g, fat_g, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())
         ON CONFLICT (client_id) DO UPDATE
         SET calories = EXCLUDED.calories,
             protein_g = EXCLUDED.protein_g,
             carbs_g = EXCLUDED.carbs_g,
             fat_g = EXCLUDED.fat_g,
             updated_at = now()
         RETURNING *`,
        [clientId, trainerId, d.calories, d.proteinG, d.carbsG, d.fatG]
      );
      return res.rows[0];
    });
    return reply.send({ target });
  });

  // Save a reusable multi-item meal combo into client_meals
  app.post("/api/client/nutrition/meals", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(120),
        items: z
          .array(
            z.object({
              itemName: z.string().trim().min(1).max(160),
              calories: z.coerce.number().min(0),
              proteinG: z.coerce.number().min(0).default(0),
              carbsG: z.coerce.number().min(0).default(0),
              fatG: z.coerce.number().min(0).default(0),
              fiberG: z.coerce.number().min(0).default(0),
              servingDesc: z.string().trim().max(80).nullable().optional(),
            })
          )
          .min(1)
          .max(20),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid saved meal payload" });

    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const d = parsed.data;
    const totals = d.items.reduce(
      (acc, i) => ({
        cal: acc.cal + Math.round(i.calories),
        p: acc.p + i.proteinG,
        c: acc.c + i.carbsG,
        f: acc.f + i.fatG,
      }),
      { cal: 0, p: 0, c: 0, f: 0 }
    );

    const meal = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `INSERT INTO client_meals (trainer_id, client_id, name, items, calories, protein_g, carbs_g, fat_g)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8)
         RETURNING *`,
        [
          trainerId,
          clientId,
          d.name,
          JSON.stringify(d.items),
          totals.cal,
          Math.round(totals.p * 10) / 10,
          Math.round(totals.c * 10) / 10,
          Math.round(totals.f * 10) / 10,
        ]
      );
      return res.rows[0];
    });
    return reply.code(201).send({ meal });
  });

  // Delete a saved meal
  app.delete<{ Params: { id: string } }>("/api/client/nutrition/meals/:id", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const deleted = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `DELETE FROM client_meals WHERE id = $1 AND client_id = $2 RETURNING id`,
        [req.params.id, clientId]
      );
      return res.rowCount ?? 0;
    });
    if (!deleted) return reply.code(404).send({ error: "Saved meal not found" });
    return reply.send({ deleted: true });
  });

  // 1-tap log all items from a saved meal into a meal slot
  app.post<{ Params: { id: string } }>("/api/client/nutrition/meals/:id/log", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        loggedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        mealSlot: z.enum(["breakfast", "lunch", "dinner", "snacks"]),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid meal log payload" });

    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;

    const entries = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const mealRes = await db.query<{
        id: string;
        name: string;
        items: Array<{
          itemName: string;
          calories: number;
          proteinG?: number;
          carbsG?: number;
          fatG?: number;
          fiberG?: number;
          servingDesc?: string | null;
        }>;
      }>(`SELECT id, name, items FROM client_meals WHERE id = $1 AND client_id = $2 LIMIT 1`, [
        req.params.id,
        clientId,
      ]);
      const meal = mealRes.rows[0];
      if (!meal) return null;

      const inserted = [];
      for (const it of meal.items ?? []) {
        const res = await db.query(
          `INSERT INTO nutrition_logs (
             trainer_id, client_id, logged_date, meal_slot, item_name,
             calories, protein_g, carbs_g, fat_g, fiber_g, servings, serving_desc
           ) VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6, $7, $8, $9, $10, 1, $11)
           RETURNING *`,
          [
            trainerId,
            clientId,
            parsed.data.loggedDate ?? null,
            parsed.data.mealSlot,
            it.itemName,
            Math.round(Number(it.calories || 0)),
            Math.round(Number(it.proteinG || 0) * 10) / 10,
            Math.round(Number(it.carbsG || 0) * 10) / 10,
            Math.round(Number(it.fatG || 0) * 10) / 10,
            Math.round(Number(it.fiberG || 0) * 10) / 10,
            it.servingDesc ?? null,
          ]
        );
        inserted.push(res.rows[0]);
      }
      return inserted;
    });

    if (!entries) return reply.code(404).send({ error: "Saved meal not found" });
    return reply.code(201).send({ entries });
  });

  app.post("/api/client/steps", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        loggedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        steps: z.number().int().min(0).max(200_000),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid steps payload" });

    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;

    const row = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `INSERT INTO step_logs (trainer_id, client_id, logged_date, steps)
         VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4)
         ON CONFLICT (client_id, logged_date) DO UPDATE SET steps = EXCLUDED.steps
         RETURNING *`,
        [trainerId, clientId, parsed.data.loggedDate ?? null, parsed.data.steps]
      );
      return res.rows[0];
    });
    return reply.send({ stepLog: row });
  });

  // ============================================================
  // 5. BODY WEIGHT TRACKING (Weigh-ins + Trend History)
  // ============================================================
  app.get("/api/client/body-weight", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const entries = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `SELECT id, to_char(logged_date, 'YYYY-MM-DD') AS logged_date,
                weight_kg::float AS weight_kg,
                body_fat_pct::float AS body_fat_pct,
                notes, source, created_at
         FROM body_weight_logs
         WHERE client_id = $1
         ORDER BY logged_date DESC
         LIMIT 90`,
        [clientId]
      );
      return res.rows;
    });
    return reply.send({ entries });
  });

  app.post("/api/client/body-weight", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        loggedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        weightKg: z.number().positive().max(499),
        bodyFatPct: z.number().min(1).max(80).nullable().optional(),
        notes: z.string().trim().max(500).nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid body weight entry", details: parsed.error.flatten() });
    }
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const d = parsed.data;

    const entry = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `INSERT INTO body_weight_logs (trainer_id, client_id, logged_date, weight_kg, body_fat_pct, notes, source, updated_at)
         VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6, 'manual', now())
         ON CONFLICT (client_id, logged_date) DO UPDATE
         SET weight_kg = EXCLUDED.weight_kg,
             body_fat_pct = COALESCE(EXCLUDED.body_fat_pct, body_weight_logs.body_fat_pct),
             notes = COALESCE(EXCLUDED.notes, body_weight_logs.notes),
             source = 'manual',
             updated_at = now()
         RETURNING id, to_char(logged_date, 'YYYY-MM-DD') AS logged_date,
                   weight_kg::float AS weight_kg, body_fat_pct::float AS body_fat_pct, notes, source`,
        [trainerId, clientId, d.loggedDate ?? null, d.weightKg, d.bodyFatPct ?? null, d.notes ?? null]
      );
      return res.rows[0];
    });
    return reply.code(201).send({ entry });
  });

  app.delete<{ Params: { id: string } }>("/api/client/body-weight/:id", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const deleted = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `DELETE FROM body_weight_logs WHERE id = $1 AND client_id = $2 RETURNING id`,
        [req.params.id, clientId]
      );
      return res.rowCount ?? 0;
    });
    if (!deleted) return reply.code(404).send({ error: "Body weight entry not found" });
    return reply.send({ ok: true });
  });

  // ============================================================
  // 6. OPTION 2 HEALTH SYNC (Apple Shortcuts / Health Auto Export / Android Webhook)
  // ============================================================
  app.get("/api/client/health-sync/status", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const row = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `SELECT token_prefix, label, last_synced_at, last_sync_summary, created_at
         FROM client_health_sync_tokens
         WHERE client_id = $1
         LIMIT 1`,
        [clientId]
      );
      return res.rows[0] ?? null;
    });
    return reply.send({
      enabled: Boolean(row),
      webhookUrl: `${getWebhookOrigin(req)}/api/health-sync/ingest`,
      tokenPrefix: row?.token_prefix ?? null,
      label: row?.label ?? null,
      lastSyncedAt: row?.last_synced_at ?? null,
      lastSyncSummary: row?.last_sync_summary ?? null,
      createdAt: row?.created_at ?? null,
    });
  });

  app.post("/api/client/health-sync/token", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const rawToken = `te_hs_${randomBytes(24).toString("base64url")}`;
    const tokenHash = sha256Hex(rawToken);
    const tokenPrefix = rawToken.slice(0, 14);

    await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      await db.query(
        `INSERT INTO client_health_sync_tokens (trainer_id, client_id, token_hash, token_prefix, updated_at)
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
      webhookUrl: `${getWebhookOrigin(req)}/api/health-sync/ingest`,
    });
  });

  app.delete("/api/client/health-sync/token", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      await db.query(`DELETE FROM client_health_sync_tokens WHERE client_id = $1`, [clientId]);
    });
    return reply.send({ ok: true });
  });

  // Token-authenticated ingest endpoint called by iOS Apple Shortcuts, Health Auto Export, or Android Health Sync
  app.post("/api/health-sync/ingest", async (req, reply) => {
    const authHeader = (req.headers.authorization || "").trim();
    const headerToken =
      (authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "") ||
      String(req.headers["x-health-sync-token"] || "").trim();

    if (!headerToken || !headerToken.startsWith("te_hs_")) {
      return reply.code(401).send({ error: "Missing or invalid health sync token" });
    }

    const tokenHash = sha256Hex(headerToken);
    const owner = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query<{ id: string; trainer_id: string; client_id: string }>(
        `SELECT id, trainer_id, client_id FROM client_health_sync_tokens WHERE token_hash = $1 LIMIT 1`,
        [tokenHash]
      );
      return res.rows[0] ?? null;
    });

    if (!owner) {
      return reply.code(401).send({ error: "Invalid or revoked health sync token" });
    }

    const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
    const defaultDate = normalizeIsoDate(body.date);

    // Collect normalized records from either Simple Shortcut JSON or Health Auto Export JSON
    const stepsMap = new Map<string, number>();
    const weightMap = new Map<string, { weightKg: number; bodyFatPct?: number | null }>();
    const activitiesToInsert: Array<{
      date: string | null;
      title: string;
      activityType: string;
      iconKey: string;
      durationMinutes: number;
      distanceKm: number | null;
      notes: string | null;
    }> = [];

    const todayStr = (() => {
      const d = new Date();
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    })();

    // 1. Simple Apple Shortcut format: { date?, steps?, weightKg?/weight_kg?/weightLbs?, bodyFatPct?, activities?/workouts? }
    const directSteps = Number(body.steps ?? body.stepCount);
    if (Number.isFinite(directSteps) && directSteps >= 0 && directSteps <= 200_000 && (body.steps !== undefined || body.stepCount !== undefined)) {
      stepsMap.set(defaultDate ?? todayStr, Math.round(directSteps));
    }
    if (Array.isArray(body.stepsHistory)) {
      for (const item of body.stepsHistory as Array<Record<string, unknown>>) {
        const dt = normalizeIsoDate(item?.date);
        const val = Number(item?.steps ?? item?.qty);
        if (dt && Number.isFinite(val) && val >= 0 && val <= 200_000) {
          stepsMap.set(dt, Math.round(val));
        }
      }
    }

    const rawKg = body.weightKg ?? body.weight_kg;
    const rawLbs = body.weightLbs ?? body.weight_lbs;
    const rawBf = body.bodyFatPct ?? body.body_fat_pct;
    const bfVal = rawBf !== undefined && rawBf !== null && Number.isFinite(Number(rawBf)) ? Number(rawBf) : null;
    if (rawKg !== undefined && rawKg !== null && Number.isFinite(Number(rawKg)) && Number(rawKg) > 0 && Number(rawKg) < 500) {
      weightMap.set(defaultDate ?? todayStr, {
        weightKg: Math.round(Number(rawKg) * 100) / 100,
        bodyFatPct: bfVal,
      });
    } else if (rawLbs !== undefined && rawLbs !== null && Number.isFinite(Number(rawLbs)) && Number(rawLbs) > 0) {
      const kg = Math.round(Number(rawLbs) * 0.45359237 * 100) / 100;
      if (kg > 0 && kg < 500) {
        weightMap.set(defaultDate ?? todayStr, { weightKg: kg, bodyFatPct: bfVal });
      }
    }

    const rawActivities = Array.isArray(body.activities)
      ? body.activities
      : Array.isArray(body.workouts)
        ? body.workouts
        : [];
    for (const act of rawActivities as Array<Record<string, unknown>>) {
      const title = String(act?.title || act?.name || act?.type || "Synced Activity").trim().slice(0, 120);
      const mins = Math.round(Number(act?.durationMinutes ?? act?.duration_minutes ?? (Number(act?.durationSeconds || 0) / 60)));
      if (!Number.isFinite(mins) || mins < 1 || mins > 1440) continue;
      const dist = act?.distanceKm ?? act?.distance_km;
      const distNum = dist !== undefined && dist !== null && Number.isFinite(Number(dist)) ? Math.round(Number(dist) * 100) / 100 : null;
      const mapped = mapHealthActivityType(String(act?.activityType || title));
      activitiesToInsert.push({
        date: normalizeIsoDate(act?.date ?? act?.start) ?? defaultDate ?? todayStr,
        title,
        activityType: mapped.activityType,
        iconKey: mapped.iconKey,
        durationMinutes: mins,
        distanceKm: distNum,
        notes: act?.notes ? String(act.notes).slice(0, 400) : "Synced from Health",
      });
    }

    // 2. Health Auto Export app JSON format: { data: { metrics: [{ name, units, data: [{ date, qty }] }], workouts: [...] } }
    const haeData = body.data && typeof body.data === "object" ? (body.data as Record<string, unknown>) : null;
    if (haeData && Array.isArray(haeData.metrics)) {
      for (const m of haeData.metrics as Array<Record<string, unknown>>) {
        const mName = String(m?.name || "").toLowerCase();
        const units = String(m?.units || "").toLowerCase();
        const rows = Array.isArray(m?.data) ? (m.data as Array<Record<string, unknown>>) : [];
        for (const row of rows) {
          const dt = normalizeIsoDate(row?.date) ?? todayStr;
          const qty = Number(row?.qty ?? row?.value);
          if (!Number.isFinite(qty) || qty < 0) continue;
          if (mName.includes("step")) {
            stepsMap.set(dt, Math.round((stepsMap.get(dt) ?? 0) + qty));
          } else if (mName.includes("weight") || mName.includes("body_mass")) {
            const kg = units.includes("lb") ? Math.round(qty * 0.45359237 * 100) / 100 : Math.round(qty * 100) / 100;
            if (kg > 0 && kg < 500) {
              const prev = weightMap.get(dt);
              weightMap.set(dt, { weightKg: kg, bodyFatPct: prev?.bodyFatPct ?? null });
            }
          }
        }
      }
    }
    if (haeData && Array.isArray(haeData.workouts)) {
      for (const w of haeData.workouts as Array<Record<string, unknown>>) {
        const title = String(w?.name || "Apple Health Workout").trim().slice(0, 120);
        const rawDur = Number(w?.duration ?? 0);
        const mins = rawDur > 180 ? Math.round(rawDur / 60) : Math.round(rawDur);
        if (!Number.isFinite(mins) || mins < 1 || mins > 1440) continue;
        const mapped = mapHealthActivityType(title);
        activitiesToInsert.push({
          date: normalizeIsoDate(w?.start ?? w?.date) ?? todayStr,
          title,
          activityType: mapped.activityType,
          iconKey: mapped.iconKey,
          durationMinutes: mins,
          distanceKm: null,
          notes: "Synced via Health Auto Export",
        });
      }
    }

    const summary = await withRlsTx(
      { role: "client", trainerId: owner.trainer_id, userId: owner.client_id },
      async (db) => {
        let stepsSynced = 0;
        let latestSteps: number | null = null;
        for (const [dt, steps] of stepsMap.entries()) {
          await db.query(
            `INSERT INTO step_logs (trainer_id, client_id, logged_date, steps)
             VALUES ($1, $2, $3::date, $4)
             ON CONFLICT (client_id, logged_date) DO UPDATE SET steps = EXCLUDED.steps`,
            [owner.trainer_id, owner.client_id, dt, steps]
          );
          stepsSynced++;
          latestSteps = steps;
        }

        let weightsSynced = 0;
        let latestWeightKg: number | null = null;
        for (const [dt, w] of weightMap.entries()) {
          await db.query(
            `INSERT INTO body_weight_logs (trainer_id, client_id, logged_date, weight_kg, body_fat_pct, source, updated_at)
             VALUES ($1, $2, $3::date, $4, $5, 'health_sync', now())
             ON CONFLICT (client_id, logged_date) DO UPDATE
             SET weight_kg = EXCLUDED.weight_kg,
                 body_fat_pct = COALESCE(EXCLUDED.body_fat_pct, body_weight_logs.body_fat_pct),
                 source = 'health_sync',
                 updated_at = now()`,
            [owner.trainer_id, owner.client_id, dt, w.weightKg, w.bodyFatPct ?? null]
          );
          weightsSynced++;
          latestWeightKg = w.weightKg;
        }

        let activitiesSynced = 0;
        for (const act of activitiesToInsert) {
          // Deduplicate repeated shortcut runs on the same day with identical title & duration
          const dup = await db.query(
            `SELECT id FROM client_activity_logs
             WHERE client_id = $1 AND logged_date = $2::date AND title = $3 AND duration_minutes = $4
             LIMIT 1`,
            [owner.client_id, act.date, act.title, act.durationMinutes]
          );
          if (dup.rowCount && dup.rowCount > 0) continue;
          await db.query(
            `INSERT INTO client_activity_logs (
               trainer_id, client_id, activity_type, title, icon_key, duration_minutes, distance_km, intensity, notes, logged_date
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'moderate', $8, $9::date)`,
            [
              owner.trainer_id,
              owner.client_id,
              act.activityType,
              act.title,
              act.iconKey,
              act.durationMinutes,
              act.distanceKm,
              act.notes,
              act.date,
            ]
          );
          activitiesSynced++;
        }

        const syncSummary = {
          stepsSynced,
          latestSteps,
          weightsSynced,
          latestWeightKg,
          activitiesSynced,
        };

        await db.query(
          `UPDATE client_health_sync_tokens
           SET last_synced_at = now(), last_sync_summary = $2::jsonb, updated_at = now()
           WHERE id = $1`,
          [owner.id, JSON.stringify(syncSummary)]
        );

        return syncSummary;
      }
    );

    return reply.send({ ok: true, synced: summary });
  });

  // Authenticated 1-Tap Native HealthKit (iOS) / Health Connect (Android) Sync Endpoint
  app.post("/api/client/health-sync/native", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        source: z.enum(["apple_health", "health_connect"]).default("apple_health"),
        steps: z
          .array(
            z.object({
              date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
              steps: z.number().int().min(0).max(250_000),
            })
          )
          .max(60)
          .optional(),
        weights: z
          .array(
            z.object({
              date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
              weightKg: z.number().positive().max(500),
              bodyFatPct: z.number().min(1).max(80).nullable().optional(),
            })
          )
          .max(60)
          .optional(),
        activities: z
          .array(
            z.object({
              date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
              title: z.string().trim().min(1).max(120),
              durationMinutes: z.number().int().min(1).max(1440),
              distanceKm: z.number().nonnegative().max(500).nullable().optional(),
              notes: z.string().trim().max(500).nullable().optional(),
            })
          )
          .max(100)
          .optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid native health sync payload", details: parsed.error.flatten() });
    }

    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const d = parsed.data;
    const todayStr = new Date().toISOString().slice(0, 10);
    const sourceLabel = d.source === "health_connect" ? "Google Health Connect" : "Apple Health";

    const summary = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      let stepsSynced = 0;
      let latestSteps: number | null = null;
      for (const s of d.steps ?? []) {
        await db.query(
          `INSERT INTO step_logs (trainer_id, client_id, logged_date, steps)
           VALUES ($1, $2, $3::date, $4)
           ON CONFLICT (client_id, logged_date) DO UPDATE SET steps = GREATEST(step_logs.steps, EXCLUDED.steps)`,
          [trainerId, clientId, s.date, s.steps]
        );
        stepsSynced++;
        latestSteps = s.steps;
      }

      let weightsSynced = 0;
      let latestWeightKg: number | null = null;
      for (const w of d.weights ?? []) {
        const rounded = Math.round(w.weightKg * 100) / 100;
        await db.query(
          `INSERT INTO body_weight_logs (trainer_id, client_id, logged_date, weight_kg, body_fat_pct, source, updated_at)
           VALUES ($1, $2, $3::date, $4, $5, 'health_sync', now())
           ON CONFLICT (client_id, logged_date) DO UPDATE
           SET weight_kg = EXCLUDED.weight_kg,
               body_fat_pct = COALESCE(EXCLUDED.body_fat_pct, body_weight_logs.body_fat_pct),
               source = 'health_sync',
               updated_at = now()`,
          [trainerId, clientId, w.date, rounded, w.bodyFatPct ?? null]
        );
        weightsSynced++;
        latestWeightKg = rounded;
      }

      let activitiesSynced = 0;
      for (const act of d.activities ?? []) {
        const dt = act.date ?? todayStr;
        const mapped = mapHealthActivityType(act.title);
        const dup = await db.query(
          `SELECT id FROM client_activity_logs
           WHERE client_id = $1 AND logged_date = $2::date AND title = $3 AND duration_minutes = $4
           LIMIT 1`,
          [clientId, dt, act.title, act.durationMinutes]
        );
        if (dup.rowCount && dup.rowCount > 0) continue;
        await db.query(
          `INSERT INTO client_activity_logs (
             trainer_id, client_id, activity_type, title, icon_key, duration_minutes, distance_km, intensity, notes, logged_date
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'moderate', $8, $9::date)`,
          [
            trainerId,
            clientId,
            mapped.activityType,
            act.title,
            mapped.iconKey,
            act.durationMinutes,
            act.distanceKm ?? null,
            act.notes || `Synced via ${sourceLabel}`,
            dt,
          ]
        );
        activitiesSynced++;
      }

      return {
        stepsSynced,
        latestSteps,
        weightsSynced,
        latestWeightKg,
        activitiesSynced,
        syncedAt: new Date().toISOString(),
      };
    });

    return reply.send({ ok: true, synced: summary });
  });

  // ============================================================
  // 7. CLIENT PERSONAL THEME & CURATED AVATAR PREFERENCES
  // ============================================================
  app.patch("/api/client/profile/preferences", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        themeColorHex: HexColorSchema.nullable().optional(),
        avatarUrl: z
          .string()
          .trim()
          .regex(/^avatar:[a-z0-9-]+$/, "Must be a valid curated avatar preset")
          .nullable()
          .optional(),
        sex: z.enum(["female", "male"]).nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid preference payload", details: parsed.error.flatten() });
    }

    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const d = parsed.data;
    const hasTheme = d.themeColorHex !== undefined;
    const normalizedHex = d.themeColorHex
      ? `#${d.themeColorHex.replace(/^#/, "").toUpperCase()}`
      : null;
    const hasAvatar = d.avatarUrl !== undefined;
    const hasSex = d.sex !== undefined;

    const updated = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query<{ avatar_url: string | null; theme_color_hex: string | null }>(
        `UPDATE users
         SET theme_color_hex = CASE WHEN $2 THEN $3 ELSE theme_color_hex END,
             avatar_url = CASE WHEN $4 THEN $5 ELSE avatar_url END,
             updated_at = now()
         WHERE id = $1 AND trainer_id = $6
         RETURNING avatar_url, theme_color_hex`,
        [clientId, hasTheme, normalizedHex, hasAvatar, d.avatarUrl ?? null, trainerId]
      );
      const userRow = res.rows[0];
      if (!userRow) return null;

      let currentSex: "female" | "male" | null = null;
      if (hasSex) {
        const sRes = await db.query<{ sex: string | null }>(
          `INSERT INTO client_profiles (user_id, trainer_id, sex)
           VALUES ($1, $2, $3)
           ON CONFLICT (user_id) DO UPDATE SET sex = EXCLUDED.sex, updated_at = now()
           RETURNING sex`,
          [clientId, trainerId, d.sex ?? null]
        );
        const s = (sRes.rows[0]?.sex ?? "").toLowerCase();
        currentSex = s === "female" ? "female" : s === "male" ? "male" : null;
      } else {
        const sRes = await db.query<{ sex: string | null }>(
          `SELECT sex FROM client_profiles WHERE user_id = $1 LIMIT 1`,
          [clientId]
        );
        const s = (sRes.rows[0]?.sex ?? "").toLowerCase();
        currentSex = s === "female" ? "female" : s === "male" ? "male" : null;
      }

      return { ...userRow, sex: currentSex };
    });

    if (!updated) return reply.code(404).send({ error: "User not found" });
    return reply.send({
      avatarUrl: updated.avatar_url,
      themeColorHex: updated.theme_color_hex,
      sex: updated.sex,
      tokens: updated.theme_color_hex ? deriveBrandTokens(updated.theme_color_hex) : null,
    });
  });

  // ============================================================
  // 8. SELF-SERVICE CLIENT ACCOUNT DELETION (App Store Guideline 5.1.1(v))
  // ============================================================
  app.delete("/api/client/account", clientOnly, async (req, reply) => {
    if (isProtectedDemoEmail(req.authUser!.email)) {
      return reply.code(403).send({
        error: "Self-service account deletion is disabled for this shared demo account.",
      });
    }

    const parsed = z.object({ confirm: z.literal("DELETE") }).safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Please confirm deletion by typing "DELETE".' });
    }

    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;

    const deleted = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query<{ id: string }>(
        `DELETE FROM users
         WHERE id = $1 AND trainer_id = $2 AND role = 'client'
         RETURNING id`,
        [clientId, trainerId]
      );
      return Boolean(res.rows[0]);
    });

    if (!deleted) {
      return reply.code(404).send({ error: "Account not found" });
    }

    clearSessionCookie(reply);
    return reply.send({ deleted: true });
  });
}
