import { deriveBrandTokens, type DerivedBrandTokens, type TenantBootstrap } from "@trainengine/shared";
import fs from "node:fs/promises";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { config } from "../config.js";
import { renderNotFoundHtml } from "../middleware/maintenance.js";
import { extractRequestHost } from "../middleware/tenant.js";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildTenantHeadInjection(tenant: TenantBootstrap, effectiveTokens: DerivedBrandTokens): string {
  const tokens = effectiveTokens;
  const safeJson = JSON.stringify(tenant).replace(/</g, "\\u003c");
  return `
  <title>${escapeHtml(tenant.brandName)}</title>
  <link rel="manifest" href="/api/public/manifest.webmanifest?t=${encodeURIComponent(tokens.primary)}" crossorigin="use-credentials" />
  ${(tenant.faviconUrl || tenant.iconUrl || tenant.logoUrl) ? `<link rel="icon" href="${escapeHtml((tenant.faviconUrl || tenant.iconUrl || tenant.logoUrl)!)}" />` : ""}
  <meta name="theme-color" content="${escapeHtml(tokens.primary)}" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <style id="te-brand-vars">
    :root {
      --brand-primary: ${tokens.primary};
      --brand-primary-hover: ${tokens.primaryHover};
      --brand-primary-pressed: ${tokens.primaryPressed};
      --brand-primary-tint: ${tokens.primaryTint};
      --brand-primary-border: ${tokens.primaryBorder};
      --brand-on-primary: ${tokens.onPrimary};
      --brand-on-primary-tint: ${tokens.onPrimaryTint};
      --brand-primary-text: ${tokens.primaryText};
      --brand-header-gradient-start: ${tokens.headerGradientStart};
      --brand-header-gradient-end: ${tokens.headerGradientEnd};
    }
  </style>
  <script>window.__TENANT__ = ${safeJson};</script>`;
}

export async function registerHtmlEntryRoute(app: FastifyInstance) {
  let cachedTemplate: string | null = null;

  async function loadIndexHtml(): Promise<string | null> {
    if (cachedTemplate && config.NODE_ENV === "production") {
      return cachedTemplate;
    }
    try {
      const html = await fs.readFile(path.join(config.WEB_DIST_DIR, "index.html"), "utf8");
      cachedTemplate = html;
      return html;
    } catch {
      return null;
    }
  }

  // Catch-all non-API GET route for zero-flash tenant branding injection into the single React SPA
  app.setNotFoundHandler(async (req, reply) => {
    if (req.url.startsWith("/api/")) {
      return reply.code(404).send({ error: "API route not found" });
    }
    const tenant = req.tenant;
    if (!tenant) {
      return reply
        .code(404)
        .header("Content-Type", "text/html; charset=utf-8")
        .send(renderNotFoundHtml(null, extractRequestHost(req) ?? "unknown"));
    }

    const template = await loadIndexHtml();
    const effectiveTokens =
      req.authUser?.role === "client" && req.authUser.themeColorHex
        ? deriveBrandTokens(req.authUser.themeColorHex)
        : tenant.tokens;
    const headBlock = buildTenantHeadInjection(tenant, effectiveTokens);

    if (template) {
      const hydrated = template
        .replace(/<title>.*?<\/title>/i, "")
        .replace("</head>", `${headBlock}\n</head>`);
      return reply
        .code(200)
        .header("Content-Type", "text/html; charset=utf-8")
        .header("Cache-Control", "no-store")
        .send(hydrated);
    }

    // Helpful placeholder before apps/web is compiled
    return reply
      .code(200)
      .header("Content-Type", "text/html; charset=utf-8")
      .send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  ${headBlock}
</head>
<body style="margin:0;background:#111112;color:#F5F5F7;font-family:Inter,system-ui,sans-serif;display:grid;place-items:center;min-height:100vh">
  <div style="max-width:460px;padding:28px;border-radius:20px;background:#19191B;border:1px solid rgba(255,255,255,0.08)">
    <div style="display:inline-block;padding:4px 12px;border-radius:999px;background:var(--brand-primary-tint);color:var(--brand-primary);font-size:12px;font-weight:600">
      ${escapeHtml(tenant.mode.toUpperCase())} TENANT ACTIVE
    </div>
    <h1 style="margin:14px 0 6px">${escapeHtml(tenant.brandName)}</h1>
    <p style="color:#A1A1AA;margin:0 0 16px;font-size:14px">
      API is live on <code>${escapeHtml(tenant.hostname)}</code>. Build <code>apps/web</code> to serve the full React interface here.
    </p>
    <a href="/api/public/brand" style="display:inline-block;padding:10px 18px;border-radius:999px;background:var(--brand-primary);color:var(--brand-on-primary);text-decoration:none;font-weight:600;font-size:14px">
      Inspect Tenant JSON
    </a>
  </div>
</body>
</html>`);
  });
}
