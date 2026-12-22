import { normalizeHex } from "@trainengine/shared";
import fs from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { pool, withRlsTx } from "../db/pool.js";
import { sha256Hex } from "../lib/crypto.js";
import { getPlatformMaintenanceState } from "../middleware/maintenance.js";
import { resolveTenantByHost } from "../middleware/tenant.js";

export async function registerPublicRoutes(app: FastifyInstance) {
  // Health check for Nginx / systemd / uptime monitoring
  app.get("/api/health", async (_req, reply) => {
    try {
      await pool.query("SELECT 1");
      return reply.send({ status: "ok", service: "trainengine-api", db: "connected" });
    } catch {
      return reply.code(503).send({ status: "degraded", db: "disconnected" });
    }
  });

  // Public branding media fallback (Nginx serves /media/public/ directly in production;
  // this route ensures local dev & direct API hits resolve uploaded logos cleanly)
  app.get<{ Params: { trainerId: string; filename: string } }>(
    "/media/public/:trainerId/:filename",
    async (req, reply) => {
      const { trainerId, filename } = req.params;
      if (!/^[0-9a-f-]{36}$/i.test(trainerId) || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
        return reply.code(400).send({ error: "Invalid media path" });
      }
      const fullPath = path.join(config.UPLOAD_ROOT_DIR, "public", trainerId, filename);
      try {
        const data = await fs.readFile(fullPath);
        const ext = path.extname(filename).toLowerCase();
        const mime =
          ext === ".png"
            ? "image/png"
            : ext === ".jpg" || ext === ".jpeg"
              ? "image/jpeg"
              : ext === ".webp"
                ? "image/webp"
                : ext === ".svg"
                  ? "image/svg+xml"
                  : "application/octet-stream";
        return reply
          .header("Content-Type", mime)
          .header("Cache-Control", "public, max-age=604800")
          .send(data);
      } catch {
        return reply.code(404).send({ error: "Media not found" });
      }
    }
  );

  // Public white-label tenant bootstrap for the incoming Host header
  app.get("/api/public/brand", async (req, reply) => {
    if (!req.tenant) {
      return reply.code(404).send({ error: "Unknown domain" });
    }
    const maintenance = await getPlatformMaintenanceState();
    return reply.send({ tenant: req.tenant, maintenance });
  });

  // Public Client Onboarding Questionnaire & Liability Waiver (token-authenticated, no login required)
  const SubmitOnboardingSchema = z.object({
    fullName: z.string().trim().min(2, "Please enter your full name").max(120),
    experienceLevel: z.string().trim().min(2, "Please select your fitness experience").max(160),
    mainReasons: z.array(z.string().trim().min(1).max(120)).min(1, "Select at least 1 reason").max(3, "Choose up to 3 reasons"),
    mainReasonsOther: z.string().trim().max(300).optional().default(""),
    successLooksLike: z.array(z.string().trim().min(1).max(120)).max(10).optional().default([]),
    targetFocusAreas: z.array(z.string().trim().min(1).max(80)).max(12).optional().default([]),
    enjoyedActivities: z.array(z.string().trim().min(1).max(120)).max(15).optional().default([]),
    pastChallenges: z.array(z.string().trim().min(1).max(120)).max(10).optional().default([]),
    pastChallengesOther: z.string().trim().max(300).optional().default(""),
    equipmentAccess: z.string().trim().min(2, "Please select your equipment access").max(200),
    daysPerWeek: z.coerce.number().int().min(1).max(7),
    sessionMinutes: z.coerce.number().int().min(15).max(150),
    injuriesAreas: z.array(z.string().trim().min(1).max(80)).max(12).optional().default([]),
    injuriesDetails: z.string().trim().max(1500).optional().default(""),
    medicalConditions: z.string().trim().max(1000).optional().default(""),
    exercisesToAvoid: z.string().trim().max(800).optional().default(""),
    age: z.coerce.number().int().min(13).max(110).nullable().optional(),
    sex: z.enum(["male", "female", "prefer_not_to_say"]).nullable().optional(),
    heightCm: z.coerce.number().min(100).max(250).nullable().optional(),
    currentWeightKg: z.coerce.number().min(25).max(350).nullable().optional(),
    goalWeightKg: z.coerce.number().min(25).max(350).nullable().optional(),
    nutritionNotes: z.string().trim().max(1000).optional().default(""),
    additionalNotes: z.string().trim().max(1500).optional().default(""),
    waiverAccepted: z.literal(true, {
      errorMap: () => ({ message: "You must accept the liability waiver and training agreement." }),
    }),
    signedName: z.string().trim().min(2, "Please enter your full legal name to sign").max(120),
    signedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid signature date"),
    signatureData: z
      .string()
      .refine(
        (s) => s.startsWith("data:image/png;base64,") && s.length >= 200 && s.length <= 650_000,
        "Please draw your signature in the signature box."
      ),
  });

  app.get<{ Params: { token: string } }>("/api/public/onboarding/:token", async (req, reply) => {
    if (!req.tenant || req.tenant.mode !== "trainer" || !req.tenant.trainerId) {
      return reply.code(400).send({ error: "Onboarding form requires a trainer studio domain" });
    }
    const tokenHash = sha256Hex(req.params.token);
    const row = await withRlsTx({ role: "auth_system" }, async (db) => {
      const res = await db.query<{
        id: string;
        email: string;
        full_name: string | null;
        status: string;
        responses: Record<string, unknown>;
        waiver_accepted: boolean;
        signed_name: string | null;
        signed_date: string | null;
        expires_at: string;
        completed_at: string | null;
      }>(
        `SELECT id, email, full_name, status, responses, waiver_accepted, signed_name,
                to_char(signed_date, 'YYYY-MM-DD') AS signed_date,
                expires_at, completed_at
         FROM client_onboarding_requests
         WHERE token_hash = $1 AND trainer_id = $2
         LIMIT 1`,
        [tokenHash, req.tenant!.trainerId]
      );
      return res.rows[0] ?? null;
    });

    if (!row) {
      return reply.code(404).send({ error: "Onboarding link not found or invalid" });
    }
    if (row.status === "pending" && new Date(row.expires_at).getTime() < Date.now()) {
      return reply.code(410).send({ error: "This onboarding link has expired. Ask your coach to send a fresh link." });
    }

    return reply.send({
      request: {
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        status: row.status,
        responses: row.responses ?? {},
        waiverAccepted: row.waiver_accepted,
        signedName: row.signed_name,
        signedDate: row.signed_date,
        completedAt: row.completed_at,
      },
      tenant: req.tenant,
    });
  });

  app.post<{ Params: { token: string } }>("/api/public/onboarding/:token", async (req, reply) => {
    if (!req.tenant || req.tenant.mode !== "trainer" || !req.tenant.trainerId) {
      return reply.code(400).send({ error: "Onboarding form requires a trainer studio domain" });
    }
    const parsed = SubmitOnboardingSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstErr = Object.values(parsed.error.flatten().fieldErrors).flat()[0];
      return reply.code(400).send({
        error: firstErr || "Please complete all required sections of the onboarding form.",
        details: parsed.error.flatten(),
      });
    }

    const d = parsed.data;
    const tokenHash = sha256Hex(req.params.token);
    const responsesPayload = {
      fullName: d.fullName,
      experienceLevel: d.experienceLevel,
      mainReasons: d.mainReasons,
      mainReasonsOther: d.mainReasonsOther,
      successLooksLike: d.successLooksLike,
      targetFocusAreas: d.targetFocusAreas,
      enjoyedActivities: d.enjoyedActivities,
      pastChallenges: d.pastChallenges,
      pastChallengesOther: d.pastChallengesOther,
      equipmentAccess: d.equipmentAccess,
      daysPerWeek: d.daysPerWeek,
      sessionMinutes: d.sessionMinutes,
      injuriesAreas: d.injuriesAreas,
      injuriesDetails: d.injuriesDetails,
      medicalConditions: d.medicalConditions,
      exercisesToAvoid: d.exercisesToAvoid,
      age: d.age ?? null,
      sex: d.sex ?? null,
      heightCm: d.heightCm ?? null,
      currentWeightKg: d.currentWeightKg ?? null,
      goalWeightKg: d.goalWeightKg ?? null,
      nutritionNotes: d.nutritionNotes,
      additionalNotes: d.additionalNotes,
    };

    const result = await withRlsTx({ role: "auth_system" }, async (db) => {
      const existing = await db.query<{ id: string; client_id: string | null; status: string; expires_at: string }>(
        `SELECT id, client_id, status, expires_at
         FROM client_onboarding_requests
         WHERE token_hash = $1 AND trainer_id = $2
         FOR UPDATE`,
        [tokenHash, req.tenant!.trainerId]
      );
      const row = existing.rows[0];
      if (!row) return { error: "NOT_FOUND" as const };
      if (row.status === "completed") return { error: "ALREADY_COMPLETED" as const };
      if (new Date(row.expires_at).getTime() < Date.now()) return { error: "EXPIRED" as const };

      const upd = await db.query<{ id: string; completed_at: string }>(
        `UPDATE client_onboarding_requests
         SET full_name = $2,
             status = 'completed',
             responses = $3::jsonb,
             waiver_accepted = TRUE,
             signed_name = $4,
             signed_date = $5::date,
             signature_data = $6,
             completed_at = now(),
             updated_at = now()
         WHERE id = $1
         RETURNING id, completed_at`,
        [row.id, d.fullName, JSON.stringify(responsesPayload), d.signedName, d.signedDate, d.signatureData]
      );

      return { id: upd.rows[0].id, completedAt: upd.rows[0].completed_at, clientId: row.client_id };
    });

    if ("error" in result) {
      if (result.error === "NOT_FOUND") {
        return reply.code(404).send({ error: "Onboarding link not found" });
      }
      if (result.error === "ALREADY_COMPLETED") {
        return reply.code(409).send({ error: "This onboarding form has already been submitted." });
      }
      return reply.code(410).send({ error: "This onboarding link has expired." });
    }

    // If linked to an existing client account, enrich blank profile fields & log initial weight
    // under the client's own RLS context so body_weight_logs / client_profiles policies pass cleanly.
    if (result.clientId) {
      const sexVal = d.sex === "male" || d.sex === "female" ? d.sex : null;
      const goalSummary = d.mainReasons.slice(0, 3).join(", ");
      await withRlsTx(
        { role: "client", trainerId: req.tenant.trainerId, userId: result.clientId },
        async (db) => {
          await db.query(
            `UPDATE client_profiles
             SET sex = COALESCE(sex, $3),
                 height_cm = COALESCE(height_cm, $4),
                 goal_summary = COALESCE(NULLIF(goal_summary, ''), $5)
             WHERE user_id = $1 AND trainer_id = $2`,
            [result.clientId, req.tenant!.trainerId, sexVal, d.heightCm ?? null, goalSummary || null]
          );
          if (d.currentWeightKg) {
            await db.query(
              `INSERT INTO body_weight_logs (trainer_id, client_id, logged_date, weight_kg, notes, source)
               VALUES ($1, $2, CURRENT_DATE, $3, 'Onboarding intake', 'manual')
               ON CONFLICT (client_id, logged_date) DO NOTHING`,
              [req.tenant!.trainerId, result.clientId, d.currentWeightKg]
            );
          }
        }
      );
    }

    return reply.code(200).send({
      ok: true,
      id: result.id,
      completedAt: result.completedAt,
    });
  });

  // Dynamic per-tenant (and per-client theme) PWA manifest so "Add to Home Screen" matches active theme color
  app.get<{ Querystring: { t?: string } }>("/api/public/manifest.webmanifest", async (req, reply) => {
    const tenant = req.tenant;
    if (!tenant) {
      return reply.code(404).send({ error: "Unknown domain" });
    }
    const clientHex =
      req.authUser?.role === "client" && req.authUser.themeColorHex
        ? normalizeHex(req.authUser.themeColorHex, tenant.tokens.primary)
        : null;
    const queryHex =
      req.query.t && /^#?[0-9a-fA-F]{6}$/.test(req.query.t.trim())
        ? normalizeHex(req.query.t.trim(), tenant.tokens.primary)
        : null;
    const themeColor = clientHex ?? queryHex ?? tenant.tokens.primary;
    const manifest = {
      name: tenant.brandName,
      short_name: tenant.brandName.slice(0, 16),
      start_url: "/",
      display: "standalone",
      background_color: "#111112",
      theme_color: themeColor,
      icons: (tenant.iconUrl || tenant.logoUrl)
        ? [
            { src: (tenant.iconUrl || tenant.logoUrl)!, sizes: "192x192" },
            { src: (tenant.iconUrl || tenant.logoUrl)!, sizes: "512x512" },
          ]
        : [],
    };
    return reply
      .header("Content-Type", "application/manifest+json; charset=utf-8")
      .header("Cache-Control", "private, no-store")
      .send(manifest);
  });

  // Internal On-Demand TLS domain verification endpoint (for Caddy if used in front of Nginx)
  app.get<{ Querystring: { domain?: string } }>(
    "/api/internal/verify-domain",
    async (req, reply) => {
      const token = req.headers["x-internal-token"];
      // Allow either localhost without token (Caddy `ask` query) or matching token
      const isLocal = req.ip === "127.0.0.1" || req.ip === "::1";
      if (!isLocal && token !== config.INTERNAL_API_TOKEN) {
        return reply.code(403).send({ error: "Forbidden" });
      }
      const domain = req.query.domain?.trim().toLowerCase();
      if (!domain) {
        return reply.code(400).send({ error: "Missing domain" });
      }
      if (
        domain === config.PLATFORM_DOMAIN ||
        domain === config.AUTH_DOMAIN ||
        domain.endsWith(`.${config.PLATFORM_DOMAIN}`)
      ) {
        return reply.code(200).send({ allowed: true });
      }

      const found = await withRlsTx({ role: "public" }, async (db) => {
        const res = await db.query(
          `SELECT 1 FROM trainer_domains d
           JOIN trainers t ON t.id = d.trainer_id
           WHERE d.hostname = $1 AND t.status = 'active'
           LIMIT 1`,
          [domain]
        );
        return (res.rowCount ?? 0) > 0;
      });

      if (!found) {
        return reply.code(404).send({ allowed: false });
      }
      // Also warm tenant cache
      await resolveTenantByHost(domain);
      return reply.code(200).send({ allowed: true });
    }
  );
}
