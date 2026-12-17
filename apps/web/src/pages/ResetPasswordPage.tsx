import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";
import { ApiError, apiFetch } from "../lib/api";
import { setNativeAuthToken } from "../lib/native";

export function ResetPasswordPage() {
  const { token } = useParams<{ token: string }>();
  const { tenant, refreshSession } = useApp();
  const navigate = useNavigate();

  const [checking, setChecking] = useState(true);
  const [validEmail, setValidEmail] = useState<string | null>(null);
  const [invalidReason, setInvalidReason] = useState<string | null>(null);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isPlatform = tenant?.mode === "platform";
  const brandName = tenant?.brandName ?? "TrainEngine";
  const isLight = !isPlatform && tenant?.websiteTheme === "light";
  const activeLogoUrl = isLight
    ? (tenant?.logoLightUrl || tenant?.logoUrl || null)
    : (tenant?.logoUrl || tenant?.logoLightUrl || null);
  const activeIconUrl = isLight
    ? (tenant?.iconLightUrl || tenant?.iconUrl || null)
    : (tenant?.iconUrl || tenant?.iconLightUrl || null);

  useEffect(() => {
    let active = true;
    if (!token) {
      setInvalidReason("Missing password reset token.");
      setChecking(false);
      return;
    }
    apiFetch<{ valid: boolean; email: string }>(`/api/auth/reset-password/${token}`)
      .then((res) => {
        if (!active) return;
        setValidEmail(res.email);
      })
      .catch((err) => {
        if (!active) return;
        setInvalidReason(
          err instanceof ApiError ? err.message : "This password reset link is invalid or has expired."
        );
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: { role: string }; sessionToken?: string }>(
        `/api/auth/reset-password/${token}`,
        {
          method: "POST",
          body: JSON.stringify({ password }),
        }
      );
      if (res.sessionToken) setNativeAuthToken(res.sessionToken);
      await refreshSession();
      if (res.user.role === "platform_admin") navigate("/platform", { replace: true });
      else if (res.user.role === "trainer") navigate("/admin", { replace: true });
      else navigate("/app", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to reset password.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className={`${
        isLight ? "theme-light" : ""
      } min-h-dvh w-full max-w-full overflow-x-clip bg-surface text-on-surface pt-safe pb-safe`}
    >
      <main className="min-h-dvh w-full max-w-[430px] mx-auto px-4 py-10 flex flex-col justify-center gap-6">
        <div className="flex flex-col items-center text-center gap-3">
          {isPlatform ? (
            <img
              src="/brand/trainengine-dark.svg"
              alt="TrainEngine"
              className="h-12 w-auto max-w-[260px] object-contain"
            />
          ) : activeLogoUrl ? (
            <img src={activeLogoUrl} alt={brandName} className="max-h-24 w-auto max-w-[260px] object-contain" />
          ) : activeIconUrl ? (
            <>
              <img src={activeIconUrl} alt={brandName} className="w-14 h-14 object-contain rounded-2xl" />
              <h1 className="text-2xl font-bold tracking-tight">{brandName}</h1>
            </>
          ) : (
            <>
              <div className="w-14 h-14 rounded-xl bg-primary-tint border border-primary-border flex items-center justify-center text-primary">
                <Icon name="bolt" size={28} filled />
              </div>
              <h1 className="text-2xl font-bold tracking-tight">{brandName}</h1>
            </>
          )}
        </div>

        <section className="bg-surface-card border border-outline-subtle rounded-3xl p-5 sm:p-6 flex flex-col gap-5">
          {checking ? (
            <div className="py-8 text-center text-sm text-on-surface-muted">Verifying reset link…</div>
          ) : invalidReason ? (
            <div className="flex flex-col gap-4 text-center">
              <div className="w-12 h-12 rounded-2xl bg-destructive-tint text-destructive mx-auto flex items-center justify-center">
                <Icon name="link_off" size={24} />
              </div>
              <div className="flex flex-col gap-1">
                <h2 className="text-lg font-semibold">Reset Link Expired</h2>
                <p className="text-sm text-on-surface-secondary">{invalidReason}</p>
              </div>
              <Link
                to="/login"
                className="w-full h-11 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center justify-center"
              >
                Back to Sign In
              </Link>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <h2 className="text-lg font-semibold">Set New Password</h2>
                <p className="text-sm text-on-surface-secondary">
                  Choose a new password for <strong className="text-on-surface">{validEmail}</strong>.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-xl bg-destructive-tint border border-destructive/30 text-destructive text-sm"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="new-password" className="text-xs font-medium text-on-surface-secondary">
                    New Password (min 8 characters)
                  </label>
                  <div className="flex items-center bg-surface-input border border-outline-subtle rounded-xl px-3.5 h-11 focus-within:border-primary">
                    <input
                      id="new-password"
                      type={showPw ? "text" : "password"}
                      autoComplete="new-password"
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
                      className="text-on-surface-secondary hover:text-on-surface ml-2 cursor-pointer"
                    >
                      <Icon name={showPw ? "visibility_off" : "visibility"} size={18} />
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="confirm-password" className="text-xs font-medium text-on-surface-secondary">
                    Confirm New Password
                  </label>
                  <input
                    id="confirm-password"
                    type={showPw ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full min-w-0 h-11 bg-surface-input border border-outline-subtle rounded-xl px-3.5 text-base sm:text-sm text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-[52px] mt-1 rounded-full bg-primary hover:bg-primary-hover disabled:opacity-60 text-on-primary text-[15px] font-semibold transition-colors cursor-pointer"
                >
                  {submitting ? "Updating Password…" : "Save Password & Sign In"}
                </button>
              </form>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
