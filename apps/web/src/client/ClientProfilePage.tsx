import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";

export function ClientProfilePage() {
  const { user, logout } = useApp();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [stepInput, setStepInput] = useState("");

  const { data } = useQuery({
    queryKey: ["client-steps"],
    queryFn: () => apiFetch<{ steps: Array<{ logged_date: string; steps: number }> }>("/api/client/steps"),
  });

  const saveSteps = useMutation({
    mutationFn: (steps: number) =>
      apiFetch("/api/client/steps", { method: "POST", body: JSON.stringify({ steps }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-steps"] });
      setStepInput("");
    },
  });

  const stepRows = data?.steps ?? [];
  const maxSteps = Math.max(...stepRows.map((s) => s.steps), 10000);
  const todaySteps = stepRows[0]?.steps ?? 0;

  return (
    <div className="w-full max-w-xl mx-auto px-4 pt-5 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Profile</h1>
        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate("/login", { replace: true });
          }}
          className="h-9 px-4 rounded-full bg-destructive-tint text-destructive border border-destructive/30 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Icon name="logout" size={16} />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Athlete Card */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex items-center gap-4">
        <div className="w-14 h-14 rounded-full bg-primary-tint border border-primary-border text-primary flex items-center justify-center text-lg font-bold">
          {(user?.fullName || "U")
            .split(" ")
            .map((p) => p[0])
            .join("")
            .slice(0, 2)
            .toUpperCase()}
        </div>
        <div>
          <h2 className="text-lg font-bold">{user?.fullName}</h2>
          <p className="text-sm text-on-surface-secondary">{user?.email}</p>
        </div>
      </section>

      {/* Check-Ins Shortcut */}
      <Link
        to="/app/check-in"
        className="bg-surface-card hover:bg-surface-card-elevated border border-outline-subtle rounded-[20px] p-4 flex items-center justify-between transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-tint text-primary flex items-center justify-center">
            <Icon name="checklist" size={20} />
          </div>
          <span className="font-semibold">Check-Ins</span>
        </div>
        <Icon name="chevron_right" size={20} className="text-on-surface-muted" />
      </Link>

      {/* Daily Steps Bar Chart + Quick Log */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs uppercase tracking-wider text-on-surface-secondary font-semibold">
              Daily Steps
            </div>
            <div className="text-2xl font-bold tabular-nums mt-0.5">
              {todaySteps.toLocaleString()} <span className="text-sm font-normal text-on-surface-secondary">steps</span>
            </div>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (stepInput) saveSteps.mutate(Number(stepInput));
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="number"
              min={0}
              placeholder="Log steps"
              value={stepInput}
              onChange={(e) => setStepInput(e.target.value)}
              className="w-28 h-9 rounded-xl bg-surface-input border border-outline-subtle px-2.5 text-xs tabular-nums"
            />
            <button
              type="submit"
              className="h-9 px-3 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer"
            >
              Save
            </button>
          </form>
        </div>

        <div className="h-28 flex items-end gap-2 pt-2">
          {[...stepRows].reverse().slice(-7).map((s) => (
            <div key={s.logged_date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
              <div
                className="w-full rounded-t-lg bg-primary transition-all"
                style={{ height: `${Math.max(8, Math.round((s.steps / maxSteps) * 100))}%` }}
              />
              <span className="text-[10px] text-on-surface-muted tabular-nums">
                {s.logged_date.slice(5)}
              </span>
            </div>
          ))}
          {stepRows.length === 0 && (
            <div className="w-full text-center text-xs text-on-surface-muted self-center">
              Log your daily steps to start your trend chart.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
