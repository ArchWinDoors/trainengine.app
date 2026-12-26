import { App as CapacitorApp } from "@capacitor/app";
import { Browser as CapacitorBrowser } from "@capacitor/browser";
import {
  deriveBrandTokens,
  type DerivedBrandTokens,
  type TenantBootstrap,
  type TrainerLandingConfig,
  type UserRole,
  type WebsiteThemeMode,
} from "@trainengine/shared";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch } from "../lib/api";
import {
  getNativeStudioHost,
  hydrateNativeStorage,
  initNativeShell,
  isNativeApp,
  resolveNativeMediaUrl,
  setNativeAuthToken,
  setNativeStudioHost,
} from "../lib/native";
import {
  getLastNativeHealthSync,
  isNativeHealthSyncEnabled,
  syncNativeHealthData,
} from "../lib/nativeHealth";

export interface SessionUser {
  id: string;
  trainerId: string | null;
  role: UserRole;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  themeColorHex?: string | null;
  sex?: "female" | "male" | null;
  deletionProtected?: boolean;
  isDemoTrainer?: boolean;
}

export interface MaintenanceInfo {
  enabled: boolean;
  message: string;
  updatedAt: string | null;
}

interface AppContextValue {
  tenant: TenantBootstrap | null;
  user: SessionUser | null;
  maintenance: MaintenanceInfo | null;
  loading: boolean;
  nativeStudioHost: string | null;
  selectNativeStudio: (host: string) => Promise<void>;
  clearNativeStudio: () => Promise<void>;
  refreshSession: () => Promise<void>;
  applyBrandTokens: (
    tokens: DerivedBrandTokens,
    brandName?: string,
    logoUrl?: string | null,
    extra?: {
      logoLightUrl?: string | null;
      iconUrl?: string | null;
      iconLightUrl?: string | null;
      heroBannerUrl?: string | null;
      websiteTheme?: WebsiteThemeMode;
      allowThemeToggle?: boolean;
      landingEnabled?: boolean;
      landing?: TrainerLandingConfig;
    }
  ) => void;
  updateUserPreferences: (patch: {
    avatarUrl?: string | null;
    themeColorHex?: string | null;
    sex?: "female" | "male" | null;
  }) => void;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

declare global {
  interface Window {
    __TENANT__?: TenantBootstrap;
  }
}

function updateMetaThemeColor(colorHex: string) {
  // Replace meta[name="theme-color"] so Android Chrome / Samsung One UI PWAs repaint system bars reliably
  const existing = document.querySelectorAll('meta[name="theme-color"]');
  if (existing.length === 1 && existing[0].getAttribute("content") === colorHex) {
    // Already up to date
  } else {
    existing.forEach((el) => el.remove());
    const meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    meta.setAttribute("content", colorHex);
    document.head.appendChild(meta);
  }

  // Keep the PWA manifest link in sync with the client's active theme color (with credentials)
  const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifestLink && !isNativeApp()) {
    const nextHref = `/api/public/manifest.webmanifest?t=${encodeURIComponent(colorHex)}`;
    if (manifestLink.getAttribute("href") !== nextHref) {
      manifestLink.setAttribute("href", nextHref);
      manifestLink.setAttribute("crossorigin", "use-credentials");
    }
  }
}

function writeCssBrandVars(tokens: DerivedBrandTokens) {
  const root = document.documentElement;
  root.style.setProperty("--brand-primary", tokens.primary);
  root.style.setProperty("--brand-primary-hover", tokens.primaryHover);
  root.style.setProperty("--brand-primary-pressed", tokens.primaryPressed);
  root.style.setProperty("--brand-primary-tint", tokens.primaryTint);
  root.style.setProperty("--brand-primary-border", tokens.primaryBorder);
  root.style.setProperty("--brand-on-primary", tokens.onPrimary);
  root.style.setProperty("--brand-on-primary-tint", tokens.onPrimaryTint ?? tokens.primary);
  root.style.setProperty("--brand-primary-text", tokens.primaryText ?? tokens.primary);
  root.style.setProperty("--brand-header-gradient-start", tokens.headerGradientStart);
  root.style.setProperty("--brand-header-gradient-end", tokens.headerGradientEnd);
  updateMetaThemeColor(tokens.primary);
}

function resolveEffectiveTokens(
  tenant: TenantBootstrap | null,
  user: SessionUser | null
): DerivedBrandTokens | null {
  if (user?.role === "client" && user.themeColorHex) {
    try {
      return deriveBrandTokens(user.themeColorHex);
    } catch {
      // Fallback to studio tokens if invalid hex
    }
  }
  return tenant?.tokens ?? null;
}

function normalizeTenantMedia(t: TenantBootstrap): TenantBootstrap {
  if (!isNativeApp()) return t;
  return {
    ...t,
    logoUrl: resolveNativeMediaUrl(t.logoUrl),
    logoLightUrl: resolveNativeMediaUrl(t.logoLightUrl),
    iconUrl: resolveNativeMediaUrl(t.iconUrl),
    iconLightUrl: resolveNativeMediaUrl(t.iconLightUrl),
    faviconUrl: resolveNativeMediaUrl(t.faviconUrl),
    heroBannerUrl: resolveNativeMediaUrl(t.heroBannerUrl),
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [tenant, setTenant] = useState<TenantBootstrap | null>(() => window.__TENANT__ ?? null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [maintenance, setMaintenance] = useState<MaintenanceInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [nativeStudioHost, setNativeStudioHostState] = useState<string | null>(() =>
    isNativeApp() ? getNativeStudioHost() : null
  );

  const applyBrandTokens = useCallback(
    (
      tokens: DerivedBrandTokens,
      brandName?: string,
      logoUrl?: string | null,
      extra?: {
        logoLightUrl?: string | null;
        iconUrl?: string | null;
        iconLightUrl?: string | null;
        heroBannerUrl?: string | null;
        websiteTheme?: WebsiteThemeMode;
        allowThemeToggle?: boolean;
        landingEnabled?: boolean;
        landing?: TrainerLandingConfig;
      }
    ) => {
      writeCssBrandVars(tokens);
      setTenant((prev) =>
        prev
          ? {
              ...prev,
              tokens,
              brandName: brandName ?? prev.brandName,
              logoUrl: logoUrl !== undefined ? logoUrl : prev.logoUrl,
              logoLightUrl: extra?.logoLightUrl !== undefined ? extra.logoLightUrl : prev.logoLightUrl,
              iconUrl: extra?.iconUrl !== undefined ? extra.iconUrl : prev.iconUrl,
              iconLightUrl: extra?.iconLightUrl !== undefined ? extra.iconLightUrl : prev.iconLightUrl,
              heroBannerUrl:
                extra?.heroBannerUrl !== undefined ? extra.heroBannerUrl : prev.heroBannerUrl,
              websiteTheme: extra?.websiteTheme !== undefined ? extra.websiteTheme : prev.websiteTheme,
              allowThemeToggle:
                extra?.allowThemeToggle !== undefined ? extra.allowThemeToggle : prev.allowThemeToggle,
              landingEnabled:
                extra?.landingEnabled !== undefined ? extra.landingEnabled : prev.landingEnabled,
              landing: extra?.landing !== undefined ? extra.landing : prev.landing,
            }
          : prev
      );
      if (brandName) document.title = brandName;
    },
    []
  );

  const updateUserPreferences = useCallback(
    (patch: { avatarUrl?: string | null; themeColorHex?: string | null; sex?: "female" | "male" | null }) => {
      setUser((prev) => {
        if (!prev) return prev;
        const next: SessionUser = {
          ...prev,
          avatarUrl: patch.avatarUrl !== undefined ? patch.avatarUrl : prev.avatarUrl,
          themeColorHex: patch.themeColorHex !== undefined ? patch.themeColorHex : prev.themeColorHex,
          sex: patch.sex !== undefined ? patch.sex : prev.sex,
        };
        const effective = resolveEffectiveTokens(tenant, next);
        if (effective) writeCssBrandVars(effective);
        return next;
      });
    },
    [tenant]
  );

  const refreshSession = useCallback(async () => {
    try {
      await hydrateNativeStorage();
      if (isNativeApp()) {
        const host = getNativeStudioHost();
        setNativeStudioHostState(host);
        if (!host) {
          // Native app launched without a studio selected yet -> show Studio Finder on LoginPage
          setTenant({
            mode: "platform",
            hostname: "trainengine.app",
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
            allowThemeToggle: false,
            showPoweredBy: false,
            allowSelfSignup: false,
            landingEnabled: false,
            landing: {},
            tokens: deriveBrandTokens("#34D399", "#11C28A"),
          });
          setUser(null);
          return;
        }
      }

      const [brandRes, meRes] = await Promise.all([
        apiFetch<{ tenant: TenantBootstrap; maintenance?: MaintenanceInfo }>("/api/public/brand"),
        apiFetch<{ user: SessionUser | null }>("/api/auth/me"),
      ]);
      const normalizedTenant = normalizeTenantMedia(brandRes.tenant);
      setTenant(normalizedTenant);
      setUser(meRes.user);
      const effective = resolveEffectiveTokens(normalizedTenant, meRes.user);
      if (effective) writeCssBrandVars(effective);
      document.title = normalizedTenant.brandName;
      if (brandRes.maintenance) setMaintenance(brandRes.maintenance);
    } catch {
      // Domain may be unconfigured or offline
    } finally {
      setLoading(false);
    }
  }, []);

  const selectNativeStudio = useCallback(
    async (host: string) => {
      setNativeStudioHost(host);
      setNativeStudioHostState(getNativeStudioHost());
      setLoading(true);
      await refreshSession();
    },
    [refreshSession]
  );

  const clearNativeStudio = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore network errors when switching studio
    }
    setNativeAuthToken(null);
    setNativeStudioHost(null);
    setNativeStudioHostState(null);
    setUser(null);
    await refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    void initNativeShell();
    if (window.__TENANT__?.tokens && !document.getElementById("te-brand-vars")) {
      writeCssBrandVars(window.__TENANT__.tokens);
    }
    void refreshSession();
  }, [refreshSession]);

  // Native background Apple Health / Health Connect auto-sync + Universal Link handling
  useEffect(() => {
    if (!isNativeApp()) return;

    const maybeAutoSyncHealth = () => {
      if (user?.role !== "client" || !isNativeHealthSyncEnabled()) return;
      const last = getLastNativeHealthSync();
      const minsAgo = last?.syncedAt ? (Date.now() - new Date(last.syncedAt).getTime()) / 60_000 : Infinity;
      if (minsAgo >= 15) {
        void syncNativeHealthData(7).catch(() => undefined);
      }
    };

    maybeAutoSyncHealth();

    let stateHandle: { remove: () => Promise<void> } | null = null;
    let urlHandle: { remove: () => Promise<void> } | null = null;

    void CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive) maybeAutoSyncHealth();
    }).then((h) => {
      stateHandle = h;
    });

    void CapacitorApp.addListener("appUrlOpen", ({ url }) => {
      try {
        const parsed = new URL(url);

        // Native OAuth return from SFSafariViewController: trainengine://auth/callback?token=...&host=...
        if (parsed.protocol === "trainengine:") {
          void CapacitorBrowser.close().catch(() => undefined);
          const token = parsed.searchParams.get("token");
          const host = parsed.searchParams.get("host");
          const oauthErr = parsed.searchParams.get("error");
          if (host) {
            setNativeStudioHost(host);
            setNativeStudioHostState(host);
          }
          if (token) {
            setNativeAuthToken(token);
            setLoading(true);
            void refreshSession();
          } else if (oauthErr) {
            window.location.href = `/login?error=${encodeURIComponent(oauthErr)}`;
          }
          return;
        }

        if (parsed.hostname && parsed.hostname !== "trainengine.app" && parsed.hostname !== "auth.trainengine.app") {
          setNativeStudioHost(parsed.hostname);
          setNativeStudioHostState(parsed.hostname);
          void refreshSession().then(() => {
            if (parsed.pathname && parsed.pathname !== "/") {
              window.location.href = `${parsed.pathname}${parsed.search}`;
            }
          });
        }
      } catch {
        // Ignore malformed deep links
      }
    }).then((h) => {
      urlHandle = h;
    });

    return () => {
      void stateHandle?.remove();
      void urlHandle?.remove();
    };
  }, [user?.role, refreshSession]);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore offline logout errors
    }
    if (isNativeApp()) {
      setNativeAuthToken(null);
    }
    setUser(null);
    if (tenant?.tokens) {
      writeCssBrandVars(tenant.tokens);
    }
  }, [tenant]);

  return (
    <AppContext.Provider
      value={{
        tenant,
        user,
        maintenance,
        loading,
        nativeStudioHost,
        selectNativeStudio,
        clearNativeStudio,
        refreshSession,
        applyBrandTokens,
        updateUserPreferences,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
