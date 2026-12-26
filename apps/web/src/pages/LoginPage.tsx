import { Browser as CapacitorBrowser } from "@capacitor/browser";
import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";
import { ApiError, apiFetch, getDevHost, setDevHost } from "../lib/api";
import { isNativeApp, setNativeAuthToken } from "../lib/native";

interface DiscoveredStudio {
  trainerId: string;
  slug: string;
  brandName: string;
  hostname: string;
  logoUrl: string | null;
  logoLightUrl: string | null;
  iconUrl: string | null;
  primaryColorHex: string;
}

export function LoginPage() {
  const { user, tenant, nativeStudioHost, selectNativeStudio, clearNativeStudio, refreshSession } = useApp();
  const navigate = useNavigate();
  const { token: inviteToken } = useParams();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(() => searchParams.get("error"));
  const [wrongStudio, setWrongStudio] = useState<{ hostname: string; brandName: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Forgot Password mode state
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotSentMsg, setForgotSentMsg] = useState<string | null>(null);
  const [forgotSubmitting, setForgotSubmitting] = useState(false);
  const [oauthOpening, setOauthOpening] = useState<"google" | "apple" | null>(null);

  // Invite metadata lookup when visiting /invite/:token
  const [inviteMeta, setInviteMeta] = useState<{ email: string; full_name: string | null } | null>(null);
  const [inviteChecking, setInviteChecking] = useState(Boolean(inviteToken));
  const [inviteInvalid, setInviteInvalid] = useState<string | null>(null);

  useEffect(() => {
    if (!inviteToken) {
      setInviteMeta(null);
      setInviteChecking(false);
      setInviteInvalid(null);
      return;
    }
    let active = true;
    setInviteChecking(true);
    setInviteInvalid(null);
    apiFetch<{ invite: { email: string; full_name: string | null } }>(`/api/auth/invite/${inviteToken}`)
      .then((res) => {
        if (!active) return;
        setInviteMeta(res.invite);
        if (res.invite.full_name && !fullName) {
          setFullName(res.invite.full_name);
        }
      })
      .catch((err) => {
        if (!active) return;
        setInviteMeta(null);
        setInviteInvalid(
          err instanceof ApiError
            ? `${err.message}. Check that the full link wasn't cut off, or ask your coach for a fresh invite.`
            : "This invite link is invalid or has expired."
        );
      })
      .finally(() => {
        if (active) setInviteChecking(false);
      });
    return () => {
      active = false;
    };
  }, [inviteToken]);

  // Sync ?error= query changes (e.g. returning from native OAuth callback with an error)
  useEffect(() => {
    const qErr = searchParams.get("error");
    if (qErr) setError(qErr);
  }, [searchParams]);

  // If user becomes authenticated (e.g. native Google/Apple OAuth deep-link callback), navigate straight in
  // (Skip redirect when explicitly visiting /invite/:token so a trainer testing an invite link isn't bounced away)
  useEffect(() => {
    if (!user || inviteToken) return;
    if (user.role === "platform_admin") navigate("/platform", { replace: true });
    else if (user.role === "trainer") navigate("/admin", { replace: true });
    else navigate("/app", { replace: true });
  }, [user, inviteToken, navigate]);

  // Native iOS/Android Studio Finder state
  const [studioInput, setStudioInput] = useState("");
  const [studioLoading, setStudioLoading] = useState(false);
  const [studioMatches, setStudioMatches] = useState<DiscoveredStudio[]>([]);
  const [studioError, setStudioError] = useState<string | null>(null);

  const inNativeApp = isNativeApp();
  const needsNativeStudio = inNativeApp && !nativeStudioHost;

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

  async function handleDiscoverStudio(e: React.FormEvent) {
    e.preventDefault();
    const raw = studioInput.trim();
    if (!raw) return;
    setStudioError(null);
    setStudioLoading(true);
    try {
      const payload = raw.includes("@") ? { email: raw } : { query: raw };
      const res = await apiFetch<{ studios: DiscoveredStudio[] }>("/api/auth/discover-studio", {
        method: "POST",
        forcePlatformOrigin: true,
        body: JSON.stringify(payload),
      });
      if (res.studios.length === 0) {
        setStudioError(
          raw.includes("@")
            ? "No active training studio was found for that email. Try entering your trainer's studio name or domain (e.g. knightfall.trainengine.app)."
            : "No training studio matched that name or domain. Double-check with your coach."
        );
        setStudioMatches([]);
      } else if (res.studios.length === 1) {
        if (raw.includes("@")) setEmail(raw);
        await selectNativeStudio(res.studios[0].hostname);
      } else {
        if (raw.includes("@")) setEmail(raw);
        setStudioMatches(res.studios);
      }
    } catch (err) {
      setStudioError(err instanceof ApiError ? err.message : "Could not reach TrainEngine servers");
    } finally {
      setStudioLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setWrongStudio(null);
    setSubmitting(true);
    try {
      let role: string;
      if (inviteToken) {
        const res = await apiFetch<{ user: { role: string }; sessionToken?: string }>(
          `/api/auth/invite/${inviteToken}/accept`,
          {
            method: "POST",
            body: JSON.stringify({ password, fullName: fullName || undefined }),
          }
        );
        if (res.sessionToken) setNativeAuthToken(res.sessionToken);
        role = res.user.role;
      } else {
        const res = await apiFetch<{
          user?: { role: string };
          sessionToken?: string;
          redirectUrl?: string;
        }>("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        if (res.redirectUrl) {
          window.location.href = res.redirectUrl;
          return;
        }
        if (res.sessionToken) setNativeAuthToken(res.sessionToken);
        role = res.user!.role;
      }
      await refreshSession();
      if (role === "platform_admin") navigate("/platform", { replace: true });
      else if (role === "trainer") navigate("/admin", { replace: true });
      else navigate("/app", { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        const ws = (err.data as { wrongStudio?: { hostname: string; brandName: string } } | null)?.wrongStudio;
        if (ws?.hostname && ws?.brandName) {
          setWrongStudio(ws);
        }
      } else {
        setError("Unable to sign in");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOAuthStart(provider: "google" | "apple") {
    const query = new URLSearchParams();
    if (inviteToken) query.set("invite", inviteToken);

    if (inNativeApp) {
      const host = nativeStudioHost || tenant?.hostname;
      if (!host) {
        setError("Select your training studio first.");
        return;
      }
      query.set("native", "1");
      const url = `https://${host}/api/auth/oauth/${provider}/start?${query.toString()}`;
      setError(null);
      setOauthOpening(provider);
      try {
        await CapacitorBrowser.open({ url, presentationStyle: "popover" });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not open sign-in browser.");
      } finally {
        setOauthOpening(null);
      }
      return;
    }

    const qs = query.toString();
    window.location.href = `/api/auth/oauth/${provider}/start${qs ? `?${qs}` : ""}`;
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setForgotSentMsg(null);
    setForgotSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email: email.trim() }),
      });
      setForgotSentMsg(
        res.message || "If an active account exists for that email, a password reset link has been sent."
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to send password reset email");
    } finally {
      setForgotSubmitting(false);
    }
  }

  function switchDevHost(host: string) {
    setDevHost(host);
    window.location.reload();
  }

  if (needsNativeStudio) {
    return (
      <div className="min-h-dvh w-full max-w-full overflow-x-clip bg-surface text-on-surface pt-safe pb-safe">
        <main className="min-h-[calc(100dvh-var(--safe-top)-var(--safe-bottom))] w-full max-w-[430px] mx-auto px-4 pt-8 pb-12 flex flex-col justify-center gap-6">
          <div className="flex flex-col items-center text-center gap-3">
            <img
              src="/brand/trainengine-dark.svg"
              alt="TrainEngine"
              className="h-12 w-auto max-w-[260px] object-contain"
            />
          </div>

          <section className="bg-surface-card border border-outline-subtle rounded-3xl p-5 sm:p-6 flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h1 className="text-lg font-semibold text-on-surface">Find Your Training Studio</h1>
              <p className="text-sm text-on-surface-secondary">
                Enter the email address your coach invited you with — or type your studio's name.
              </p>
            </div>

            {studioError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-xl bg-destructive-tint border border-destructive/30 text-destructive text-xs leading-relaxed"
              >
                {studioError}
              </div>
            )}

            <form onSubmit={handleDiscoverStudio} className="flex flex-col gap-3.5">
              <input
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                required
                value={studioInput}
                onChange={(e) => setStudioInput(e.target.value)}
                placeholder="you@example.com or studio name"
                className="w-full min-w-0 h-12 rounded-xl bg-surface-input border border-outline-subtle px-4 text-base sm:text-sm text-on-surface placeholder:text-on-surface-placeholder"
              />
              <button
                type="submit"
                disabled={studioLoading}
                className="w-full h-12 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <span>{studioLoading ? "Finding Studio…" : "Continue"}</span>
                <Icon name="arrow_forward" size={18} />
              </button>
            </form>

            {studioMatches.length > 1 && (
              <div className="flex flex-col gap-2 pt-2 border-t border-outline-subtle">
                <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                  Choose Your Studio
                </div>
                {studioMatches.map((st) => (
                  <button
                    key={st.trainerId}
                    type="button"
                    onClick={() => void selectNativeStudio(st.hostname)}
                    className="w-full p-3 rounded-2xl bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-bold text-xs"
                        style={{ backgroundColor: st.primaryColorHex, color: "#111112" }}
                      >
                        {st.brandName.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{st.brandName}</div>
                        <div className="text-xs text-on-surface-muted truncate">{st.hostname}</div>
                      </div>
                    </div>
                    <Icon name="chevron_right" size={18} className="text-on-surface-muted shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className={`${isLight ? "theme-light" : ""} min-h-dvh w-full max-w-full overflow-x-clip bg-surface text-on-surface pt-safe pb-safe transition-colors duration-200 relative`}>
      {allowToggle && (
        <button
          type="button"
          onClick={toggleSiteTheme}
          aria-label={isLight ? "Switch to dark theme" : "Switch to light theme"}
          title={isLight ? "Switch to dark theme" : "Switch to light theme"}
          className="fixed top-[calc(var(--safe-top)+1rem)] right-4 z-20 w-10 h-10 rounded-full bg-surface-card hover:bg-surface-card-elevated border border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-on-surface cursor-pointer transition-colors"
        >
          <Icon name={isLight ? "dark_mode" : "light_mode"} size={19} />
        </button>
      )}
      <main className="min-h-[calc(100dvh-var(--safe-top)-var(--safe-bottom))] w-full max-w-[430px] mx-auto px-4 pt-10 pb-14 flex flex-col justify-center gap-6">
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
          {inNativeApp && nativeStudioHost && (
            <button
              type="button"
              onClick={() => void clearNativeStudio()}
              className="mt-1 h-7 px-3 rounded-full bg-surface-card border border-outline-subtle text-[11px] font-medium text-on-surface-secondary hover:text-on-surface inline-flex items-center gap-1 cursor-pointer"
            >
              <Icon name="swap_horiz" size={14} />
              <span>Switch Studio</span>
            </button>
          )}
        </div>

        {/* Centered Obsidian Auth Card */}
        <section
          aria-label={inviteToken ? "Accept studio invitation" : "Sign in"}
          className="bg-surface-card border border-outline-subtle rounded-3xl p-5 sm:p-6 flex flex-col gap-5"
        >
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-semibold text-on-surface">
              {forgotMode
                ? "Reset your password"
                : inviteToken
                  ? "Accept your invitation"
                  : isPlatform
                    ? "Sign In to TrainEngine"
                    : "Welcome back"}
            </h2>
            <p className="text-sm text-on-surface-secondary">
              {forgotMode
                ? "Enter your account email and we'll send you a link to set a new password. Also works if you originally signed up with Google or Apple."
                : inviteToken && inviteMeta
                  ? `Activate your client account for ${inviteMeta.email}.`
                  : isPlatform
                    ? "Sign in with your trainer, client, or platform email — we'll route you straight to your studio."
                    : "Sign in to view your training plan, workouts, and daily habits."}
            </p>
          </div>

          {inviteToken && user && !inviteInvalid && (
            <div className="px-3.5 py-2.5 rounded-xl bg-primary-tint/50 border border-primary-border text-xs text-on-surface-secondary leading-relaxed">
              Currently signed in as <strong className="text-on-surface">{user.email}</strong>. Activating this invite will switch this browser to the invited client account.
            </div>
          )}

          {inviteToken && inviteChecking ? (
            <div className="py-6 text-center text-sm text-on-surface-muted">Verifying invitation link…</div>
          ) : inviteToken && inviteInvalid ? (
            <div className="flex flex-col gap-3">
              <div
                role="alert"
                className="px-3.5 py-3 rounded-xl bg-destructive-tint border border-destructive/30 text-destructive text-sm leading-relaxed"
              >
                {inviteInvalid}
              </div>
              <Link
                to="/login"
                className="w-full h-11 rounded-full bg-surface-card-elevated border border-outline-subtle text-sm font-semibold inline-flex items-center justify-center text-on-surface"
              >
                Go to Sign In
              </Link>
            </div>
          ) : (
            <>

              {/* OAuth Buttons on Trainer White-Label Domains */}
              {!isPlatform && !forgotMode && (
                <>
                  <div className="flex flex-col gap-2.5">
                    <button
                      type="button"
                      disabled={oauthOpening !== null}
                      onClick={() => void handleOAuthStart("google")}
                      className="w-full h-12 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-on-surface text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                        />
                      </svg>
                      <span>{oauthOpening === "google" ? "Opening Google…" : "Continue with Google"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={oauthOpening !== null}
                      onClick={() => void handleOAuthStart("apple")}
                      className="w-full h-12 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-on-surface text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <svg className="w-[18px] h-[18px] shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
                      </svg>
                      <span>{oauthOpening === "apple" ? "Opening Apple…" : "Continue with Apple"}</span>
                    </button>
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
                  className="px-3.5 py-2.5 rounded-xl bg-destructive-tint border border-destructive/30 text-destructive text-sm flex flex-col gap-2.5"
                >
                  <span>{error}</span>
                  {wrongStudio && (
                    <button
                      type="button"
                      onClick={async () => {
                        const target = wrongStudio;
                        setError(null);
                        setWrongStudio(null);
                        if (inNativeApp) {
                          await selectNativeStudio(target.hostname);
                        } else {
                          window.location.href = `https://${target.hostname}/login`;
                        }
                      }}
                      className="self-start h-9 px-4 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Icon name="swap_horiz" size={16} />
                      <span>Switch to {wrongStudio.brandName}</span>
                    </button>
                  )}
                </div>
              )}

              {forgotMode ? (
                <form onSubmit={handleForgotSubmit} className="flex flex-col gap-3.5">
                  {forgotSentMsg && (
                    <div className="px-3.5 py-3 rounded-xl bg-success-tint border border-success/30 text-success text-sm leading-relaxed">
                      {forgotSentMsg}
                    </div>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="forgot-email" className="text-xs font-medium text-on-surface-secondary">
                      Account Email
                    </label>
                    <input
                      id="forgot-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={isPlatform ? "admin@trainengine.app" : "you@example.com"}
                      className="w-full min-w-0 h-11 bg-surface-input border border-outline-subtle rounded-xl px-3.5 text-base sm:text-sm text-on-surface placeholder:text-on-surface-placeholder focus:outline-none focus:border-primary"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={forgotSubmitting}
                    className="w-full h-[52px] mt-1 rounded-full bg-primary hover:bg-primary-hover active:bg-primary-pressed disabled:opacity-60 text-on-primary text-[15px] font-semibold transition-colors cursor-pointer"
                  >
                    {forgotSubmitting ? "Sending Reset Link…" : "Send Reset Link"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setForgotMode(false);
                      setForgotSentMsg(null);
                      setError(null);
                    }}
                    className="w-full h-10 rounded-full text-xs font-semibold text-on-surface-secondary hover:text-on-surface cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                </form>
              ) : (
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
                        className="w-full min-w-0 h-11 bg-surface-input border border-outline-subtle rounded-xl px-3.5 text-base sm:text-sm text-on-surface placeholder:text-on-surface-placeholder focus:outline-none focus:border-primary"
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
                        className="w-full min-w-0 h-11 bg-surface-input border border-outline-subtle rounded-xl px-3.5 text-base sm:text-sm text-on-surface placeholder:text-on-surface-placeholder focus:outline-none focus:border-primary"
                      />
                    </div>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="login-password" className="text-xs font-medium text-on-surface-secondary">
                        {inviteToken ? "Create Password" : "Password"}
                      </label>
                      {!inviteToken && (
                        <button
                          type="button"
                          onClick={() => {
                            setForgotMode(true);
                            setForgotSentMsg(null);
                            setError(null);
                          }}
                          className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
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
                        className="bg-transparent border-0 p-0 text-base sm:text-sm text-on-surface focus:outline-none w-full min-w-0"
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
              )}
            </>
          )}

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
                        setEmail("marcus@apextraining.io");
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
