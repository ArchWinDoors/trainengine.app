import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import { formatDate, formatWeekdayDate } from "../lib/formatDate";

interface HomeResponse {
  tasksSummary: { completed: number; total: number };
  todayWorkouts?: Array<{
    assignment_id: string;
    schema_id: string;
    title: string;
    is_any_day?: boolean;
    completed_today: boolean;
  }>;
  checkins: Array<{
    assignment_id: string;
    template_id: string;
    cadence?: "post_workout" | "daily" | "weekly";
    trigger_mode?: "post_workout" | "daily" | "weekly";
    reminder_enabled?: boolean;
    reminder_time?: string | null;
    title: string;
    question_count: number;
    completed_today: boolean;
  }>;
  habits: Array<{
    id: string;
    title: string;
    icon_key: string;
    target_value: string;
    unit: string;
    logged_value: string;
    completed: boolean;
  }>;
  resources: { vault: number; collection: number };
  notes: Array<{
    id: string;
    title: string | null;
    body: string;
    is_pinned?: boolean;
    coach_name: string;
    created_at: string;
  }>;
}

export function ClientHomePage() {
  const { tenant, user } = useApp();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["client-home"],
    queryFn: () => apiFetch<HomeResponse>("/api/client/home"),
  });

  const [notifPerm, setNotifPerm] = useState<NotificationPermission | "unsupported">(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
    return window.Notification.permission;
  });

  const pendingDailyCheckins = (data?.checkins ?? []).filter(
    (c) => !c.completed_today && (c.cadence === "daily" || c.trigger_mode === "daily")
  );

  // Fire a once-per-day browser/PWA notification reminder if the client has an incomplete Daily Check-In
  // and has granted browser notification permission.
  useEffect(() => {
    if (notifPerm !== "granted" || pendingDailyCheckins.length === 0) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const todayKey = new Date().toISOString().slice(0, 10);
    for (const c of pendingDailyCheckins) {
      const storageKey = `te_daily_checkin_notified_${c.template_id}_${todayKey}`;
      if (window.localStorage.getItem(storageKey)) continue;
      if (c.reminder_time) {
        const [hh, mm] = c.reminder_time.split(":").map(Number);
        const now = new Date();
        if (Number.isFinite(hh) && Number.isFinite(mm)) {
          if (now.getHours() * 60 + now.getMinutes() < hh * 60 + mm) continue;
        }
      }
      try {
        new window.Notification(`${tenant?.brandName ?? "TrainEngine"} — ${c.title}`, {
          body: "Friendly reminder to complete your Daily Check-In today.",
        });
        window.localStorage.setItem(storageKey, "1");
      } catch {
        // Notification API blocked in embedded WebView
      }
    }
  }, [notifPerm, pendingDailyCheckins.length, tenant?.brandName]);

  async function requestDailyReminders() {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const res = await window.Notification.requestPermission();
      setNotifPerm(res);
    } catch {
      // Ignore permission errors
    }
  }

  const toggleHabit = useMutation({
    mutationFn: (h: HomeResponse["habits"][number]) =>
      apiFetch(`/api/client/habits/${h.id}/log`, {
        method: "POST",
        body: JSON.stringify({ value: h.completed ? 0 : Number(h.target_value) }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["client-home"] }),
  });

  const firstName = user?.fullName?.split(" ")[0] || "Athlete";
  const todayLabel = formatWeekdayDate(new Date(), "long").toUpperCase();

  return (
    <div className="w-full max-w-[480px] md:max-w-3xl mx-auto">
      {/* Branded Curved Hero Header */}
      <header className="bg-gradient-to-b from-header-gradient-start to-header-gradient-end px-5 pt-5 pb-12 text-on-primary md:rounded-b-3xl">
        <div className="flex items-center justify-between gap-3 mb-6">
          <div className="w-10 h-10 rounded-full bg-surface-pill-active/90 flex items-center justify-center text-primary overflow-hidden shrink-0">
            {(tenant?.iconUrl || tenant?.logoUrl) ? (
              <img
                src={(tenant.iconUrl || tenant.logoUrl)!}
                alt={tenant.brandName}
                className="w-full h-full object-contain p-1.5"
              />
            ) : (
              <Icon name="bolt" size={20} filled />
            )}
          </div>
          <span className="text-base sm:text-lg font-semibold tracking-tight truncate min-w-0 text-center">
            {tenant?.brandName ?? "TrainEngine"}
          </span>
          <div className="flex items-center gap-1 bg-surface-pill-active/90 rounded-full p-1 shrink-0">
            <Link
              to="/app/check-in"
              aria-label="Notifications"
              className="relative w-8 h-8 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-card-elevated"
            >
              <Icon name="notifications" size={18} />
              {(data?.checkins.some((c) => !c.completed_today) ?? false) && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-primary" />
              )}
            </Link>
            <Link
              to="/app/profile"
              aria-label="Messages"
              className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface hover:bg-surface-card-elevated"
            >
              <Icon name="chat_bubble" size={18} />
            </Link>
          </div>
        </div>

        <div className="flex flex-col gap-1 pb-2">
          <span className="text-[11px] font-semibold uppercase tracking-widest opacity-80">
            {todayLabel}
          </span>
          <h1 className="text-2xl font-bold tracking-tight">Hi {firstName}</h1>
        </div>
      </header>

      {/* Overlapping Obsidian Content Sheet */}
      <main className="-mt-6 bg-surface rounded-t-3xl px-4 pt-5 flex flex-col gap-4 md:grid md:grid-cols-2 md:items-start">
        {/* Tasks Card */}
        <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-primary-tint flex items-center justify-center text-primary shrink-0">
                <Icon name="task_alt" size={20} />
              </div>
              <h2 className="text-lg font-semibold">Tasks</h2>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <Link
                to="/app/habits"
                className="px-2.5 py-1 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold hover:bg-primary hover:text-on-primary transition-colors inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Icon name="add" size={14} />
                <span>Log Activity</span>
              </Link>
              <span className="px-2.5 py-1 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs font-medium text-on-surface-secondary tabular-nums whitespace-nowrap">
                {data ? `${data.tasksSummary.completed}/${data.tasksSummary.total} Done` : "…"}
              </span>
            </div>
          </div>

          {isLoading ? (
            <div className="py-6 text-center text-sm text-on-surface-muted">Loading today&apos;s plan…</div>
          ) : (
            <>
              {pendingDailyCheckins.length > 0 && (
                <div className="rounded-2xl bg-primary-tint/50 border border-primary-border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon name="notifications_active" size={17} className="text-primary shrink-0" />
                    <span className="text-on-surface">
                      <strong>Reminder:</strong> {pendingDailyCheckins[0].title} is ready in your tasks today.
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {notifPerm === "default" && (
                      <button
                        type="button"
                        onClick={() => void requestDailyReminders()}
                        className="h-7 px-2.5 rounded-full bg-surface-card border border-outline-subtle text-on-surface-secondary hover:text-on-surface text-[11px] font-semibold cursor-pointer"
                      >
                        Enable Alerts
                      </button>
                    )}
                    <Link
                      to={`/app/check-in?templateId=${pendingDailyCheckins[0].template_id}`}
                      className="h-7 px-3 rounded-full bg-primary text-on-primary text-[11px] font-semibold inline-flex items-center"
                    >
                      Open
                    </Link>
                  </div>
                </div>
              )}

              <ul className="divide-y divide-outline-subtle -mx-4">
                {(data?.todayWorkouts ?? [])
                  .filter((w) => !w.completed_today)
                  .map((w) => (
                    <li key={w.assignment_id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <Link
                        to={`/app/workouts?schema=${w.schema_id}`}
                        className="flex items-center gap-3 min-w-0 flex-1"
                      >
                        <div className="w-10 h-10 rounded-full bg-primary-tint border border-primary-border flex items-center justify-center text-primary shrink-0">
                          <Icon name="fitness_center" size={20} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[15px] font-semibold leading-snug line-clamp-2">{w.title}</div>
                          <div className="text-xs text-primary font-medium mt-0.5">
                            {w.is_any_day
                              ? "Any day · Tap to start"
                              : "Trainer suggested today · Tap to start"}
                          </div>
                        </div>
                      </Link>
                      <span className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 border-2 border-primary" />
                    </li>
                  ))}

                {data?.checkins.map((c) => {
                  const cadenceLabel =
                    c.cadence === "daily" || c.trigger_mode === "daily"
                      ? "Daily Check-In"
                      : c.cadence === "weekly" || c.trigger_mode === "weekly"
                        ? "Weekly Check-In"
                        : "Post Workout";
                  return (
                    <li key={c.assignment_id} className="px-4 py-3 flex items-center justify-between gap-3">
                      <Link to={`/app/check-in?templateId=${c.template_id}`} className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-full bg-surface-card-elevated border border-outline-subtle flex items-center justify-center text-primary shrink-0">
                          <Icon name="assignment" size={20} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[15px] font-semibold truncate">{c.title}</div>
                          <div className="text-xs text-on-surface-secondary">
                            {c.completed_today
                              ? "Completed today"
                              : `${cadenceLabel} · Not Started · ${c.question_count} questions`}
                          </div>
                        </div>
                      </Link>
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                          c.completed_today
                            ? "bg-primary text-on-primary"
                            : "border-2 border-outline-strong"
                        }`}
                      >
                        {c.completed_today && <Icon name="check" size={16} />}
                      </span>
                    </li>
                  );
                })}

                {data?.habits.map((h) => (
                  <li key={h.id} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-surface-card-elevated border border-outline-subtle flex items-center justify-center text-primary shrink-0">
                        <Icon name={h.icon_key || "target"} size={20} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[15px] font-semibold truncate">{h.title}</div>
                        <div className="text-xs text-on-surface-secondary tabular-nums">
                          {Number(h.logged_value)}/{Number(h.target_value)} {h.unit}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleHabit.mutate(h)}
                      aria-pressed={h.completed}
                      aria-label={`Toggle ${h.title}`}
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        h.completed
                          ? "bg-primary text-on-primary"
                          : "border-2 border-outline-strong hover:border-primary"
                      }`}
                    >
                      {h.completed && <Icon name="check" size={16} />}
                    </button>
                  </li>
                ))}
              </ul>

              {(data?.todayWorkouts ?? []).some((w) => w.completed_today) && (
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-success">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Icon name="check_circle" size={16} />
                    <span>
                      Workout completed today:{" "}
                      {(data?.todayWorkouts ?? [])
                        .filter((w) => w.completed_today)
                        .map((w) => w.title)
                        .join(", ")}
                    </span>
                  </span>
                  <Link to="/app/workouts" className="text-primary font-semibold hover:underline">
                    Choose another
                  </Link>
                </div>
              )}
            </>
          )}
        </section>

        {/* Resources Card (hidden until Trainer Resource / Vault area & onboarding PDF storage are enabled) */}
        {false && (
          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-primary-tint flex items-center justify-center text-primary">
                <Icon name="library_books" size={20} />
              </div>
              <h2 className="text-lg font-semibold">Resources</h2>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-3.5 flex flex-col gap-2">
                <div className="w-9 h-9 rounded-xl bg-primary-tint text-primary flex items-center justify-center">
                  <Icon name="folder_open" size={20} />
                </div>
                <div className="text-sm font-semibold">
                  Vault <span className="text-on-surface-secondary font-normal tabular-nums">({data?.resources.vault ?? 0})</span>
                </div>
              </div>
              <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-3.5 flex flex-col gap-2">
                <div className="w-9 h-9 rounded-xl bg-primary-tint text-primary flex items-center justify-center">
                  <Icon name="collections_bookmark" size={20} />
                </div>
                <div className="text-sm font-semibold">
                  Collections <span className="text-on-surface-secondary font-normal tabular-nums">({data?.resources.collection ?? 0})</span>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Trainer Notes Card */}
        <article className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-primary-tint flex items-center justify-center text-primary shrink-0">
                <Icon name="sticky_note_2" size={20} />
              </div>
              <div>
                <h2 className="text-lg font-semibold">Trainer Notes</h2>
                {data?.notes[0] && (
                  <p className="text-xs text-on-surface-secondary">
                    Latest from {data.notes[0].coach_name}
                  </p>
                )}
              </div>
            </div>
            {(data?.notes.length ?? 0) > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs font-medium text-on-surface-secondary tabular-nums">
                {data!.notes.length}
              </span>
            )}
          </div>
          {data?.notes.length ? (
            <div className="flex flex-col gap-2.5">
              {data.notes.map((note) => (
                <div
                  key={note.id}
                  className="rounded-2xl bg-surface-card-elevated border border-outline-subtle p-3.5 flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {note.is_pinned && (
                        <Icon name="push_pin" size={14} className="text-primary shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-on-surface truncate">
                        {note.title || note.coach_name}
                      </span>
                    </div>
                    <span className="text-[11px] text-on-surface-muted tabular-nums shrink-0">
                      {formatDate(note.created_at)}
                    </span>
                  </div>
                  <p className="text-sm text-on-surface-secondary leading-relaxed whitespace-pre-line">
                    {note.body}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-on-surface-muted text-center py-3">
              Your coach hasn&apos;t added any notes yet. You&apos;ll see them here once they do!
            </p>
          )}
        </article>
      </main>
    </div>
  );
}
