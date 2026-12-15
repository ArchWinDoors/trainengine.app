import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { UserAvatar } from "../components/UserAvatar";
import { apiFetch } from "../lib/api";

interface ClientsResponse {
  clients: Array<{
    id: string;
    email: string;
    full_name: string;
    avatar_url?: string | null;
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

  const { data } = useQuery({
    queryKey: ["trainer-clients"],
    queryFn: () => apiFetch<ClientsResponse>("/api/trainer/clients"),
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      apiFetch<{ inviteUrl: string }>("/api/trainer/clients/invite", {
        method: "POST",
        body: JSON.stringify({ email, fullName: fullName || undefined }),
      }),
    onSuccess: (res) => {
      setCreatedUrl(res.inviteUrl);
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
                      <div className="font-semibold truncate">{c.full_name}</div>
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
                  <Link
                    to={`/admin/clients/${c.id}`}
                    className="h-8 px-3.5 rounded-full bg-surface-card-elevated hover:bg-primary hover:text-on-primary text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                  >
                    <span>Open 360°</span>
                    <Icon name="chevron_right" size={16} />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ModalDialog open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite New Client">
        {createdUrl ? (
          <div className="flex flex-col gap-4">
            <div className="p-4 rounded-2xl bg-success-tint border border-success/30 text-success text-sm">
              Branded invite link generated! Share this link with your client to onboard via Email or Google/Apple OAuth:
            </div>
            <div className="p-3 rounded-xl bg-surface-input border border-outline-subtle font-mono text-xs break-all select-all">
              {createdUrl}
            </div>
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(createdUrl)}
              className="h-11 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer"
            >
              Copy Invite Link
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              inviteMutation.mutate();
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
    </div>
  );
}
