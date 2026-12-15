import { buildYouTubeEmbedUrl, buildYouTubeThumbnailUrl } from "@trainengine/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { withRlsTx } from "../db/pool.js";
import { ensureDefaultCheckinTemplate } from "../lib/defaultCheckin.js";
import { resolveCdnUrl } from "../lib/s3.js";
import { requireRole } from "../middleware/auth.js";

function formatYouTubePayload(videoId: string | null | undefined, startSec: number | null | undefined) {
  if (!videoId) return null;
  return {
    youtubeVideoId: videoId,
    startSec: startSec ?? null,
    thumbnailUrl: buildYouTubeThumbnailUrl(videoId),
    embedUrl: buildYouTubeEmbedUrl(videoId, startSec),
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
      const [habits, checkins, resources, notes] = await Promise.all([
        db.query(
          `SELECT h.id, h.title, h.icon_key, h.target_value, h.unit,
                  COALESCE(hl.value, 0) AS logged_value,
                  COALESCE(hl.completed, FALSE) AS completed
           FROM client_habits h
           LEFT JOIN habit_logs hl ON hl.habit_id = h.id AND hl.logged_date = CURRENT_DATE
           WHERE h.client_id = $1 AND h.is_active = TRUE
           ORDER BY h.created_at ASC`,
          [clientId]
        ),
        db.query(
          `SELECT a.id AS assignment_id, ct.id AS template_id, ct.title, ct.banner_image_url,
                  jsonb_array_length(ct.questions) AS question_count,
                  a.next_due_date,
                  EXISTS (
                    SELECT 1 FROM checkin_submissions cs
                    WHERE cs.template_id = ct.id AND cs.client_id = $1 AND cs.submitted_date = CURRENT_DATE
                  ) AS completed_today
           FROM client_checkin_assignments a
           JOIN checkin_templates ct ON ct.id = a.template_id
           WHERE a.client_id = $1 AND a.is_active = TRUE`,
          [clientId]
        ),
        db.query<{ bucket: string; count: number }>(
          `SELECT bucket, COUNT(*)::int AS count FROM resources GROUP BY bucket`
        ),
        db.query(
          `SELECT cn.id, cn.title, cn.body, cn.is_pinned, cn.read_at, cn.created_at, u.full_name AS coach_name
           FROM coach_notes cn
           JOIN users u ON u.id = cn.author_id
           WHERE cn.client_id = $1
           ORDER BY cn.is_pinned DESC, cn.created_at DESC
           LIMIT 5`,
          [clientId]
        ),
      ]);

      const resourceCounts = { vault: 0, collection: 0 };
      for (const r of resources.rows) {
        if (r.bucket === "vault") resourceCounts.vault = r.count;
        if (r.bucket === "collection") resourceCounts.collection = r.count;
      }

      const totalTasks = habits.rows.length + checkins.rows.length;
      const completedTasks =
        habits.rows.filter((h) => h.completed).length +
        checkins.rows.filter((c) => c.completed_today).length;

      return {
        tasksSummary: { completed: completedTasks, total: totalTasks },
        checkins: checkins.rows,
        habits: habits.rows,
        resources: resourceCounts,
        notes: notes.rows,
      };
    });

    return reply.send(data);
  });

  // ============================================================
  // 2. ASSIGNED WORKOUTS, ACTIVE SESSION & SET LOGGING
  // ============================================================
  app.get("/api/client/workouts", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;

    const workouts = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `SELECT a.id AS assignment_id, a.schedule_days, ws.id AS schema_id, ws.title,
                ws.hero_image_url, ws.workout_notes,
                (SELECT COUNT(*)::int FROM workout_schema_exercises wse
                 JOIN workout_schema_sections wss ON wss.id = wse.section_id
                 WHERE wss.schema_id = ws.id) AS exercise_count
         FROM client_workout_assignments a
         JOIN workout_schemas ws ON ws.id = a.schema_id
         WHERE a.client_id = $1 AND a.is_active = TRUE
         ORDER BY a.sort_order ASC`,
        [clientId]
      );
      return res.rows;
    });
    return reply.send({ workouts });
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
                o.youtube_video_id AS trainer_yt_id, o.youtube_start_sec AS trainer_yt_start,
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

      const sections = secRes.rows.map((sec) => ({
        ...sec,
        exercises: exRes.rows
          .filter((e) => e.section_id === sec.id)
          .map((e) => {
            // 3-level YouTube resolution priority: Routine override > Trainer default > Custom exercise
            const ytId = e.technique_yt_id ?? e.trainer_yt_id ?? e.custom_yt_id ?? null;
            const ytStart = e.technique_yt_start ?? e.trainer_yt_start ?? e.custom_yt_start ?? null;
            const useFemale = preferFemale && Boolean(e.female_demo_video_key || e.female_thumbnail_key);
            return {
              id: e.id,
              exerciseId: e.exercise_id,
              name: e.name,
              prescribedSets: e.prescribed_sets,
              repRangeLabel: e.rep_range_label,
              timeTargetLabel: e.time_target_label,
              rirTarget: e.rir_target,
              restSeconds: e.rest_seconds,
              trackingColumns: e.tracking_columns,
              coachCue: e.coach_cue ?? e.default_coach_cue ?? null,
              instructions: e.instructions,
              thumbnailUrl: resolveCdnUrl(useFemale ? (e.female_thumbnail_key ?? e.thumbnail_key) : e.thumbnail_key),
              posterUrl: resolveCdnUrl(useFemale ? (e.female_poster_key ?? e.poster_key) : e.poster_key),
              demoVideoUrl: resolveCdnUrl(useFemale ? (e.female_demo_video_key ?? e.demo_video_key) : e.demo_video_key),
              demoVideoWebmUrl: resolveCdnUrl(useFemale ? (e.female_demo_video_webm_key ?? e.demo_video_webm_key) : e.demo_video_webm_key),
              techniqueVideo: formatYouTubePayload(ytId, ytStart),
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
        if (!parsed.data.discard) {
          const assignedRes = await db.query<{ template_id: string }>(
            `SELECT a.template_id
             FROM client_checkin_assignments a
             WHERE a.client_id = $1 AND a.is_active = TRUE
             ORDER BY (a.cadence = 'post_workout') DESC
             LIMIT 1`,
            [clientId]
          );
          if (assignedRes.rowCount && assignedRes.rows[0]) {
            postWorkoutTemplateId = assignedRes.rows[0].template_id;
          } else {
            const fallbackRes = await db.query<{ id: string }>(
              `SELECT id FROM checkin_templates WHERE trainer_id = $1 ORDER BY created_at ASC LIMIT 1`,
              [trainerId]
            );
            postWorkoutTemplateId = fallbackRes.rows[0]?.id ?? null;
          }
        }
        return { session, postWorkoutTemplateId };
      });
      if (!result) return reply.code(404).send({ error: "Session not found" });

      // Ensure legacy trainers with zero check-in templates still provide a post-workout check-in
      if (!parsed.data.discard && !result.postWorkoutTemplateId) {
        result.postWorkoutTemplateId = await withRlsTx({ role: "platform_admin" }, (db) =>
          ensureDefaultCheckinTemplate(db, trainerId)
        );
      }
      return reply.send(result);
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
                  o.default_coach_cue
           FROM exercises e
           LEFT JOIN trainer_exercise_overrides o
             ON o.exercise_id = e.id AND o.trainer_id = $2
           WHERE e.id = $1`,
          [exerciseId, trainerId]
        );
        const ex = exRes.rows[0];
        if (!ex) return null;

        const [profRes, prsRes, logsRes] = await Promise.all([
          db.query<{ sex: string | null }>(`SELECT sex FROM client_profiles WHERE user_id = $1 LIMIT 1`, [clientId]),
          db.query(
            `SELECT
               COALESCE(MAX(weight_kg), 0)::float AS max_weight_kg,
               COALESCE(MAX(est_one_rm_kg), 0)::float AS max_one_rm_kg,
               COALESCE(MAX(volume_kg), 0)::float AS best_set_volume_kg,
               COUNT(DISTINCT session_id)::int AS sessions_count
             FROM workout_set_logs
             WHERE client_id = $1 AND exercise_id = $2 AND is_completed = TRUE`,
            [clientId, exerciseId]
          ),
          db.query(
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
          ),
        ]);

        const ytId = ex.trainer_yt_id ?? ex.youtube_video_id ?? null;
        const ytStart = ex.trainer_yt_start ?? ex.youtube_start_sec ?? null;
        const preferFemale = (profRes.rows[0]?.sex || "").toLowerCase() === "female";
        const useFemale = preferFemale && Boolean(ex.female_demo_video_key || ex.female_thumbnail_key);

        return {
          howTo: {
            id: ex.id,
            name: ex.name,
            instructions: ex.instructions,
            coachCue: ex.default_coach_cue ?? null,
            preferredGender: useFemale ? "female" : "male",
            thumbnailUrl: resolveCdnUrl(useFemale ? (ex.female_thumbnail_key ?? ex.thumbnail_key) : ex.thumbnail_key),
            posterUrl: resolveCdnUrl(useFemale ? (ex.female_poster_key ?? ex.poster_key) : ex.poster_key),
            demoVideoUrl: resolveCdnUrl(useFemale ? (ex.female_demo_video_key ?? ex.demo_video_key) : ex.demo_video_key),
            demoVideoWebmUrl: resolveCdnUrl(useFemale ? (ex.female_demo_video_webm_key ?? ex.demo_video_webm_key) : ex.demo_video_webm_key),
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
            techniqueVideo: formatYouTubePayload(ytId, ytStart),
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
      const [assignedRes, templatesRes, submissions] = await Promise.all([
        db.query(
          `SELECT a.id AS assignment_id, a.cadence, a.next_due_date,
                  ct.id AS template_id, ct.title, ct.banner_image_url, ct.questions
           FROM client_checkin_assignments a
           JOIN checkin_templates ct ON ct.id = a.template_id
           WHERE a.client_id = $1 AND a.is_active = TRUE
           ORDER BY (a.cadence = 'post_workout') DESC, ct.created_at ASC`,
          [clientId]
        ),
        db.query(
          `SELECT id AS template_id, title, banner_image_url, questions
           FROM checkin_templates
           WHERE trainer_id = $1
           ORDER BY created_at ASC`,
          [trainerId]
        ),
        db.query(
          `SELECT cs.id, cs.template_id, ct.title, cs.submitted_date, cs.needs_attention,
                  cs.reviewed_at, cs.trainer_feedback, cs.created_at
           FROM checkin_submissions cs
           JOIN checkin_templates ct ON ct.id = cs.template_id
           WHERE cs.client_id = $1
           ORDER BY cs.created_at DESC LIMIT 10`,
          [clientId]
        ),
      ]);

      const assigned =
        assignedRes.rows.length > 0
          ? assignedRes.rows
          : templatesRes.rows.map((t) => ({
              assignment_id: `default-${t.template_id}`,
              cadence: "post_workout",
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

  app.get("/api/client/nutrition", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const data = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const [logs, foods, target] = await Promise.all([
        db.query(
          `SELECT * FROM nutrition_logs WHERE client_id = $1 AND logged_date = CURRENT_DATE ORDER BY created_at ASC`,
          [clientId]
        ),
        db.query(`SELECT * FROM foods WHERE is_verified = TRUE OR client_id = $1 ORDER BY name ASC LIMIT 30`, [clientId]),
        db.query(`SELECT * FROM client_nutrition_targets WHERE client_id = $1`, [clientId]),
      ]);
      return { logs: logs.rows, foods: foods.rows, target: target.rows[0] ?? null };
    });
    return reply.send(data);
  });

  app.get("/api/client/steps", clientOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const rows = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `SELECT logged_date, steps FROM step_logs WHERE client_id = $1 ORDER BY logged_date DESC LIMIT 14`,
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

  app.post("/api/client/nutrition/log", clientOnly, async (req, reply) => {
    const parsed = z
      .object({
        loggedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        mealSlot: z.enum(["breakfast", "lunch", "dinner", "snacks"]),
        foodId: z.string().uuid().optional(),
        itemName: z.string().trim().min(1).max(160),
        calories: z.number().int().min(0),
        proteinG: z.number().min(0).default(0),
        carbsG: z.number().min(0).default(0),
        fatG: z.number().min(0).default(0),
      })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid nutrition entry" });

    const trainerId = req.authUser!.trainerId!;
    const clientId = req.authUser!.id;
    const d = parsed.data;

    const entry = await withRlsTx({ role: "client", trainerId, userId: clientId }, async (db) => {
      const res = await db.query(
        `INSERT INTO nutrition_logs (
           trainer_id, client_id, logged_date, meal_slot, food_id, item_name, calories, protein_g, carbs_g, fat_g
         ) VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [trainerId, clientId, d.loggedDate ?? null, d.mealSlot, d.foodId ?? null, d.itemName, d.calories, d.proteinG, d.carbsG, d.fatG]
      );
      return res.rows[0];
    });
    return reply.code(201).send({ entry });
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
}
