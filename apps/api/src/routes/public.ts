import { normalizeHex } from "@trainengine/shared";
import fs from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { config } from "../config.js";
import { pool, withRlsTx } from "../db/pool.js";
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

  // Dynamic per-tenant (and per-client theme) PWA manifest so "Add to Home Screen" matches active theme color
  app.get("/api/public/manifest.webmanifest", async (req, reply) => {
    const tenant = req.tenant;
    if (!tenant) {
      return reply.code(404).send({ error: "Unknown domain" });
    }
    const clientHex =
      req.authUser?.role === "client" && req.authUser.themeColorHex
        ? normalizeHex(req.authUser.themeColorHex, tenant.tokens.primary)
        : null;
    const themeColor = clientHex ?? tenant.tokens.primary;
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
      .header("Cache-Control", clientHex ? "private, no-cache" : "public, max-age=300")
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
