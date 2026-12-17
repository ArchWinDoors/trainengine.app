import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";
import { ApiError, apiFetch, getDevHost, setDevHost } from "../lib/api";

export function LoginPage() {
  const { tenant, refreshSession } = useApp();
  const navigate = useNavigate();
  const { token: inviteToken } = useParams();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(() => searchParams.get("error"));
  const [submitting, setSubmitting] = useState(false);

  const isPlatform = tenant?.mode === "platform";
  const brandName = tenant?.brandName ?? "TrainEngine";
  const allowToggle = !isPlatform && tenant?.allowThemeToggle !== false;
  const storageKey = `te_site_theme_${tenant?.slug ?? "studio"}`;

  const resolveDefaultTheme = (): "dark" | "light" => {
    if (isPlatform) return "dark";
    const mode = tenant?.websiteTheme ?? "dark";
    if (mode === "light") return "light";
    if (mode === "system" && typeof window !== "undefined") {
      return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    return "dark";
  };

  const [siteTheme, setSiteTheme] = useState<"dark" | "light">(() => {
    if (isPlatform) return "dark";
    try {
      const saved = localStorage.getItem(storageKey);
      if (allowToggle && (saved === "light" || saved === "dark")) return saved;
    } catch {
      // Ignore
    }
    return resolveDefaultTheme();
  });

  useEffect(() => {
    if (isPlatform) {
      setSiteTheme("dark");
      return;
    }
    try {
      const saved = localStorage.getItem(storageKey);
      if (allowToggle && (saved === "light" || saved === "dark")) {
        setSiteTheme(saved);
        return;
      }
    } catch {
      // Ignore
    }
    setSiteTheme(resolveDefaultTheme());
  }, [isPlatform, tenant?.websiteTheme, allowToggle, storageKey]);

  function toggleSiteTheme() {
    setSiteTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(storageKey, next);
      } catch {
        // Ignore
      }
      return next;
    });
  }

  const isLight = !isPlatform && siteTheme === "light";
  const activeLogoUrl = isLight
    ? (tenant?.logoLightUrl || tenant?.logoUrl || null)
    : (tenant?.logoUrl || tenant?.logoLightUrl || null);
  const activeIconUrl = isLight
    ? (tenant?.iconLightUrl || tenant?.iconUrl || null)
    : (tenant?.iconUrl || tenant?.iconLightUrl || null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      let role: string;
      if (inviteToken) {
        const res = await apiFetch<{ user: { role: string } }>(
          `/api/auth/invite/${inviteToken}/accept`,
          {
            method: "POST",
            body: JSON.stringify({ password, fullName: fullName || undefined }),
          }
        );
        role = res.user.role;
      } else {
        const res = await apiFetch<{ user: { role: string } }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        role = res.user.role;
      }
      await refreshSession();
      if (role === "platform_admin") navigate("/platform", { replace: true });
      else if (role === "trainer") navigate("/admin", { replace: true });
      else navigate("/app", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to sign in");
    } finally {
      setSubmitting(false);
    }
  }

  function switchDevHost(host: string) {
    setDevHost(host);
    window.location.reload();
  }

  return (
    <div className={`${isLight ? "theme-light" : ""} min-h-dvh w-full bg-surface text-on-surface pt-safe pb-safe transition-colors duration-200 relative`}>
      {allowToggle && (
        <button
          type="button"
          onClick={toggleSiteTheme}
          aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
          title={isLight ? "Switch to dark theme" : "Switch to light theme"}
          className="fixed top-[calc(env(safe-area-inset-top,0px)+1rem)] right-4 z-20 w-10 h-10 rounded-full bg-surface-card hover:bg-surface-card-elevated border border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-on-surface cursor-pointer transition-colors"
        >
          <Icon name={isLight ? "dark_mode" : "light_mode"} size={19} />
        </button>
      )}
      <main className="min-h-dvh w-full max-w-[430px] mx-auto px-4 py-10 flex flex-col justify-center gap-6">
      {/* Top Brand Header */}
      <div className="flex flex-col items-center text-center gap-3">
        {isPlatform ? (
          <img
            src="/brand/trainengine-dark.svg"
            alt="TrainEngine"
            className="h-12 sm:h-14 w-auto max-w-[280px] object-contain"
          />
        ) : (
          <>
            {activeLogoUrl ? (
              <>
                <img
                  src={activeLogoUrl}
                  alt={brandName}
                  className="max-h-28 w-auto max-w-[280px] object-contain"
                />
                <h1 className="sr-only">{brandName}</h1>
              </>
            ) : activeIconUrl ? (
              <>
                <img
                  src={activeIconUrl}
                  alt={brandName}
                  className="w-16 h-16 object-contain rounded-2xl"
                />
                <h1 className="text-2xl font-bold tracking-tight text-on-surface">{brandName}</h1>
              </>
            ) : (
              <>
                <div className="w-14 h-14 rounded-xl bg-primary-tint border border-primary-border flex items-center justify-center text-primary">
                  <Icon name="bolt" size={28} filled />
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-on-surface">{brandName}</h1>
              </>
            )}
          </>
        )}
      </div>

      {/* Centered Obsidian Auth Card */}
      <section
        aria-label={inviteToken ? "Accept studio invitation" : "Sign in"}
        className="bg-surface-card border border-outline-subtle rounded-3xl p-6 flex flex-col gap-5"
      >
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold text-on-surface">
            {inviteToken
              ? "Accept your invitation"
              : isPlatform
              ? "Management Console Sign In"
              : "Welcome back"}
          </h2>
          <p className="text-sm text-on-surface-secondary">
            {isPlatform
              ? "Manage personal trainers, domains, and platform maintenance."
              : "Sign in to view your training plan, workouts, and daily habits."}
          </p>
        </div>

        {/* OAuth Buttons on Trainer White-Label Domains */}
        {!isPlatform && (
          <>
            <div className="flex flex-col gap-2.5">
              <a
                href={`/api/auth/oauth/google/start${inviteToken ? `?invite=${inviteToken}` : ""}`}
                className="w-full h-12 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-on-surface text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Icon name="passkey" size={20} />
                <span>Continue with Google</span>
              </a>
              <a
                href={`/api/auth/oauth/apple/start${inviteToken ? `?invite=${inviteToken}` : ""}`}
                className="w-full h-12 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-on-surface text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <Icon name="phone_iphone" size={20} />
                <span>Continue with Apple</span>
              </a>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-outline-subtle" />
              <span className="text-xs font-medium text-on-surface-secondary">or email</span>
              <div className="flex-1 h-px bg-outline-subtle" />
            </div>
          </>
        )}

        {error && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-destructive-tint border border-destructive/30 text-destructive text-sm"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          {inviteToken ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="invite-name" className="text-xs font-medium text-on-surface-secondary">
                Your Name
              </label>
              <input
                id="invite-name"
                name="fullname"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Taylor"
                className="w-full h-11 bg-surface-input border border-outline-subtle rounded-xl px-3.5 text-sm text-on-surface placeholder:text-on-surface-placeholder focus:outline-none focus:border-primary"
              />
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="login-email" className="text-xs font-medium text-on-surface-secondary">
                Email
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                spellCheck={false}
                enterKeyHint="next"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={isPlatform ? "admin@trainengine.app" : "you@example.com"}
                className="w-full h-11 bg-surface-input border border-outline-subtle rounded-xl px-3.5 text-sm text-on-surface placeholder:text-on-surface-placeholder focus:outline-none focus:border-primary"
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="login-password" className="text-xs font-medium text-on-surface-secondary">
              {inviteToken ? "Create Password" : "Password"}
            </label>
            <div className="flex items-center bg-surface-input border border-outline-subtle rounded-xl px-3.5 h-11 focus-within:border-primary">
              <input
                id="login-password"
                name="password"
                type={showPw ? "text" : "password"}
                autoComplete={inviteToken ? "new-password" : "current-password"}
                enterKeyHint="done"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="bg-transparent border-0 p-0 text-sm text-on-surface focus:outline-none w-full"
              />
              <button
                type="button"
                onClick={() => setShowPw((s) => !s)}
                aria-label={showPw ? "Hide password" : "Show password"}
                className="text-on-surface-secondary hover:text-on-surface ml-2"
              >
                <Icon name={showPw ? "visibility_off" : "visibility"} size={18} />
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-[52px] mt-1 rounded-full bg-primary hover:bg-primary-hover active:bg-primary-pressed disabled:opacity-60 text-on-primary text-[15px] font-semibold transition-colors cursor-pointer"
          >
            {submitting ? "Signing in…" : inviteToken ? "Activate Account" : "Sign In"}
          </button>
        </form>

        {/* Dev-Only Quick Host Switcher & Demo Credentials */}
        {import.meta.env.DEV && (
          <div className="pt-3 border-t border-outline-subtle flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] font-mono text-on-surface-muted">
              <span>DEV TENANT SWITCHER</span>
              <span>{getDevHost() || tenant?.hostname}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => switchDevHost("apex.trainengine.app")}
                className="h-8 rounded-lg bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-xs font-medium text-on-surface-secondary"
              >
                Apex (Trainer/Client)
              </button>
              <button
                type="button"
                onClick={() => switchDevHost("trainengine.app")}
                className="h-8 rounded-lg bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-xs font-medium text-on-surface-secondary"
              >
                Platform Admin
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {isPlatform ? (
                <button
                  type="button"
                  onClick={() => {
                    setEmail("admin@trainengine.app");
                    setPassword("ChangeMe123!");
                  }}
                  className="px-2.5 py-1 rounded-full bg-primary-tint text-primary text-[11px] font-medium"
                >
                  Fill Platform Admin
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail("ivy.chen@gmail.com");
                      setPassword("ClientPass123!");
                    }}
                    className="px-2.5 py-1 rounded-full bg-primary-tint text-primary text-[11px] font-medium"
                  >
                    Fill Client (Ivy)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmail("marcus@apexcoaching.io");
                      setPassword("CoachPass123!");
                    }}
                    className="px-2.5 py-1 rounded-full bg-surface-card-elevated text-on-surface-secondary text-[11px] font-medium"
                  >
                    Fill Coach (Marcus)
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </section>

      <footer className="flex flex-col items-center justify-center gap-2 pt-2 text-xs text-on-surface-secondary">
        <div className="flex items-center gap-4">
          <Link to="/privacy" className="hover:text-on-surface underline-offset-2 hover:underline">
            Privacy Policy
          </Link>
          <span className="text-outline-strong">·</span>
          <Link to="/terms" className="hover:text-on-surface underline-offset-2 hover:underline">
            Terms of Service
          </Link>
        </div>
        {tenant?.showPoweredBy !== false && (
          <div className="flex items-center gap-1.5">
            <span>Powered by</span>
            <span className="font-semibold text-on-surface">TrainEngine</span>
          </div>
        )}
      </footer>
    </main>
    </div>
  );
}
