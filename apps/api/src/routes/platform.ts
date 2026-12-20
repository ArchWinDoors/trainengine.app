import {
  buildYouTubeEmbedUrl,
  buildYouTubeThumbnailUrl,
  CreateExerciseSchema,
  CreateTrainerSchema,
  deriveBrandTokens,
  GoalCategoryInputSchema,
  HabitTemplateInputSchema,
  HostnameSchema,
  parseYouTubeInput,
  UpdateExerciseSchema,
  UpdateTrainerByPlatformSchema,
} from "@trainengine/shared";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { FastifyInstance } from "fastify";
import { verifyCustomDomain } from "../lib/domainVerify.js";

const execFileAsync = promisify(execFile);

/**
 * Extracts a crisp first-frame PNG thumbnail from an MP4 buffer via ffmpeg when available.
 * Returns null gracefully if ffmpeg is not installed (frontend will fall back to browser frame capture).
 */
async function extractThumbnailFromMp4Buffer(mp4Buffer: Buffer): Promise<Buffer | null> {
  const id = `te-thumb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const inPath = path.join(os.tmpdir(), `${id}.mp4`);
  const outPath = path.join(os.tmpdir(), `${id}.png`);
  try {
    await fs.writeFile(inPath, mp4Buffer);
    const runFfmpeg = async (seekSec: string) => {
      await execFileAsync(
        "ffmpeg",
        ["-y", "-ss", seekSec, "-i", inPath, "-vframes", "1", "-vf", "scale='min(640,iw)':-2", outPath],
        { timeout: 15_000 }
      );
      const buf = await fs.readFile(outPath);
      return buf.length > 0 ? buf : null;
    };
    try {
      const first = await runFfmpeg("0.15");
      if (first) return first;
    } catch {
      // Retry at 0.0s for very short clips
    }
    return await runFfmpeg("0");
  } catch {
    return null;
  } finally {
    await fs.unlink(inPath).catch(() => undefined);
    await fs.unlink(outPath).catch(() => undefined);
  }
}
import { z } from "zod";
import { config } from "../config.js";
import { withRlsTx } from "../db/pool.js";
import { hashPassword } from "../lib/crypto.js";
import { ensureDefaultCheckinTemplate } from "../lib/defaultCheckin.js";
import {
  autofillExerciseWithGemini,
  downloadVeoVideoBuffer,
  getActiveVideoModel,
  isGeminiConfigured,
  isGeminiVideoConfigured,
  pollVeoOperation,
  renderAnimationPrompt,
  startVeoVideoGeneration,
  type VeoPollResult,
} from "../lib/gemini.js";
import {
  createExerciseMediaUploadUrl,
  fetchBufferFromS3,
  resolveCdnUrl,
  uploadBufferToS3,
} from "../lib/s3.js";
import { requireRole } from "../middleware/auth.js";
import {
  getPlatformMaintenanceState,
  invalidateMaintenanceCache,
} from "../middleware/maintenance.js";
import { invalidateTenantCache } from "../middleware/tenant.js";

const UploadUrlSchema = z.object({
  exerciseSlug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/),
  version: z.string().trim().regex(/^v\d+$/).default("v1"),
  gender: z.enum(["male", "female"]).default("male"),
  assetType: z.enum([
    "thumb",
    "thumb_webp",
    "thumb_png",
    "thumb_jpg",
    "poster",
    "poster_webp",
    "poster_png",
    "poster_jpg",
    "demo_mp4",
    "demo_webm",
    "demo_gif",
  ]),
});

const ASSET_MAP = {
  thumb: { filename: "thumb.webp", contentType: "image/webp" },
  thumb_webp: { filename: "thumb.webp", contentType: "image/webp" },
  thumb_png: { filename: "thumb.png", contentType: "image/png" },
  thumb_jpg: { filename: "thumb.jpg", contentType: "image/jpeg" },
  poster: { filename: "poster.webp", contentType: "image/webp" },
  poster_webp: { filename: "poster.webp", contentType: "image/webp" },
  poster_png: { filename: "poster.png", contentType: "image/png" },
  poster_jpg: { filename: "poster.jpg", contentType: "image/jpeg" },
  demo_mp4: { filename: "demo.mp4", contentType: "video/mp4" },
  demo_webm: { filename: "demo.webm", contentType: "video/webm" },
  demo_gif: { filename: "demo.gif", contentType: "image/gif" },
} as const;

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

function enrichExerciseRow(r: Record<string, unknown>) {
  const ytId = typeof r.youtube_video_id === "string" ? r.youtube_video_id : null;
  const ytStart = typeof r.youtube_start_sec === "number" ? r.youtube_start_sec : null;
  return {
    ...r,
    thumbnailUrl: resolveCdnUrl((r.thumbnail_key as string | null) ?? null),
    posterUrl: resolveCdnUrl((r.poster_key as string | null) ?? null),
    demoVideoUrl: resolveCdnUrl((r.demo_video_key as string | null) ?? null),
    demoVideoWebmUrl: resolveCdnUrl((r.demo_video_webm_key as string | null) ?? null),
    femaleThumbnailUrl: resolveCdnUrl((r.female_thumbnail_key as string | null) ?? null),
    femalePosterUrl: resolveCdnUrl((r.female_poster_key as string | null) ?? null),
    femaleDemoVideoUrl: resolveCdnUrl((r.female_demo_video_key as string | null) ?? null),
    femaleDemoVideoWebmUrl: resolveCdnUrl((r.female_demo_video_webm_key as string | null) ?? null),
    youtubeEmbedUrl: ytId ? buildYouTubeEmbedUrl(ytId, ytStart) : null,
    youtubeThumbUrl: ytId ? buildYouTubeThumbnailUrl(ytId) : null,
  };
}

export async function registerPlatformRoutes(app: FastifyInstance) {
  const adminOnly = { preHandler: [requireRole("platform_admin")] };

  // ============================================================
  // 1. PLATFORM MAINTENANCE MODE "LIGHT SWITCH"
  // ============================================================
  app.get("/api/platform/maintenance", adminOnly, async (_req, reply) => {
    const state = await getPlatformMaintenanceState();
    return reply.send({ maintenance: state });
  });

  app.put("/api/platform/maintenance", adminOnly, async (req, reply) => {
    const parsed = z
      .object({
        enabled: z.boolean(),
        message: z.string().trim().min(4).max(500).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid maintenance payload", details: parsed.error.flatten() });
    }
    const updated = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query<{
        maintenance_enabled: boolean;
        maintenance_message: string;
        updated_at: string;
      }>(
        `UPDATE platform_settings
         SET maintenance_enabled = $1,
             maintenance_message = COALESCE($2, maintenance_message),
             updated_by = $3,
             updated_at = now()
         WHERE id = 1
         RETURNING maintenance_enabled, maintenance_message, updated_at`,
        [parsed.data.enabled, parsed.data.message ?? null, req.authUser!.id]
      );
      return res.rows[0];
    });
    invalidateMaintenanceCache();
    return reply.send({
      maintenance: {
        enabled: updated.maintenance_enabled,
        message: updated.maintenance_message,
        updatedAt: updated.updated_at,
      },
    });
  });

  // ============================================================
  // 2. TRAINERS & DOMAINS MANAGEMENT
  // ============================================================
  app.get("/api/platform/trainers", adminOnly, async (_req, reply) => {
    const trainers = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query(
        `SELECT
           t.id, t.slug, t.business_name, t.owner_email, t.status, t.allow_self_signup, t.created_at,
           b.brand_name, b.primary_color_hex, b.header_gradient_end_hex, b.logo_url,
           b.show_powered_by, b.support_email,
           owner_u.id AS owner_user_id,
           owner_u.full_name AS owner_name,
           COALESCE(
             (SELECT json_agg(
                jsonb_build_object(
                  'id', d.id,
                  'hostname', d.hostname,
                  'domainType', d.domain_type,
                  'verificationStatus', d.verification_status,
                  'isPrimary', d.is_primary
                ) ORDER BY d.is_primary DESC, d.domain_type DESC, d.created_at ASC
              )
              FROM trainer_domains d WHERE d.trainer_id = t.id),
             '[]'::json
           ) AS domains,
           (SELECT COUNT(*)::int FROM users u WHERE u.trainer_id = t.id AND u.role = 'client' AND u.is_active) AS client_count
         FROM trainers t
         LEFT JOIN trainer_branding b ON b.trainer_id = t.id
         LEFT JOIN LATERAL (
           SELECT u.id, u.full_name
           FROM users u
           WHERE u.trainer_id = t.id AND u.role = 'trainer'
           ORDER BY (lower(u.email) = lower(t.owner_email)) DESC, u.created_at ASC
           LIMIT 1
         ) owner_u ON TRUE
         ORDER BY t.created_at DESC`
      );
      return res.rows;
    });
    return reply.send({
      trainers,
      platformDomain: config.PLATFORM_DOMAIN,
      cnameTarget: `proxy.${config.PLATFORM_DOMAIN}`,
    });
  });

  // Register a new Personal Trainer tenant + subdomain + optional custom domain + owner login
  app.post("/api/platform/trainers", adminOnly, async (req, reply) => {
    const parsed = CreateTrainerSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid trainer payload", details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const tokens = deriveBrandTokens(d.primaryColorHex);
    const passwordHash = await hashPassword(d.ownerPassword);
    const subdomainHost = `${d.slug}.${config.PLATFORM_DOMAIN}`;

    try {
      const created = await withRlsTx({ role: "platform_admin" }, async (db) => {
        const tRes = await db.query<{ id: string }>(
          `INSERT INTO trainers (slug, business_name, owner_email, status, allow_self_signup)
           VALUES ($1, $2, $3, 'active', $4)
           RETURNING id`,
          [d.slug, d.businessName, d.ownerEmail.toLowerCase(), d.allowSelfSignup]
        );
        const trainerId = tRes.rows[0].id;

        await db.query(
          `INSERT INTO trainer_branding (
             trainer_id, brand_name, primary_color_hex, on_primary_hex, header_gradient_end_hex, support_email
           ) VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            trainerId,
            d.businessName,
            tokens.primary,
            tokens.onPrimary,
            tokens.headerGradientEnd,
            d.ownerEmail.toLowerCase(),
          ]
        );

        await db.query(
          `INSERT INTO trainer_domains (trainer_id, hostname, is_primary, domain_type, verification_status, verified_at)
           VALUES ($1, $2, $3, 'subdomain', 'ssl_active', now())`,
          [trainerId, subdomainHost, !d.customDomain]
        );

        if (d.customDomain) {
          await db.query(
            `INSERT INTO trainer_domains (trainer_id, hostname, is_primary, domain_type, verification_status)
             VALUES ($1, $2, true, 'custom', 'pending')`,
            [trainerId, d.customDomain]
          );
        }

        const uRes = await db.query<{ id: string }>(
          `INSERT INTO users (trainer_id, role, email, password_hash, full_name)
           VALUES ($1, 'trainer', $2, $3, $4)
           RETURNING id`,
          [trainerId, d.ownerEmail.toLowerCase(), passwordHash, d.ownerName]
        );

        await ensureDefaultCheckinTemplate(db, trainerId);

        return {
          trainerId,
          ownerUserId: uRes.rows[0].id,
          slug: d.slug,
          subdomainHost,
          customDomain: d.customDomain ?? null,
        };
      });

      invalidateTenantCache(subdomainHost);
      if (d.customDomain) invalidateTenantCache(d.customDomain);
      return reply.code(201).send(created);
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "23505") {
        return reply.code(409).send({ error: "Slug or domain is already registered" });
      }
      throw err;
    }
  });

  // Full edit of trainer account (business/brand name, owner name/email, password reset, slug, color, status)
  app.patch<{ Params: { id: string } }>("/api/platform/trainers/:id", adminOnly, async (req, reply) => {
    const parsed = UpdateTrainerByPlatformSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid update payload", details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const newEmail = d.ownerEmail?.toLowerCase();
    const newPasswordHash = d.newOwnerPassword ? await hashPassword(d.newOwnerPassword) : null;
    const tokens = d.primaryColorHex ? deriveBrandTokens(d.primaryColorHex) : null;

    try {
      const result = await withRlsTx({ role: "platform_admin" }, async (db) => {
        const existingRes = await db.query<{
          id: string;
          slug: string;
          owner_email: string;
          business_name: string;
        }>(`SELECT id, slug, owner_email, business_name FROM trainers WHERE id = $1`, [req.params.id]);
        const existing = existingRes.rows[0];
        if (!existing) return null;

        const updatedTrainerRes = await db.query(
          `UPDATE trainers
           SET slug = COALESCE($2, slug),
               business_name = COALESCE($3, business_name),
               owner_email = COALESCE($4, owner_email),
               status = COALESCE($5, status),
               allow_self_signup = COALESCE($6, allow_self_signup),
               updated_at = now()
           WHERE id = $1
           RETURNING id, slug, business_name, owner_email, status, allow_self_signup`,
          [
            req.params.id,
            d.slug ?? null,
            d.businessName ?? null,
            newEmail ?? null,
            d.status ?? null,
            d.allowSelfSignup ?? null,
          ]
        );

        // If slug changed, also rename their default platform subdomain row
        let oldSubdomain: string | null = null;
        let newSubdomain: string | null = null;
        if (d.slug && d.slug !== existing.slug) {
          oldSubdomain = `${existing.slug}.${config.PLATFORM_DOMAIN}`;
          newSubdomain = `${d.slug}.${config.PLATFORM_DOMAIN}`;
          await db.query(
            `UPDATE trainer_domains
             SET hostname = $2
             WHERE trainer_id = $1 AND domain_type = 'subdomain'`,
            [req.params.id, newSubdomain]
          );
        }

        // Update branding if brandName, businessName, primaryColorHex, showPoweredBy, or ownerEmail changed
        const nextBrandName = d.brandName ?? d.businessName ?? null;
        await db.query(
          `UPDATE trainer_branding
           SET brand_name = COALESCE($2, brand_name),
               primary_color_hex = COALESCE($3, primary_color_hex),
               on_primary_hex = COALESCE($4, on_primary_hex),
               header_gradient_end_hex = COALESCE($5, header_gradient_end_hex),
               show_powered_by = COALESCE($6, show_powered_by),
               support_email = CASE
                 WHEN $7::text IS NOT NULL AND (support_email IS NULL OR lower(support_email) = lower($8))
                 THEN $7
                 ELSE support_email
               END,
               updated_at = now()
           WHERE trainer_id = $1`,
          [
            req.params.id,
            nextBrandName,
            tokens?.primary ?? null,
            tokens?.onPrimary ?? null,
            tokens?.headerGradientEnd ?? null,
            d.showPoweredBy ?? null,
            newEmail ?? null,
            existing.owner_email,
          ]
        );

        // Update trainer owner login record (email, full_name, optional password reset)
        if (d.ownerName !== undefined || newEmail !== undefined || newPasswordHash !== null) {
          const ownerUserRes = await db.query<{ id: string }>(
            `SELECT id FROM users
             WHERE trainer_id = $1 AND role = 'trainer'
             ORDER BY (lower(email) = lower($2)) DESC, created_at ASC
             LIMIT 1`,
            [req.params.id, existing.owner_email]
          );
          if (ownerUserRes.rowCount && ownerUserRes.rows[0]) {
            await db.query(
              `UPDATE users
               SET full_name = COALESCE($2, full_name),
                   email = COALESCE($3, email),
                   password_hash = COALESCE($4, password_hash),
                   updated_at = now()
               WHERE id = $1`,
              [
                ownerUserRes.rows[0].id,
                d.ownerName ?? null,
                newEmail ?? null,
                newPasswordHash,
              ]
            );
          }
        }

        return {
          trainer: updatedTrainerRes.rows[0],
          oldSubdomain,
          newSubdomain,
        };
      });

      if (!result) return reply.code(404).send({ error: "Trainer not found" });
      invalidateTenantCache(req.params.id);
      if (result.oldSubdomain) invalidateTenantCache(result.oldSubdomain);
      if (result.newSubdomain) invalidateTenantCache(result.newSubdomain);
      return reply.send({ trainer: result.trainer });
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "23505") {
        return reply.code(409).send({ error: "That slug, subdomain, or email is already in use" });
      }
      throw err;
    }
  });

  // Add a custom domain to a trainer (Platform Admin)
  app.post<{ Params: { id: string } }>(
    "/api/platform/trainers/:id/domains",
    adminOnly,
    async (req, reply) => {
      const parsed = z
        .object({
          hostname: HostnameSchema,
          isPrimary: z.boolean().default(false),
          verificationStatus: z.enum(["pending", "verified", "ssl_active"]).default("pending"),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid domain payload", details: parsed.error.flatten() });
      }
      const { hostname, isPrimary, verificationStatus } = parsed.data;
      if (hostname === config.PLATFORM_DOMAIN || hostname.endsWith(`.${config.PLATFORM_DOMAIN}`)) {
        return reply.code(400).send({
          error: `Custom domains cannot use *.${config.PLATFORM_DOMAIN}. Edit the trainer's subdomain slug instead.`,
        });
      }

      try {
        const domain = await withRlsTx({ role: "platform_admin" }, async (db) => {
          const tCheck = await db.query(`SELECT id FROM trainers WHERE id = $1`, [req.params.id]);
          if (tCheck.rowCount === 0) return null;

          if (isPrimary) {
            await db.query(`UPDATE trainer_domains SET is_primary = FALSE WHERE trainer_id = $1`, [
              req.params.id,
            ]);
          }
          const res = await db.query(
            `INSERT INTO trainer_domains (trainer_id, hostname, is_primary, domain_type, verification_status, verified_at)
             VALUES ($1, $2, $3, 'custom', $4, CASE WHEN $4 IN ('verified', 'ssl_active') THEN now() ELSE NULL END)
             RETURNING id, hostname, domain_type AS "domainType", verification_status AS "verificationStatus", is_primary AS "isPrimary"`,
            [req.params.id, hostname, isPrimary, verificationStatus]
          );
          return res.rows[0];
        });
        if (!domain) return reply.code(404).send({ error: "Trainer not found" });
        invalidateTenantCache(req.params.id);
        invalidateTenantCache(hostname);
        return reply.code(201).send({
          domain,
          cnameTarget: `proxy.${config.PLATFORM_DOMAIN}`,
        });
      } catch (err: unknown) {
        if ((err as { code?: string }).code === "23505") {
          return reply.code(409).send({ error: "This domain is already connected to a trainer" });
        }
        throw err;
      }
    }
  );

  // Update a trainer's domain (set primary / update SSL verification status)
  app.patch<{ Params: { id: string; domainId: string } }>(
    "/api/platform/trainers/:id/domains/:domainId",
    adminOnly,
    async (req, reply) => {
      const parsed = z
        .object({
          isPrimary: z.boolean().optional(),
          verificationStatus: z.enum(["pending", "verified", "ssl_active"]).optional(),
        })
        .safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid domain update payload" });
      }
      const updated = await withRlsTx({ role: "platform_admin" }, async (db) => {
        if (parsed.data.isPrimary) {
          await db.query(`UPDATE trainer_domains SET is_primary = FALSE WHERE trainer_id = $1`, [
            req.params.id,
          ]);
        }
        const res = await db.query(
          `UPDATE trainer_domains
           SET is_primary = COALESCE($3, is_primary),
               verification_status = COALESCE($4, verification_status),
               verified_at = CASE WHEN $4 IN ('verified', 'ssl_active') THEN COALESCE(verified_at, now()) ELSE verified_at END
           WHERE id = $1 AND trainer_id = $2
           RETURNING id, hostname, domain_type AS "domainType", verification_status AS "verificationStatus", is_primary AS "isPrimary"`,
          [
            req.params.domainId,
            req.params.id,
            parsed.data.isPrimary ?? null,
            parsed.data.verificationStatus ?? null,
          ]
        );
        return res.rows[0] ?? null;
      });
      if (!updated) return reply.code(404).send({ error: "Domain not found" });
      invalidateTenantCache(req.params.id);
      invalidateTenantCache(updated.hostname);
      return reply.send({ domain: updated });
    }
  );

  // Remove a custom domain from a trainer
  app.delete<{ Params: { id: string; domainId: string } }>(
    "/api/platform/trainers/:id/domains/:domainId",
    adminOnly,
    async (req, reply) => {
      const outcome = await withRlsTx({ role: "platform_admin" }, async (db) => {
        const res = await db.query<{ id: string; hostname: string; domain_type: string; is_primary: boolean }>(
          `SELECT id, hostname, domain_type, is_primary FROM trainer_domains WHERE id = $1 AND trainer_id = $2`,
          [req.params.domainId, req.params.id]
        );
        const row = res.rows[0];
        if (!row) return { status: "not_found" as const };
        if (row.domain_type === "subdomain") {
          return { status: "cannot_delete_subdomain" as const };
        }
        await db.query(`DELETE FROM trainer_domains WHERE id = $1`, [row.id]);
        if (row.is_primary) {
          await db.query(
            `UPDATE trainer_domains SET is_primary = TRUE WHERE trainer_id = $1 AND domain_type = 'subdomain'`,
            [req.params.id]
          );
        }
        return { status: "deleted" as const, hostname: row.hostname };
      });
      if (outcome.status === "not_found") {
        return reply.code(404).send({ error: "Domain not found" });
      }
      if (outcome.status === "cannot_delete_subdomain") {
        return reply
          .code(400)
          .send({ error: "Cannot delete the default platform subdomain. Edit the trainer's slug instead." });
      }
      invalidateTenantCache(req.params.id);
      invalidateTenantCache(outcome.hostname);
      return reply.send({ ok: true });
    }
  );

  // Live DNS CNAME check for a trainer custom domain
  app.post<{ Params: { id: string; domainId: string } }>(
    "/api/platform/trainers/:id/domains/:domainId/verify",
    adminOnly,
    async (req, reply) => {
      const expectedTarget = `proxy.${config.PLATFORM_DOMAIN}`;
      const domainRow = await withRlsTx({ role: "platform_admin" }, async (db) => {
        const res = await db.query<{ id: string; hostname: string }>(
          `SELECT id, hostname FROM trainer_domains WHERE id = $1 AND trainer_id = $2`,
          [req.params.domainId, req.params.id]
        );
        return res.rows[0] ?? null;
      });
      if (!domainRow) return reply.code(404).send({ error: "Domain not found" });

      const result = await verifyCustomDomain(domainRow.hostname, expectedTarget, req.params.id);
      const { verified, sslActive, foundRecords, method } = result;
      const nextStatus = sslActive ? "ssl_active" : verified ? "verified" : null;

      const updated = await withRlsTx({ role: "platform_admin" }, async (db) => {
        const res = await db.query(
          `UPDATE trainer_domains
           SET verification_status = CASE
                 WHEN $2 = 'ssl_active' THEN 'ssl_active'
                 WHEN $2 = 'verified' AND verification_status <> 'ssl_active' THEN 'verified'
                 ELSE verification_status
               END,
               verified_at = CASE WHEN $3 THEN now() ELSE verified_at END
           WHERE id = $1
           RETURNING id, hostname, domain_type AS "domainType", verification_status AS "verificationStatus", is_primary AS "isPrimary"`,
          [domainRow.id, nextStatus, verified]
        );
        return res.rows[0];
      });
      if (verified) invalidateTenantCache(domainRow.hostname);
      return reply.send({ domain: updated, verified, sslActive, method, expectedTarget, foundRecords });
    }
  );

  // ============================================================
  // 3. GLOBAL EXERCISE LIBRARY CRUD (CDN / R2 + YOUTUBE)
  // ============================================================
  app.get("/api/platform/library/exercises", adminOnly, async (_req, reply) => {
    const rows = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query(
        `SELECT * FROM exercises WHERE trainer_id IS NULL ORDER BY name ASC`
      );
      return res.rows.map((r) => enrichExerciseRow(r));
    });
    return reply.send({ exercises: rows });
  });

  app.post("/api/platform/library/exercises", adminOnly, async (req, reply) => {
    const parsed = CreateExerciseSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid exercise payload", details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const slug = d.slug || slugify(d.name);
    const yt = d.youtubeUrl ? parseYouTubeInput(d.youtubeUrl) : null;
    if (d.youtubeUrl && !yt) {
      return reply.code(400).send({ error: "Invalid YouTube URL" });
    }

    try {
      const created = await withRlsTx({ role: "platform_admin" }, async (db) => {
        const res = await db.query(
          `INSERT INTO exercises (
             trainer_id, slug, name, category, primary_muscles, secondary_muscles,
             equipment, thumbnail_key, poster_key, demo_video_key, demo_video_webm_key,
             female_thumbnail_key, female_poster_key, female_demo_video_key, female_demo_video_webm_key,
             youtube_video_id, youtube_start_sec, instructions, default_metrics, is_published
           ) VALUES (NULL, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
           RETURNING *`,
          [
            slug,
            d.name,
            d.category,
            d.primaryMuscles,
            d.secondaryMuscles,
            d.equipment ?? null,
            d.thumbnailKey || null,
            d.posterKey || null,
            d.demoVideoKey || null,
            d.demoVideoWebmKey || null,
            d.femaleThumbnailKey || null,
            d.femalePosterKey || null,
            d.femaleDemoVideoKey || null,
            d.femaleDemoVideoWebmKey || null,
            yt?.videoId ?? null,
            yt?.startSec ?? null,
            d.instructions ?? null,
            d.defaultMetrics,
            d.isPublished,
          ]
        );
        return res.rows[0];
      });
      return reply.code(201).send({ exercise: enrichExerciseRow(created) });
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "23505") {
        return reply.code(409).send({ error: "An exercise with this slug already exists" });
      }
      throw err;
    }
  });

  app.put<{ Params: { id: string } }>(
    "/api/platform/library/exercises/:id",
    adminOnly,
    async (req, reply) => {
      const parsed = UpdateExerciseSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid exercise update payload", details: parsed.error.flatten() });
      }
      const d = parsed.data;
      let ytProvided = false;
      let ytId: string | null = null;
      let ytStart: number | null = null;
      if (d.youtubeUrl !== undefined) {
        ytProvided = true;
        if (d.youtubeUrl && d.youtubeUrl.trim().length > 0) {
          const yt = parseYouTubeInput(d.youtubeUrl);
          if (!yt) return reply.code(400).send({ error: "Invalid YouTube URL" });
          ytId = yt.videoId;
          ytStart = yt.startSec ?? null;
        }
      }

      try {
        const updated = await withRlsTx({ role: "platform_admin" }, async (db) => {
          const res = await db.query(
            `UPDATE exercises
             SET slug = COALESCE($2, slug),
                 name = COALESCE($3, name),
                 category = COALESCE($4, category),
                 primary_muscles = COALESCE($5, primary_muscles),
                 secondary_muscles = COALESCE($6, secondary_muscles),
                 equipment = CASE WHEN $7::boolean THEN $8 ELSE equipment END,
                 thumbnail_key = CASE WHEN $9::boolean THEN $10 ELSE thumbnail_key END,
                 poster_key = CASE WHEN $11::boolean THEN $12 ELSE poster_key END,
                 demo_video_key = CASE WHEN $13::boolean THEN $14 ELSE demo_video_key END,
                 demo_video_webm_key = CASE WHEN $15::boolean THEN $16 ELSE demo_video_webm_key END,
                 female_thumbnail_key = CASE WHEN $17::boolean THEN $18 ELSE female_thumbnail_key END,
                 female_poster_key = CASE WHEN $19::boolean THEN $20 ELSE female_poster_key END,
                 female_demo_video_key = CASE WHEN $21::boolean THEN $22 ELSE female_demo_video_key END,
                 female_demo_video_webm_key = CASE WHEN $23::boolean THEN $24 ELSE female_demo_video_webm_key END,
                 youtube_video_id = CASE WHEN $25::boolean THEN $26 ELSE youtube_video_id END,
                 youtube_start_sec = CASE WHEN $25::boolean THEN $27 ELSE youtube_start_sec END,
                 instructions = CASE WHEN $28::boolean THEN $29 ELSE instructions END,
                 default_metrics = COALESCE($30, default_metrics),
                 is_published = COALESCE($31, is_published)
             WHERE id = $1 AND trainer_id IS NULL
             RETURNING *`,
            [
              req.params.id,
              d.slug ?? null,
              d.name ?? null,
              d.category ?? null,
              d.primaryMuscles ?? null,
              d.secondaryMuscles ?? null,
              d.equipment !== undefined,
              d.equipment || null,
              d.thumbnailKey !== undefined,
              d.thumbnailKey || null,
              d.posterKey !== undefined,
              d.posterKey || null,
              d.demoVideoKey !== undefined,
              d.demoVideoKey || null,
              d.demoVideoWebmKey !== undefined,
              d.demoVideoWebmKey || null,
              d.femaleThumbnailKey !== undefined,
              d.femaleThumbnailKey || null,
              d.femalePosterKey !== undefined,
              d.femalePosterKey || null,
              d.femaleDemoVideoKey !== undefined,
              d.femaleDemoVideoKey || null,
              d.femaleDemoVideoWebmKey !== undefined,
              d.femaleDemoVideoWebmKey || null,
              ytProvided,
              ytId,
              ytStart,
              d.instructions !== undefined,
              d.instructions || null,
              d.defaultMetrics ?? null,
              d.isPublished ?? null,
            ]
          );
          return res.rows[0] ?? null;
        });
        if (!updated) return reply.code(404).send({ error: "Global exercise not found" });
        return reply.send({ exercise: enrichExerciseRow(updated) });
      } catch (err: unknown) {
        if ((err as { code?: string }).code === "23505") {
          return reply.code(409).send({ error: "Another global exercise already uses that slug" });
        }
        throw err;
      }
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/api/platform/library/exercises/:id",
    adminOnly,
    async (req, reply) => {
      try {
        const deleted = await withRlsTx({ role: "platform_admin" }, async (db) => {
          const res = await db.query(
            `DELETE FROM exercises WHERE id = $1 AND trainer_id IS NULL RETURNING id`,
            [req.params.id]
          );
          return res.rowCount ?? 0;
        });
        if (!deleted) return reply.code(404).send({ error: "Global exercise not found" });
        return reply.send({ ok: true });
      } catch (err: unknown) {
        if ((err as { code?: string }).code === "23503") {
          return reply.code(409).send({
            error:
              "This exercise is referenced in existing trainer workouts or client logs. Unpublish it instead of deleting.",
          });
        }
        throw err;
      }
    }
  );

  // Generate Presigned S3/R2 PUT URL for uploading animation videos / thumbnails
  app.post("/api/platform/library/exercises/upload-url", adminOnly, async (req, reply) => {
    const parsed = UploadUrlSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid upload request", details: parsed.error.flatten() });
    }
    const { exerciseSlug, version, gender, assetType } = parsed.data;
    const asset = ASSET_MAP[assetType];
    const objectKey =
      gender === "female"
        ? `exercises/${exerciseSlug}/female/${version}/${asset.filename}`
        : `exercises/${exerciseSlug}/${version}/${asset.filename}`;
    try {
      const presigned = await createExerciseMediaUploadUrl({
        objectKey,
        contentType: asset.contentType,
      });
      return reply.send(presigned);
    } catch (err) {
      return reply.code(501).send({ error: (err as Error).message });
    }
  });

  // ============================================================
  // 3b. TRAINER CUSTOM EXERCISE SUBMISSIONS -> GLOBAL DB APPROVAL
  // ============================================================
  app.get("/api/platform/library/submissions", adminOnly, async (_req, reply) => {
    const submissions = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query(
        `SELECT e.*, t.business_name AS trainer_business_name, t.slug AS trainer_slug
         FROM exercises e
         LEFT JOIN trainers t ON t.id = COALESCE(e.submitted_by_trainer_id, e.trainer_id)
         WHERE e.trainer_id IS NOT NULL AND e.submitted_for_global = TRUE
         ORDER BY e.submitted_at DESC NULLS LAST, e.created_at DESC`
      );
      return res.rows.map((r) => ({
        ...enrichExerciseRow(r),
        trainerBusinessName: r.trainer_business_name ?? "Trainer",
        trainerSlug: r.trainer_slug ?? "",
        submittedAt: r.submitted_at ?? r.created_at,
      }));
    });
    return reply.send({ submissions });
  });

  app.post<{ Params: { id: string } }>(
    "/api/platform/library/submissions/:id/approve",
    adminOnly,
    async (req, reply) => {
      const promoted = await withRlsTx({ role: "platform_admin" }, async (db) => {
        const existing = await db.query<{ id: string; name: string; slug: string }>(
          `SELECT id, name, slug FROM exercises WHERE id = $1 AND trainer_id IS NOT NULL`,
          [req.params.id]
        );
        if (existing.rowCount === 0) return null;

        // Clean slug if needed while avoiding collisions with existing global exercises
        const baseSlug = slugify(existing.rows[0].name);
        const dupRes = await db.query(
          `SELECT 1 FROM exercises WHERE trainer_id IS NULL AND slug = $1 AND id <> $2`,
          [baseSlug, req.params.id]
        );
        const finalSlug = dupRes.rowCount && dupRes.rowCount > 0 ? existing.rows[0].slug : baseSlug;

        const res = await db.query(
          `UPDATE exercises
           SET trainer_id = NULL,
               slug = $2,
               is_published = TRUE,
               submitted_for_global = FALSE
           WHERE id = $1
           RETURNING *`,
          [req.params.id, finalSlug]
        );
        return res.rows[0] ? enrichExerciseRow(res.rows[0]) : null;
      });
      if (!promoted) return reply.code(404).send({ error: "Submitted exercise not found" });
      return reply.send({ exercise: promoted });
    }
  );

  app.post<{ Params: { id: string } }>(
    "/api/platform/library/submissions/:id/dismiss",
    adminOnly,
    async (req, reply) => {
      const updated = await withRlsTx({ role: "platform_admin" }, async (db) => {
        const res = await db.query(
          `UPDATE exercises
           SET submitted_for_global = FALSE
           WHERE id = $1 AND trainer_id IS NOT NULL
           RETURNING id`,
          [req.params.id]
        );
        return res.rowCount ?? 0;
      });
      if (!updated) return reply.code(404).send({ error: "Submitted exercise not found" });
      return reply.send({ ok: true });
    }
  );

  // ============================================================
  // 3c. GEMINI AI EXERCISE AUTO-FILL & VEO CHARACTER ANIMATION STUDIO
  // ============================================================
  const trainerOrAdmin = { preHandler: [requireRole("trainer", "platform_admin")] };

  app.post("/api/ai/exercise-autofill", trainerOrAdmin, async (req, reply) => {
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(140),
        equipment: z.string().trim().max(80).nullable().optional(),
        category: z.string().trim().max(40).nullable().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Enter an exercise name first (at least 2 characters)." });
    }
    if (!isGeminiConfigured()) {
      return reply.code(501).send({
        error: "GEMINI_API_KEY is not configured yet. Add GEMINI_API_KEY=... to your server .env and restart the API.",
      });
    }
    try {
      const suggestion = await autofillExerciseWithGemini(parsed.data);
      return reply.send({ suggestion });
    } catch (err) {
      req.log.error({ err }, "[ai/generate-video] Veo generation failed");
      return reply.code(502).send({ error: (err as Error).message });
    }
  });

  // Platform Admin: Get/Update saved Male & Female Character Style images + Master Veo Prompt
  app.get("/api/platform/ai/animation-config", adminOnly, async (_req, reply) => {
    const cfg = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query<{ ai_animation_config: Record<string, unknown> }>(
        `SELECT ai_animation_config FROM platform_settings WHERE id = 1`
      );
      return res.rows[0]?.ai_animation_config ?? {};
    });
    const maleKey = typeof cfg.maleCharacterKey === "string" ? cfg.maleCharacterKey : null;
    const femaleKey = typeof cfg.femaleCharacterKey === "string" ? cfg.femaleCharacterKey : null;
    return reply.send({
      geminiConfigured: isGeminiConfigured(),
      textModel: config.GEMINI_TEXT_MODEL,
      veoModel: getActiveVideoModel(),
      config: {
        maleCharacterKey: maleKey,
        maleCharacterUrl: resolveCdnUrl(maleKey),
        femaleCharacterKey: femaleKey,
        femaleCharacterUrl: resolveCdnUrl(femaleKey),
        promptTemplate:
          typeof cfg.promptTemplate === "string"
            ? cfg.promptTemplate
            : "Clean studio fitness exercise demonstration on a pure solid white #FFFFFF background. The athletic character performs {{exerciseName}} ({{equipment}}) with textbook biomechanics and smooth controlled tempo.",
        aspectRatio: cfg.aspectRatio === "9:16" ? "9:16" : "16:9",
        durationSeconds: typeof cfg.durationSeconds === "number" ? cfg.durationSeconds : 6,
      },
    });
  });

  app.put("/api/platform/ai/animation-config", adminOnly, async (req, reply) => {
    const parsed = z
      .object({
        maleCharacterKey: z.string().trim().max(500).nullable().optional(),
        femaleCharacterKey: z.string().trim().max(500).nullable().optional(),
        promptTemplate: z.string().trim().min(10).max(2000).optional(),
        aspectRatio: z.enum(["16:9", "9:16"]).optional(),
        durationSeconds: z.number().int().min(4).max(8).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid AI animation config", details: parsed.error.flatten() });
    }
    const updated = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const curRes = await db.query<{ ai_animation_config: Record<string, unknown> }>(
        `SELECT ai_animation_config FROM platform_settings WHERE id = 1`
      );
      const merged = { ...(curRes.rows[0]?.ai_animation_config ?? {}), ...parsed.data };
      await db.query(
        `UPDATE platform_settings SET ai_animation_config = $1::jsonb, updated_at = now() WHERE id = 1`,
        [JSON.stringify(merged)]
      );
      return merged;
    });
    return reply.send({
      config: {
        ...updated,
        maleCharacterUrl: resolveCdnUrl(typeof updated.maleCharacterKey === "string" ? updated.maleCharacterKey : null),
        femaleCharacterUrl: resolveCdnUrl(typeof updated.femaleCharacterKey === "string" ? updated.femaleCharacterKey : null),
      },
    });
  });

  app.post("/api/platform/ai/character-upload-url", adminOnly, async (req, reply) => {
    const parsed = z
      .object({
        gender: z.enum(["male", "female"]),
        contentType: z.enum(["image/png", "image/jpeg", "image/webp"]).default("image/png"),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid character upload request" });
    }
    const ext =
      parsed.data.contentType === "image/jpeg"
        ? "jpg"
        : parsed.data.contentType === "image/webp"
          ? "webp"
          : "png";
    const objectKey = `ai-characters/${parsed.data.gender}-v${Math.floor(Date.now() / 1000)}.${ext}`;
    try {
      const presigned = await createExerciseMediaUploadUrl({
        objectKey,
        contentType: parsed.data.contentType,
      });
      return reply.send(presigned);
    } catch (err) {
      return reply.code(501).send({ error: (err as Error).message });
    }
  });

  // In-memory tracker for active AI video generation operations (Interactions API or Veo)
  const veoJobs = new Map<
    string,
    {
      id: string;
      operationName: string;
      provider: "interactions" | "veo";
      immediateResult?: VeoPollResult;
      exerciseId: string | null;
      exerciseSlug: string;
      gender: "male" | "female";
      prompt: string;
      status: "running" | "completed" | "failed";
      error?: string;
      objectKey?: string;
      cdnUrl?: string;
      thumbKey?: string | null;
      thumbUrl?: string | null;
    }
  >();

  // Same-origin proxy for Platform Admin to capture thumbnails from S3/CDN exercise videos without CORS canvas taint
  app.get<{ Querystring: { key?: string } }>(
    "/api/platform/library/media-proxy",
    adminOnly,
    async (req, reply) => {
      const key = (req.query.key ?? "").trim();
      if (
        !key ||
        key.includes("..") ||
        !/^exercises\/[a-zA-Z0-9/_-]+\.(mp4|webm|mov)$/i.test(key)
      ) {
        return reply.code(400).send({ error: "Invalid exercise video key" });
      }
      try {
        const fetched = await fetchBufferFromS3(key);
        return reply
          .header("Content-Type", fetched.contentType || "video/mp4")
          .header("Cache-Control", "private, max-age=300")
          .send(fetched.buffer);
      } catch {
        const cdnUrl = resolveCdnUrl(key);
        if (!cdnUrl) return reply.code(404).send({ error: "Video not found" });
        const resp = await fetch(cdnUrl);
        if (!resp.ok) return reply.code(404).send({ error: "Video not found" });
        const buf = Buffer.from(await resp.arrayBuffer());
        return reply
          .header("Content-Type", resp.headers.get("content-type") || "video/mp4")
          .header("Cache-Control", "private, max-age=300")
          .send(buf);
      }
    }
  );

  app.post("/api/platform/ai/generate-video", adminOnly, async (req, reply) => {
    const parsed = z
      .object({
        exerciseId: z.string().uuid().nullable().optional(),
        exerciseName: z.string().trim().min(2).max(140),
        exerciseSlug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/),
        equipment: z.string().trim().max(80).nullable().optional(),
        instructions: z.string().trim().max(4000).nullable().optional(),
        gender: z.enum(["male", "female"]).default("male"),
        customPrompt: z.string().trim().max(2000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid video generation payload", details: parsed.error.flatten() });
    }
    if (!isGeminiVideoConfigured()) {
      return reply.code(501).send({
        error: "GEMINI_VIDEO_KEY (or GEMINI_API_KEY) is not configured in .env on the server.",
      });
    }

    const aiCfg = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query<{ ai_animation_config: Record<string, unknown> }>(
        `SELECT ai_animation_config FROM platform_settings WHERE id = 1`
      );
      return res.rows[0]?.ai_animation_config ?? {};
    });

    const template =
      parsed.data.customPrompt ||
      (typeof aiCfg.promptTemplate === "string"
        ? aiCfg.promptTemplate
        : "Clean studio fitness demonstration on solid white background of {{exerciseName}}.");
    const prompt = renderAnimationPrompt(template, {
      exerciseName: parsed.data.exerciseName,
      equipment: parsed.data.equipment,
      instructions: parsed.data.instructions,
      gender: parsed.data.gender,
    });

    // Load saved character reference image from S3 if configured for this gender
    const charKey =
      parsed.data.gender === "female"
        ? (typeof aiCfg.femaleCharacterKey === "string" ? aiCfg.femaleCharacterKey : null)
        : (typeof aiCfg.maleCharacterKey === "string" ? aiCfg.maleCharacterKey : null);
    let refBase64: string | null = null;
    let refMime: string | null = null;
    if (charKey) {
      try {
        const fetched = await fetchBufferFromS3(charKey);
        refBase64 = fetched.buffer.toString("base64");
        refMime = fetched.contentType;
      } catch {
        // Fallback: try fetching via public CDN URL if S3 GetObject isn't granted
        const cdnUrl = resolveCdnUrl(charKey);
        if (cdnUrl) {
          const resp = await fetch(cdnUrl);
          if (resp.ok) {
            refBase64 = Buffer.from(await resp.arrayBuffer()).toString("base64");
            refMime = resp.headers.get("content-type") || "image/png";
          }
        }
      }
    }

    try {
      const started = await startVeoVideoGeneration({
        prompt,
        referenceImageBase64: refBase64,
        referenceImageMimeType: refMime,
        aspectRatio: aiCfg.aspectRatio === "9:16" ? "9:16" : "16:9",
        durationSeconds: typeof aiCfg.durationSeconds === "number" ? aiCfg.durationSeconds : 6,
      });

      const jobId = `vid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      veoJobs.set(jobId, {
        id: jobId,
        operationName: started.operationName,
        provider: started.provider,
        immediateResult: started.immediateResult,
        exerciseId: parsed.data.exerciseId ?? null,
        exerciseSlug: parsed.data.exerciseSlug,
        gender: parsed.data.gender,
        prompt,
        status: "running",
      });

      return reply.code(202).send({
        jobId,
        status: "running",
        provider: started.provider,
        model: getActiveVideoModel(),
        usedCharacterReference: Boolean(refBase64),
        prompt,
      });
    } catch (err) {
      req.log.error({ err }, "[ai/generate-video] Video generation failed");
      return reply.code(502).send({ error: (err as Error).message });
    }
  });

  app.get<{ Params: { jobId: string } }>("/api/platform/ai/video-jobs/:jobId", adminOnly, async (req, reply) => {
    const job = veoJobs.get(req.params.jobId);
    if (!job) return reply.code(404).send({ error: "Video generation job not found" });
    if (job.status !== "running") {
      return reply.send(job);
    }

    try {
      const poll = job.immediateResult ?? (await pollVeoOperation(job.operationName, job.provider));
      job.immediateResult = undefined;
      if (!poll.done) {
        return reply.send(job);
      }
      if (poll.error) {
        job.status = "failed";
        job.error = poll.error;
        return reply.send(job);
      }

      const mp4Buffer = await downloadVeoVideoBuffer(poll);
      const version = `v${Math.floor(Date.now() / 1000)}`;
      const objectKey =
        job.gender === "female"
          ? `exercises/${job.exerciseSlug}/female/${version}/demo.mp4`
          : `exercises/${job.exerciseSlug}/${version}/demo.mp4`;

      const uploaded = await uploadBufferToS3({
        objectKey,
        body: mp4Buffer,
        contentType: "video/mp4",
      });

      // Automatically extract & upload a 1st-frame thumbnail + poster via ffmpeg when installed
      let thumbUploaded: { objectKey: string; cdnUrl: string } | null = null;
      const thumbBuf = await extractThumbnailFromMp4Buffer(mp4Buffer);
      if (thumbBuf) {
        const thumbKey =
          job.gender === "female"
            ? `exercises/${job.exerciseSlug}/female/${version}/thumb.png`
            : `exercises/${job.exerciseSlug}/${version}/thumb.png`;
        try {
          thumbUploaded = await uploadBufferToS3({
            objectKey: thumbKey,
            body: thumbBuf,
            contentType: "image/png",
          });
        } catch {
          thumbUploaded = null;
        }
      }

      if (job.exerciseId) {
        await withRlsTx({ role: "platform_admin" }, async (db) => {
          if (job.gender === "female") {
            await db.query(
              `UPDATE exercises
               SET female_demo_video_key = $2,
                   female_thumbnail_key = COALESCE($3, female_thumbnail_key),
                   female_poster_key = COALESCE($3, female_poster_key)
               WHERE id = $1 AND trainer_id IS NULL`,
              [job.exerciseId, uploaded.objectKey, thumbUploaded?.objectKey ?? null]
            );
          } else {
            await db.query(
              `UPDATE exercises
               SET demo_video_key = $2,
                   thumbnail_key = COALESCE($3, thumbnail_key),
                   poster_key = COALESCE($3, poster_key)
               WHERE id = $1 AND trainer_id IS NULL`,
              [job.exerciseId, uploaded.objectKey, thumbUploaded?.objectKey ?? null]
            );
          }
        });
      }

      job.status = "completed";
      job.objectKey = uploaded.objectKey;
      job.cdnUrl = uploaded.cdnUrl;
      job.thumbKey = thumbUploaded?.objectKey ?? null;
      job.thumbUrl = thumbUploaded?.cdnUrl ?? null;
      return reply.send(job);
    } catch (err) {
      job.status = "failed";
      job.error = (err as Error).message;
      return reply.send(job);
    }
  });

  // ============================================================
  // 4. GLOBAL GOAL CATEGORIES & STARTER HABIT TEMPLATES
  // ============================================================
  app.get("/api/platform/goal-categories", adminOnly, async (_req, reply) => {
    const data = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const [cats, templates] = await Promise.all([
        db.query(
          `SELECT * FROM goal_categories WHERE trainer_id IS NULL ORDER BY sort_order ASC, name ASC`
        ),
        db.query(
          `SELECT ht.*, gc.name AS category_name
           FROM habit_templates ht
           LEFT JOIN goal_categories gc ON gc.id = ht.category_id
           WHERE ht.trainer_id IS NULL
           ORDER BY gc.sort_order ASC NULLS LAST, ht.title ASC`
        ),
      ]);
      return { categories: cats.rows, habitTemplates: templates.rows };
    });
    return reply.send(data);
  });

  app.post("/api/platform/goal-categories", adminOnly, async (req, reply) => {
    const parsed = GoalCategoryInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid goal category payload", details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const slug = d.slug || slugify(d.name);
    try {
      const category = await withRlsTx({ role: "platform_admin" }, async (db) => {
        const res = await db.query(
          `INSERT INTO goal_categories (
             trainer_id, slug, name, description, icon_key, default_unit, default_target, sort_order, is_active
           ) VALUES (NULL, $1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING *`,
          [
            slug,
            d.name,
            d.description ?? null,
            d.iconKey,
            d.defaultUnit ?? null,
            d.defaultTarget ?? null,
            d.sortOrder,
            d.isActive,
          ]
        );
        return res.rows[0];
      });
      return reply.code(201).send({ category });
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "23505") {
        return reply.code(409).send({ error: "A goal category with this slug already exists" });
      }
      throw err;
    }
  });

  app.put<{ Params: { id: string } }>(
    "/api/platform/goal-categories/:id",
    adminOnly,
    async (req, reply) => {
      const parsed = GoalCategoryInputSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid goal category update", details: parsed.error.flatten() });
      }
      const d = parsed.data;
      try {
        const category = await withRlsTx({ role: "platform_admin" }, async (db) => {
          const res = await db.query(
            `UPDATE goal_categories
             SET slug = COALESCE($2, slug),
                 name = COALESCE($3, name),
                 description = CASE WHEN $4::boolean THEN $5 ELSE description END,
                 icon_key = COALESCE($6, icon_key),
                 default_unit = CASE WHEN $7::boolean THEN $8 ELSE default_unit END,
                 default_target = CASE WHEN $9::boolean THEN $10 ELSE default_target END,
                 sort_order = COALESCE($11, sort_order),
                 is_active = COALESCE($12, is_active),
                 updated_at = now()
             WHERE id = $1 AND trainer_id IS NULL
             RETURNING *`,
            [
              req.params.id,
              d.slug ?? null,
              d.name ?? null,
              d.description !== undefined,
              d.description ?? null,
              d.iconKey ?? null,
              d.defaultUnit !== undefined,
              d.defaultUnit ?? null,
              d.defaultTarget !== undefined,
              d.defaultTarget ?? null,
              d.sortOrder ?? null,
              d.isActive ?? null,
            ]
          );
          return res.rows[0] ?? null;
        });
        if (!category) return reply.code(404).send({ error: "Goal category not found" });
        return reply.send({ category });
      } catch (err: unknown) {
        if ((err as { code?: string }).code === "23505") {
          return reply.code(409).send({ error: "Another goal category already uses that slug" });
        }
        throw err;
      }
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/api/platform/goal-categories/:id",
    adminOnly,
    async (req, reply) => {
      const deleted = await withRlsTx({ role: "platform_admin" }, async (db) => {
        const res = await db.query(
          `DELETE FROM goal_categories WHERE id = $1 AND trainer_id IS NULL RETURNING id`,
          [req.params.id]
        );
        return res.rowCount ?? 0;
      });
      if (!deleted) return reply.code(404).send({ error: "Goal category not found" });
      return reply.send({ ok: true });
    }
  );

  app.post("/api/platform/habit-templates", adminOnly, async (req, reply) => {
    const parsed = HabitTemplateInputSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid habit template payload", details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const template = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query(
        `INSERT INTO habit_templates (
           trainer_id, category_id, title, icon_key, target_value, unit, frequency, default_coach_cue, is_active
         ) VALUES (NULL, $1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          d.categoryId ?? null,
          d.title,
          d.iconKey,
          d.targetValue,
          d.unit,
          d.frequency,
          d.defaultCoachCue ?? null,
          d.isActive,
        ]
      );
      return res.rows[0];
    });
    return reply.code(201).send({ template });
  });

  app.put<{ Params: { id: string } }>(
    "/api/platform/habit-templates/:id",
    adminOnly,
    async (req, reply) => {
      const parsed = HabitTemplateInputSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "Invalid habit template update", details: parsed.error.flatten() });
      }
      const d = parsed.data;
      const template = await withRlsTx({ role: "platform_admin" }, async (db) => {
        const res = await db.query(
          `UPDATE habit_templates
           SET category_id = CASE WHEN $2::boolean THEN $3 ELSE category_id END,
               title = COALESCE($4, title),
               icon_key = COALESCE($5, icon_key),
               target_value = COALESCE($6, target_value),
               unit = COALESCE($7, unit),
               frequency = COALESCE($8, frequency),
               default_coach_cue = CASE WHEN $9::boolean THEN $10 ELSE default_coach_cue END,
               is_active = COALESCE($11, is_active),
               updated_at = now()
           WHERE id = $1 AND trainer_id IS NULL
           RETURNING *`,
          [
            req.params.id,
            d.categoryId !== undefined,
            d.categoryId ?? null,
            d.title ?? null,
            d.iconKey ?? null,
            d.targetValue ?? null,
            d.unit ?? null,
            d.frequency ?? null,
            d.defaultCoachCue !== undefined,
            d.defaultCoachCue ?? null,
            d.isActive ?? null,
          ]
        );
        return res.rows[0] ?? null;
      });
      if (!template) return reply.code(404).send({ error: "Habit template not found" });
      return reply.send({ template });
    }
  );

  app.delete<{ Params: { id: string } }>(
    "/api/platform/habit-templates/:id",
    adminOnly,
    async (req, reply) => {
      const deleted = await withRlsTx({ role: "platform_admin" }, async (db) => {
        const res = await db.query(
          `DELETE FROM habit_templates WHERE id = $1 AND trainer_id IS NULL RETURNING id`,
          [req.params.id]
        );
        return res.rowCount ?? 0;
      });
      if (!deleted) return reply.code(404).send({ error: "Habit template not found" });
      return reply.send({ ok: true });
    }
  );
}
