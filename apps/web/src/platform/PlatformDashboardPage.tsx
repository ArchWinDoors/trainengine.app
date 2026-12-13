import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";

interface TrainerRow {
  id: string;
  slug: string;
  business_name: string;
  owner_email: string;
  status: "active" | "suspended" | "onboarding";
  primary_color_hex: string;
  client_count: number;
  domains: Array<{ hostname: string; domainType: string; verificationStatus: string }>;
}

export function PlatformDashboardPage() {
  const { logout, refreshSession } = useApp();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [maintEnabled, setMaintEnabled] = useState(false);
  const [maintMessage, setMaintMessage] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [slug, setSlug] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [customDomain, setCustomDomain] = useState("");
  const [primaryHex, setPrimaryHex] = useState("#34D399");
  const [notice, setNotice] = useState<string | null>(null);

  const { data: trainersData } = useQuery({
    queryKey: ["platform-trainers"],
    queryFn: () => apiFetch<{ trainers: TrainerRow[] }>("/api/platform/trainers"),
  });

  const { data: maintData } = useQuery({
    queryKey: ["platform-maintenance"],
    queryFn: () =>
      apiFetch<{ maintenance: { enabled: boolean; message: string; updatedAt: string | null } }>(
        "/api/platform/maintenance"
      ),
  });

  useEffect(() => {
    if (!maintData) return;
    setMaintEnabled(maintData.maintenance.enabled);
    setMaintMessage(maintData.maintenance.message);
  }, [maintData]);

  const saveMaintenance = useMutation({
    mutationFn: (nextEnabled: boolean) =>
      apiFetch("/api/platform/maintenance", {
        method: "PUT",
        body: JSON.stringify({ enabled: nextEnabled, message: maintMessage }),
      }),
    onSuccess: async (_res, nextEnabled) => {
      setMaintEnabled(nextEnabled);
      await qc.invalidateQueries({ queryKey: ["platform-maintenance"] });
      await refreshSession();
      setNotice(
        nextEnabled
          ? "Maintenance Mode ENABLED — public visitors now receive HTTP 503."
          : "Maintenance Mode DISABLED — platform is live and accepting traffic."
      );
    },
  });

  const createTrainer = useMutation({
    mutationFn: () =>
      apiFetch("/api/platform/trainers", {
        method: "POST",
        body: JSON.stringify({
          slug,
          businessName,
          ownerName,
          ownerEmail,
          ownerPassword,
          customDomain: customDomain.trim() || undefined,
          primaryColorHex: primaryHex,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-trainers"] });
      setCreateOpen(false);
      setSlug("");
      setBusinessName("");
      setOwnerName("");
      setOwnerEmail("");
      setOwnerPassword("");
      setCustomDomain("");
      setNotice("Personal Trainer registered and live on their subdomain!");
    },
  });

  const toggleStatus = useMutation({
    mutationFn: (t: TrainerRow) =>
      apiFetch(`/api/platform/trainers/${t.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: t.status === "active" ? "suspended" : "active" }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["platform-trainers"] }),
  });

  return (
    <div className="min-h-dvh bg-surface text-on-surface">
      <header className="border-b border-outline-subtle bg-[#151517] px-6 py-4">
        <div className="max-w-[1360px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/brand/trainengine-dark.jpeg"
              alt="TrainEngine"
              className="h-10 w-auto rounded-lg object-contain"
            />
            <div>
              <h1 className="text-lg font-bold tracking-tight">TrainEngine Management Console</h1>
              <div className="text-xs font-mono text-on-surface-muted">trainengine.app</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="add_business" size={18} />
              <span>Register Trainer</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate("/login", { replace: true });
              }}
              className="h-10 px-4 rounded-full bg-surface-card border border-outline-subtle text-xs font-semibold text-on-surface-secondary hover:text-destructive cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1360px] mx-auto px-6 py-8 flex flex-col gap-6">
        {notice && (
          <div className="p-4 rounded-2xl bg-primary-tint border border-primary-border text-primary text-sm flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)}>
              <Icon name="close" size={18} />
            </button>
          </div>
        )}

        {/* Maintenance Mode "Light Switch" Panel */}
        <section
          className={`rounded-3xl p-6 border flex flex-col lg:flex-row lg:items-center justify-between gap-6 ${
            maintEnabled
              ? "bg-warning/10 border-warning/40"
              : "bg-surface-card border-outline-subtle"
          }`}
        >
          <div className="flex flex-col gap-2 max-w-2xl flex-1">
            <div className="flex items-center gap-2.5">
              <span
                className={`px-3 py-1 rounded-full font-mono text-xs font-semibold ${
                  maintEnabled
                    ? "bg-warning/20 text-warning border border-warning/40"
                    : "bg-success-tint text-success border border-success/30"
                }`}
              >
                {maintEnabled ? "503 • MAINTENANCE MODE ON" : "LIVE • ACCEPTING TRAFFIC"}
              </span>
              <span className="text-xs text-on-surface-muted">Platform Light Switch</span>
            </div>
            <h2 className="text-xl font-bold">Site Maintenance Mode</h2>
            <p className="text-sm text-on-surface-secondary">
              Flip this switch to immediately serve the HTTP 503 Maintenance page across all trainer domains while allowing Platform Admins to stay signed in.
            </p>
            <div className="flex gap-2 mt-1">
              <input
                value={maintMessage}
                onChange={(e) => setMaintMessage(e.target.value)}
                placeholder="Maintenance banner message shown to visitors…"
                className="flex-1 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
              />
              <button
                type="button"
                onClick={() => saveMaintenance.mutate(maintEnabled)}
                className="h-10 px-4 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs font-semibold cursor-pointer"
              >
                Update Message
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              role="switch"
              aria-checked={maintEnabled}
              onClick={() => saveMaintenance.mutate(!maintEnabled)}
              disabled={saveMaintenance.isPending}
              className={`h-12 px-6 rounded-full font-semibold text-sm inline-flex items-center gap-2.5 transition-colors cursor-pointer ${
                maintEnabled
                  ? "bg-success text-on-primary"
                  : "bg-destructive-tint text-destructive border border-destructive/40 hover:bg-destructive hover:text-on-primary"
              }`}
            >
              <Icon name={maintEnabled ? "power_settings_new" : "build_circle"} size={20} />
              <span>{maintEnabled ? "Disable Maintenance (Go Live)" : "Enable Maintenance Mode"}</span>
            </button>
          </div>
        </section>

        {/* Trainers & Domains Table */}
        <section className="bg-surface-card border border-outline-subtle rounded-[20px] overflow-hidden">
          <div className="px-6 py-4 border-b border-outline-subtle flex items-center justify-between">
            <h2 className="text-lg font-semibold">Registered Trainers &amp; Domains</h2>
            <span className="text-xs text-on-surface-muted tabular-nums">
              {trainersData?.trainers.length ?? 0} tenants
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-subtle text-[11px] uppercase tracking-wider text-on-surface-muted">
                  <th className="py-3.5 px-6">Studio</th>
                  <th className="py-3.5 px-4">Domains</th>
                  <th className="py-3.5 px-4">Clients</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-subtle text-sm">
                {(trainersData?.trainers ?? []).map((t) => (
                  <tr key={t.id} className="hover:bg-surface-card-elevated/40">
                    <td className="py-4 px-6">
                      <div className="flex items-center gap-3">
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: t.primary_color_hex }}
                        />
                        <div>
                          <div className="font-semibold">{t.business_name}</div>
                          <div className="text-xs text-on-surface-secondary">{t.owner_email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 px-4">
                      <div className="flex flex-col gap-1">
                        {t.domains.map((d) => (
                          <a
                            key={d.hostname}
                            href={`https://${d.hostname}/login`}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono text-xs text-on-surface-secondary hover:text-primary underline-offset-2 hover:underline"
                          >
                            {d.hostname}{" "}
                            <span className="text-[10px] text-primary uppercase">({d.verificationStatus})</span>
                          </a>
                        ))}
                      </div>
                    </td>
                    <td className="py-4 px-4 tabular-nums">{t.client_count}</td>
                    <td className="py-4 px-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                          t.status === "active"
                            ? "bg-success-tint text-success"
                            : "bg-destructive-tint text-destructive"
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="py-4 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => toggleStatus.mutate(t)}
                        className="h-8 px-3.5 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-xs font-semibold cursor-pointer"
                      >
                        {t.status === "active" ? "Suspend" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <ModalDialog open={createOpen} onClose={() => setCreateOpen(false)} title="Register Personal Trainer">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createTrainer.mutate();
          }}
          className="flex flex-col gap-3.5"
        >
          <input
            required
            placeholder="Studio / Brand Name (e.g. Sarah Strength)"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
          />
          <div className="flex items-center gap-2">
            <input
              required
              placeholder="subdomain-slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase())}
              className="flex-1 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 font-mono text-sm"
            />
            <span className="font-mono text-xs text-on-surface-muted">.trainengine.app</span>
          </div>
          <input
            placeholder="Optional Custom Domain (e.g. app.sarahstrength.com)"
            value={customDomain}
            onChange={(e) => setCustomDomain(e.target.value.toLowerCase())}
            className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 font-mono text-sm"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              required
              placeholder="Trainer Full Name"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
            />
            <input
              required
              type="email"
              placeholder="Trainer Email"
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
            />
          </div>
          <div className="flex items-center gap-2.5">
            <input
              required
              type="password"
              minLength={8}
              placeholder="Initial Password (min 8 chars)"
              value={ownerPassword}
              onChange={(e) => setOwnerPassword(e.target.value)}
              className="flex-1 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
            />
            <input
              type="color"
              value={primaryHex}
              onChange={(e) => setPrimaryHex(e.target.value)}
              aria-label="Primary brand color"
              className="w-11 h-11 rounded-xl bg-transparent border border-outline cursor-pointer"
            />
          </div>
          <button
            type="submit"
            disabled={createTrainer.isPending}
            className="h-12 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer mt-1"
          >
            {createTrainer.isPending ? "Creating Tenant…" : "Create Trainer Account"}
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}
