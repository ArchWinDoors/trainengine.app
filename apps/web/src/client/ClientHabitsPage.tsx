import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";

interface HomeHabit {
  id: string;
  title: string;
  icon_key: string;
  target_value: string;
  unit: string;
  logged_value: string;
  completed: boolean;
}

const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function ClientHabitsPage() {
  const qc = useQueryClient();
  const [activeHabit, setActiveHabit] = useState<HomeHabit | null>(null);
  const [logValue, setLogValue] = useState("");

  const { data } = useQuery({
    queryKey: ["client-home"],
    queryFn: () => apiFetch<{ habits: HomeHabit[] }>("/api/client/home"),
  });

  const logMutation = useMutation({
    mutationFn: ({ id, value }: { id: string; value: number }) =>
      apiFetch(`/api/client/habits/${id}/log`, {
        method: "POST",
        body: JSON.stringify({ value }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-home"] });
      setActiveHabit(null);
    },
  });

  const habits = data?.habits ?? [];
  const completedCount = habits.filter((h) => h.completed).length;
  const pct = habits.length ? Math.round((completedCount / habits.length) * 100) : 0;
  const todayIdx = (new Date().getDay() + 6) % 7;

  return (
    <div className="w-full max-w-xl mx-auto px-4 pt-5 flex flex-col gap-4">
      <h1 className="text-2xl font-bold tracking-tight">Habits</h1>

      {/* Weekly Progress Ring Card */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex items-center justify-between">
        <div>
          <div className="text-sm text-on-surface-secondary">Today&apos;s Progress</div>
          <div className="text-3xl font-bold tabular-nums mt-1">{pct}%</div>
          <div className="text-xs text-on-surface-muted mt-0.5 tabular-nums">
            {completedCount} of {habits.length} daily goals complete
          </div>
        </div>
        <svg viewBox="0 0 64 64" className="w-16 h-16 -rotate-90">
          <circle cx="32" cy="32" r="26" fill="none" stroke="#2C2F32" strokeWidth="6" />
          <circle
            cx="32"
            cy="32"
            r="26"
            fill="none"
            stroke="var(--brand-primary)"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={`${(pct / 100) * 163.36} 163.36`}
          />
        </svg>
      </section>

      {/* 7-Day Habit Matrix */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Daily Habits</h2>
          <div className="flex items-center gap-2 text-[11px] text-on-surface-muted">
            {DAYS.map((d, idx) => (
              <span
                key={d}
                className={`w-6 text-center py-0.5 rounded-md ${
                  idx === todayIdx ? "bg-surface-card-header text-on-surface font-semibold" : ""
                }`}
              >
                {d}
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-col divide-y divide-outline-subtle">
          {habits.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => {
                setActiveHabit(h);
                setLogValue(String(Number(h.logged_value)));
              }}
              className="py-3.5 flex items-center justify-between gap-3 text-left hover:bg-surface-card-elevated/40 rounded-xl px-1 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-surface-card-elevated border border-outline-subtle text-primary flex items-center justify-center shrink-0">
                  <Icon name={h.icon_key || "target"} size={20} />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{h.title}</div>
                  <div className="text-xs text-on-surface-secondary tabular-nums">
                    {Number(h.logged_value)}/{Number(h.target_value)} {h.unit}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {DAYS.map((d, idx) => (
                  <span
                    key={d}
                    className={`w-6 flex justify-center`}
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        idx === todayIdx && h.completed
                          ? "bg-primary"
                          : "bg-primary-tint border border-primary-border/40"
                      }`}
                    />
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>
      </section>

      <ModalDialog
        open={Boolean(activeHabit)}
        onClose={() => setActiveHabit(null)}
        title={activeHabit?.title ?? "Log Habit"}
        maxWidthClass="max-w-sm"
      >
        {activeHabit && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              logMutation.mutate({ id: activeHabit.id, value: Number(logValue || 0) });
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col items-center py-3">
              <div className="w-36 h-36 rounded-full border-4 border-primary-border flex flex-col items-center justify-center">
                <span className="text-3xl font-bold tabular-nums">
                  {logValue || 0} <span className="text-sm font-normal text-on-surface-secondary">{activeHabit.unit}</span>
                </span>
                <span className="text-xs text-on-surface-muted tabular-nums">
                  Goal: {Number(activeHabit.target_value)} {activeHabit.unit}
                </span>
              </div>
            </div>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={logValue}
              onChange={(e) => setLogValue(e.target.value)}
              className="w-full h-12 rounded-xl bg-surface-input border border-outline-subtle text-center text-xl font-semibold tabular-nums focus:outline-none focus:border-primary"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLogValue(String(Number(activeHabit.target_value)))}
                className="h-12 px-4 rounded-full bg-surface-card-elevated text-xs font-semibold cursor-pointer"
              >
                Mark Full
              </button>
              <button
                type="submit"
                className="flex-1 h-12 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
              >
                Save Progress
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
