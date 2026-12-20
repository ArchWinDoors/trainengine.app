import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { UserAvatar } from "../components/UserAvatar";
import { apiFetch } from "../lib/api";
import { OnboardingReviewModal } from "./OnboardingReviewModal";

interface OnboardingListResponse {
  aiConfigured: boolean;
  requests: Array<{
    id: string;
    client_id: string | null;
    linked_client_name: string | null;
    email: string;
    full_name: string | null;
    status: "pending" | "completed";
    responses: Record<string, unknown>;
    waiver_accepted: boolean;
    signed_name: string | null;
    signed_date: string | null;
    has_ai_plan: boolean;
    expires_at: string;
    completed_at: string | null;
    created_at: string;
  }>;
}

interface ClientsResponse {
  clients: Array<{
    id: string;
    email: string;
    full_name: string;
    avatar_url?: string | null;
    is_active: boolean;
    goal_summary: string | null;
    last_workout_at: string | null;
    unread_checkins: number;
    active_routines: number;
  }>;
  pendingInvites: Array<{
    id: string;
    email: string;
    full_name: string | null;
    expires_at: string;
  }>;
}

export function TrainerClientsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [createdEmailed, setCreatedEmailed] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; fullName: string; email: string } | null>(null);

  // Onboarding form state
  const [onboardingModalOpen, setOnboardingModalOpen] = useState(false);
  const [obTargetMode, setObTargetMode] = useState<"existing" | "new">("existing");
  const [obSelectedClientId, setObSelectedClientId] = useState("");
  const [obEmail, setObEmail] = useState("");
  const [obFullName, setObFullName] = useState("");
  const [createdObUrl, setCreatedObUrl] = useState<string | null>(null);
  const [createdObEmailed, setCreatedObEmailed] = useState(false);
  const [copiedObUrl, setCopiedObUrl] = useState(false);
  const [reviewOnboardingId, setReviewOnboardingId] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["trainer-clients"],
    queryFn: () => apiFetch<ClientsResponse>("/api/trainer/clients"),
  });

  const { data: onboardingData } = useQuery({
    queryKey: ["trainer-onboarding-list"],
    queryFn: () => apiFetch<OnboardingListResponse>("/api/trainer/onboarding"),
  });

  const createOnboardingMutation = useMutation({
    mutationFn: (override?: { email: string; fullName?: string | null; clientId?: string | null }) =>
      apiFetch<{ onboardingUrl: string; emailed?: boolean }>("/api/trainer/onboarding", {
        method: "POST",
        body: JSON.stringify({
          email: override ? override.email : obEmail,
          fullName: (override ? override.fullName : obFullName) || undefined,
          clientId: override?.clientId || undefined,
        }),
      }),
    onSuccess: (res) => {
      setCreatedObUrl(res.onboardingUrl);
      setCreatedObEmailed(Boolean(res.emailed));
      setCopiedObUrl(false);
      setOnboardingModalOpen(true);
      setObSelectedClientId("");
      setObEmail("");
      setObFullName("");
      qc.invalidateQueries({ queryKey: ["trainer-onboarding-list"] });
    },
  });

  const deleteOnboardingMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/trainer/onboarding/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["trainer-onboarding-list"] }),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ clientId, isActive }: { clientId: string; isActive: boolean }) =>
      apiFetch(`/api/trainer/clients/${clientId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["trainer-clients"] }),
  });

  const deleteClientMutation = useMutation({
    mutationFn: (clientId: string) =>
      apiFetch(`/api/trainer/clients/${clientId}`, { method: "DELETE" }),
    onSuccess: () => {
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ["trainer-clients"] });
    },
  });

  const inviteMutation = useMutation({
    mutationFn: (override?: { email: string; fullName?: string | null }) =>
      apiFetch<{ inviteUrl: string; emailed?: boolean }>("/api/trainer/clients/invite", {
        method: "POST",
        body: JSON.stringify({
          email: override ? override.email : email,
          fullName: (override ? override.fullName : fullName) || undefined,
        }),
      }),
    onSuccess: (res) => {
      setCreatedUrl(res.inviteUrl);
      setCreatedEmailed(Boolean(res.emailed));
      setCopiedInvite(false);
      setInviteOpen(true);
      setEmail("");
      setFullName("");
      qc.invalidateQueries({ queryKey: ["trainer-clients"] });
    },
  });

  const filtered = (data?.clients ?? []).filter(
    (c) =>
      c.full_name.toLowerCase().includes(search.toLowerCase()) ||
      c.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Clients</h1>
          <p className="text-sm text-on-surface-secondary">
            Manage client rosters, inspect progress, and generate branded email/OAuth invite links.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setCreatedObUrl(null);
              setObSelectedClientId("");
              setObEmail("");
              setObFullName("");
              setObTargetMode((data?.clients?.length ?? 0) > 0 ? "existing" : "new");
              setOnboardingModalOpen(true);
            }}
            className="h-11 px-4 rounded-full bg-surface-card border border-outline-subtle hover:border-primary hover:text-primary text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Icon name="assignment" size={18} />
            <span>Onboard Client</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatedUrl(null);
              setInviteOpen(true);
            }}
            className="h-11 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Icon name="person_add" size={18} />
            <span>Invite Client</span>
          </button>
        </div>
      </div>

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search clients by name or email…"
        className="w-full max-w-md h-11 rounded-xl bg-surface-card border border-outline-subtle px-4 text-sm focus:outline-none focus:border-primary"
      />

      <div className="bg-surface-card border border-outline-subtle rounded-[20px] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-outline-subtle text-[11px] uppercase tracking-wider text-on-surface-muted">
              <th className="py-3.5 px-5">Client</th>
              <th className="py-3.5 px-4">Active Routines</th>
              <th className="py-3.5 px-4">Last Workout</th>
              <th className="py-3.5 px-4">Check-Ins</th>
              <th className="py-3.5 px-5 text-right">Workspace</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-subtle text-sm">
            {filtered.map((c) => (
              <tr key={c.id} className="hover:bg-surface-card-elevated/40">
                <td className="py-3.5 px-5">
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      avatarUrl={c.avatar_url}
                      fullName={c.full_name}
                      sizeClass="w-9 h-9"
                      textClass="text-xs"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold truncate">{c.full_name}</span>
                        {c.is_active === false && (
                          <span className="px-2 py-0.5 rounded-full bg-destructive-tint text-destructive border border-destructive/30 text-[10px] font-semibold shrink-0">
                            Deactivated
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-on-surface-secondary truncate">{c.email}</div>
                    </div>
                  </div>
                </td>
                <td className="py-3.5 px-4 tabular-nums">{c.active_routines}</td>
                <td className="py-3.5 px-4 text-xs text-on-surface-secondary">
                  {c.last_workout_at ? new Date(c.last_workout_at).toLocaleDateString() : "Never"}
                </td>
                <td className="py-3.5 px-4">
                  {c.unread_checkins > 0 ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-primary-tint text-primary text-xs font-semibold tabular-nums">
                      {c.unread_checkins} unread
                    </span>
                  ) : (
                    <span className="text-xs text-on-surface-muted">Up to date</span>
                  )}
                </td>
                <td className="py-3.5 px-5 text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <Link
                      to={`/admin/clients/${c.id}`}
                      className="h-8 px-3.5 rounded-full bg-surface-card-elevated hover:bg-primary hover:text-on-primary text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                    >
                      <span>Open 360°</span>
                      <Icon name="chevron_right" size={16} />
                    </Link>
                    <button
                      type="button"
                      disabled={createOnboardingMutation.isPending}
                      onClick={() =>
                        createOnboardingMutation.mutate({
                          email: c.email,
                          fullName: c.full_name,
                          clientId: c.id,
                        })
                      }
                      title={`Send onboarding questionnaire & waiver to ${c.full_name}`}
                      className="h-8 px-3 rounded-full bg-surface-card-elevated border border-outline-subtle text-on-surface-secondary hover:border-primary hover:text-primary text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Icon name="assignment" size={14} />
                      <span>Onboard</span>
                    </button>
                    <button
                      type="button"
                      disabled={toggleStatusMutation.isPending}
                      onClick={() =>
                        toggleStatusMutation.mutate({
                          clientId: c.id,
                          isActive: c.is_active === false,
                        })
                      }
                      title={c.is_active === false ? "Reactivate client" : "Deactivate client"}
                      className={`h-8 px-3 rounded-full border text-xs font-semibold cursor-pointer transition-colors ${
                        c.is_active === false
                          ? "bg-success-tint border-success/30 text-success hover:bg-success hover:text-on-success"
                          : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary hover:border-warning hover:text-warning"
                      }`}
                    >
                      {c.is_active === false ? "Reactivate" : "Deactivate"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({ id: c.id, fullName: c.full_name, email: c.email })
                      }
                      title={`Delete ${c.full_name}`}
                      aria-label={`Delete ${c.full_name}`}
                      className="w-8 h-8 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-destructive hover:text-destructive text-on-surface-muted flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Icon name="delete_outline" size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {(onboardingData?.requests?.length ?? 0) > 0 && (
        <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">Onboarding Questionnaires &amp; Waivers</h2>
              <p className="text-xs text-on-surface-muted">
                Review client goals, injuries, signed waivers, and generate tailored AI Plans
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs font-semibold tabular-nums text-on-surface-secondary">
              {onboardingData!.requests.length}
            </span>
          </div>
          <div className="divide-y divide-outline-subtle">
            {onboardingData!.requests.map((ob) => {
              const r = (ob.responses ?? {}) as Record<string, unknown>;
              const injuries = Array.isArray(r.injuriesAreas)
                ? r.injuriesAreas.filter((x): x is string => typeof x === "string" && x.toLowerCase() !== "none")
                : [];
              const hasInjury =
                injuries.length > 0 ||
                (typeof r.injuriesDetails === "string" && r.injuriesDetails.trim().length > 0);
              return (
                <div key={ob.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold truncate">{ob.full_name || ob.email}</span>
                      {ob.status === "completed" ? (
                        <span className="px-2 py-0.5 rounded-full bg-success-tint text-success text-[10px] font-semibold">
                          Completed {ob.waiver_accepted ? "· Waiver Signed" : ""}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-warning/15 text-warning text-[10px] font-semibold">
                          Pending
                        </span>
                      )}
                      {hasInjury && (
                        <span className="px-2 py-0.5 rounded-full bg-warning/15 border border-warning/35 text-warning text-[10px] font-semibold">
                          Injury Noted
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-on-surface-secondary truncate">
                      {ob.email}
                      {ob.completed_at
                        ? ` · Submitted ${new Date(ob.completed_at).toLocaleDateString()}`
                        : ` · Sent ${new Date(ob.created_at).toLocaleDateString()}`}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {ob.status === "completed" ? (
                      <button
                        type="button"
                        onClick={() => setReviewOnboardingId(ob.id)}
                        className="h-8 px-3.5 rounded-full bg-primary text-on-primary hover:bg-primary-hover text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Icon name="auto_awesome" size={14} />
                        <span>View &amp; AI Plan</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={createOnboardingMutation.isPending}
                        onClick={() =>
                          createOnboardingMutation.mutate({
                            email: ob.email,
                            fullName: ob.full_name,
                            clientId: ob.client_id,
                          })
                        }
                        className="h-8 px-3.5 rounded-full bg-primary-tint border border-primary-border text-primary hover:bg-primary hover:text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Icon name="send" size={14} />
                        <span>Resend / New Link</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={deleteOnboardingMutation.isPending}
                      onClick={() => deleteOnboardingMutation.mutate(ob.id)}
                      title="Delete onboarding record"
                      className="w-8 h-8 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-destructive hover:text-destructive text-on-surface-muted flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Icon name="delete_outline" size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {(data?.pendingInvites?.length ?? 0) > 0 && (
        <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">Pending Invitations</h2>
              <p className="text-xs text-on-surface-muted">
                Clients who haven&apos;t activated their account yet
              </p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs font-semibold tabular-nums text-on-surface-secondary">
              {data!.pendingInvites.length}
            </span>
          </div>
          <div className="divide-y divide-outline-subtle">
            {data!.pendingInvites.map((inv) => (
              <div key={inv.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{inv.full_name || inv.email}</div>
                  <div className="text-xs text-on-surface-secondary truncate">
                    {inv.email} · Expires {new Date(inv.expires_at).toLocaleDateString()}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={inviteMutation.isPending}
                  onClick={() => inviteMutation.mutate({ email: inv.email, fullName: inv.full_name })}
                  className="h-8 px-3.5 rounded-full bg-primary-tint border border-primary-border text-primary hover:bg-primary hover:text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                >
                  <Icon name="send" size={14} />
                  <span>Resend / New Link</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <ModalDialog open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite New Client">
        {createdUrl ? (
          <div className="flex flex-col gap-4">
            <div className="p-4 rounded-2xl bg-success-tint border border-success/30 text-success text-sm">
              {createdEmailed
                ? "Branded invite emailed to your client! You can also copy the full invite link below:"
                : "Branded invite link generated! Use the button below to copy the full link for your client:"}
            </div>
            <input
              readOnly
              value={createdUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full min-w-0 h-11 px-3 rounded-xl bg-surface-input border border-outline-subtle font-mono text-xs text-on-surface"
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(createdUrl);
                  setCopiedInvite(true);
                } catch {
                  // Ignore clipboard errors
                }
              }}
              className="h-11 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer"
            >
              {copiedInvite ? "Copied Full Link!" : "Copy Invite Link"}
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              inviteMutation.mutate(undefined);
            }}
            className="flex flex-col gap-3.5"
          >
            <div className="flex flex-col gap-1.5">
              <label htmlFor="inv-name" className="text-xs text-on-surface-secondary">
                Client Full Name
              </label>
              <input
                id="inv-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jordan Blake"
                className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="inv-email" className="text-xs text-on-surface-secondary">
                Client Email *
              </label>
              <input
                id="inv-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jordan@example.com"
                className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={inviteMutation.isPending}
              className="h-12 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer mt-1"
            >
              {inviteMutation.isPending ? "Generating…" : "Create Invite Link"}
            </button>
          </form>
        )}
      </ModalDialog>
      <ModalDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Permanently Delete Client?"
      >
        {deleteTarget && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-on-surface-secondary leading-relaxed">
              This will permanently remove <strong className="text-on-surface">{deleteTarget.fullName}</strong> (
              {deleteTarget.email}) along with their workout history, habits, check-ins, and sessions. If you only want
              to pause access while keeping their history, click <strong>Deactivate</strong> instead.
            </p>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 h-11 rounded-full bg-surface-card-elevated border border-outline-subtle text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteClientMutation.isPending}
                onClick={() => deleteClientMutation.mutate(deleteTarget.id)}
                className="flex-1 h-11 rounded-full bg-destructive text-on-destructive text-sm font-semibold cursor-pointer"
              >
                {deleteClientMutation.isPending ? "Deleting…" : "Delete Client"}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        open={onboardingModalOpen}
        onClose={() => setOnboardingModalOpen(false)}
        title="Onboard Client"
      >
        {createdObUrl ? (
          <div className="flex flex-col gap-4">
            <div className="p-4 rounded-2xl bg-success-tint border border-success/30 text-success text-sm">
              {createdObEmailed
                ? "Onboarding questionnaire & waiver emailed! You can also copy the direct link below:"
                : "Onboarding form link created! Share this link with your client or prospect:"}
            </div>
            <input
              readOnly
              value={createdObUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full min-w-0 h-11 px-3 rounded-xl bg-surface-input border border-outline-subtle font-mono text-xs text-on-surface"
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(createdObUrl);
                  setCopiedObUrl(true);
                } catch {
                  // Ignore clipboard errors
                }
              }}
              className="h-11 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer"
            >
              {copiedObUrl ? "Copied Onboarding Link!" : "Copy Onboarding Link"}
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (obTargetMode === "existing") {
                const chosen = (data?.clients ?? []).find((c) => c.id === obSelectedClientId);
                if (!chosen) return;
                createOnboardingMutation.mutate({
                  email: chosen.email,
                  fullName: chosen.full_name,
                  clientId: chosen.id,
                });
              } else {
                createOnboardingMutation.mutate(undefined);
              }
            }}
            className="flex flex-col gap-3.5"
          >
            <p className="text-xs text-on-surface-secondary leading-relaxed">
              Send a branded onboarding questionnaire &amp; touch-signable liability waiver to an enrolled client or new
              prospect. No login required — responses link straight to their profile.
            </p>

            {(data?.clients?.length ?? 0) > 0 && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-input border border-outline-subtle">
                <button
                  type="button"
                  onClick={() => setObTargetMode("existing")}
                  className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    obTargetMode === "existing"
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-secondary hover:text-on-surface"
                  }`}
                >
                  Enrolled Client
                </button>
                <button
                  type="button"
                  onClick={() => setObTargetMode("new")}
                  className={`h-9 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    obTargetMode === "new"
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-secondary hover:text-on-surface"
                  }`}
                >
                  New Email / Prospect
                </button>
              </div>
            )}

            {obTargetMode === "existing" && (data?.clients?.length ?? 0) > 0 ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="ob-existing-client" className="text-xs text-on-surface-secondary">
                  Select Enrolled Client *
                </label>
                <select
                  id="ob-existing-client"
                  required
                  value={obSelectedClientId}
                  onChange={(e) => setObSelectedClientId(e.target.value)}
                  className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
                >
                  <option value="">Choose a client…</option>
                  {(data?.clients ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name} ({c.email})
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="ob-name" className="text-xs text-on-surface-secondary">
                    Client / Prospect Name
                  </label>
                  <input
                    id="ob-name"
                    value={obFullName}
                    onChange={(e) => setObFullName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="ob-email" className="text-xs text-on-surface-secondary">
                    Email Address *
                  </label>
                  <input
                    id="ob-email"
                    type="email"
                    required
                    value={obEmail}
                    onChange={(e) => setObEmail(e.target.value)}
                    placeholder="alex@example.com"
                    className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={
                createOnboardingMutation.isPending ||
                (obTargetMode === "existing" && (data?.clients?.length ?? 0) > 0 && !obSelectedClientId)
              }
              className="h-12 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer mt-1 disabled:opacity-40"
            >
              {createOnboardingMutation.isPending ? "Sending…" : "Onboard Client"}
            </button>
          </form>
        )}
      </ModalDialog>

      <OnboardingReviewModal
        onboardingId={reviewOnboardingId}
        onClose={() => setReviewOnboardingId(null)}
      />
    </div>
  );
}
