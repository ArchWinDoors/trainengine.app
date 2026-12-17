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

export interface SessionUser {
  id: string;
  trainerId: string | null;
  role: UserRole;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  themeColorHex?: string | null;
  sex?: "female" | "male" | null;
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
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    document.head.appendChild(meta);
  }
  if (meta.getAttribute("content") !== colorHex) {
    meta.setAttribute("content", colorHex);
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

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [tenant, setTenant] = useState<TenantBootstrap | null>(() => window.__TENANT__ ?? null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [maintenance, setMaintenance] = useState<MaintenanceInfo | null>(null);
  const [loading, setLoading] = useState(true);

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
      const [brandRes, meRes] = await Promise.all([
        apiFetch<{ tenant: TenantBootstrap; maintenance?: MaintenanceInfo }>("/api/public/brand"),
        apiFetch<{ user: SessionUser | null }>("/api/auth/me"),
      ]);
      setTenant(brandRes.tenant);
      setUser(meRes.user);
      const effective = resolveEffectiveTokens(brandRes.tenant, meRes.user);
      if (effective) writeCssBrandVars(effective);
      document.title = brandRes.tenant.brandName;
      if (brandRes.maintenance) setMaintenance(brandRes.maintenance);
    } catch {
      // Domain may be unconfigured or offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (window.__TENANT__?.tokens && !document.getElementById("te-brand-vars")) {
      writeCssBrandVars(window.__TENANT__.tokens);
    }
    void refreshSession();
  }, [refreshSession]);

  const logout = useCallback(async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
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
