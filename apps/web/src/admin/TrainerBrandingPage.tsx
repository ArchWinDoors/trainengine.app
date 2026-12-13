import { deriveBrandTokens } from "@trainengine/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";

interface BrandingResponse {
  trainer: { slug: string; allow_self_signup: boolean };
  branding: {
    brand_name: string;
    primary_color_hex: string;
    logo_url: string | null;
    show_powered_by: boolean;
    support_email: string | null;
  };
  domains: Array<{
    id: string;
    hostname: string;
    domain_type: "subdomain" | "custom";
    verification_status: string;
    is_primary: boolean;
  }>;
  cnameTarget: string;
}

const PRESET_SWATCHES = ["#34D399", "#5992ED", "#F97316", "#EC4899", "#A855F7", "#EAB308"];

export function TrainerBrandingPage() {
  const qc = useQueryClient();
  const { applyBrandTokens } = useApp();

  const [brandName, setBrandName] = useState("");
  const [primaryHex, setPrimaryHex] = useState("#34D399");
  const [allowSelfSignup, setAllowSelfSignup] = useState(false);
  const [showPoweredBy, setShowPoweredBy] = useState(true);
  const [newDomain, setNewDomain] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["trainer-branding"],
    queryFn: () => apiFetch<BrandingResponse>("/api/trainer/branding"),
  });

  useEffect(() => {
    if (!data) return;
    setBrandName(data.branding.brand_name);
    setPrimaryHex(data.branding.primary_color_hex);
    setAllowSelfSignup(data.trainer.allow_self_signup);
    setShowPoweredBy(data.branding.show_powered_by);
  }, [data]);

  const previewTokens = deriveBrandTokens(primaryHex);

  const saveBrand = useMutation({
    mutationFn: () =>
      apiFetch<{ derivedTokens: ReturnType<typeof deriveBrandTokens> }>("/api/trainer/branding", {
        method: "PUT",
        body: JSON.stringify({
          brandName,
          primaryColorHex: primaryHex,
          allowSelfSignup,
          showPoweredBy,
        }),
      }),
    onSuccess: (res) => {
      applyBrandTokens(res.derivedTokens, brandName);
      qc.invalidateQueries({ queryKey: ["trainer-branding"] });
      setStatusMsg("White-label branding saved and applied live!");
    },
  });

  const addDomain = useMutation({
    mutationFn: () =>
      apiFetch("/api/trainer/domains", {
        method: "POST",
        body: JSON.stringify({ hostname: newDomain }),
      }),
    onSuccess: () => {
      setNewDomain("");
      qc.invalidateQueries({ queryKey: ["trainer-branding"] });
      setStatusMsg("Custom domain added. Point your CNAME record and click Verify DNS.");
    },
  });

  const verifyDomain = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ verified: boolean }>(`/api/trainer/domains/${id}/verify`, { method: "POST" }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["trainer-branding"] });
      setStatusMsg(
        res.verified
          ? "DNS CNAME verified! Your custom domain is active."
          : "CNAME not detected yet — DNS propagation can take a few minutes."
      );
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">White-Label Brand &amp; Domain</h1>
        <p className="text-sm text-on-surface-secondary">
          Personalise your studio name, brand accent color, and custom domain served behind Nginx.
        </p>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-2xl bg-primary-tint border border-primary-border text-primary text-sm">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 cols: Brand & Domain Controls */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveBrand.mutate();
            }}
            className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4"
          >
            <h2 className="text-lg font-semibold">Studio Identity</h2>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-on-surface-secondary">Brand Name</label>
              <input
                required
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm font-medium"
              />
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label className="text-xs text-on-surface-secondary">Brand Primary Accent</label>
                <span className="font-mono text-xs text-on-surface-muted">
                  Auto-Contrast Text: {previewTokens.onPrimary}
                </span>
              </div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <input
                  type="color"
                  value={previewTokens.primary}
                  onChange={(e) => setPrimaryHex(e.target.value)}
                  className="w-11 h-11 rounded-xl bg-transparent border border-outline cursor-pointer"
                />
                <input
                  value={primaryHex}
                  onChange={(e) => setPrimaryHex(e.target.value)}
                  className="w-32 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-sm"
                />
                <div className="flex gap-1.5">
                  {PRESET_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setPrimaryHex(hex)}
                      aria-label={`Select ${hex}`}
                      className="w-7 h-7 rounded-full border border-white/20 cursor-pointer"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <label className="flex items-center gap-3 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowSelfSignup}
                  onChange={(e) => setAllowSelfSignup(e.target.checked)}
                  className="w-4 h-4"
                />
                <span>Allow public client self-signup (off = invite-only)</span>
              </label>
              <label className="flex items-center gap-3 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPoweredBy}
                  onChange={(e) => setShowPoweredBy(e.target.checked)}
                  className="w-4 h-4"
                />
                <span>Show subtle &ldquo;Powered by TrainEngine&rdquo; footer</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={saveBrand.isPending}
              className="h-11 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
            >
              {saveBrand.isPending ? "Saving…" : "Save Branding"}
            </button>
          </form>

          {/* Custom Domains & CNAME Verification */}
          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-semibold">Domains &amp; Nginx Routing</h2>
              <p className="text-xs text-on-surface-secondary mt-0.5">
                Point a <span className="font-mono text-on-surface">CNAME</span> record to{" "}
                <span className="font-mono text-primary">{data?.cnameTarget ?? "proxy.trainengine.app"}</span>
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {(data?.domains ?? []).map((d) => (
                <div
                  key={d.id}
                  className="bg-surface-card-elevated border border-outline-subtle rounded-xl px-4 py-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-mono text-sm">{d.hostname}</div>
                    <div className="text-[11px] text-on-surface-muted uppercase">
                      {d.domain_type} · {d.verification_status}
                    </div>
                  </div>
                  {d.domain_type === "custom" && (
                    <button
                      type="button"
                      onClick={() => verifyDomain.mutate(d.id)}
                      className="h-8 px-3 rounded-full bg-primary-tint text-primary text-xs font-semibold cursor-pointer"
                    >
                      Verify DNS
                    </button>
                  )}
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newDomain.trim()) addDomain.mutate();
              }}
              className="flex gap-2"
            >
              <input
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                placeholder="app.yourdomain.com"
                className="flex-1 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3.5 font-mono text-sm"
              />
              <button
                type="submit"
                className="h-10 px-4 rounded-full bg-surface-card-header hover:bg-primary hover:text-on-primary text-xs font-semibold cursor-pointer transition-colors"
              >
                Add Domain
              </button>
            </form>
          </section>
        </div>

        {/* Right 5 cols: Live Interactive Mobile Client Preview */}
        <aside className="lg:col-span-5 flex flex-col items-center gap-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
            Live Client App Preview
          </div>
          <div className="w-full max-w-[340px] rounded-[32px] border-4 border-outline bg-surface overflow-hidden shadow-2xl">
            <div
              className="p-5 pb-10"
              style={{
                background: `linear-gradient(180deg, ${previewTokens.headerGradientStart}, ${previewTokens.headerGradientEnd})`,
                color: previewTokens.onPrimary,
              }}
            >
              <div className="flex items-center justify-between mb-5">
                <div className="w-8 h-8 rounded-full bg-black/80 flex items-center justify-center" style={{ color: previewTokens.primary }}>
                  <Icon name="bolt" size={16} filled />
                </div>
                <span className="font-bold text-sm">{brandName || "Your Brand"}</span>
                <div className="w-14 h-7 rounded-full bg-black/80" />
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-widest opacity-80">
                SUNDAY, DEC 13
              </div>
              <div className="text-xl font-bold">Hi Ivy</div>
            </div>

            <div className="-mt-5 bg-surface rounded-t-3xl p-4 flex flex-col gap-3">
              <div className="bg-surface-card border border-outline-subtle rounded-2xl p-3.5 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center"
                    style={{ background: previewTokens.primaryTint, color: previewTokens.primary }}
                  >
                    <Icon name="task_alt" size={18} />
                  </div>
                  <span className="text-sm font-semibold">Daily Tasks</span>
                </div>
                <span className="text-[11px] text-on-surface-muted">1/3 Done</span>
              </div>

              <div
                className="h-11 rounded-full flex items-center justify-center text-sm font-semibold"
                style={{ background: previewTokens.primary, color: previewTokens.onPrimary }}
              >
                Start Workout
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
