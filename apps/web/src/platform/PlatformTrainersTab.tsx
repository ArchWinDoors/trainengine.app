import { useMutation, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";

export interface TrainerDomainRow {
  id: string;
  hostname: string;
  domainType: "subdomain" | "custom";
  verificationStatus: "pending" | "verified" | "ssl_active";
  isPrimary: boolean;
}

export interface TrainerRow {
  id: string;
  slug: string;
  business_name: string;
  brand_name: string | null;
  owner_name: string | null;
  owner_email: string;
  support_email: string | null;
  status: "active" | "suspended" | "onboarding";
  allow_self_signup: boolean;
  show_powered_by: boolean | null;
  primary_color_hex: string;
  client_count: number;
  domains: TrainerDomainRow[];
}

interface PlatformTrainersTabProps {
  trainers: TrainerRow[];
  platformDomain: string;
  cnameTarget: string;
  createOpen: boolean;
  onCloseCreate: () => void;
  onNotice: (msg: string) => void;
}

export function PlatformTrainersTab({
  trainers,
  platformDomain,
  cnameTarget,
  createOpen,
  onCloseCreate,
  onNotice,
}: PlatformTrainersTabProps) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const editingTrainer = trainers.find((t) => t.id === editingId) ?? null;

  // Create form state
  const [cSlug, setCSlug] = useState("");
  const [cBusinessName, setCBusinessName] = useState("");
  const [cOwnerName, setCOwnerName] = useState("");
  const [cOwnerEmail, setCOwnerEmail] = useState("");
  const [cOwnerPassword, setCOwnerPassword] = useState("");
  const [cCustomDomain, setCCustomDomain] = useState("");
  const [cPrimaryHex, setCPrimaryHex] = useState("#34D399");
  const [cError, setCError] = useState<string | null>(null);

  // Edit form state
  const [eBusinessName, setEBusinessName] = useState("");
  const [eBrandName, setEBrandName] = useState("");
  const [eSlug, setESlug] = useState("");
  const [eOwnerName, setEOwnerName] = useState("");
  const [eOwnerEmail, setEOwnerEmail] = useState("");
  const [eNewPassword, setENewPassword] = useState("");
  const [ePrimaryHex, setEPrimaryHex] = useState("#34D399");
  const [eStatus, setEStatus] = useState<"active" | "suspended" | "onboarding">("active");
  const [eAllowSelfSignup, setEAllowSelfSignup] = useState(false);
  const [eShowPoweredBy, setEShowPoweredBy] = useState(true);
  const [eError, setEError] = useState<string | null>(null);
  const slugInputRef = React.useRef<HTMLInputElement>(null);

  // Domain management inside Edit modal
  const [newDomainHost, setNewDomainHost] = useState("");
  const [domainFeedback, setDomainFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!editingTrainer) return;
    setEBusinessName(editingTrainer.business_name);
    setEBrandName(editingTrainer.brand_name ?? editingTrainer.business_name);
    setESlug(editingTrainer.slug);
    setEOwnerName(editingTrainer.owner_name ?? "");
    setEOwnerEmail(editingTrainer.owner_email);
    setENewPassword("");
    setEPrimaryHex(editingTrainer.primary_color_hex || "#34D399");
    setEStatus(editingTrainer.status);
    setEAllowSelfSignup(Boolean(editingTrainer.allow_self_signup));
    setEShowPoweredBy(editingTrainer.show_powered_by ?? true);
    setEError(null);
    setNewDomainHost("");
    setDomainFeedback(null);
  }, [editingTrainer?.id]);

  const createTrainer = useMutation({
    mutationFn: () =>
      apiFetch("/api/platform/trainers", {
        method: "POST",
        body: JSON.stringify({
          slug: cSlug,
          businessName: cBusinessName,
          ownerName: cOwnerName,
          ownerEmail: cOwnerEmail,
          ownerPassword: cOwnerPassword,
          customDomain: cCustomDomain.trim() || undefined,
          primaryColorHex: cPrimaryHex,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-trainers"] });
      onCloseCreate();
      setCSlug("");
      setCBusinessName("");
      setCOwnerName("");
      setCOwnerEmail("");
      setCOwnerPassword("");
      setCCustomDomain("");
      setCError(null);
      onNotice("Personal Trainer registered and live on their subdomain!");
    },
    onError: (err: Error) => setCError(err.message),
  });

  const updateTrainer = useMutation({
    mutationFn: () => {
      if (!editingTrainer) throw new Error("No trainer selected");
      return apiFetch(`/api/platform/trainers/${editingTrainer.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          businessName: eBusinessName,
          brandName: eBrandName,
          slug: eSlug,
          ownerName: eOwnerName.trim() || undefined,
          ownerEmail: eOwnerEmail,
          newOwnerPassword: eNewPassword.trim() || undefined,
          primaryColorHex: ePrimaryHex,
          status: eStatus,
          allowSelfSignup: eAllowSelfSignup,
          showPoweredBy: eShowPoweredBy,
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-trainers"] });
      setENewPassword("");
      setEError(null);
      onNotice(`Saved changes for ${eBusinessName}.`);
    },
    onError: (err: Error) => setEError(err.message),
  });

  const toggleStatus = useMutation({
    mutationFn: (t: TrainerRow) =>
      apiFetch(`/api/platform/trainers/${t.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: t.status === "active" ? "suspended" : "active" }),
      }),
    onSuccess: (_res, t) => {
      qc.invalidateQueries({ queryKey: ["platform-trainers"] });
      onNotice(
        t.status === "active"
          ? `Suspended ${t.business_name}.`
          : `Re-activated ${t.business_name}.`
      );
    },
  });

  const addDomain = useMutation({
    mutationFn: () => {
      if (!editingTrainer) throw new Error("No trainer selected");
      return apiFetch(`/api/platform/trainers/${editingTrainer.id}/domains`, {
        method: "POST",
        body: JSON.stringify({ hostname: newDomainHost.trim().toLowerCase() }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-trainers"] });
      setDomainFeedback(
        `Added ${newDomainHost.trim().toLowerCase()}. Point a CNAME record to ${cnameTarget} then click Verify DNS.`
      );
      setNewDomainHost("");
    },
    onError: (err: Error) => setDomainFeedback(`Error: ${err.message}`),
  });

  const verifyDomain = useMutation({
    mutationFn: (domainId: string) => {
      if (!editingTrainer) throw new Error("No trainer selected");
      return apiFetch<{ verified: boolean; expectedTarget: string; foundRecords: string[] }>(
        `/api/platform/trainers/${editingTrainer.id}/domains/${domainId}/verify`,
        { method: "POST" }
      );
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["platform-trainers"] });
      setDomainFeedback(
        res.verified
          ? `DNS verified! CNAME points to ${res.expectedTarget}.`
          : `DNS not yet pointing to ${res.expectedTarget} (found: ${res.foundRecords.join(", ") || "none"}).`
      );
    },
    onError: (err: Error) => setDomainFeedback(`Error: ${err.message}`),
  });

  const patchDomain = useMutation({
    mutationFn: (args: {
      domainId: string;
      isPrimary?: boolean;
      verificationStatus?: "pending" | "verified" | "ssl_active";
    }) => {
      if (!editingTrainer) throw new Error("No trainer selected");
      return apiFetch(`/api/platform/trainers/${editingTrainer.id}/domains/${args.domainId}`, {
        method: "PATCH",
        body: JSON.stringify({
          isPrimary: args.isPrimary,
          verificationStatus: args.verificationStatus,
        }),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-trainers"] });
      setDomainFeedback("Domain settings updated.");
    },
    onError: (err: Error) => setDomainFeedback(`Error: ${err.message}`),
  });

  const deleteDomain = useMutation({
    mutationFn: (domainId: string) => {
      if (!editingTrainer) throw new Error("No trainer selected");
      return apiFetch(`/api/platform/trainers/${editingTrainer.id}/domains/${domainId}`, {
        method: "DELETE",
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-trainers"] });
      setDomainFeedback("Custom domain removed.");
    },
    onError: (err: Error) => setDomainFeedback(`Error: ${err.message}`),
  });

  const filtered = trainers.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.business_name.toLowerCase().includes(q) ||
      t.owner_email.toLowerCase().includes(q) ||
      (t.owner_name ?? "").toLowerCase().includes(q) ||
      t.slug.toLowerCase().includes(q) ||
      t.domains.some((d) => d.hostname.toLowerCase().includes(q))
    );
  });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Registered Trainers &amp; Domains</h2>
          <p className="text-sm text-on-surface-secondary">
            Edit studio names, owner login credentials, branding colors, subdomains, and custom domains.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Icon
            name="search"
            size={18}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-muted"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by studio, email, domain…"
            className="w-full h-10 pl-10 pr-3.5 rounded-full bg-surface-card border border-outline-subtle text-sm focus:border-primary outline-none"
          />
        </div>
      </div>

      <section className="bg-surface-card border border-outline-subtle rounded-[20px] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-subtle text-[11px] uppercase tracking-wider text-on-surface-muted">
                <th className="py-3.5 px-6">Studio &amp; Owner</th>
                <th className="py-3.5 px-4">Domains</th>
                <th className="py-3.5 px-4">Clients</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-subtle text-sm">
              {filtered.map((t) => (
                <tr key={t.id} className="hover:bg-surface-card-elevated/40">
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-3">
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 ring-2 ring-white/10"
                        style={{ backgroundColor: t.primary_color_hex }}
                      />
                      <div>
                        <div className="font-semibold">{t.business_name}</div>
                        <div className="text-xs text-on-surface-secondary">
                          {t.owner_name ? `${t.owner_name} · ` : ""}
                          {t.owner_email}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-4 px-4">
                    <div className="flex flex-col gap-1">
                      {t.domains.map((d) => (
                        <a
                          key={d.id}
                          href={`https://${d.hostname}/login`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-xs text-on-surface-secondary hover:text-primary underline-offset-2 hover:underline inline-flex items-center gap-1.5"
                        >
                          <span>{d.hostname}</span>
                          {d.isPrimary && (
                            <span className="px-1.5 py-0.5 rounded bg-primary-tint text-primary text-[9px] uppercase font-semibold">
                              Primary
                            </span>
                          )}
                          <span className="text-[10px] text-on-surface-muted uppercase">
                            ({d.verificationStatus})
                          </span>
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
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(t.id)}
                        className="h-8 px-3.5 rounded-full bg-primary-tint hover:bg-primary text-primary hover:text-on-primary border border-primary-border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Icon name="edit" size={14} />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleStatus.mutate(t)}
                        className="h-8 px-3.5 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-xs font-semibold cursor-pointer"
                      >
                        {t.status === "active" ? "Suspend" : "Activate"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-sm text-on-surface-muted">
                    No trainers match your filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Register Trainer Modal */}
      <ModalDialog open={createOpen} onClose={onCloseCreate} title="Register Personal Trainer">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createTrainer.mutate();
          }}
          className="flex flex-col gap-3.5"
        >
          {cError && (
            <div className="p-3 rounded-xl bg-destructive-tint border border-destructive/40 text-destructive text-xs">
              {cError}
            </div>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface-secondary">Studio / Brand Name</span>
            <input
              required
              placeholder="e.g. Sarah Strength"
              value={cBusinessName}
              onChange={(e) => setCBusinessName(e.target.value)}
              className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface-secondary">Subdomain Slug</span>
            <div className="flex items-center gap-2">
              <input
                required
                placeholder="sarah-strength"
                value={cSlug}
                onChange={(e) => setCSlug(e.target.value.toLowerCase())}
                className="flex-1 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 font-mono text-sm"
              />
              <span className="font-mono text-xs text-on-surface-muted">.{platformDomain}</span>
            </div>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface-secondary">Optional Custom Domain</span>
            <input
              placeholder="e.g. app.sarahstrength.com"
              value={cCustomDomain}
              onChange={(e) => setCCustomDomain(e.target.value.toLowerCase())}
              className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 font-mono text-sm"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Trainer Full Name</span>
              <input
                required
                placeholder="Sarah Jenkins"
                value={cOwnerName}
                onChange={(e) => setCOwnerName(e.target.value)}
                className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Trainer Email</span>
              <input
                required
                type="email"
                placeholder="sarah@sarahstrength.com"
                value={cOwnerEmail}
                onChange={(e) => setCOwnerEmail(e.target.value)}
                className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
              />
            </label>
          </div>
          <div className="flex items-end gap-2.5">
            <label className="flex-1 flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Initial Password</span>
              <input
                required
                type="password"
                minLength={8}
                placeholder="Min 8 characters"
                value={cOwnerPassword}
                onChange={(e) => setCOwnerPassword(e.target.value)}
                className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1 items-center">
              <span className="text-xs font-medium text-on-surface-secondary">Brand</span>
              <input
                type="color"
                value={cPrimaryHex}
                onChange={(e) => setCPrimaryHex(e.target.value)}
                aria-label="Primary brand color"
                className="w-11 h-11 rounded-xl bg-transparent border border-outline cursor-pointer"
              />
            </label>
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

      {/* Edit Trainer & Domains Modal */}
      <ModalDialog
        open={Boolean(editingTrainer)}
        onClose={() => setEditingId(null)}
        title={editingTrainer ? `Edit Trainer — ${editingTrainer.business_name}` : "Edit Trainer"}
        maxWidthClass="max-w-2xl"
      >
        {editingTrainer && (
          <div className="flex flex-col gap-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateTrainer.mutate();
              }}
              className="flex flex-col gap-3.5"
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                Account, Identity &amp; Branding
              </div>

              {eError && (
                <div className="p-3 rounded-xl bg-destructive-tint border border-destructive/40 text-destructive text-xs">
                  {eError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-on-surface-secondary">Business Name</span>
                  <input
                    required
                    value={eBusinessName}
                    onChange={(e) => setEBusinessName(e.target.value)}
                    className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-on-surface-secondary">Display Brand Name</span>
                  <input
                    required
                    value={eBrandName}
                    onChange={(e) => setEBrandName(e.target.value)}
                    className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-on-surface-secondary">Owner Full Name</span>
                  <input
                    required
                    value={eOwnerName}
                    onChange={(e) => setEOwnerName(e.target.value)}
                    className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-on-surface-secondary">Owner Login Email</span>
                  <input
                    required
                    type="email"
                    value={eOwnerEmail}
                    onChange={(e) => setEOwnerEmail(e.target.value)}
                    className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-on-surface-secondary">Platform Subdomain</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={slugInputRef}
                      required
                      value={eSlug}
                      onChange={(e) => setESlug(e.target.value.toLowerCase())}
                      className="flex-1 min-w-0 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-sm"
                    />
                    <span className="font-mono text-[11px] text-on-surface-muted shrink-0">
                      .{platformDomain}
                    </span>
                  </div>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-on-surface-secondary">
                    Reset Owner Password (optional)
                  </span>
                  <input
                    type="password"
                    minLength={8}
                    autoComplete="new-password"
                    placeholder="Leave blank to keep current"
                    value={eNewPassword}
                    onChange={(e) => setENewPassword(e.target.value)}
                    className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-on-surface-secondary">Account Status</span>
                  <select
                    value={eStatus}
                    onChange={(e) => setEStatus(e.target.value as "active" | "suspended" | "onboarding")}
                    className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="onboarding">Onboarding</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-medium text-on-surface-secondary">Primary Brand Color</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={ePrimaryHex}
                      onChange={(e) => setEPrimaryHex(e.target.value)}
                      className="w-10 h-10 rounded-xl bg-transparent border border-outline cursor-pointer shrink-0"
                    />
                    <input
                      value={ePrimaryHex}
                      onChange={(e) => setEPrimaryHex(e.target.value)}
                      className="flex-1 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 font-mono text-sm"
                    />
                  </div>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-on-surface-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={eAllowSelfSignup}
                    onChange={(e) => setEAllowSelfSignup(e.target.checked)}
                    className="rounded border-outline bg-surface-input"
                  />
                  <span>Allow client self-signup</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-on-surface-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={eShowPoweredBy}
                    onChange={(e) => setEShowPoweredBy(e.target.checked)}
                    className="rounded border-outline bg-surface-input"
                  />
                  <span>Show &ldquo;Powered by TrainEngine&rdquo; footer</span>
                </label>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={updateTrainer.isPending}
                  className="h-10 px-6 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
                >
                  {updateTrainer.isPending ? "Saving…" : "Save Trainer Details"}
                </button>
              </div>
            </form>

            {/* Domain Settings Section */}
            <div className="border-t border-outline-subtle pt-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                  Connected Domains
                </div>
                <span className="font-mono text-[11px] text-on-surface-muted">
                  CNAME target: {cnameTarget}
                </span>
              </div>

              {domainFeedback && (
                <div className="p-3 rounded-xl bg-surface-card-elevated border border-outline text-xs text-on-surface-secondary">
                  {domainFeedback}
                </div>
              )}

              <div className="flex flex-col gap-2">
                {editingTrainer.domains.map((dom) => (
                  <div
                    key={dom.id}
                    className="p-3 rounded-xl bg-surface-card-elevated border border-outline-subtle flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold">{dom.hostname}</span>
                        <span className="px-2 py-0.5 rounded-full bg-surface text-[10px] uppercase text-on-surface-muted border border-outline-subtle">
                          {dom.domainType}
                        </span>
                        {dom.isPrimary && (
                          <span className="px-2 py-0.5 rounded-full bg-primary-tint text-primary text-[10px] uppercase font-semibold">
                            Primary
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-on-surface-muted mt-0.5">
                        Status: <span className="uppercase text-on-surface-secondary">{dom.verificationStatus}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {dom.domainType === "subdomain" && (
                        <button
                          type="button"
                          onClick={() => {
                            slugInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
                            slugInputRef.current?.focus();
                            slugInputRef.current?.select();
                          }}
                          className="h-7 px-2.5 rounded-full bg-surface border border-outline-subtle text-[11px] font-medium hover:border-primary cursor-pointer"
                        >
                          Rename Subdomain
                        </button>
                      )}
                      {!dom.isPrimary && (
                        <button
                          type="button"
                          onClick={() => patchDomain.mutate({ domainId: dom.id, isPrimary: true })}
                          className="h-7 px-2.5 rounded-full bg-surface border border-outline-subtle text-[11px] font-medium hover:border-primary cursor-pointer"
                        >
                          Make Primary
                        </button>
                      )}
                      {dom.domainType === "custom" && (
                        <>
                          <button
                            type="button"
                            onClick={() => verifyDomain.mutate(dom.id)}
                            disabled={verifyDomain.isPending}
                            className="h-7 px-2.5 rounded-full bg-surface border border-outline-subtle text-[11px] font-medium hover:border-primary cursor-pointer"
                          >
                            Verify DNS
                          </button>
                          {dom.verificationStatus !== "ssl_active" && (
                            <button
                              type="button"
                              onClick={() =>
                                patchDomain.mutate({
                                  domainId: dom.id,
                                  verificationStatus: "ssl_active",
                                })
                              }
                              className="h-7 px-2.5 rounded-full bg-success-tint text-success text-[11px] font-semibold cursor-pointer"
                            >
                              Mark SSL Active
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => deleteDomain.mutate(dom.id)}
                            aria-label={`Remove ${dom.hostname}`}
                            className="h-7 w-7 rounded-full bg-destructive-tint text-destructive inline-flex items-center justify-center cursor-pointer"
                          >
                            <Icon name="delete" size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newDomainHost.trim()) return;
                  addDomain.mutate();
                }}
                className="flex gap-2 mt-1"
              >
                <input
                  value={newDomainHost}
                  onChange={(e) => setNewDomainHost(e.target.value.toLowerCase())}
                  placeholder="Add custom domain (e.g. app.coachstudio.com)"
                  className="flex-1 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3.5 font-mono text-sm"
                />
                <button
                  type="submit"
                  disabled={addDomain.isPending || !newDomainHost.trim()}
                  className="h-10 px-4 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline text-xs font-semibold cursor-pointer shrink-0"
                >
                  {addDomain.isPending ? "Adding…" : "Add Domain"}
                </button>
              </form>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
