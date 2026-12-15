import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { apiFetch } from "../lib/api";

interface Client360Response {
  client: {
    id: string;
    full_name: string;
    email: string;
    goal_summary: string | null;
  };
  assignments: Array<{ id: string; schema_id: string; title: string; is_active: boolean }>;
  checkinAssignments?: Array<{ id: string; template_id: string; cadence: string; title: string }>;
  recentSessions: Array<{ id: string; routine_title: string; status: string; started_at: string; duration_seconds: number | null }>;
  habits: Array<{ id: string; title: string; target_value: string; unit: string; completed_last_7d: number }>;
  activities?: Array<{
    id: string;
    activity_type: string;
    title: string;
    icon_key: string;
    duration_minutes: number;
    distance_km: string | null;
    intensity: string;
    notes: string | null;
    logged_date: string;
  }>;
  bodyWeights?: Array<{
    id: string;
    logged_date: string;
    weight_kg: number;
    body_fat_pct: number | null;
    notes: string | null;
    source: string;
  }>;
  notes: Array<{ id: string; title: string | null; body: string; created_at: string; author_name: string }>;
}

export function TrainerClient360Page() {
  const { clientId } = useParams();
  const qc = useQueryClient();
  const [noteBody, setNoteBody] = useState("");
  const [habitTitle, setHabitTitle] = useState("");
  const [habitTarget, setHabitTarget] = useState("10");
  const [habitUnit, setHabitUnit] = useState("min");
  const [selectedSchemaId, setSelectedSchemaId] = useState("");
  const [selectedCheckinId, setSelectedCheckinId] = useState("");
  const [checkinCadence, setCheckinCadence] = useState<"post_workout" | "weekly" | "daily">("post_workout");

  const { data } = useQuery({
    queryKey: ["trainer-client-360", clientId],
    queryFn: () => apiFetch<Client360Response>(`/api/trainer/clients/${clientId}/360`),
    enabled: Boolean(clientId),
  });

  const { data: schemasData } = useQuery({
    queryKey: ["trainer-schemas"],
    queryFn: () => apiFetch<{ schemas: Array<{ id: string; title: string }> }>("/api/trainer/schemas"),
  });

  const { data: checkinTemplatesData } = useQuery({
    queryKey: ["trainer-checkin-templates"],
    queryFn: () =>
      apiFetch<{ templates: Array<{ id: string; title: string }> }>("/api/trainer/checkin-templates"),
  });

  const postNote = useMutation({
    mutationFn: () =>
      apiFetch(`/api/trainer/clients/${clientId}/notes`, {
        method: "POST",
        body: JSON.stringify({ title: "Coach Update", body: noteBody, isPinned: false }),
      }),
    onSuccess: () => {
      setNoteBody("");
      qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] });
    },
  });

  const addHabit = useMutation({
    mutationFn: () =>
      apiFetch(`/api/trainer/clients/${clientId}/habits`, {
        method: "POST",
        body: JSON.stringify({
          title: habitTitle,
          targetValue: Number(habitTarget || 1),
          unit: habitUnit,
        }),
      }),
    onSuccess: () => {
      setHabitTitle("");
      qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] });
    },
  });

  const assignSchema = useMutation({
    mutationFn: () => {
      const existingIds = (data?.assignments ?? [])
        .filter((a) => a.is_active)
        .map((a) => a.schema_id);
      const unique = Array.from(new Set([...existingIds, selectedSchemaId]));
      return apiFetch(`/api/trainer/clients/${clientId}/assignments`, {
        method: "PUT",
        body: JSON.stringify({
          assignments: unique.map((schemaId, idx) => ({ schemaId, sortOrder: idx })),
        }),
      });
    },
    onSuccess: () => {
      setSelectedSchemaId("");
      qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] });
    },
  });

  const assignCheckin = useMutation({
    mutationFn: () =>
      apiFetch(`/api/trainer/clients/${clientId}/checkins`, {
        method: "POST",
        body: JSON.stringify({ templateId: selectedCheckinId, cadence: checkinCadence }),
      }),
    onSuccess: () => {
      setSelectedCheckinId("");
      qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] });
    },
  });

  const removeCheckinAssignment = useMutation({
    mutationFn: (assignmentId: string) =>
      apiFetch(`/api/trainer/clients/${clientId}/checkins/${assignmentId}`, {
        method: "DELETE",
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] }),
  });

  if (!data) {
    return <div className="py-12 text-center text-sm text-on-surface-muted">Loading client workspace…</div>;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/admin/clients"
            className="w-9 h-9 rounded-full bg-surface-card border border-outline-subtle flex items-center justify-center text-on-surface-secondary"
          >
            <Icon name="chevron_left" size={20} />
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{data.client.full_name} — 360° Workspace</h1>
            <p className="text-sm text-on-surface-secondary">
              {data.client.email} {data.client.goal_summary ? `· ${data.client.goal_summary}` : ""}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 8 cols: Assigned Programs, Habits & Sessions */}
        <div className="lg:col-span-8 flex flex-col gap-5">
          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
            <h2 className="text-lg font-semibold">Assigned Workout Plans</h2>
            <div className="flex flex-wrap gap-2">
              {data.assignments.filter((a) => a.is_active).map((a) => (
                <span
                  key={a.id}
                  className="px-3.5 py-1.5 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold"
                >
                  {a.title}
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <select
                value={selectedSchemaId}
                onChange={(e) => setSelectedSchemaId(e.target.value)}
                className="flex-1 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              >
                <option value="">Select a workout plan to assign…</option>
                {(schemasData?.schemas ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!selectedSchemaId}
                onClick={() => assignSchema.mutate()}
                className="h-10 px-4 rounded-full bg-primary disabled:opacity-50 text-on-primary text-xs font-semibold cursor-pointer"
              >
                Assign
              </button>
            </div>
          </section>

          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Post-Workout &amp; Check-In Forms</h2>
              <Link to="/admin/checkins" className="text-xs text-primary font-semibold hover:underline">
                Edit Questions
              </Link>
            </div>
            <div className="flex flex-wrap gap-2">
              {(data.checkinAssignments ?? []).map((a) => (
                <span
                  key={a.id}
                  className="px-3 py-1.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs font-semibold inline-flex items-center gap-2"
                >
                  <span>{a.title}</span>
                  <span className="text-[10px] uppercase text-primary font-mono">{a.cadence.replace("_", " ")}</span>
                  <button
                    type="button"
                    onClick={() => removeCheckinAssignment.mutate(a.id)}
                    aria-label={`Unassign ${a.title}`}
                    className="text-on-surface-muted hover:text-destructive cursor-pointer"
                  >
                    <Icon name="close" size={14} />
                  </button>
                </span>
              ))}
              {(data.checkinAssignments?.length ?? 0) === 0 && (
                <span className="text-xs text-on-surface-muted">
                  Uses your default Post Workout Check In automatically after finished workouts.
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={selectedCheckinId}
                onChange={(e) => setSelectedCheckinId(e.target.value)}
                className="flex-1 min-w-[180px] h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              >
                <option value="">Assign a check-in form…</option>
                {(checkinTemplatesData?.templates ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
              <select
                value={checkinCadence}
                onChange={(e) => setCheckinCadence(e.target.value as "post_workout" | "weekly" | "daily")}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs"
              >
                <option value="post_workout">Post Workout</option>
                <option value="weekly">Weekly</option>
                <option value="daily">Daily</option>
              </select>
              <button
                type="button"
                disabled={!selectedCheckinId || assignCheckin.isPending}
                onClick={() => assignCheckin.mutate()}
                className="h-10 px-4 rounded-full bg-primary disabled:opacity-50 text-on-primary text-xs font-semibold cursor-pointer"
              >
                Assign
              </button>
            </div>
          </section>

          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
            <h2 className="text-lg font-semibold">Daily Goals &amp; Habits</h2>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {data.habits.map((h) => (
                <div
                  key={h.id}
                  className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-3.5 flex items-center justify-between"
                >
                  <div>
                    <div className="text-sm font-semibold">{h.title}</div>
                    <div className="text-xs text-on-surface-secondary tabular-nums">
                      Target: {Number(h.target_value)} {h.unit}/day
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-primary-tint text-primary text-xs font-semibold tabular-nums">
                    {h.completed_last_7d}/7d
                  </span>
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (habitTitle) addHabit.mutate();
              }}
              className="grid sm:grid-cols-4 gap-2 pt-1"
            >
              <input
                placeholder="New habit (e.g. Mobility)"
                value={habitTitle}
                onChange={(e) => setHabitTitle(e.target.value)}
                className="sm:col-span-2 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
              <input
                type="number"
                value={habitTarget}
                onChange={(e) => setHabitTarget(e.target.value)}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
              />
              <div className="flex gap-1.5">
                <input
                  value={habitUnit}
                  onChange={(e) => setHabitUnit(e.target.value)}
                  className="w-16 h-10 rounded-xl bg-surface-input border border-outline-subtle px-2 text-sm"
                />
                <button
                  type="submit"
                  className="flex-1 h-10 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                >
                  Add
                </button>
              </div>
            </form>
          </section>

          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Body Weight Trend</h2>
              {data.bodyWeights && data.bodyWeights.length > 0 && (
                <span className="text-sm font-bold text-primary tabular-nums">
                  {data.bodyWeights[0].weight_kg} kg
                  {data.bodyWeights.length > 1 && (
                    <span className="ml-1.5 text-xs font-medium text-on-surface-secondary">
                      ({Math.round((data.bodyWeights[0].weight_kg - data.bodyWeights[data.bodyWeights.length - 1].weight_kg) * 10) / 10 >= 0
                        ? "+"
                        : ""}
                      {Math.round((data.bodyWeights[0].weight_kg - data.bodyWeights[data.bodyWeights.length - 1].weight_kg) * 10) / 10}{" "}
                      kg)
                    </span>
                  )}
                </span>
              )}
            </div>
            {(data.bodyWeights?.length ?? 0) === 0 ? (
              <p className="text-xs text-on-surface-muted">
                No weigh-ins logged yet. Clients can log body weight manually or sync from Apple Health.
              </p>
            ) : (
              <>
                {(() => {
                  const bwChrono = [...(data.bodyWeights ?? [])].reverse();
                  const vals = bwChrono.map((w) => w.weight_kg);
                  const minV = Math.min(...vals);
                  const maxV = Math.max(...vals);
                  const span = Math.max(1, maxV - minV);
                  const coords = bwChrono.map((w, i) => ({
                    x: bwChrono.length === 1 ? 150 : 8 + (i / (bwChrono.length - 1)) * 284,
                    y: 76 - ((w.weight_kg - minV) / span) * 60,
                  }));
                  const pts = coords.map((c) => `${c.x},${c.y}`);
                  return (
                    <svg viewBox="0 0 300 88" className="w-full h-24 overflow-visible">
                      {coords.length > 1 && (
                        <polyline
                          points={pts.join(" ")}
                          fill="none"
                          stroke="var(--brand-primary)"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                      {coords.map((c, idx) => (
                        <circle key={idx} cx={c.x} cy={c.y} r="3" fill="var(--brand-primary)" />
                      ))}
                    </svg>
                  );
                })()}
                <ul className="divide-y divide-outline-subtle text-xs">
                  {(data.bodyWeights ?? []).slice(0, 6).map((w) => (
                    <li key={w.id} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="font-semibold tabular-nums">
                        {w.weight_kg} kg
                        {w.source === "health_sync" && (
                          <span className="ml-2 px-1.5 py-0.5 rounded bg-primary-tint text-primary text-[10px]">
                            Health Sync
                          </span>
                        )}
                      </span>
                      <span className="text-on-surface-muted tabular-nums">{w.logged_date}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Non-Planned Activities</h2>
              <span className="text-xs text-on-surface-muted tabular-nums">
                {(data.activities ?? []).length} logged
              </span>
            </div>
            {(data.activities?.length ?? 0) === 0 ? (
              <p className="text-xs text-on-surface-muted">
                No extra activities (walking, swimming, cardio, yardwork, etc.) logged by this client yet.
              </p>
            ) : (
              <ul className="divide-y divide-outline-subtle text-sm">
                {(data.activities ?? []).map((act) => (
                  <li key={act.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-primary-tint text-primary flex items-center justify-center shrink-0">
                        <Icon name={act.icon_key || "directions_walk"} size={18} />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{act.title}</div>
                        <div className="text-xs text-on-surface-secondary tabular-nums">
                          {act.duration_minutes} min
                          {act.distance_km ? ` · ${Number(act.distance_km)} km` : ""}
                          {" · "}
                          <span className="capitalize">{act.intensity}</span>
                          {act.notes ? ` · ${act.notes}` : ""}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs text-on-surface-muted tabular-nums shrink-0">
                      {new Date(`${act.logged_date.slice(0, 10)}T00:00:00`).toLocaleDateString()}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Recent Sessions</h2>
            <ul className="divide-y divide-outline-subtle text-sm">
              {data.recentSessions.map((s) => (
                <li key={s.id} className="py-2.5 flex items-center justify-between">
                  <span>{s.routine_title}</span>
                  <span className="text-xs text-on-surface-secondary tabular-nums">
                    {s.status} · {new Date(s.started_at).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Right 4 cols: Live Coach Notes Composer */}
        <aside className="lg:col-span-4 bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4 self-start">
          <h2 className="text-lg font-semibold">Coach Notes &amp; Updates</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (noteBody.trim()) postNote.mutate();
            }}
            className="flex flex-col gap-2.5"
          >
            <textarea
              rows={3}
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder="Write a note or progress update shown on the client's Home screen…"
              className="w-full bg-surface-input border border-outline-subtle rounded-xl p-3 text-sm"
            />
            <button
              type="submit"
              disabled={postNote.isPending}
              className="h-10 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer"
            >
              Send Note to Client
            </button>
          </form>

          <div className="flex flex-col gap-2.5 pt-2 border-t border-outline-subtle">
            {data.notes.map((n) => (
              <div key={n.id} className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-3.5">
                <div className="text-[11px] text-on-surface-muted mb-1">
                  {n.author_name} · {new Date(n.created_at).toLocaleDateString()}
                </div>
                <p className="text-sm text-on-surface-secondary leading-relaxed">{n.body}</p>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
