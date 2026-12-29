import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import multipart from "@fastify/multipart";
import Fastify from "fastify";
import { config } from "./config.js";
import { loadSessionUser } from "./middleware/auth.js";
import {
  getPlatformMaintenanceState,
  renderMaintenanceHtml,
} from "./middleware/maintenance.js";
import { extractRequestHost, resolveTenantByHost } from "./middleware/tenant.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerClientRoutes } from "./routes/client.js";
import { registerExternalApiRoutes } from "./routes/externalApi.js";
import { registerHtmlEntryRoute } from "./routes/htmlEntry.js";
import { registerPlatformRoutes } from "./routes/platform.js";
import { registerPublicRoutes } from "./routes/public.js";
import { registerTideBackendRoutes } from "./routes/tideBackend.js";
import { registerTrainerRoutes } from "./routes/trainer.js";

export async function buildApp(opts: { logger?: boolean } = {}) {
  const app = Fastify({
    logger: opts.logger ?? config.NODE_ENV !== "test",
    trustProxy: true,
    bodyLimit: 8 * 1024 * 1024,
  });

  await app.register(cookie, { secret: config.SESSION_SECRET });
  await app.register(multipart, { limits: { fileSize: 25 * 1024 * 1024 } });
  // Parse application/x-www-form-urlencoded (required for Apple Sign-In response_mode=form_post)
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_req, body, done) => {
    try {
      const parsed: Record<string, string> = {};
      for (const [k, v] of new URLSearchParams(body as string).entries()) {
        parsed[k] = v;
      }
      done(null, parsed);
    } catch (err) {
      done(err as Error);
    }
  });
  await app.register(cors, {
    origin: true,
    credentials: true,
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-TrainEngine-Client",
      "X-API-Key",
      "X-Health-Sync-Token",
      "X-Dev-Host",
    ],
  });

  app.decorateRequest("tenant", null);
  app.decorateRequest("authUser", null);

  // Resolve white-label tenant from Host header, hydrate user session, and enforce Maintenance Light Switch
  app.addHook("onRequest", async (req, reply) => {
    const host = extractRequestHost(req);
    req.tenant = await resolveTenantByHost(host);
    req.authUser = await loadSessionUser(req);

    // Allow health, brand bootstrap, auth routes, and authenticated platform_admins during maintenance
    const urlPath = req.url.split("?")[0];
    const bypassPaths = ["/api/health", "/api/public/brand", "/api/public/manifest.webmanifest", "/api/internal/verify-domain"];
    const isAuthRoute =
      urlPath.startsWith("/api/auth/") ||
      urlPath.startsWith("/api/tide/google/callback") ||
      urlPath.startsWith("/media/public/");
    const isAdmin = req.authUser?.role === "platform_admin";

    if (!isAdmin && !isAuthRoute && !bypassPaths.includes(urlPath)) {
      const maint = await getPlatformMaintenanceState();
      if (maint.enabled) {
        if (urlPath.startsWith("/api/")) {
          return reply.code(503).send({
            error: "Site is currently in maintenance mode",
            maintenance: true,
            message: maint.message,
          });
        }
        return reply
          .code(503)
          .header("Content-Type", "text/html; charset=utf-8")
          .header("Retry-After", "300")
          .header("Cache-Control", "no-store")
          .send(renderMaintenanceHtml(req.tenant, maint.message));
      }
    }
  });

  await registerPublicRoutes(app);
  await registerAuthRoutes(app);
  await registerPlatformRoutes(app);
  await registerTrainerRoutes(app);
  await registerClientRoutes(app);
  await registerExternalApiRoutes(app);
  await registerTideBackendRoutes(app);
  await registerHtmlEntryRoute(app);

  return app;
}
