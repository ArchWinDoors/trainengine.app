import {
  CreateExerciseSchema,
  CreateTrainerSchema,
  deriveBrandTokens,
  parseYouTubeInput,
} from "@trainengine/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import { withRlsTx } from "../db/pool.js";
import { hashPassword } from "../lib/crypto.js";
import { createExerciseMediaUploadUrl, resolveCdnUrl } from "../lib/s3.js";
import { requireRole } from "../middleware/auth.js";
import {
  getPlatformMaintenanceState,
  invalidateMaintenanceCache,
} from "../middleware/maintenance.js";
import { invalidateTenantCache } from "../middleware/tenant.js";

const UploadUrlSchema = z.object({
  exerciseSlug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/),
  version: z.string().trim().regex(/^v\d+$/).default("v1"),
  assetType: z.enum(["thumb", "poster", "demo_mp4", "demo_webm"]),
});

const ASSET_MAP = {
  thumb: { filename: "thumb.webp", contentType: "image/webp" },
  poster: { filename: "poster.webp", contentType: "image/webp" },
  demo_mp4: { filename: "demo.mp4", contentType: "video/mp4" },
  demo_webm: { filename: "demo.webm", contentType: "video/webm" },
} as const;

export async function registerPlatformRoutes(app: FastifyInstance) {
  const adminOnly = { preHandler: [requireRole("platform_admin")] };

  // Platform Maintenance Mode "Light Switch" (GET / PUT)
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

  // List all trainers + domains + client counts (Management Console)
  app.get("/api/platform/trainers", adminOnly, async (_req, reply) => {
    const trainers = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query(
        `SELECT
           t.id, t.slug, t.business_name, t.owner_email, t.status, t.allow_self_signup, t.created_at,
           b.brand_name, b.primary_color_hex, b.logo_url,
           COALESCE(
             json_agg(DISTINCT jsonb_build_object(
               'id', d.id, 'hostname', d.hostname, 'domainType', d.domain_type,
               'verificationStatus', d.verification_status, 'isPrimary', d.is_primary
             )) FILTER (WHERE d.id IS NOT NULL), '[]'
           ) AS domains,
           (SELECT COUNT(*)::int FROM users u WHERE u.trainer_id = t.id AND u.role = 'client' AND u.is_active) AS client_count
         FROM trainers t
         LEFT JOIN trainer_branding b ON b.trainer_id = t.id
         LEFT JOIN trainer_domains d ON d.trainer_id = t.id
         GROUP BY t.id, b.trainer_id
         ORDER BY t.created_at DESC`
      );
      return res.rows;
    });
    return reply.send({ trainers });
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

  // Update trainer status (suspend / activate)
  app.patch<{ Params: { id: string } }>("/api/platform/trainers/:id", adminOnly, async (req, reply) => {
    const schema = z.object({
      status: z.enum(["active", "suspended", "onboarding"]).optional(),
      allowSelfSignup: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid update payload" });
    }
    const updated = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query(
        `UPDATE trainers
         SET status = COALESCE($2, status),
             allow_self_signup = COALESCE($3, allow_self_signup),
             updated_at = now()
         WHERE id = $1
         RETURNING id, slug, business_name, status, allow_self_signup`,
        [req.params.id, parsed.data.status ?? null, parsed.data.allowSelfSignup ?? null]
      );
      return res.rows[0] ?? null;
    });
    if (!updated) return reply.code(404).send({ error: "Trainer not found" });
    invalidateTenantCache(req.params.id);
    return reply.send({ trainer: updated });
  });

  // Global Exercise Library (S3 + CloudFront CDN)
  app.get("/api/platform/library/exercises", adminOnly, async (_req, reply) => {
    const rows = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query(
        `SELECT * FROM exercises WHERE trainer_id IS NULL ORDER BY name ASC`
      );
      return res.rows.map((r) => ({
        ...r,
        thumbnailUrl: resolveCdnUrl(r.thumbnail_key),
        posterUrl: resolveCdnUrl(r.poster_key),
        demoVideoUrl: resolveCdnUrl(r.demo_video_key),
        demoVideoWebmUrl: resolveCdnUrl(r.demo_video_webm_key),
      }));
    });
    return reply.send({ exercises: rows });
  });

  app.post("/api/platform/library/exercises", adminOnly, async (req, reply) => {
    const parsed = CreateExerciseSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid exercise payload", details: parsed.error.flatten() });
    }
    const d = parsed.data;
    const slug =
      d.slug ||
      d.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    const yt = d.youtubeUrl ? parseYouTubeInput(d.youtubeUrl) : null;
    if (d.youtubeUrl && !yt) {
      return reply.code(400).send({ error: "Invalid YouTube URL" });
    }

    const created = await withRlsTx({ role: "platform_admin" }, async (db) => {
      const res = await db.query(
        `INSERT INTO exercises (
           trainer_id, slug, name, category, primary_muscles, secondary_muscles,
           equipment, thumbnail_key, poster_key, demo_video_key, demo_video_webm_key,
           youtube_video_id, youtube_start_sec, instructions, default_metrics
         ) VALUES (NULL, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         RETURNING *`,
        [
          slug,
          d.name,
          d.category,
          d.primaryMuscles,
          d.secondaryMuscles,
          d.equipment ?? null,
          d.thumbnailKey ?? null,
          d.posterKey ?? null,
          d.demoVideoKey ?? null,
          d.demoVideoWebmKey ?? null,
          yt?.videoId ?? null,
          yt?.startSec ?? null,
          d.instructions ?? null,
          d.defaultMetrics,
        ]
      );
      return res.rows[0];
    });
    return reply.code(201).send({
      exercise: {
        ...created,
        thumbnailUrl: resolveCdnUrl(created.thumbnail_key),
        posterUrl: resolveCdnUrl(created.poster_key),
        demoVideoUrl: resolveCdnUrl(created.demo_video_key),
      },
    });
  });

  // Generate Presigned S3 PUT URL for uploading animation videos / thumbnails directly to S3
  app.post("/api/platform/library/exercises/upload-url", adminOnly, async (req, reply) => {
    const parsed = UploadUrlSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid upload request", details: parsed.error.flatten() });
    }
    const { exerciseSlug, version, assetType } = parsed.data;
    const asset = ASSET_MAP[assetType];
    const objectKey = `exercises/${exerciseSlug}/${version}/${asset.filename}`;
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
}
