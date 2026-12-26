import {
  CreateCheckInTemplateSchema,
  CreateClientInviteSchema,
  CreateCoachNoteSchema,
  CreateExerciseSchema,
  CreateHabitSchema,
  CreateWorkoutSectionBlockSchema,
  deriveBrandTokens,
  HostnameSchema,
  parseYouTubeInput,
  UpdateBrandingSchema,
  UpsertTrainerExerciseOverrideSchema,
  UpsertWorkoutSchemaSchema,
} from "@trainengine/shared";
import fs from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { config, isDemoTrainerEmail } from "../config.js";
import { withRlsTx } from "../db/pool.js";
import { generateOpaqueToken, sha256Hex } from "../lib/crypto.js";
import { ensureDefaultCheckinTemplate } from "../lib/defaultCheckin.js";
import { verifyCustomDomain } from "../lib/domainVerify.js";
import {
  sendCheckInReminderEmail,
  sendClientInviteEmail,
  sendClientOnboardingEmail,
  sendPasswordResetEmail,
} from "../lib/email.js";
import { AiPlanSessionSchema, generateAiPlanFromOnboarding, isGeminiConfigured } from "../lib/gemini.js";
import { createExerciseMediaUploadUrl, resolveCdnUrl } from "../lib/s3.js";
import {
  ALLOWED_TECHNIQUE_VIDEO_MIME,
  isValidTrainerTechniqueVideoKey,
  MAX_TECHNIQUE_VIDEO_BYTES,
  resolveTechniqueVideoPayload,
} from "../lib/techniqueVideo.js";
import { requireRole } from "../middleware/auth.js";
import { invalidateTenantCache } from "../middleware/tenant.js";

const DEMO_AI_PLAN_WINDOW_MS = 60 * 60 * 1000;
const DEMO_AI_PLAN_MAX_PER_HOUR = 3;
const demoAiPlanHits = new Map<string, number[]>();

function checkDemoAiPlanRateLimit(userId: string): boolean {
  const now = Date.now();
  const recent = (demoAiPlanHits.get(userId) ?? []).filter((ts) => now - ts < DEMO_AI_PLAN_WINDOW_MS);
  if (recent.length >= DEMO_AI_PLAN_MAX_PER_HOUR) {
    demoAiPlanHits.set(userId, recent);
    return false;
  }
  recent.push(now);
  demoAiPlanHits.set(userId, recent);
  return true;
}

export async function registerTrainerRoutes(app: FastifyInstance) {
  const trainerOnly = { preHandler: [requireRole("trainer")] };
  const trainerNonDemo = (actionLabel: string) => ({
    preHandler: [
      requireRole("trainer"),
      async (req: FastifyRequest, reply: FastifyReply) => {
        if (req.authUser && isDemoTrainerEmail(req.authUser.email)) {
          return reply.code(403).send({
            error: `${actionLabel} is disabled in Demo Sandbox mode.`,
            demoSandboxBlocked: true,
          });
        }
      },
    ],
  });

  // ============================================================
  // 1. OVERVIEW DASHBOARD KPIs & ATTENTION QUEUE
  // ============================================================
  app.get("/api/trainer/overview", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const data = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const [clients, workouts7d, pendingCheckins, recentSessions] = await Promise.all([
        db.query<{ count: number }>(
          `SELECT COUNT(*)::int AS count FROM users WHERE trainer_id = $1 AND role = 'client' AND is_active = TRUE`,
          [trainerId]
        ),
        db.query<{ count: number }>(
          `SELECT COUNT(*)::int AS count FROM workout_sessions
           WHERE trainer_id = $1 AND status = 'completed' AND completed_at >= now() - interval '7 days'`,
          [trainerId]
        ),
        db.query(
          `SELECT cs.id, cs.client_id, u.full_name AS client_name, u.avatar_url,
                  ct.title AS template_title, to_char(cs.submitted_date, 'YYYY-MM-DD') AS submitted_date,
                  cs.needs_attention, cs.answers, cs.created_at
           FROM checkin_submissions cs
           JOIN users u ON u.id = cs.client_id
           JOIN checkin_templates ct ON ct.id = cs.template_id
           WHERE cs.trainer_id = $1 AND cs.reviewed_at IS NULL
           ORDER BY cs.needs_attention DESC, cs.created_at DESC
           LIMIT 20`,
          [trainerId]
        ),
        db.query(
          `SELECT ws.id, ws.client_id, u.full_name AS client_name, ws.routine_title,
                  ws.duration_seconds, ws.completed_at
           FROM workout_sessions ws
           JOIN users u ON u.id = ws.client_id
           WHERE ws.trainer_id = $1 AND ws.status = 'completed'
           ORDER BY ws.completed_at DESC
           LIMIT 10`,
          [trainerId]
        ),
      ]);
      return {
        kpis: {
          activeClients: clients.rows[0].count,
          workoutsLogged7d: workouts7d.rows[0].count,
          pendingCheckins: pendingCheckins.rows.length,
          attentionFlags: pendingCheckins.rows.filter((r) => r.needs_attention).length,
        },
        pendingCheckins: pendingCheckins.rows,
        recentActivity: recentSessions.rows,
      };
    });
    return reply.send(data);
  });

  // ============================================================
  // 2. CLIENTS DIRECTORY, INVITES & CLIENT 360° WORKSPACE
  // ============================================================
  app.get("/api/trainer/clients", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const rows = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const [clients, invites] = await Promise.all([
        db.query(
          `SELECT
             u.id, u.email, u.full_name, u.avatar_url, u.is_active, u.last_login_at, u.created_at,
             p.goal_summary,
             (SELECT MAX(completed_at) FROM workout_sessions ws WHERE ws.client_id = u.id AND ws.status = 'completed') AS last_workout_at,
             (SELECT COUNT(*)::int FROM checkin_submissions cs WHERE cs.client_id = u.id AND cs.reviewed_at IS NULL) AS unread_checkins,
             (SELECT COUNT(*)::int FROM client_workout_assignments a WHERE a.client_id = u.id AND a.is_active) AS active_routines
           FROM users u
           LEFT JOIN client_profiles p ON p.user_id = u.id
           WHERE u.trainer_id = $1 AND u.role = 'client'
           ORDER BY u.created_at DESC`,
          [trainerId]
        ),
        db.query(
          `SELECT id, email, full_name, expires_at, created_at
           FROM client_invites
           WHERE trainer_id = $1 AND accepted_at IS NULL AND expires_at > now()
           ORDER BY created_at DESC`,
          [trainerId]
        ),
      ]);
      return { clients: clients.rows, pendingInvites: invites.rows };
    });
    return reply.send(rows);
  });

  app.post("/api/trainer/clients/invite", trainerNonDemo("Inviting clients by email"), async (req, reply) => {
    const parsed = CreateClientInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid invite payload", details: parsed.error.flatten() });
    }
    const trainerId = req.authUser!.trainerId!;
    const rawToken = generateOpaqueToken(24);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 86_400_000);

    const invite = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `INSERT INTO client_invites (trainer_id, email, full_name, token_hash, expires_at)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, email, full_name, expires_at`,
        [trainerId, parsed.data.email.toLowerCase(), parsed.data.fullName ?? null, tokenHash, expiresAt]
      );
      return res.rows[0];
    });

    const fwdProto = req.headers["x-forwarded-proto"];
    const isHttps =
      config.NODE_ENV === "production" ||
      (typeof fwdProto === "string" && fwdProto.split(",")[0].trim().toLowerCase() === "https");
    const proto = isHttps ? "https" : "http";
    const host = req.tenant?.hostname ?? config.PLATFORM_DOMAIN;
    const inviteUrl = `${proto}://${host}/invite/${rawToken}`;

    const mailRes = await sendClientInviteEmail({
      to: invite.email,
      recipientName: invite.full_name,
      brandName: req.tenant?.brandName ?? "TrainEngine",
      primaryColorHex: req.tenant?.tokens.primary ?? "#34D399",
      inviteUrl,
    });

    return reply.code(201).send({
      invite,
      inviteUrl,
      emailed: mailRes.sent,
    });
  });

  app.get<{ Params: { clientId: string } }>("/api/trainer/clients/:clientId/360", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const { clientId } = req.params;

    const data = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const clientRes = await db.query(
        `SELECT u.id, u.email, u.full_name, u.avatar_url, u.last_login_at, u.created_at,
                p.sex, p.height_cm, p.date_of_birth, p.timezone, p.goal_summary,
                COALESCE(p.program_current_week, 1)::int AS program_current_week,
                COALESCE(p.program_total_weeks, 4)::int AS program_total_weeks,
                to_char(p.program_start_date, 'YYYY-MM-DD') AS program_start_date
         FROM users u
         LEFT JOIN client_profiles p ON p.user_id = u.id
         WHERE u.id = $1 AND u.trainer_id = $2 AND u.role = 'client'`,
        [clientId, trainerId]
      );
      if (clientRes.rowCount === 0) return null;

      const assignments = await db.query(
        `SELECT a.id, a.schema_id, a.schedule_days, a.schedule_weeks, a.is_active, ws.title, ws.workout_notes
         FROM client_workout_assignments a
         JOIN workout_schemas ws ON ws.id = a.schema_id
         WHERE a.client_id = $1 ORDER BY a.sort_order ASC`,
        [clientId]
      );
      const sessions = await db.query(
        `SELECT id, routine_title, status, started_at, completed_at, duration_seconds
         FROM workout_sessions WHERE client_id = $1 ORDER BY started_at DESC LIMIT 15`,
        [clientId]
      );
      const habits = await db.query(
        `SELECT h.*, (
           SELECT COUNT(*)::int FROM habit_logs hl
           WHERE hl.habit_id = h.id AND hl.completed = TRUE AND hl.logged_date >= CURRENT_DATE - 6
         ) AS completed_last_7d
         FROM client_habits h WHERE h.client_id = $1 AND h.is_active = TRUE`,
        [clientId]
      );
      const checkins = await db.query(
        `SELECT cs.*, to_char(cs.submitted_date, 'YYYY-MM-DD') AS submitted_date, ct.title AS template_title
         FROM checkin_submissions cs
         JOIN checkin_templates ct ON ct.id = cs.template_id
         WHERE cs.client_id = $1 ORDER BY cs.created_at DESC LIMIT 10`,
        [clientId]
      );
      const checkinAssignments = await db.query(
        `SELECT a.id, a.template_id, a.cadence, a.is_active, ct.title
         FROM client_checkin_assignments a
         JOIN checkin_templates ct ON ct.id = a.template_id
         WHERE a.client_id = $1 AND a.is_active = TRUE`,
        [clientId]
      );
      const notes = await db.query(
        `SELECT cn.*, u.full_name AS author_name
         FROM coach_notes cn JOIN users u ON u.id = cn.author_id
         WHERE cn.client_id = $1 ORDER BY cn.is_pinned DESC, cn.created_at DESC LIMIT 20`,
        [clientId]
      );
      const steps = await db.query(
        `SELECT to_char(logged_date, 'YYYY-MM-DD') AS logged_date, steps FROM step_logs
         WHERE client_id = $1 ORDER BY logged_date DESC LIMIT 14`,
        [clientId]
      );
      const activities = await db.query(
        `SELECT id, activity_type, title, icon_key, duration_minutes, distance_km, intensity, notes,
                to_char(logged_date, 'YYYY-MM-DD') AS logged_date, created_at
         FROM client_activity_logs
         WHERE client_id = $1 ORDER BY logged_date DESC, created_at DESC LIMIT 20`,
        [clientId]
      );
      const bodyWeights = await db.query(
        `SELECT id, to_char(logged_date, 'YYYY-MM-DD') AS logged_date,
                weight_kg::float AS weight_kg, body_fat_pct::float AS body_fat_pct, notes, source
         FROM body_weight_logs
         WHERE client_id = $1 ORDER BY logged_date DESC LIMIT 30`,
        [clientId]
      );
      const onboardingRes = await db.query(
        `SELECT id, client_id, email, full_name, status, responses, waiver_accepted,
                signed_name, to_char(signed_date, 'YYYY-MM-DD') AS signed_date,
                (ai_plan IS NOT NULL) AS has_ai_plan, ai_generated_at,
                completed_at, expires_at, created_at
         FROM client_onboarding_requests
         WHERE trainer_id = $1
           AND (client_id = $2 OR LOWER(email) = LOWER($3))
         ORDER BY (status = 'completed') DESC, created_at DESC
         LIMIT 1`,
        [trainerId, clientId, clientRes.rows[0].email]
      );

      return {
        client: clientRes.rows[0],
        assignments: assignments.rows,
        recentSessions: sessions.rows,
        habits: habits.rows,
        checkins: checkins.rows,
        checkinAssignments: checkinAssignments.rows,
        notes: notes.rows,
        steps: steps.rows,
        activities: activities.rows,
        bodyWeights: bodyWeights.rows,
        latestOnboarding: onboardingRes.rows[0] ?? null,
      };
    });

    if (!data) return reply.code(404).send({ error: "Client not found" });
    return reply.send(data);
  });

  // Deactivate or reactivate a client account (revokes active sessions when deactivating)
  app.patch<{ Params: { clientId: string } }>(
    "/api/trainer/clients/:clientId/status",
    trainerNonDemo("Changing client account status"),
    async (req, reply) => {
      const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid status payload" });
      }
      const trainerId = req.authUser!.trainerId!;
      const { clientId } = req.params;

      const updated = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const res = await db.query<{ id: string; email: string; full_name: string; is_active: boolean }>(
          `UPDATE users
           SET is_active = $3, updated_at = now()
           WHERE id = $1 AND trainer_id = $2 AND role = 'client'
           RETURNING id, email, full_name, is_active`,
          [clientId, trainerId, parsed.data.isActive]
        );
        return res.rows[0] ?? null;
      });
      if (!updated) return reply.code(404).send({ error: "Client not found" });

      if (!parsed.data.isActive) {
        await withRlsTx({ role: "auth_system" }, async (db) => {
          await db.query(`DELETE FROM sessions WHERE user_id = $1 AND trainer_id = $2`, [clientId, trainerId]);
        });
      }

      return reply.send({ client: updated });
    }
  );

  // Generate (and email via Resend if configured) a 60-minute password reset/setup link for a client
  app.post<{ Params: { clientId: string } }>(
    "/api/trainer/clients/:clientId/password-reset-link",
    trainerNonDemo("Sending client password reset links"),
    async (req, reply) => {
      if (!req.tenant) {
        return reply.code(404).send({ error: "Unknown domain" });
      }
      const trainerId = req.authUser!.trainerId!;
      const { clientId } = req.params;

      const client = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const res = await db.query<{ id: string; email: string; full_name: string; is_active: boolean }>(
          `SELECT id, email, full_name, is_active
           FROM users
           WHERE id = $1 AND trainer_id = $2 AND role = 'client'
           LIMIT 1`,
          [clientId, trainerId]
        );
        return res.rows[0] ?? null;
      });
      if (!client) return reply.code(404).send({ error: "Client not found" });
      if (!client.is_active) {
        return reply.code(400).send({ error: "Reactivate this client before sending a password reset link." });
      }

      const rawToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(rawToken);
      await withRlsTx({ role: "auth_system" }, async (db) => {
        await db.query(
          `UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`,
          [client.id]
        );
        await db.query(
          `INSERT INTO password_reset_tokens (user_id, trainer_id, token_hash, expires_at)
           VALUES ($1, $2, $3, now() + interval '60 minutes')`,
          [client.id, trainerId, tokenHash]
        );
      });

      const proto =
        config.NODE_ENV === "production" ||
        String(req.headers["x-forwarded-proto"] ?? "").split(",")[0].trim().toLowerCase() === "https"
          ? "https"
          : "http";
      const resetUrl = `${proto}://${req.tenant.hostname}/reset-password/${rawToken}`;

      const mailRes = await sendPasswordResetEmail({
        to: client.email,
        recipientName: client.full_name,
        brandName: req.tenant.brandName,
        primaryColorHex: req.tenant.tokens.primary,
        resetUrl,
      });

      return reply.send({
        resetUrl,
        emailed: mailRes.sent,
        email: client.email,
      });
    }
  );

  // Update client profile metadata (sex for anatomical demo/heatmap figure, goal summary)
  app.patch<{ Params: { clientId: string } }>(
    "/api/trainer/clients/:clientId/profile",
    trainerOnly,
    async (req, reply) => {
      const parsed = z
        .object({
          sex: z.enum(["female", "male"]).nullable().optional(),
          goalSummary: z.string().trim().max(500).nullable().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid client profile payload" });
      }
      const trainerId = req.authUser!.trainerId!;
      const { clientId } = req.params;
      const d = parsed.data;

      const profile = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const check = await db.query(
          `SELECT id FROM users WHERE id = $1 AND trainer_id = $2 AND role = 'client' LIMIT 1`,
          [clientId, trainerId]
        );
        if (!check.rows[0]) return null;

        await db.query(
          `INSERT INTO client_profiles (user_id, trainer_id)
           VALUES ($1, $2)
           ON CONFLICT (user_id) DO NOTHING`,
          [clientId, trainerId]
        );

        const res = await db.query<{ sex: string | null; goal_summary: string | null }>(
          `UPDATE client_profiles
           SET sex = CASE WHEN $3::boolean THEN $4 ELSE sex END,
               goal_summary = CASE WHEN $5::boolean THEN $6 ELSE goal_summary END,
               updated_at = now()
           WHERE user_id = $1 AND trainer_id = $2
           RETURNING sex, goal_summary`,
          [clientId, trainerId, d.sex !== undefined, d.sex ?? null, d.goalSummary !== undefined, d.goalSummary ?? null]
        );
        return res.rows[0] ?? null;
      });
      if (!profile) return reply.code(404).send({ error: "Client not found" });
      return reply.send({ profile });
    }
  );

  // Permanently delete a client and all associated client records within this trainer's studio
  app.delete<{ Params: { clientId: string } }>(
    "/api/trainer/clients/:clientId",
    trainerNonDemo("Deleting clients"),
    async (req, reply) => {
      const trainerId = req.authUser!.trainerId!;
      const { clientId } = req.params;

      const existing = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const res = await db.query<{ id: string; email: string; full_name: string }>(
          `SELECT id, email, full_name FROM users WHERE id = $1 AND trainer_id = $2 AND role = 'client' LIMIT 1`,
          [clientId, trainerId]
        );
        return res.rows[0] ?? null;
      });
      if (!existing) return reply.code(404).send({ error: "Client not found" });

      await withRlsTx({ role: "platform_admin" }, async (db) => {
        await db.query(`DELETE FROM client_invites WHERE trainer_id = $1 AND LOWER(email) = LOWER($2)`, [
          trainerId,
          existing.email,
        ]);
        await db.query(`DELETE FROM users WHERE id = $1 AND trainer_id = $2 AND role = 'client'`, [
          clientId,
          trainerId,
        ]);
      });

      return reply.send({ deleted: true, clientId: existing.id, email: existing.email });
    }
  );

  // Post a Coach Note / Progress Update to a client
  app.post<{ Params: { clientId: string } }>("/api/trainer/clients/:clientId/notes", trainerOnly, async (req, reply) => {
    const parsed = CreateCoachNoteSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid note payload", details: parsed.error.flatten() });
    }
    const trainerId = req.authUser!.trainerId!;
    const note = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `INSERT INTO coach_notes (trainer_id, client_id, author_id, title, body, is_pinned)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          trainerId,
          req.params.clientId,
          req.authUser!.id,
          parsed.data.title ?? null,
          parsed.data.body,
          parsed.data.isPinned,
        ]
      );
      return res.rows[0];
    });
    return reply.code(201).send({ note });
  });

  // Assign pre-defined Workout Schemas to a client (with Mon-Sun scheduleDays + Week 1..16 scheduleWeeks)
  app.put<{ Params: { clientId: string } }>(
    "/api/trainer/clients/:clientId/assignments",
    trainerOnly,
    async (req, reply) => {
      const schema = z.object({
        assignments: z.array(
          z.object({
            schemaId: z.string().uuid(),
            scheduleDays: z.array(z.number().int().min(1).max(7)).optional(),
            scheduleWeeks: z.array(z.number().int().min(1).max(16)).optional(),
            sortOrder: z.number().int().min(0).default(0),
          })
        ),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid assignments payload" });
      }
      const trainerId = req.authUser!.trainerId!;
      const { clientId } = req.params;

      await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        await db.query(
          `UPDATE client_workout_assignments SET is_active = FALSE WHERE client_id = $1 AND trainer_id = $2`,
          [clientId, trainerId]
        );
        for (const [idx, a] of parsed.data.assignments.entries()) {
          const cleanDays =
            a.scheduleDays && a.scheduleDays.length > 0
              ? Array.from(new Set(a.scheduleDays)).sort((x, y) => x - y)
              : null;
          const cleanWeeks =
            a.scheduleWeeks && a.scheduleWeeks.length > 0
              ? Array.from(new Set(a.scheduleWeeks)).sort((x, y) => x - y)
              : null;
          await db.query(
            `INSERT INTO client_workout_assignments (
               trainer_id, client_id, schema_id, schedule_days, schedule_weeks, sort_order, is_active
             )
             VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
            [trainerId, clientId, a.schemaId, cleanDays, cleanWeeks, a.sortOrder ?? idx]
          );
        }
      });
      return reply.send({ ok: true });
    }
  );

  // Update a client's multi-week program schedule metadata (active week, total weeks, optional start date)
  app.patch<{ Params: { clientId: string } }>(
    "/api/trainer/clients/:clientId/program-schedule",
    trainerOnly,
    async (req, reply) => {
      const parsed = z
        .object({
          currentWeek: z.number().int().min(1).max(16).optional(),
          totalWeeks: z.number().int().min(1).max(16).optional(),
          startDate: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .nullable()
            .optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid program schedule payload", details: parsed.error.flatten() });
      }
      const trainerId = req.authUser!.trainerId!;
      const { clientId } = req.params;

      const updated = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const userCheck = await db.query<{ id: string }>(
          `SELECT id FROM users WHERE id = $1 AND trainer_id = $2 AND role = 'client'`,
          [clientId, trainerId]
        );
        if (userCheck.rowCount === 0) return null;

        const existingRes = await db.query<{
          program_current_week: number;
          program_total_weeks: number;
          program_start_date: string | null;
        }>(
          `SELECT COALESCE(program_current_week, 1)::int AS program_current_week,
                  COALESCE(program_total_weeks, 4)::int AS program_total_weeks,
                  to_char(program_start_date, 'YYYY-MM-DD') AS program_start_date
           FROM client_profiles
           WHERE user_id = $1`,
          [clientId]
        );
        const cur = existingRes.rows[0];
        const nextTotal = parsed.data.totalWeeks ?? cur?.program_total_weeks ?? 4;
        const rawCurrent = parsed.data.currentWeek ?? cur?.program_current_week ?? 1;
        const nextCurrent = Math.max(1, Math.min(nextTotal, rawCurrent));
        const nextStart =
          parsed.data.startDate !== undefined ? parsed.data.startDate : (cur?.program_start_date ?? null);

        await db.query(
          `INSERT INTO client_profiles (
             user_id, trainer_id, program_current_week, program_total_weeks, program_start_date, updated_at
           )
           VALUES ($1, $2, $3, $4, $5::date, now())
           ON CONFLICT (user_id) DO UPDATE
           SET program_current_week = EXCLUDED.program_current_week,
               program_total_weeks = EXCLUDED.program_total_weeks,
               program_start_date = EXCLUDED.program_start_date,
               updated_at = now()`,
          [clientId, trainerId, nextCurrent, nextTotal, nextStart]
        );

        return {
          currentWeek: nextCurrent,
          totalWeeks: nextTotal,
          startDate: nextStart,
        };
      });

      if (!updated) return reply.code(404).send({ error: "Client not found" });
      return reply.send({ programSchedule: updated });
    }
  );

  // Assign a Habit / Daily Goal to a client
  app.post<{ Params: { clientId: string } }>(
    "/api/trainer/clients/:clientId/habits",
    trainerOnly,
    async (req, reply) => {
      const parsed = CreateHabitSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid habit payload", details: parsed.error.flatten() });
      }
      const trainerId = req.authUser!.trainerId!;
      const habit = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const res = await db.query(
          `INSERT INTO client_habits (trainer_id, client_id, title, icon_key, target_value, unit, frequency, coach_note)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING *`,
          [
            trainerId,
            req.params.clientId,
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
    }
  );

  app.delete<{ Params: { clientId: string; habitId: string } }>(
    "/api/trainer/clients/:clientId/habits/:habitId",
    trainerOnly,
    async (req, reply) => {
      const trainerId = req.authUser!.trainerId!;
      const deleted = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const res = await db.query(
          `UPDATE client_habits
           SET is_active = FALSE
           WHERE id = $1 AND client_id = $2 AND trainer_id = $3
           RETURNING id`,
          [req.params.habitId, req.params.clientId, trainerId]
        );
        return res.rowCount ?? 0;
      });
      if (!deleted) return reply.code(404).send({ error: "Habit not found" });
      return reply.send({ ok: true });
    }
  );

  // ============================================================
  // 3. EXERCISE LIBRARY + TRAINER TECHNIQUE VIDEO OVERRIDES (CDN + YOUTUBE)
  // ============================================================
  // Generate Presigned S3 PUT URL for direct Trainer technique video uploads (40 MB max)
  app.post("/api/trainer/media/technique-upload-url", trainerNonDemo("Uploading technique videos"), async (req, reply) => {
    const parsed = z
      .object({
        exerciseSlug: z.string().trim().min(1).max(100).optional(),
        contentType: z.enum(["video/mp4", "video/quicktime", "video/webm"]),
        fileSizeBytes: z.number().int().positive(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "Invalid video upload request. Supported formats: MP4, MOV, WebM.",
        details: parsed.error.flatten(),
      });
    }
    if (parsed.data.fileSizeBytes > MAX_TECHNIQUE_VIDEO_BYTES) {
      return reply.code(413).send({
        error: "Technique video exceeds the 40 MB maximum file size limit.",
        maxBytes: MAX_TECHNIQUE_VIDEO_BYTES,
      });
    }

    const trainerId = req.authUser!.trainerId!;
    const ext = ALLOWED_TECHNIQUE_VIDEO_MIME[parsed.data.contentType] ?? "mp4";
    const safeSlug =
      (parsed.data.exerciseSlug || "exercise")
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 64) || "exercise";
    const version = `v${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const objectKey = `trainers/${trainerId}/technique/${safeSlug}/${version}.${ext}`;

    try {
      const presigned = await createExerciseMediaUploadUrl({
        objectKey,
        contentType: parsed.data.contentType,
        contentLength: parsed.data.fileSizeBytes,
      });
      return reply.send({
        ...presigned,
        maxBytes: MAX_TECHNIQUE_VIDEO_BYTES,
      });
    } catch (err) {
      return reply.code(501).send({ error: (err as Error).message });
    }
  });

  app.get("/api/trainer/exercises", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const exercises = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `SELECT e.*,
                o.youtube_video_id AS override_yt_id,
                o.youtube_start_sec AS override_yt_start,
                o.technique_video_key AS override_video_key,
                o.default_coach_cue AS override_coach_cue
         FROM exercises e
         LEFT JOIN trainer_exercise_overrides o
           ON o.exercise_id = e.id AND o.trainer_id = $1
         ORDER BY (e.trainer_id IS NULL) ASC, e.name ASC`,
        [trainerId]
      );
      return res.rows.map((r) => {
        const ytId = r.override_yt_id ?? r.youtube_video_id ?? null;
        const ytStart = r.override_yt_start ?? r.youtube_start_sec ?? null;
        const techVideoKey = r.override_video_key ?? r.technique_video_key ?? null;
        return {
          id: r.id,
          isGlobal: r.trainer_id === null,
          slug: r.slug,
          name: r.name,
          category: r.category,
          primaryMuscles: r.primary_muscles,
          secondaryMuscles: r.secondary_muscles,
          equipment: r.equipment,
          thumbnailUrl: resolveCdnUrl(r.thumbnail_key),
          posterUrl: resolveCdnUrl(r.poster_key),
          demoVideoUrl: resolveCdnUrl(r.demo_video_key),
          demoVideoWebmUrl: resolveCdnUrl(r.demo_video_webm_key),
          femaleThumbnailUrl: resolveCdnUrl(r.female_thumbnail_key),
          femalePosterUrl: resolveCdnUrl(r.female_poster_key),
          femaleDemoVideoUrl: resolveCdnUrl(r.female_demo_video_key),
          submittedForGlobal: Boolean(r.submitted_for_global),
          techniqueVideoKey: techVideoKey,
          techniqueVideoUrl: resolveCdnUrl(techVideoKey),
          techniqueYoutubeId: ytId,
          techniqueYoutubeStart: ytStart,
          techniqueVideo: resolveTechniqueVideoPayload([
            { videoKey: r.override_video_key, ytId: r.override_yt_id, ytStart: r.override_yt_start },
            { videoKey: r.technique_video_key, ytId: r.youtube_video_id, ytStart: r.youtube_start_sec },
          ]),
          defaultCoachCue: r.override_coach_cue ?? null,
          instructions: r.instructions,
          defaultMetrics: r.default_metrics,
        };
      });
    });
    return reply.send({ exercises });
  });

  // Trainer creates a custom exercise (optionally backed by an uploaded CDN technique video and/or YouTube link)
  app.post("/api/trainer/exercises", trainerOnly, async (req, reply) => {
    const parsed = CreateExerciseSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid exercise payload", details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const yt = d.youtubeUrl ? parseYouTubeInput(d.youtubeUrl) : null;
    if (d.youtubeUrl && !yt) {
      return reply.code(400).send({ error: "Invalid YouTube URL (supports watch, youtu.be, shorts, embed)" });
    }
    const trainerId = req.authUser!.trainerId!;
    if (d.techniqueVideoKey && !isValidTrainerTechniqueVideoKey(trainerId, d.techniqueVideoKey)) {
      return reply.code(400).send({ error: "Invalid technique video key for this trainer studio" });
    }
    const slug =
      d.slug ||
      `${d.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")}-${Date.now().toString(36)}`;

    const created = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const submitGlobal = Boolean(d.submitForGlobal) && !isDemoTrainerEmail(req.authUser!.email);
      const res = await db.query(
        `INSERT INTO exercises (
           trainer_id, slug, name, category, primary_muscles, secondary_muscles,
           equipment, youtube_video_id, youtube_start_sec, technique_video_key, instructions, default_metrics,
           submitted_for_global, submitted_at, submitted_by_trainer_id
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING *`,
        [
          trainerId,
          slug,
          d.name,
          d.category,
          d.primaryMuscles,
          d.secondaryMuscles,
          d.equipment ?? null,
          yt?.videoId ?? null,
          yt?.startSec ?? null,
          d.techniqueVideoKey ?? null,
          d.instructions ?? null,
          d.defaultMetrics,
          submitGlobal,
          submitGlobal ? new Date().toISOString() : null,
          submitGlobal ? trainerId : null,
        ]
      );
      return res.rows[0];
    });
    return reply.code(201).send({ exercise: created });
  });

  // Trainer submits an existing custom exercise to the Global TrainEngine Exercise DB for admin approval
  app.post<{ Params: { exerciseId: string } }>(
    "/api/trainer/exercises/:exerciseId/submit-global",
    trainerNonDemo("Submitting exercises to the global library"),
    async (req, reply) => {
      const trainerId = req.authUser!.trainerId!;
      const updated = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const res = await db.query(
          `UPDATE exercises
           SET submitted_for_global = TRUE,
               submitted_at = now(),
               submitted_by_trainer_id = $2
           WHERE id = $1 AND trainer_id = $2
           RETURNING id, name, submitted_for_global`,
          [req.params.exerciseId, trainerId]
        );
        return res.rows[0] ?? null;
      });
      if (!updated) return reply.code(404).send({ error: "Custom exercise not found" });
      return reply.send({ exercise: updated });
    }
  );

  // Trainer attaches/updates their CDN technique video, YouTube link & default cue on any exercise
  app.put<{ Params: { exerciseId: string } }>(
    "/api/trainer/exercises/:exerciseId/override",
    trainerOnly,
    async (req, reply) => {
      const parsed = UpsertTrainerExerciseOverrideSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid override payload", details: parsed.error.flatten() });
      }
      const yt = parsed.data.youtubeUrl ? parseYouTubeInput(parsed.data.youtubeUrl) : null;
      if (parsed.data.youtubeUrl && !yt) {
        return reply.code(400).send({ error: "Invalid YouTube URL" });
      }
      const trainerId = req.authUser!.trainerId!;
      const videoKeyProvided = parsed.data.techniqueVideoKey !== undefined;
      const techniqueVideoKey = parsed.data.techniqueVideoKey || null;
      if (techniqueVideoKey && !isValidTrainerTechniqueVideoKey(trainerId, techniqueVideoKey)) {
        return reply.code(400).send({ error: "Invalid technique video key for this trainer studio" });
      }
      const saved = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const res = await db.query(
          `INSERT INTO trainer_exercise_overrides (
             trainer_id, exercise_id, youtube_video_id, youtube_start_sec, technique_video_key, default_coach_cue, updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, now())
           ON CONFLICT (trainer_id, exercise_id) DO UPDATE
           SET youtube_video_id = EXCLUDED.youtube_video_id,
               youtube_start_sec = EXCLUDED.youtube_start_sec,
               technique_video_key = CASE WHEN $7::boolean THEN EXCLUDED.technique_video_key ELSE trainer_exercise_overrides.technique_video_key END,
               default_coach_cue = EXCLUDED.default_coach_cue,
               updated_at = now()
           RETURNING *`,
          [
            trainerId,
            req.params.exerciseId,
            yt?.videoId ?? null,
            yt?.startSec ?? null,
            techniqueVideoKey,
            parsed.data.defaultCoachCue ?? null,
            videoKeyProvided,
          ]
        );
        // Also clear custom exercise's own technique_video_key if trainer explicitly removed it on a custom exercise
        if (videoKeyProvided && techniqueVideoKey === null) {
          await db.query(
            `UPDATE exercises SET technique_video_key = NULL WHERE id = $1 AND trainer_id = $2`,
            [req.params.exerciseId, trainerId]
          );
        }
        return res.rows[0];
      });
      return reply.send({
        override: {
          ...saved,
          techniqueVideoUrl: resolveCdnUrl(saved.technique_video_key),
        },
      });
    }
  );

  // ============================================================
  // 4. WORKOUT SCHEMAS BUILDER
  // ============================================================
  app.get("/api/trainer/schemas", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const schemas = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `SELECT ws.*,
                (SELECT COUNT(*)::int FROM workout_schema_exercises wse
                 JOIN workout_schema_sections wss ON wss.id = wse.section_id
                 WHERE wss.schema_id = ws.id) AS exercise_count,
                (SELECT COUNT(*)::int FROM client_workout_assignments a
                 WHERE a.schema_id = ws.id AND a.is_active = TRUE) AS assigned_clients,
                COALESCE(
                  (SELECT json_agg(json_build_object('id', u.id, 'fullName', u.full_name) ORDER BY u.full_name ASC)
                   FROM client_workout_assignments a
                   JOIN users u ON u.id = a.client_id
                   WHERE a.schema_id = ws.id AND a.is_active = TRUE),
                  '[]'::json
                ) AS assigned_client_list
         FROM workout_schemas ws
         WHERE ws.trainer_id = $1
         ORDER BY LOWER(ws.title) ASC, ws.updated_at DESC`,
        [trainerId]
      );
      return res.rows;
    });
    return reply.send({ schemas });
  });

  app.post("/api/trainer/schemas", trainerOnly, async (req, reply) => {
    const parsed = UpsertWorkoutSchemaSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid workout schema", details: parsed.error.flatten() });
    }
    const trainerId = req.authUser!.trainerId!;
    const d = parsed.data;

    // Pre-validate any YouTube URLs & technique video keys before opening transaction
    for (const sec of d.sections) {
      for (const ex of sec.exercises) {
        if (ex.techniqueYoutubeUrl && !parseYouTubeInput(ex.techniqueYoutubeUrl)) {
          return reply.code(400).send({ error: `Invalid YouTube URL: ${ex.techniqueYoutubeUrl}` });
        }
        if (ex.techniqueVideoKey && !isValidTrainerTechniqueVideoKey(trainerId, ex.techniqueVideoKey)) {
          return reply.code(400).send({ error: "Invalid technique video key for this trainer studio" });
        }
      }
    }

    const schemaId = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const sRes = await db.query<{ id: string }>(
        `INSERT INTO workout_schemas (trainer_id, title, hero_image_url, workout_notes, is_template, is_starter)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [trainerId, d.title, d.heroImageUrl ?? null, d.workoutNotes ?? null, d.isTemplate, Boolean(d.isStarter)]
      );
      const id = sRes.rows[0].id;

      for (const [sIdx, sec] of d.sections.entries()) {
        const secRes = await db.query<{ id: string }>(
          `INSERT INTO workout_schema_sections (trainer_id, schema_id, title, section_type, section_notes, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [trainerId, id, sec.title, sec.sectionType, sec.sectionNotes ?? null, sec.sortOrder ?? sIdx]
        );
        const sectionId = secRes.rows[0].id;

        for (const [eIdx, ex] of sec.exercises.entries()) {
          const yt = ex.techniqueYoutubeUrl ? parseYouTubeInput(ex.techniqueYoutubeUrl) : null;
          await db.query(
            `INSERT INTO workout_schema_exercises (
               trainer_id, section_id, exercise_id, sort_order, prescribed_sets,
               rep_range_label, time_target_label, rir_target, target_weight_kg, rest_seconds,
               tracking_columns, coach_cue, technique_yt_id, technique_yt_start, technique_video_key
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
            [
              trainerId,
              sectionId,
              ex.exerciseId,
              ex.sortOrder ?? eIdx,
              ex.prescribedSets,
              ex.repRangeLabel ?? null,
              ex.timeTargetLabel ?? null,
              ex.rirTarget ?? null,
              ex.targetWeightKg ?? null,
              ex.restSeconds ?? 60,
              ex.trackingColumns,
              ex.coachCue ?? null,
              yt?.videoId ?? null,
              yt?.startSec ?? null,
              ex.techniqueVideoKey ?? null,
            ]
          );
        }
      }
      return id;
    });

    return reply.code(201).send({ id: schemaId });
  });

  // Get full detail of a single saved workout plan (for editing in Workout Plan Builder)
  app.get<{ Params: { id: string } }>("/api/trainer/schemas/:id", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const schema = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const sRes = await db.query(
        `SELECT * FROM workout_schemas WHERE id = $1 AND trainer_id = $2`,
        [req.params.id, trainerId]
      );
      if (sRes.rowCount === 0) return null;

      const secRes = await db.query(
        `SELECT * FROM workout_schema_sections WHERE schema_id = $1 ORDER BY sort_order ASC`,
        [req.params.id]
      );
      const exRes = await db.query(
        `SELECT wse.*, e.name AS exercise_name, COALESCE(e.thumbnail_key, e.female_thumbnail_key) AS thumbnail_key
         FROM workout_schema_exercises wse
         JOIN workout_schema_sections wss ON wss.id = wse.section_id
         JOIN exercises e ON e.id = wse.exercise_id
         WHERE wss.schema_id = $1
         ORDER BY wss.sort_order ASC, wse.sort_order ASC`,
        [req.params.id]
      );

      const sections = secRes.rows.map((sec) => ({
        id: sec.id,
        title: sec.title,
        sectionType: sec.section_type,
        sectionNotes: sec.section_notes,
        sortOrder: sec.sort_order,
        exercises: exRes.rows
          .filter((e) => e.section_id === sec.id)
          .map((e) => ({
            id: e.id,
            exerciseId: e.exercise_id,
            name: e.exercise_name,
            prescribedSets: e.prescribed_sets,
            repRangeLabel: e.rep_range_label,
            timeTargetLabel: e.time_target_label,
            rirTarget: e.rir_target,
            targetWeightKg: e.target_weight_kg !== null && e.target_weight_kg !== undefined ? Number(e.target_weight_kg) : null,
            restSeconds: e.rest_seconds,
            trackingColumns: e.tracking_columns,
            coachCue: e.coach_cue,
            techniqueYoutubeUrl: e.technique_yt_id
              ? `https://youtu.be/${e.technique_yt_id}${e.technique_yt_start ? `?t=${e.technique_yt_start}` : ""}`
              : null,
            techniqueVideoKey: e.technique_video_key ?? null,
            techniqueVideoUrl: resolveCdnUrl(e.technique_video_key),
          })),
      }));

      return {
        id: sRes.rows[0].id,
        title: sRes.rows[0].title,
        heroImageUrl: sRes.rows[0].hero_image_url,
        workoutNotes: sRes.rows[0].workout_notes,
        isTemplate: sRes.rows[0].is_template,
        isStarter: Boolean(sRes.rows[0].is_starter),
        sections,
      };
    });

    if (!schema) return reply.code(404).send({ error: "Workout plan not found" });
    return reply.send({ schema });
  });

  // Update an existing saved workout plan in-place (preserves client assignments)
  app.put<{ Params: { id: string } }>("/api/trainer/schemas/:id", trainerOnly, async (req, reply) => {
    const parsed = UpsertWorkoutSchemaSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid workout plan", details: parsed.error.flatten() });
    }
    const trainerId = req.authUser!.trainerId!;
    const d = parsed.data;

    for (const sec of d.sections) {
      for (const ex of sec.exercises) {
        if (ex.techniqueYoutubeUrl && !parseYouTubeInput(ex.techniqueYoutubeUrl)) {
          return reply.code(400).send({ error: `Invalid YouTube URL: ${ex.techniqueYoutubeUrl}` });
        }
        if (ex.techniqueVideoKey && !isValidTrainerTechniqueVideoKey(trainerId, ex.techniqueVideoKey)) {
          return reply.code(400).send({ error: "Invalid technique video key for this trainer studio" });
        }
      }
    }

    const updated = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const sRes = await db.query<{ id: string }>(
        `UPDATE workout_schemas
         SET title = $2,
             hero_image_url = $3,
             workout_notes = $4,
             is_template = $5,
             is_starter = $6,
             updated_at = now()
         WHERE id = $1 AND trainer_id = $7
         RETURNING id`,
        [
          req.params.id,
          d.title,
          d.heroImageUrl ?? null,
          d.workoutNotes ?? null,
          d.isTemplate,
          Boolean(d.isStarter),
          trainerId,
        ]
      );
      if (sRes.rowCount === 0) return null;

      // Snapshot previous target_weight_kg & goal_weight_updated_at per exercise so we only prompt
      // clients when the trainer explicitly chooses to update client weights on changed goal weights.
      const prevExRes = await db.query<{
        exercise_id: string;
        target_weight_kg: string | null;
        goal_weight_updated_at: string | null;
      }>(
        `SELECT wse.exercise_id, wse.target_weight_kg, wse.goal_weight_updated_at
         FROM workout_schema_exercises wse
         JOIN workout_schema_sections wss ON wss.id = wse.section_id
         WHERE wss.schema_id = $1`,
        [req.params.id]
      );
      const prevMetaByExId = new Map<string, { targetWeightKg: number | null; goalWeightUpdatedAt: string | null }>();
      for (const row of prevExRes.rows) {
        if (!prevMetaByExId.has(row.exercise_id)) {
          prevMetaByExId.set(row.exercise_id, {
            targetWeightKg: row.target_weight_kg !== null ? Number(row.target_weight_kg) : null,
            goalWeightUpdatedAt: row.goal_weight_updated_at ?? null,
          });
        }
      }

      await db.query(`DELETE FROM workout_schema_sections WHERE schema_id = $1`, [req.params.id]);

      for (const [sIdx, sec] of d.sections.entries()) {
        const secRes = await db.query<{ id: string }>(
          `INSERT INTO workout_schema_sections (trainer_id, schema_id, title, section_type, section_notes, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [trainerId, req.params.id, sec.title, sec.sectionType, sec.sectionNotes ?? null, sec.sortOrder ?? sIdx]
        );
        const sectionId = secRes.rows[0].id;

        for (const [eIdx, ex] of sec.exercises.entries()) {
          const yt = ex.techniqueYoutubeUrl ? parseYouTubeInput(ex.techniqueYoutubeUrl) : null;
          const prevMeta = prevMetaByExId.get(ex.exerciseId);
          const nextWeight = ex.targetWeightKg ?? null;
          const weightChanged =
            nextWeight !== null && nextWeight > 0 && nextWeight !== (prevMeta?.targetWeightKg ?? null);
          const goalWeightUpdatedAt =
            d.updateClientWeights === true && weightChanged
              ? new Date().toISOString()
              : d.updateClientWeights === false
                ? null
                : (prevMeta?.goalWeightUpdatedAt ?? null);

          await db.query(
            `INSERT INTO workout_schema_exercises (
               trainer_id, section_id, exercise_id, sort_order, prescribed_sets,
               rep_range_label, time_target_label, rir_target, target_weight_kg, goal_weight_updated_at, rest_seconds,
               tracking_columns, coach_cue, technique_yt_id, technique_yt_start, technique_video_key
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
            [
              trainerId,
              sectionId,
              ex.exerciseId,
              ex.sortOrder ?? eIdx,
              ex.prescribedSets,
              ex.repRangeLabel ?? null,
              ex.timeTargetLabel ?? null,
              ex.rirTarget ?? null,
              nextWeight,
              goalWeightUpdatedAt,
              ex.restSeconds ?? 60,
              ex.trackingColumns,
              ex.coachCue ?? null,
              yt?.videoId ?? null,
              yt?.startSec ?? null,
              ex.techniqueVideoKey ?? null,
            ]
          );
        }
      }
      return req.params.id;
    });

    if (!updated) return reply.code(404).send({ error: "Workout plan not found" });
    return reply.send({ id: updated });
  });

  app.delete<{ Params: { id: string } }>("/api/trainer/schemas/:id", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const isDemo = isDemoTrainerEmail(req.authUser!.email);
    const deleted = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      if (isDemo) {
        const chk = await db.query<{ is_starter: boolean }>(
          `SELECT COALESCE(is_starter, FALSE) AS is_starter FROM workout_schemas WHERE id = $1 AND trainer_id = $2`,
          [req.params.id, trainerId]
        );
        if (chk.rows[0]?.is_starter) {
          return -1;
        }
      }
      const res = await db.query(
        `DELETE FROM workout_schemas WHERE id = $1 AND trainer_id = $2 RETURNING id`,
        [req.params.id, trainerId]
      );
      return res.rowCount ?? 0;
    });
    if (deleted === -1) {
      return reply.code(403).send({
        error: "Starter demo workout plans cannot be deleted in Demo Sandbox mode (you can duplicate or create new plans).",
        demoSandboxBlocked: true,
      });
    }
    if (!deleted) return reply.code(404).send({ error: "Workout plan not found" });
    return reply.send({ ok: true });
  });

  // Duplicate an existing saved workout plan (deep copy of all sections & exercises under a new name,
  // with optional immediate assignment to a specific client so trainers can personalize copies per client)
  app.post<{ Params: { id: string } }>("/api/trainer/schemas/:id/duplicate", trainerOnly, async (req, reply) => {
    const parsed = z
      .object({
        title: z.string().trim().min(2).max(140).optional(),
        assignClientId: z.string().uuid().optional(),
        scheduleDays: z.array(z.number().int().min(1).max(7)).optional(),
        scheduleWeeks: z.array(z.number().int().min(1).max(16)).optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid duplicate payload" });
    }
    const trainerId = req.authUser!.trainerId!;

    const duplicated = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const origRes = await db.query(
        `SELECT * FROM workout_schemas WHERE id = $1 AND trainer_id = $2`,
        [req.params.id, trainerId]
      );
      const orig = origRes.rows[0];
      if (!orig) return null;

      let clientName: string | null = null;
      let validClientId: string | null = null;
      if (parsed.data.assignClientId) {
        const cRes = await db.query<{ id: string; full_name: string }>(
          `SELECT id, full_name FROM users WHERE id = $1 AND trainer_id = $2 AND role = 'client' LIMIT 1`,
          [parsed.data.assignClientId, trainerId]
        );
        if (cRes.rows[0]) {
          validClientId = cRes.rows[0].id;
          clientName = cRes.rows[0].full_name;
        }
      }

      const newTitle =
        parsed.data.title || (clientName ? `${orig.title} — ${clientName}` : `${orig.title} (Copy)`);
      const newPlanRes = await db.query<{ id: string }>(
        `INSERT INTO workout_schemas (trainer_id, title, hero_image_url, workout_notes, is_template, is_starter)
         VALUES ($1, $2, $3, $4, $5, FALSE)
         RETURNING id`,
        [trainerId, newTitle, orig.hero_image_url, orig.workout_notes, validClientId ? false : orig.is_template]
      );
      const newPlanId = newPlanRes.rows[0].id;

      const secsRes = await db.query(
        `SELECT * FROM workout_schema_sections WHERE schema_id = $1 ORDER BY sort_order ASC`,
        [orig.id]
      );
      for (const sec of secsRes.rows) {
        const newSecRes = await db.query<{ id: string }>(
          `INSERT INTO workout_schema_sections (trainer_id, schema_id, title, section_type, section_notes, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [trainerId, newPlanId, sec.title, sec.section_type, sec.section_notes, sec.sort_order]
        );
        const newSecId = newSecRes.rows[0].id;

        const exsRes = await db.query(
          `SELECT * FROM workout_schema_exercises WHERE section_id = $1 ORDER BY sort_order ASC`,
          [sec.id]
        );
        for (const ex of exsRes.rows) {
          await db.query(
            `INSERT INTO workout_schema_exercises (
               trainer_id, section_id, exercise_id, sort_order, prescribed_sets,
               rep_range_label, time_target_label, rir_target, target_weight_kg, rest_seconds,
               tracking_columns, coach_cue, technique_yt_id, technique_yt_start, technique_video_key
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
            [
              trainerId,
              newSecId,
              ex.exercise_id,
              ex.sort_order,
              ex.prescribed_sets,
              ex.rep_range_label,
              ex.time_target_label,
              ex.rir_target,
              ex.target_weight_kg,
              ex.rest_seconds,
              ex.tracking_columns,
              ex.coach_cue,
              ex.technique_yt_id,
              ex.technique_yt_start,
              ex.technique_video_key ?? null,
            ]
          );
        }
      }

      if (validClientId) {
        const orderRes = await db.query<{ next_order: number }>(
          `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order
           FROM client_workout_assignments
           WHERE trainer_id = $1 AND client_id = $2 AND is_active = TRUE`,
          [trainerId, validClientId]
        );
        const cleanDays =
          parsed.data.scheduleDays && parsed.data.scheduleDays.length > 0
            ? Array.from(new Set(parsed.data.scheduleDays)).sort((a, b) => a - b)
            : null;
        const cleanWeeks =
          parsed.data.scheduleWeeks && parsed.data.scheduleWeeks.length > 0
            ? Array.from(new Set(parsed.data.scheduleWeeks)).sort((a, b) => a - b)
            : null;
        await db.query(
          `INSERT INTO client_workout_assignments (
             trainer_id, client_id, schema_id, schedule_days, schedule_weeks, sort_order, is_active
           ) VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
          [trainerId, validClientId, newPlanId, cleanDays, cleanWeeks, orderRes.rows[0]?.next_order ?? 0]
        );
      }

      return { id: newPlanId, title: newTitle, assignedClientId: validClientId };
    });

    if (!duplicated) return reply.code(404).send({ error: "Workout plan not found" });
    return reply.code(201).send(duplicated);
  });

  // Get all studio clients + their active assignment & schedule days for a specific Workout Plan
  app.get<{ Params: { id: string } }>("/api/trainer/schemas/:id/assignments", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const result = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const schemaRes = await db.query<{ id: string; title: string }>(
        `SELECT id, title FROM workout_schemas WHERE id = $1 AND trainer_id = $2`,
        [req.params.id, trainerId]
      );
      if (schemaRes.rowCount === 0) return null;

      const clientsRes = await db.query<{
        id: string;
        full_name: string;
        email: string;
        avatar_url: string | null;
        assignment_id: string | null;
        schedule_days: number[] | null;
        schedule_weeks: number[] | null;
        program_total_weeks: number;
      }>(
        `SELECT u.id, u.full_name, u.email, u.avatar_url,
                a.id AS assignment_id,
                a.schedule_days,
                a.schedule_weeks,
                COALESCE(p.program_total_weeks, 4)::int AS program_total_weeks
         FROM users u
         LEFT JOIN client_profiles p ON p.user_id = u.id
         LEFT JOIN client_workout_assignments a
           ON a.client_id = u.id AND a.schema_id = $2 AND a.is_active = TRUE
         WHERE u.trainer_id = $1 AND u.role = 'client' AND u.is_active = TRUE
         ORDER BY LOWER(u.full_name) ASC`,
        [trainerId, req.params.id]
      );

      return {
        schema: schemaRes.rows[0],
        clients: clientsRes.rows.map((r) => ({
          id: r.id,
          fullName: r.full_name,
          email: r.email,
          avatarUrl: r.avatar_url,
          assigned: Boolean(r.assignment_id),
          scheduleDays: Array.isArray(r.schedule_days) ? r.schedule_days.map(Number) : [],
          scheduleWeeks: Array.isArray(r.schedule_weeks) ? r.schedule_weeks.map(Number) : [],
          programTotalWeeks: Number(r.program_total_weeks || 4),
        })),
      };
    });

    if (!result) return reply.code(404).send({ error: "Workout plan not found" });
    return reply.send(result);
  });

  // Update which clients are assigned a specific Workout Plan (+ Mon-Sun scheduleDays + Week 1..16 scheduleWeeks) without affecting other plans
  app.put<{ Params: { id: string } }>("/api/trainer/schemas/:id/assignments", trainerOnly, async (req, reply) => {
    const parsed = z
      .object({
        assignments: z.array(
          z.object({
            clientId: z.string().uuid(),
            scheduleDays: z.array(z.number().int().min(1).max(7)).optional(),
            scheduleWeeks: z.array(z.number().int().min(1).max(16)).optional(),
          })
        ),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid assignments payload", details: parsed.error.flatten() });
    }
    const trainerId = req.authUser!.trainerId!;

    const ok = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const schemaRes = await db.query<{ id: string }>(
        `SELECT id FROM workout_schemas WHERE id = $1 AND trainer_id = $2`,
        [req.params.id, trainerId]
      );
      if (schemaRes.rowCount === 0) return false;

      // Deactivate current active assignments for this specific plan
      await db.query(
        `UPDATE client_workout_assignments
         SET is_active = FALSE
         WHERE schema_id = $1 AND trainer_id = $2 AND is_active = TRUE`,
        [req.params.id, trainerId]
      );

      // Verify target client IDs belong to this trainer and re-insert active assignments
      for (const a of parsed.data.assignments) {
        const clientCheck = await db.query<{ id: string }>(
          `SELECT id FROM users WHERE id = $1 AND trainer_id = $2 AND role = 'client'`,
          [a.clientId, trainerId]
        );
        if (clientCheck.rowCount === 0) continue;

        const cleanDays =
          a.scheduleDays && a.scheduleDays.length > 0
            ? Array.from(new Set(a.scheduleDays)).sort((x, y) => x - y)
            : null;
        const cleanWeeks =
          a.scheduleWeeks && a.scheduleWeeks.length > 0
            ? Array.from(new Set(a.scheduleWeeks)).sort((x, y) => x - y)
            : null;
        const maxOrderRes = await db.query<{ next_order: number }>(
          `SELECT COALESCE(MAX(sort_order) + 1, 0)::int AS next_order
           FROM client_workout_assignments
           WHERE client_id = $1 AND is_active = TRUE`,
          [a.clientId]
        );
        await db.query(
          `INSERT INTO client_workout_assignments (
             trainer_id, client_id, schema_id, schedule_days, schedule_weeks, sort_order, is_active
           )
           VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
          [trainerId, a.clientId, req.params.id, cleanDays, cleanWeeks, maxOrderRes.rows[0]?.next_order ?? 0]
        );
      }
      return true;
    });

    if (!ok) return reply.code(404).send({ error: "Workout plan not found" });
    return reply.send({ ok: true, assignedCount: parsed.data.assignments.length });
  });

  // ============================================================
  // 4b. REUSABLE WORKOUT SECTION BLOCKS (WARMUP / COOLDOWN / MOBILITY)
  // ============================================================
  app.get("/api/trainer/section-blocks", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const blocks = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `SELECT * FROM workout_section_blocks
         WHERE trainer_id = $1
         ORDER BY LOWER(title) ASC, updated_at DESC`,
        [trainerId]
      );
      return res.rows.map((r) => {
        const rawExercises = Array.isArray(r.exercises) ? r.exercises : [];
        return {
          id: r.id,
          title: r.title,
          blockKind: r.block_kind,
          sectionType: r.section_type,
          sectionNotes: r.section_notes,
          exercises: rawExercises.map((e: Record<string, unknown>) => ({
            ...e,
            techniqueVideoUrl:
              typeof e.techniqueVideoKey === "string" && e.techniqueVideoKey
                ? resolveCdnUrl(e.techniqueVideoKey)
                : null,
          })),
          createdAt: r.created_at,
        };
      });
    });
    return reply.send({ blocks });
  });

  app.post("/api/trainer/section-blocks", trainerOnly, async (req, reply) => {
    const parsed = CreateWorkoutSectionBlockSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid section block payload", details: parsed.error.flatten() });
    }
    const trainerId = req.authUser!.trainerId!;
    const d = parsed.data;

    for (const ex of d.exercises) {
      if (ex.techniqueYoutubeUrl && !parseYouTubeInput(ex.techniqueYoutubeUrl)) {
        return reply.code(400).send({ error: `Invalid YouTube URL: ${ex.techniqueYoutubeUrl}` });
      }
      if (ex.techniqueVideoKey && !isValidTrainerTechniqueVideoKey(trainerId, ex.techniqueVideoKey)) {
        return reply.code(400).send({ error: "Invalid technique video key for this trainer studio" });
      }
    }

    const block = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `INSERT INTO workout_section_blocks (trainer_id, title, block_kind, section_type, section_notes, exercises)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         RETURNING *`,
        [
          trainerId,
          d.title,
          d.blockKind,
          d.sectionType,
          d.sectionNotes ?? null,
          JSON.stringify(d.exercises),
        ]
      );
      const r = res.rows[0];
      return {
        id: r.id,
        title: r.title,
        blockKind: r.block_kind,
        sectionType: r.section_type,
        sectionNotes: r.section_notes,
        exercises: d.exercises.map((e) => ({
          ...e,
          techniqueVideoUrl: e.techniqueVideoKey ? resolveCdnUrl(e.techniqueVideoKey) : null,
        })),
        createdAt: r.created_at,
      };
    });

    return reply.code(201).send({ block });
  });

  app.delete<{ Params: { id: string } }>("/api/trainer/section-blocks/:id", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const deleted = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `DELETE FROM workout_section_blocks WHERE id = $1 AND trainer_id = $2 RETURNING id`,
        [req.params.id, trainerId]
      );
      return res.rowCount ?? 0;
    });
    if (!deleted) return reply.code(404).send({ error: "Section block not found" });
    return reply.send({ ok: true });
  });

  // ============================================================
  // 5. CHECK-IN TEMPLATES, ASSIGNMENTS & REVIEW QUEUE
  // ============================================================
  app.get("/api/trainer/checkin-templates", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const templates = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      await ensureDefaultCheckinTemplate(db, trainerId);
      const res = await db.query(
        `SELECT ct.*,
                (SELECT COUNT(*)::int FROM client_checkin_assignments a WHERE a.template_id = ct.id AND a.is_active = TRUE) AS assigned_clients,
                (SELECT COUNT(*)::int FROM checkin_submissions cs WHERE cs.template_id = ct.id) AS submission_count
         FROM checkin_templates ct
         WHERE ct.trainer_id = $1
         ORDER BY ct.created_at ASC`,
        [trainerId]
      );
      return res.rows;
    });
    return reply.send({ templates });
  });

  app.post("/api/trainer/checkin-templates", trainerOnly, async (req, reply) => {
    const parsed = CreateCheckInTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid check-in template", details: parsed.error.flatten() });
    }
    const trainerId = req.authUser!.trainerId!;
    const template = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `INSERT INTO checkin_templates (trainer_id, title, banner_image_url, trigger_mode, reminder_enabled, reminder_time, questions)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
         RETURNING *`,
        [
          trainerId,
          parsed.data.title,
          parsed.data.bannerImageUrl ?? null,
          parsed.data.triggerMode,
          parsed.data.reminderEnabled,
          parsed.data.reminderTime ?? null,
          JSON.stringify(parsed.data.questions),
        ]
      );
      return res.rows[0];
    });
    return reply.code(201).send({ template });
  });

  app.put<{ Params: { id: string } }>("/api/trainer/checkin-templates/:id", trainerOnly, async (req, reply) => {
    const parsed = CreateCheckInTemplateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid check-in template", details: parsed.error.flatten() });
    }
    const trainerId = req.authUser!.trainerId!;
    const template = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `UPDATE checkin_templates
         SET title = $2,
             banner_image_url = $3,
             trigger_mode = $4,
             reminder_enabled = $5,
             reminder_time = $6,
             questions = $7::jsonb
         WHERE id = $1 AND trainer_id = $8
         RETURNING *`,
        [
          req.params.id,
          parsed.data.title,
          parsed.data.bannerImageUrl ?? null,
          parsed.data.triggerMode,
          parsed.data.reminderEnabled,
          parsed.data.reminderTime ?? null,
          JSON.stringify(parsed.data.questions),
          trainerId,
        ]
      );
      return res.rows[0] ?? null;
    });
    if (!template) return reply.code(404).send({ error: "Check-in template not found" });
    return reply.send({ template });
  });

  app.delete<{ Params: { id: string } }>("/api/trainer/checkin-templates/:id", trainerNonDemo("Deleting check-in templates"), async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    try {
      const deleted = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const res = await db.query(
          `DELETE FROM checkin_templates WHERE id = $1 AND trainer_id = $2 RETURNING id`,
          [req.params.id, trainerId]
        );
        return res.rowCount ?? 0;
      });
      if (!deleted) return reply.code(404).send({ error: "Check-in template not found" });
      return reply.send({ ok: true });
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "23503") {
        return reply.code(409).send({
          error: "This check-in template has client submissions and cannot be deleted.",
        });
      }
      throw err;
    }
  });

  app.post<{ Params: { clientId: string } }>(
    "/api/trainer/clients/:clientId/checkins",
    trainerOnly,
    async (req, reply) => {
      const parsed = z
        .object({
          templateId: z.string().uuid(),
          cadence: z.enum(["post_workout", "weekly", "daily"]).default("post_workout"),
        })
        .safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({ error: "Invalid assignment payload" });
      const trainerId = req.authUser!.trainerId!;
      const assignment = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const existing = await db.query(
          `SELECT id FROM client_checkin_assignments
           WHERE trainer_id = $1 AND client_id = $2 AND template_id = $3 AND is_active = TRUE
           LIMIT 1`,
          [trainerId, req.params.clientId, parsed.data.templateId]
        );
        if (existing.rowCount && existing.rows[0]) {
          const upd = await db.query(
            `UPDATE client_checkin_assignments SET cadence = $2 WHERE id = $1 RETURNING *`,
            [existing.rows[0].id, parsed.data.cadence]
          );
          return upd.rows[0];
        }
        const res = await db.query(
          `INSERT INTO client_checkin_assignments (trainer_id, client_id, template_id, cadence, is_active)
           VALUES ($1, $2, $3, $4, TRUE)
           RETURNING *`,
          [trainerId, req.params.clientId, parsed.data.templateId, parsed.data.cadence]
        );
        return res.rows[0];
      });
      return reply.code(201).send({ assignment });
    }
  );

  app.delete<{ Params: { clientId: string; assignmentId: string } }>(
    "/api/trainer/clients/:clientId/checkins/:assignmentId",
    trainerOnly,
    async (req, reply) => {
      const trainerId = req.authUser!.trainerId!;
      await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        await db.query(
          `UPDATE client_checkin_assignments SET is_active = FALSE
           WHERE id = $1 AND client_id = $2 AND trainer_id = $3`,
          [req.params.assignmentId, req.params.clientId, trainerId]
        );
      });
      return reply.send({ ok: true });
    }
  );

  // Send a branded reminder email to the client for an assigned Daily/Weekly/Post-Workout check-in
  app.post<{ Params: { clientId: string; assignmentId: string } }>(
    "/api/trainer/clients/:clientId/checkins/:assignmentId/remind",
    trainerNonDemo("Sending check-in reminder emails"),
    async (req, reply) => {
      const trainerId = req.authUser!.trainerId!;
      const info = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const res = await db.query<{
          assignment_id: string;
          template_id: string;
          title: string;
          client_email: string;
          client_name: string;
        }>(
          `SELECT a.id AS assignment_id, ct.id AS template_id, ct.title,
                  u.email AS client_email, u.full_name AS client_name
           FROM client_checkin_assignments a
           JOIN checkin_templates ct ON ct.id = a.template_id
           JOIN users u ON u.id = a.client_id
           WHERE a.id = $1 AND a.client_id = $2 AND a.trainer_id = $3 AND a.is_active = TRUE
           LIMIT 1`,
          [req.params.assignmentId, req.params.clientId, trainerId]
        );
        return res.rows[0] ?? null;
      });
      if (!info) return reply.code(404).send({ error: "Check-in assignment not found" });

      const host = req.tenant?.hostname || config.PLATFORM_DOMAIN;
      const proto = config.NODE_ENV === "production" ? "https" : "http";
      const checkInUrl = `${proto}://${host}/app/check-in?templateId=${encodeURIComponent(info.template_id)}`;
      const emailRes = await sendCheckInReminderEmail({
        to: info.client_email,
        recipientName: info.client_name,
        brandName: req.tenant?.brandName ?? "TrainEngine",
        primaryColorHex: req.tenant?.tokens.primary ?? "#34D399",
        checkInTitle: info.title,
        checkInUrl,
      });

      await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        await db.query(
          `UPDATE client_checkin_assignments SET last_reminded_date = CURRENT_DATE WHERE id = $1`,
          [info.assignment_id]
        );
      });

      return reply.send({ ok: true, emailed: emailRes.sent, error: emailRes.error ?? null });
    }
  );

  app.post<{ Params: { submissionId: string } }>(
    "/api/trainer/checkins/:submissionId/review",
    trainerOnly,
    async (req, reply) => {
      const schema = z.object({
        trainerFeedback: z.string().trim().max(4000).optional(),
        alsoPostAsCoachNote: z.boolean().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid review payload" });
      }
      const trainerId = req.authUser!.trainerId!;

      const reviewed = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const res = await db.query<{ id: string; client_id: string }>(
          `UPDATE checkin_submissions
           SET reviewed_at = now(),
               trainer_feedback = COALESCE($2, trainer_feedback)
           WHERE id = $1 AND trainer_id = $3
           RETURNING id, client_id`,
          [req.params.submissionId, parsed.data.trainerFeedback ?? null, trainerId]
        );
        const row = res.rows[0];
        if (!row) return null;

        if (parsed.data.alsoPostAsCoachNote && parsed.data.trainerFeedback) {
          await db.query(
            `INSERT INTO coach_notes (trainer_id, client_id, author_id, title, body)
             VALUES ($1, $2, $3, 'Check-In Feedback', $4)`,
            [trainerId, row.client_id, req.authUser!.id, parsed.data.trainerFeedback]
          );
        }
        return row;
      });
      if (!reviewed) return reply.code(404).send({ error: "Submission not found" });
      return reply.send({ reviewed });
    }
  );

  // ============================================================
  // 6. WHITE-LABEL BRANDING & CUSTOM DOMAIN MANAGEMENT
  // ============================================================
  app.get("/api/trainer/branding", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const result = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const [bRes, dRes, tRes] = await Promise.all([
        db.query(`SELECT * FROM trainer_branding WHERE trainer_id = $1`, [trainerId]),
        db.query(`SELECT * FROM trainer_domains WHERE trainer_id = $1 ORDER BY is_primary DESC, created_at ASC`, [trainerId]),
        db.query(`SELECT slug, allow_self_signup, status FROM trainers WHERE id = $1`, [trainerId]),
      ]);
      const branding = bRes.rows[0];
      return {
        trainer: tRes.rows[0],
        branding,
        derivedTokens: branding
          ? deriveBrandTokens(branding.primary_color_hex, branding.header_gradient_end_hex)
          : null,
        domains: dRes.rows,
        cnameTarget: `proxy.${config.PLATFORM_DOMAIN}`,
      };
    });
    return reply.send(result);
  });

  app.put("/api/trainer/branding", trainerNonDemo("Editing studio branding & landing page settings"), async (req, reply) => {
    const parsed = UpdateBrandingSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid branding payload", details: parsed.error.flatten() });
    }
    const trainerId = req.authUser!.trainerId!;
    const d = parsed.data;
    const tokens = d.primaryColorHex
      ? deriveBrandTokens(d.primaryColorHex, d.headerGradientEndHex)
      : null;

    const updated = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `UPDATE trainer_branding
         SET brand_name = COALESCE($2, brand_name),
             logo_url = CASE WHEN $3::boolean THEN $4 ELSE logo_url END,
             logo_light_url = CASE WHEN $19::boolean THEN $20 ELSE logo_light_url END,
             icon_url = CASE WHEN $5::boolean THEN $6 ELSE icon_url END,
             icon_light_url = CASE WHEN $21::boolean THEN $22 ELSE icon_light_url END,
             favicon_url = CASE WHEN $7::boolean THEN $8 ELSE favicon_url END,
             hero_banner_url = CASE WHEN $9::boolean THEN $10 ELSE hero_banner_url END,
             website_theme = COALESCE($23, website_theme),
             allow_theme_toggle = COALESCE($24, allow_theme_toggle),
             primary_color_hex = COALESCE($11, primary_color_hex),
             on_primary_hex = COALESCE($12, on_primary_hex),
             header_gradient_end_hex = COALESCE($13, header_gradient_end_hex),
             show_powered_by = COALESCE($14, show_powered_by),
             support_email = CASE WHEN $15::boolean THEN $16 ELSE support_email END,
             landing_enabled = COALESCE($17, landing_enabled),
             landing_config = COALESCE($18::jsonb, landing_config),
             updated_at = now()
         WHERE trainer_id = $1
         RETURNING *`,
        [
          trainerId,
          d.brandName ?? null,
          d.logoUrl !== undefined,
          d.logoUrl ?? null,
          d.iconUrl !== undefined,
          d.iconUrl ?? null,
          d.faviconUrl !== undefined,
          d.faviconUrl ?? null,
          d.heroBannerUrl !== undefined,
          d.heroBannerUrl ?? null,
          tokens?.primary ?? null,
          tokens?.onPrimary ?? null,
          tokens?.headerGradientEnd ?? null,
          d.showPoweredBy ?? null,
          d.supportEmail !== undefined,
          d.supportEmail ?? null,
          d.landingEnabled ?? null,
          d.landingConfig !== undefined ? JSON.stringify(d.landingConfig) : null,
          d.logoLightUrl !== undefined,
          d.logoLightUrl ?? null,
          d.iconLightUrl !== undefined,
          d.iconLightUrl ?? null,
          d.websiteTheme ?? null,
          d.allowThemeToggle ?? null,
        ]
      );
      if (d.allowSelfSignup !== undefined) {
        await db.query(`UPDATE trainers SET allow_self_signup = $2, updated_at = now() WHERE id = $1`, [
          trainerId,
          d.allowSelfSignup,
        ]);
      }
      return res.rows[0];
    });

    invalidateTenantCache(trainerId);
    return reply.send({
      branding: updated,
      derivedTokens: deriveBrandTokens(updated.primary_color_hex, updated.header_gradient_end_hex),
    });
  });

  // Upload custom studio artwork: slot = 'logo', 'logo-light', 'icon', 'icon-light', 'hero', 'about-photo', 'about-signature', or 'about-signature-light'
  app.post<{ Querystring: { slot?: string } }>("/api/trainer/branding/logo", trainerNonDemo("Uploading studio artwork"), async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const rawSlot = (req.query.slot || "logo").toLowerCase();
    const slot =
      rawSlot === "icon"
        ? "icon"
        : rawSlot === "icon-light"
          ? "icon-light"
          : rawSlot === "logo-light"
            ? "logo-light"
            : rawSlot === "hero"
              ? "hero"
              : rawSlot === "about-photo"
                ? "about-photo"
                : rawSlot === "about-signature"
                  ? "about-signature"
                  : rawSlot === "about-signature-light"
                    ? "about-signature-light"
                    : "logo";

    const file = await req.file();
    if (!file) {
      return reply.code(400).send({ error: "No image file uploaded" });
    }
    const MIME_EXT: Record<string, string> = {
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/jpg": "jpg",
      "image/webp": "webp",
      "image/svg+xml": "svg",
    };
    const ext = MIME_EXT[file.mimetype.toLowerCase()];
    if (!ext) {
      return reply.code(400).send({ error: "Unsupported format. Upload PNG, JPG, WebP, or SVG." });
    }

    const buf = await file.toBuffer();
    if (buf.length > 5 * 1024 * 1024) {
      return reply.code(413).send({ error: "Image must be smaller than 5 MB" });
    }

    const dir = path.join(config.UPLOAD_ROOT_DIR, "public", trainerId);
    await fs.mkdir(dir, { recursive: true });
    const filename = `${slot}-${Date.now()}.${ext}`;
    await fs.writeFile(path.join(dir, filename), buf);

    const mediaUrl = `/media/public/${trainerId}/${filename}`;
    const updated = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const sql =
        slot === "icon"
          ? `UPDATE trainer_branding SET icon_url = $2, favicon_url = $2, updated_at = now() WHERE trainer_id = $1 RETURNING *`
          : slot === "icon-light"
            ? `UPDATE trainer_branding SET icon_light_url = $2, updated_at = now() WHERE trainer_id = $1 RETURNING *`
            : slot === "logo-light"
              ? `UPDATE trainer_branding SET logo_light_url = $2, updated_at = now() WHERE trainer_id = $1 RETURNING *`
              : slot === "hero"
                ? `UPDATE trainer_branding SET hero_banner_url = $2, updated_at = now() WHERE trainer_id = $1 RETURNING *`
                : slot === "about-photo"
                  ? `UPDATE trainer_branding SET landing_config = jsonb_set(COALESCE(landing_config, '{}'::jsonb), '{aboutPhotoUrl}', to_jsonb($2::text), true), updated_at = now() WHERE trainer_id = $1 RETURNING *`
                  : slot === "about-signature"
                    ? `UPDATE trainer_branding SET landing_config = jsonb_set(COALESCE(landing_config, '{}'::jsonb), '{aboutSignatureUrl}', to_jsonb($2::text), true), updated_at = now() WHERE trainer_id = $1 RETURNING *`
                    : slot === "about-signature-light"
                      ? `UPDATE trainer_branding SET landing_config = jsonb_set(COALESCE(landing_config, '{}'::jsonb), '{aboutSignatureLightUrl}', to_jsonb($2::text), true), updated_at = now() WHERE trainer_id = $1 RETURNING *`
                      : `UPDATE trainer_branding SET logo_url = $2, favicon_url = COALESCE(favicon_url, $2), updated_at = now() WHERE trainer_id = $1 RETURNING *`;
      const res = await db.query(sql, [trainerId, mediaUrl]);
      return res.rows[0];
    });

    invalidateTenantCache(trainerId);
    const lc = (updated.landing_config ?? {}) as Record<string, unknown>;
    return reply.code(201).send({
      slot,
      url: mediaUrl,
      logoUrl: updated.logo_url,
      logoLightUrl: updated.logo_light_url,
      iconUrl: updated.icon_url,
      iconLightUrl: updated.icon_light_url,
      heroBannerUrl: updated.hero_banner_url,
      aboutPhotoUrl: typeof lc.aboutPhotoUrl === "string" ? lc.aboutPhotoUrl : null,
      aboutSignatureUrl: typeof lc.aboutSignatureUrl === "string" ? lc.aboutSignatureUrl : null,
      aboutSignatureLightUrl: typeof lc.aboutSignatureLightUrl === "string" ? lc.aboutSignatureLightUrl : null,
      branding: updated,
      derivedTokens: deriveBrandTokens(updated.primary_color_hex, updated.header_gradient_end_hex),
    });
  });

  app.delete<{ Querystring: { slot?: string } }>("/api/trainer/branding/logo", trainerNonDemo("Removing studio artwork"), async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const rawSlot = (req.query.slot || "logo").toLowerCase();
    const slot =
      rawSlot === "icon"
        ? "icon"
        : rawSlot === "icon-light"
          ? "icon-light"
          : rawSlot === "logo-light"
            ? "logo-light"
            : rawSlot === "hero"
              ? "hero"
              : rawSlot === "about-photo"
                ? "about-photo"
                : rawSlot === "about-signature"
                  ? "about-signature"
                  : rawSlot === "about-signature-light"
                    ? "about-signature-light"
                    : "logo";
    const updated = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const sql =
        slot === "icon"
          ? `UPDATE trainer_branding SET icon_url = NULL, updated_at = now() WHERE trainer_id = $1 RETURNING *`
          : slot === "icon-light"
            ? `UPDATE trainer_branding SET icon_light_url = NULL, updated_at = now() WHERE trainer_id = $1 RETURNING *`
            : slot === "logo-light"
              ? `UPDATE trainer_branding SET logo_light_url = NULL, updated_at = now() WHERE trainer_id = $1 RETURNING *`
              : slot === "hero"
                ? `UPDATE trainer_branding SET hero_banner_url = NULL, updated_at = now() WHERE trainer_id = $1 RETURNING *`
                : slot === "about-photo"
                  ? `UPDATE trainer_branding SET landing_config = COALESCE(landing_config, '{}'::jsonb) - 'aboutPhotoUrl', updated_at = now() WHERE trainer_id = $1 RETURNING *`
                  : slot === "about-signature"
                    ? `UPDATE trainer_branding SET landing_config = COALESCE(landing_config, '{}'::jsonb) - 'aboutSignatureUrl', updated_at = now() WHERE trainer_id = $1 RETURNING *`
                    : slot === "about-signature-light"
                      ? `UPDATE trainer_branding SET landing_config = COALESCE(landing_config, '{}'::jsonb) - 'aboutSignatureLightUrl', updated_at = now() WHERE trainer_id = $1 RETURNING *`
                      : `UPDATE trainer_branding SET logo_url = NULL, updated_at = now() WHERE trainer_id = $1 RETURNING *`;
      const res = await db.query(sql, [trainerId]);
      return res.rows[0];
    });
    invalidateTenantCache(trainerId);
    return reply.send({
      branding: updated,
      derivedTokens: deriveBrandTokens(updated.primary_color_hex, updated.header_gradient_end_hex),
    });
  });

  app.post("/api/trainer/domains", trainerNonDemo("Adding custom domains"), async (req, reply) => {
    const parsed = z.object({ hostname: HostnameSchema }).safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid domain name", details: parsed.error.flatten() });
    }
    const hostname = parsed.data.hostname;
    if (hostname.endsWith(`.${config.PLATFORM_DOMAIN}`) || hostname === config.PLATFORM_DOMAIN) {
      return reply.code(400).send({ error: "Custom domains cannot use the platform domain" });
    }
    const trainerId = req.authUser!.trainerId!;
    try {
      const domain = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const res = await db.query(
          `INSERT INTO trainer_domains (trainer_id, hostname, is_primary, domain_type, verification_status)
           VALUES ($1, $2, FALSE, 'custom', 'pending')
           RETURNING *`,
          [trainerId, hostname]
        );
        return res.rows[0];
      });
      return reply.code(201).send({
        domain,
        dnsInstructions: {
          type: "CNAME",
          host: hostname,
          target: `proxy.${config.PLATFORM_DOMAIN}`,
        },
      });
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "23505") {
        return reply.code(409).send({ error: "This domain is already connected to an account" });
      }
      throw err;
    }
  });

  // Live DNS CNAME check for a trainer's custom domain
  app.post<{ Params: { id: string } }>("/api/trainer/domains/:id/verify", trainerNonDemo("Verifying custom domains"), async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const expectedTarget = `proxy.${config.PLATFORM_DOMAIN}`;

    const domainRow = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query<{ id: string; hostname: string }>(
        `SELECT id, hostname FROM trainer_domains WHERE id = $1 AND trainer_id = $2`,
        [req.params.id, trainerId]
      );
      return res.rows[0] ?? null;
    });
    if (!domainRow) return reply.code(404).send({ error: "Domain not found" });

    const result = await verifyCustomDomain(domainRow.hostname, expectedTarget, trainerId);
    const { verified, sslActive, foundRecords, method } = result;
    const nextStatus = sslActive ? "ssl_active" : verified ? "verified" : "pending";

    const updated = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `UPDATE trainer_domains
         SET verification_status = CASE
               WHEN $2 = 'ssl_active' THEN 'ssl_active'
               WHEN $2 = 'verified' AND verification_status <> 'ssl_active' THEN 'verified'
               WHEN $2 = 'pending' THEN 'pending'
               ELSE verification_status
             END,
             verified_at = CASE WHEN $4 THEN now() ELSE verified_at END
         WHERE id = $1 AND trainer_id = $3
         RETURNING *`,
        [domainRow.id, nextStatus, trainerId, verified]
      );
      return res.rows[0];
    });

    if (verified) invalidateTenantCache(domainRow.hostname);
    return reply.send({ domain: updated, verified, sslActive, method, expectedTarget, foundRecords });
  });

  // ============================================================
  // 7. GOAL CATEGORIES & STARTER HABIT TEMPLATES (GLOBAL + CUSTOM)
  // ============================================================
  app.get("/api/trainer/goal-categories", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const data = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const [cats, templates] = await Promise.all([
        db.query(
          `SELECT * FROM goal_categories
           WHERE (trainer_id IS NULL AND is_active = TRUE) OR trainer_id = $1
           ORDER BY sort_order ASC, name ASC`,
          [trainerId]
        ),
        db.query(
          `SELECT ht.*, gc.name AS category_name
           FROM habit_templates ht
           LEFT JOIN goal_categories gc ON gc.id = ht.category_id
           WHERE (ht.trainer_id IS NULL AND ht.is_active = TRUE) OR ht.trainer_id = $1
           ORDER BY gc.sort_order ASC NULLS LAST, ht.title ASC`,
          [trainerId]
        ),
      ]);
      return { categories: cats.rows, habitTemplates: templates.rows };
    });
    return reply.send(data);
  });

  // ============================================================
  // 8. CLIENT ONBOARDING QUESTIONNAIRE, WAIVER & AI PLAN
  // ============================================================
  app.get<{ Querystring: { clientId?: string } }>("/api/trainer/onboarding", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const clientId = req.query.clientId?.trim() || null;

    const requests = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `SELECT r.id, r.client_id, r.email, r.full_name, r.status, r.responses,
                r.waiver_accepted, r.signed_name,
                to_char(r.signed_date, 'YYYY-MM-DD') AS signed_date,
                (r.ai_plan IS NOT NULL) AS has_ai_plan,
                r.ai_generated_at, r.expires_at, r.completed_at, r.created_at,
                u.full_name AS linked_client_name
         FROM client_onboarding_requests r
         LEFT JOIN users u ON u.id = r.client_id
         WHERE r.trainer_id = $1
           AND ($2::uuid IS NULL OR r.client_id = $2::uuid)
         ORDER BY r.created_at DESC
         LIMIT 100`,
        [trainerId, clientId]
      );
      return res.rows;
    });
    return reply.send({ requests, aiConfigured: isGeminiConfigured() });
  });

  app.get<{ Params: { id: string } }>("/api/trainer/onboarding/:id", trainerOnly, async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const row = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `SELECT r.id, r.client_id, r.email, r.full_name, r.status, r.responses,
                r.waiver_accepted, r.signed_name,
                to_char(r.signed_date, 'YYYY-MM-DD') AS signed_date,
                r.signature_data, r.ai_plan, r.ai_generated_at,
                r.expires_at, r.completed_at, r.created_at,
                u.full_name AS linked_client_name
         FROM client_onboarding_requests r
         LEFT JOIN users u ON u.id = r.client_id
         WHERE r.id = $1 AND r.trainer_id = $2`,
        [req.params.id, trainerId]
      );
      return res.rows[0] ?? null;
    });
    if (!row) return reply.code(404).send({ error: "Onboarding form not found" });
    return reply.send({ request: row, aiConfigured: isGeminiConfigured() });
  });

  app.post("/api/trainer/onboarding", trainerNonDemo("Sending onboarding forms by email"), async (req, reply) => {
    const parsed = z
      .object({
        email: z.string().trim().email("Please enter a valid email address"),
        fullName: z.string().trim().max(120).optional(),
        clientId: z.string().uuid().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid onboarding request payload", details: parsed.error.flatten() });
    }

    const trainerId = req.authUser!.trainerId!;
    const cleanEmail = parsed.data.email.toLowerCase();
    const rawToken = generateOpaqueToken(24);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 14 * 86_400_000);

    const created = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      let resolvedClientId = parsed.data.clientId ?? null;
      let resolvedName = parsed.data.fullName?.trim() || null;

      if (resolvedClientId) {
        const cRes = await db.query<{ id: string; full_name: string }>(
          `SELECT id, full_name FROM users WHERE id = $1 AND trainer_id = $2 AND role = 'client' LIMIT 1`,
          [resolvedClientId, trainerId]
        );
        if (cRes.rowCount === 0) {
          resolvedClientId = null;
        } else if (!resolvedName) {
          resolvedName = cRes.rows[0].full_name;
        }
      } else {
        const cRes = await db.query<{ id: string; full_name: string }>(
          `SELECT id, full_name FROM users WHERE trainer_id = $1 AND role = 'client' AND LOWER(email) = $2 LIMIT 1`,
          [trainerId, cleanEmail]
        );
        if (cRes.rows[0]) {
          resolvedClientId = cRes.rows[0].id;
          if (!resolvedName) resolvedName = cRes.rows[0].full_name;
        }
      }

      const res = await db.query(
        `INSERT INTO client_onboarding_requests (trainer_id, client_id, email, full_name, token_hash, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, client_id, email, full_name, status, expires_at, created_at`,
        [trainerId, resolvedClientId, cleanEmail, resolvedName, tokenHash, expiresAt]
      );
      return res.rows[0];
    });

    const fwdProto = req.headers["x-forwarded-proto"];
    const isHttps =
      config.NODE_ENV === "production" ||
      (typeof fwdProto === "string" && fwdProto.split(",")[0].trim().toLowerCase() === "https");
    const proto = isHttps ? "https" : "http";
    const host = req.tenant?.hostname ?? config.PLATFORM_DOMAIN;
    const onboardingUrl = `${proto}://${host}/onboarding/${rawToken}`;

    const mailRes = await sendClientOnboardingEmail({
      to: created.email,
      recipientName: created.full_name,
      brandName: req.tenant?.brandName ?? "TrainEngine",
      primaryColorHex: req.tenant?.tokens.primary ?? "#34D399",
      onboardingUrl,
    });

    return reply.code(201).send({
      request: created,
      onboardingUrl,
      emailed: mailRes.sent,
      emailError: mailRes.error,
    });
  });

  app.delete<{ Params: { id: string } }>("/api/trainer/onboarding/:id", trainerNonDemo("Deleting onboarding records"), async (req, reply) => {
    const trainerId = req.authUser!.trainerId!;
    const deleted = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const res = await db.query(
        `DELETE FROM client_onboarding_requests WHERE id = $1 AND trainer_id = $2 RETURNING id`,
        [req.params.id, trainerId]
      );
      return res.rowCount ?? 0;
    });
    if (!deleted) return reply.code(404).send({ error: "Onboarding form not found" });
    return reply.send({ ok: true });
  });

  // Generate an AI Plan grounded strictly in TrainEngine's Exercise DB from a completed onboarding form
  app.post<{ Params: { id: string } }>("/api/trainer/onboarding/:id/ai-plan", trainerOnly, async (req, reply) => {
    if (isDemoTrainerEmail(req.authUser!.email) && !checkDemoAiPlanRateLimit(req.authUser!.id)) {
      return reply.code(429).send({
        error: "Demo Sandbox AI Plan limit reached (3 generations per hour). Try again shortly!",
      });
    }
    const parsed = z
      .object({
        trainerNotes: z.string().trim().max(800).optional(),
      })
      .safeParse(req.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid AI Plan request payload" });
    }
    if (!isGeminiConfigured()) {
      return reply.code(501).send({
        error: "AI Plan requires GEMINI_API_KEY to be configured on the server.",
      });
    }

    const trainerId = req.authUser!.trainerId!;
    const loaded = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const reqRes = await db.query<{
        id: string;
        full_name: string | null;
        status: string;
        responses: Record<string, unknown>;
      }>(
        `SELECT id, full_name, status, responses
         FROM client_onboarding_requests
         WHERE id = $1 AND trainer_id = $2`,
        [req.params.id, trainerId]
      );
      const onboarding = reqRes.rows[0];
      if (!onboarding) return null;

      const exRes = await db.query<{
        id: string;
        name: string;
        category: string;
        equipment: string | null;
        primary_muscles: string[] | null;
      }>(
        `SELECT id, name, category, equipment, primary_muscles
         FROM exercises
         WHERE trainer_id IS NULL OR trainer_id = $1
         ORDER BY (trainer_id IS NULL) ASC, (demo_video_key IS NOT NULL OR female_demo_video_key IS NOT NULL OR thumbnail_key IS NOT NULL OR female_thumbnail_key IS NOT NULL) DESC, name ASC
         LIMIT 350`,
        [trainerId]
      );
      return { onboarding, exercises: exRes.rows };
    });

    if (!loaded) return reply.code(404).send({ error: "Onboarding form not found" });
    if (loaded.onboarding.status !== "completed") {
      return reply.code(400).send({ error: "Wait for the client to complete the onboarding form before generating an AI Plan." });
    }

    try {
      const aiPlan = await generateAiPlanFromOnboarding({
        clientName: loaded.onboarding.full_name,
        responses: loaded.onboarding.responses ?? {},
        exercises: loaded.exercises.map((e) => ({
          id: e.id,
          name: e.name,
          category: e.category,
          equipment: e.equipment,
          primaryMuscles: e.primary_muscles ?? [],
        })),
        trainerNotes: parsed.data.trainerNotes,
      });

      const saved = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
        const res = await db.query<{ ai_generated_at: string }>(
          `UPDATE client_onboarding_requests
           SET ai_plan = $3::jsonb, ai_generated_at = now(), updated_at = now()
           WHERE id = $1 AND trainer_id = $2
           RETURNING ai_generated_at`,
          [req.params.id, trainerId, JSON.stringify(aiPlan)]
        );
        return res.rows[0];
      });

      return reply.send({ aiPlan, aiGeneratedAt: saved?.ai_generated_at ?? new Date().toISOString() });
    } catch (err) {
      req.log.error({ err }, "AI Plan generation failed");
      // Return 422 (never 502) so Cloudflare/Nginx never strips CORS headers
      return reply.code(422).send({
        error: err instanceof Error ? err.message : "Could not generate AI Plan right now. Please try again.",
      });
    }
  });

  // Save selected AI Plan sessions as real Workout Plans (+ optionally assign to client & apply nutrition targets)
  app.post<{ Params: { id: string } }>("/api/trainer/onboarding/:id/ai-plan/apply", trainerOnly, async (req, reply) => {
    const ApplySchema = z.object({
      sessions: z.array(AiPlanSessionSchema).min(1).max(6),
      assignToClient: z.boolean().optional().default(true),
      applyNutritionTargets: z.boolean().optional().default(false),
      recommendedNutrition: z
        .object({
          calories: z.coerce.number().int().min(1000).max(6000).nullable().optional(),
          proteinG: z.coerce.number().int().min(40).max(400).nullable().optional(),
          carbsG: z.coerce.number().int().min(20).max(800).nullable().optional(),
          fatG: z.coerce.number().int().min(20).max(250).nullable().optional(),
        })
        .optional(),
    });
    const parsed = ApplySchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid AI Plan apply payload", details: parsed.error.flatten() });
    }

    const trainerId = req.authUser!.trainerId!;
    const d = parsed.data;

    const applied = await withRlsTx({ role: "trainer", trainerId, userId: req.authUser!.id }, async (db) => {
      const obRes = await db.query<{ id: string; client_id: string | null; email: string }>(
        `SELECT id, client_id, email
         FROM client_onboarding_requests
         WHERE id = $1 AND trainer_id = $2`,
        [req.params.id, trainerId]
      );
      const ob = obRes.rows[0];
      if (!ob) return { error: "NOT_FOUND" as const };

      // Also auto-resolve client by email if they signed up since the form was created
      let clientId = ob.client_id;
      if (!clientId) {
        const uRes = await db.query<{ id: string }>(
          `SELECT id FROM users WHERE trainer_id = $1 AND role = 'client' AND LOWER(email) = LOWER($2) LIMIT 1`,
          [trainerId, ob.email]
        );
        if (uRes.rows[0]) {
          clientId = uRes.rows[0].id;
          await db.query(`UPDATE client_onboarding_requests SET client_id = $2 WHERE id = $1`, [ob.id, clientId]);
        }
      }

      // Collect & verify every exerciseId exists in global or trainer exercise library
      const requestedIds = Array.from(
        new Set(d.sessions.flatMap((s) => s.sections.flatMap((sec) => sec.exercises.map((e) => e.exerciseId))))
      );
      const validExRes = await db.query<{ id: string }>(
        `SELECT id FROM exercises WHERE id = ANY($1::uuid[]) AND (trainer_id IS NULL OR trainer_id = $2)`,
        [requestedIds, trainerId]
      );
      const validIdSet = new Set(validExRes.rows.map((r) => r.id));
      const missingIds = requestedIds.filter((id) => !validIdSet.has(id));
      if (missingIds.length > 0) {
        return { error: "INVALID_EXERCISES" as const, missingIds };
      }

      const createdSchemas: Array<{ id: string; title: string; suggestedDays: number[] }> = [];

      for (const session of d.sessions) {
        const sRes = await db.query<{ id: string }>(
          `INSERT INTO workout_schemas (trainer_id, title, workout_notes, is_template, is_starter)
           VALUES ($1, $2, $3, FALSE, FALSE)
           RETURNING id`,
          [trainerId, session.title, session.workoutNotes || null]
        );
        const schemaId = sRes.rows[0].id;

        for (const [sIdx, sec] of session.sections.entries()) {
          const secRes = await db.query<{ id: string }>(
            `INSERT INTO workout_schema_sections (trainer_id, schema_id, title, section_type, section_notes, sort_order)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id`,
            [trainerId, schemaId, sec.title, sec.sectionType, sec.sectionNotes || null, sIdx]
          );
          const sectionId = secRes.rows[0].id;

          for (const [eIdx, ex] of sec.exercises.entries()) {
            await db.query(
              `INSERT INTO workout_schema_exercises (
                 trainer_id, section_id, exercise_id, sort_order, prescribed_sets,
                 rep_range_label, rir_target, rest_seconds, tracking_columns, coach_cue
               ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
              [
                trainerId,
                sectionId,
                ex.exerciseId,
                eIdx,
                ex.prescribedSets,
                ex.repRangeLabel || "8-12",
                ex.rirTarget || null,
                ex.restSeconds ?? 90,
                ["reps", "weight"],
                ex.coachCue || null,
              ]
            );
          }
        }

        createdSchemas.push({
          id: schemaId,
          title: session.title,
          suggestedDays: session.suggestedDays ?? [],
        });
      }

      let assignedCount = 0;
      if (d.assignToClient && clientId) {
        const maxOrderRes = await db.query<{ next_order: number }>(
          `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order
           FROM client_workout_assignments
           WHERE trainer_id = $1 AND client_id = $2 AND is_active = TRUE`,
          [trainerId, clientId]
        );
        let nextOrder = maxOrderRes.rows[0]?.next_order ?? 0;

        for (const sc of createdSchemas) {
          const cleanDays =
            sc.suggestedDays.length > 0 ? Array.from(new Set(sc.suggestedDays)).sort((a, b) => a - b) : null;
          await db.query(
            `INSERT INTO client_workout_assignments (trainer_id, client_id, schema_id, schedule_days, sort_order, is_active)
             VALUES ($1, $2, $3, $4, $5, TRUE)`,
            [trainerId, clientId, sc.id, cleanDays, nextOrder]
          );
          nextOrder += 1;
          assignedCount += 1;
        }
      }

      let nutritionApplied = false;
      if (d.applyNutritionTargets && clientId && d.recommendedNutrition?.calories) {
        await db.query(
          `INSERT INTO client_nutrition_targets (client_id, trainer_id, calories, protein_g, carbs_g, fat_g, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, now())
           ON CONFLICT (client_id) DO UPDATE
             SET calories = EXCLUDED.calories,
                 protein_g = EXCLUDED.protein_g,
                 carbs_g = EXCLUDED.carbs_g,
                 fat_g = EXCLUDED.fat_g,
                 updated_at = now()`,
          [
            clientId,
            trainerId,
            d.recommendedNutrition.calories,
            d.recommendedNutrition.proteinG ?? null,
            d.recommendedNutrition.carbsG ?? null,
            d.recommendedNutrition.fatG ?? null,
          ]
        );
        nutritionApplied = true;
      }

      return {
        createdSchemas,
        assignedCount,
        clientId,
        nutritionApplied,
      };
    });

    if ("error" in applied) {
      if (applied.error === "NOT_FOUND") {
        return reply.code(404).send({ error: "Onboarding form not found" });
      }
      return reply.code(400).send({
        error: "One or more exercises in the AI Plan could not be found in your Exercise Library.",
        missingIds: applied.missingIds,
      });
    }

    return reply.code(201).send(applied);
  });
}
