import {
  deriveBrandTokens,
  type TenantBootstrap,
  type TrainerLandingConfig,
} from "@trainengine/shared";
import type { FastifyRequest } from "fastify";
import { config } from "../config.js";
import { withRlsTx } from "../db/pool.js";

const CACHE_TTL_MS = 60_000;
const tenantCache = new Map<string, { value: TenantBootstrap; expiresAt: number }>();

export function invalidateTenantCache(hostnameOrTrainerId?: string) {
  if (!hostnameOrTrainerId) {
    tenantCache.clear();
    return;
  }
  for (const [host, entry] of tenantCache.entries()) {
    if (host === hostnameOrTrainerId || entry.value.trainerId === hostnameOrTrainerId) {
      tenantCache.delete(host);
    }
  }
}

export function normalizeHost(rawHost: string | undefined): string {
  if (!rawHost) return config.PLATFORM_DOMAIN;
  // Strip port (e.g. localhost:4000 -> localhost) and lowercase
  const host = rawHost.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "");
  if (
    config.NODE_ENV !== "production" &&
    (host === "localhost" || host === "127.0.0.1")
  ) {
    return config.DEV_DEFAULT_HOST_MODE === "platform"
      ? config.PLATFORM_DOMAIN
      : config.DEV_DEFAULT_HOST_MODE.toLowerCase();
  }
  return host;
}

const DEFAULT_PLATFORM_TOKENS = deriveBrandTokens("#34D399", "#11C28A");

export function buildPlatformTenant(hostname: string): TenantBootstrap {
  return {
    mode: "platform",
    hostname,
    trainerId: null,
    slug: null,
    brandName: "TrainEngine",
    logoUrl: "/brand/trainengine-dark.svg",
    logoLightUrl: "/brand/trainengine-light.svg",
    iconUrl: "/brand/trainengine-sq-dark.svg",
    iconLightUrl: "/brand/trainengine-sq-light.svg",
    faviconUrl: "/brand/trainengine-sq-dark.svg",
    heroBannerUrl: null,
    websiteTheme: "dark",
    allowThemeToggle: true,
    showPoweredBy: false,
    allowSelfSignup: false,
    landingEnabled: false,
    landing: {},
    tokens: DEFAULT_PLATFORM_TOKENS,
  };
}

export async function resolveTenantByHost(rawHost: string | undefined): Promise<TenantBootstrap | null> {
  const hostname = normalizeHost(rawHost);

  if (hostname === config.PLATFORM_DOMAIN || hostname === `www.${config.PLATFORM_DOMAIN}`) {
    return buildPlatformTenant(hostname);
  }

  if (hostname === config.AUTH_DOMAIN) {
    return {
      ...buildPlatformTenant(hostname),
      mode: "auth",
    };
  }

  const cached = tenantCache.get(hostname);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const resolved = await withRlsTx({ role: "public" }, async (db) => {
    const res = await db.query<{
      trainer_id: string;
      slug: string;
      allow_self_signup: boolean;
      brand_name: string;
      logo_url: string | null;
      logo_light_url: string | null;
      icon_url: string | null;
      icon_light_url: string | null;
      favicon_url: string | null;
      hero_banner_url: string | null;
      website_theme: "dark" | "light" | "system" | null;
      allow_theme_toggle: boolean | null;
      primary_color_hex: string;
      header_gradient_end_hex: string | null;
      show_powered_by: boolean;
      landing_enabled: boolean;
      landing_config: TrainerLandingConfig | null;
    }>(
      `SELECT
         t.id AS trainer_id,
         t.slug,
         t.allow_self_signup,
         b.brand_name,
         b.logo_url,
         b.logo_light_url,
         b.icon_url,
         b.icon_light_url,
         b.favicon_url,
         b.hero_banner_url,
         b.website_theme,
         b.allow_theme_toggle,
         b.primary_color_hex,
         b.header_gradient_end_hex,
         b.show_powered_by,
         b.landing_enabled,
         b.landing_config
       FROM trainer_domains d
       JOIN trainers t ON t.id = d.trainer_id
       JOIN trainer_branding b ON b.trainer_id = t.id
       WHERE d.hostname = $1
         AND t.status = 'active'
       LIMIT 1`,
      [hostname]
    );
    return res.rows[0] ?? null;
  });

  if (!resolved) return null;

  const tenant: TenantBootstrap = {
    mode: "trainer",
    hostname,
    trainerId: resolved.trainer_id,
    slug: resolved.slug,
    brandName: resolved.brand_name,
    logoUrl: resolved.logo_url,
    logoLightUrl: resolved.logo_light_url,
    iconUrl: resolved.icon_url,
    iconLightUrl: resolved.icon_light_url,
    faviconUrl: resolved.favicon_url,
    heroBannerUrl: resolved.hero_banner_url,
    websiteTheme: resolved.website_theme ?? "dark",
    allowThemeToggle: resolved.allow_theme_toggle ?? true,
    showPoweredBy: resolved.show_powered_by,
    allowSelfSignup: resolved.allow_self_signup,
    landingEnabled: Boolean(resolved.landing_enabled),
    landing: resolved.landing_config ?? {},
    tokens: deriveBrandTokens(resolved.primary_color_hex, resolved.header_gradient_end_hex),
  };

  tenantCache.set(hostname, { value: tenant, expiresAt: Date.now() + CACHE_TTL_MS });
  return tenant;
}

export function extractRequestHost(req: FastifyRequest): string | undefined {
  if (config.NODE_ENV !== "production" && typeof req.headers["x-dev-host"] === "string") {
    return req.headers["x-dev-host"];
  }
  return req.headers.host;
}
