import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";

interface OverviewResponse {
  kpis: {
    activeClients: number;
    workoutsLogged7d: number;
    pendingCheckins: number;
    attentionFlags: number;
  };
  pendingCheckins: Array<{
    id: string;
    client_id: string;
    client_name: string;
    template_title: string;
    submitted_date: string;
    needs_attention: boolean;
    answers: Record<string, unknown>;
  }>;
  recentActivity: Array<{
    id: string;
    client_id: string;
    client_name: string;
    routine_title: string;
    duration_seconds: number | null;
    completed_at: string;
  }>;
}

function formatPlainDate(raw: string): string {
  const m = String(raw || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return raw;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dt.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function TrainerOverviewPage() {
  const qc = useQueryClient();
  const [reviewItem, setReviewItem] = useState<OverviewResponse["pendingCheckins"][number] | null>(null);
  const [feedback, setFeedback] = useState("");

  const { data } = useQuery({
    queryKey: ["trainer-overview"],
    queryFn: () => apiFetch<OverviewResponse>("/api/trainer/overview"),
  });

  const reviewMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/trainer/checkins/${reviewItem!.id}/review`, {
        method: "POST",
        body: JSON.stringify({ trainerFeedback: feedback, alsoPostAsCoachNote: true }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-overview"] });
      setReviewItem(null);
      setFeedback("");
    },
  });

  const kpis = data?.kpis ?? {
    activeClients: 0,
    workoutsLogged7d: 0,
    pendingCheckins: 0,
    attentionFlags: 0,
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Coaching Overview</h1>
          <p className="text-sm text-on-surface-secondary">
            Monitor client adherence, review post-workout check-ins, and send coaching updates.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to="/admin/schemas"
            className="h-10 px-4 rounded-full bg-surface-card border border-outline-subtle hover:border-outline text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <Icon name="assignment" size={18} />
            <span>New Plan</span>
          </Link>
          <Link
            to="/admin/clients"
            className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <Icon name="person_add" size={18} />
            <span>Invite Client</span>
          </Link>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Active Clients", value: kpis.activeClients, icon: "group", danger: false },
          { label: "Workouts (7d)", value: kpis.workoutsLogged7d, icon: "fitness_center", danger: false },
          { label: "Pending Check-Ins", value: kpis.pendingCheckins, icon: "fact_check", danger: false },
          { label: "Needs Attention", value: kpis.attentionFlags, icon: "warning", danger: kpis.attentionFlags > 0 },
        ].map((k) => (
          <div
            key={k.label}
            className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex items-center gap-4"
          >
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                k.danger ? "bg-destructive-tint text-destructive" : "bg-primary-tint text-primary"
              }`}
            >
              <Icon name={k.icon} size={22} />
            </div>
            <div>
              <div className="text-xs text-on-surface-secondary">{k.label}</div>
              <div className="text-2xl font-bold tabular-nums">{k.value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* 8 / 4 Split: Check-In Queue + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Check-In Review Queue</h2>
            <span className="text-xs text-on-surface-muted tabular-nums">
              {data?.pendingCheckins.length ?? 0} awaiting review
            </span>
          </div>

          {(data?.pendingCheckins.length ?? 0) === 0 ? (
            <div className="py-10 text-center text-sm text-on-surface-muted">
              All caught up! No pending client check-ins right now.
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {data!.pendingCheckins.map((c) => (
                <div
                  key={c.id}
                  className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{c.client_name}</span>
                      {c.needs_attention && (
                        <span className="px-2 py-0.5 rounded-full bg-destructive-tint text-destructive text-[11px] font-semibold">
                          Attention
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-on-surface-secondary mt-0.5">
                      {c.template_title} · {formatPlainDate(c.submitted_date)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReviewItem(c)}
                    className="h-9 px-4 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Review
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
          <h2 className="text-lg font-semibold">Recent Workouts</h2>
          {(data?.recentActivity.length ?? 0) === 0 ? (
            <div className="py-10 text-center text-sm text-on-surface-muted">
              Completed client workouts will appear here live.
            </div>
          ) : (
            <ul className="divide-y divide-outline-subtle">
              {data!.recentActivity.map((a) => (
                <li key={a.id} className="py-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      to={`/admin/clients/${a.client_id}`}
                      className="text-sm font-semibold hover:text-primary"
                    >
                      {a.client_name}
                    </Link>
                    <div className="text-xs text-on-surface-secondary truncate">{a.routine_title}</div>
                  </div>
                  <span className="text-xs text-on-surface-muted tabular-nums shrink-0">
                    {a.duration_seconds ? `${Math.round(a.duration_seconds / 60)} min` : "Done"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <ModalDialog
        open={Boolean(reviewItem)}
        onClose={() => setReviewItem(null)}
        title={reviewItem ? `Check-In · ${reviewItem.client_name}` : "Review Check-In"}
      >
        {reviewItem && (
          <div className="flex flex-col gap-4">
            <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-4 flex flex-col gap-2">
              {Object.entries(reviewItem.answers).map(([k, v]) => (
                <div key={k} className="text-sm flex justify-between gap-4 border-b border-outline-subtle/60 pb-1.5 last:border-0">
                  <span className="text-on-surface-secondary capitalize">{k.replace(/_/g, " ")}</span>
                  <span className="font-medium text-right">{String(v)}</span>
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                reviewMutation.mutate();
              }}
              className="flex flex-col gap-3"
            >
              <label className="text-xs font-medium text-on-surface-secondary">
                Coach Feedback (also posted to client&apos;s Home Notes card)
              </label>
              <textarea
                rows={3}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Great effort today! Let's reduce bench load slightly if shoulder feels tight."
                className="w-full bg-surface-input border border-outline-subtle rounded-xl p-3 text-sm"
              />
              <button
                type="submit"
                className="h-11 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer"
              >
                Mark Reviewed &amp; Send Note
              </button>
            </form>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
