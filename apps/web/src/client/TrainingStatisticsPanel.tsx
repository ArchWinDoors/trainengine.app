import { useQuery } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { useApp } from "../context/AppContext";
import { apiFetch } from "../lib/api";
import { MuscleHeatmap, type MuscleGroupKey, type MuscleGroupStat } from "./MuscleHeatmap";

export interface WorkoutHistorySession {
  id: string;
  schemaId: string | null;
  routineTitle: string;
  startedAt: string;
  completedAt: string | null;
  durationSeconds: number;
  clientNotes: string | null;
  totalSets: number;
  totalVolumeKg: number;
  exercises: Array<{
    exerciseId: string;
    exerciseName: string;
    thumbnailUrl: string | null;
    sets: Array<{
      setNumber: number;
      reps: number | null;
      weightKg: number | null;
      timeSeconds: number | null;
      rir: number | null;
      volumeKg: number | null;
      estOneRmKg: number | null;
    }>;
  }>;
}

export interface WorkoutHistoryResponse {
  progressReport: {
    workoutsThis7d: number;
    workoutsPrev7d: number;
    activeMinutesThis7d: number;
    activeMinutesPrev7d: number;
    activeMinutesDelta: number;
    volumeThis7d: number;
    volumePrev7d: number;
    volumeDeltaKg: number;
    weightGains: Array<{
      exerciseId: string;
      exerciseName: string;
      latestMaxKg: number;
      prevMaxKg: number;
      deltaKg: number;
    }>;
    highlights: Array<{
      kind: "weight" | "activity" | "volume" | "workouts";
      icon: string;
      message: string;
      detail: string;
    }>;
  };
  sessions: WorkoutHistorySession[];
}

interface ClientStatisticsResponse {
  preferredGender: "male" | "female";
  streakWeeks: number;
  totalCompletedWorkouts: number;
  calendar: {
    month: string;
    activeDates: string[];
    sessionCountsByDate: Record<string, number>;
  };
  muscleDistribution: {
    range: "30d" | "90d" | "custom" | "all";
    totalSets: number;
    groups: MuscleGroupStat[];
    mostTrained: { key: MuscleGroupKey; label: string; sets: number } | null;
    leastTrained: { key: MuscleGroupKey; label: string; sets: number } | null;
    pushPullRatio: string;
    pushPullLabel: string;
    upperPct: number;
    lowerPct: number;
    weeklySets: Array<{ weekStart: string; label: string; sets: number; volumeKg: number }>;
    avgWeeklySets: number;
  };
  exerciseHistory: Array<{
    exerciseId: string;
    name: string;
    category: string;
    thumbnailUrl: string | null;
    muscleGroups: MuscleGroupKey[];
    sessionsCount: number;
    totalSets: number;
    bestWeightKg: number;
    bestOneRmKg: number;
    bestVolumeKg: number;
    lastPerformedAt: string;
  }>;
  personalRecordsByMonth: Array<{
    monthKey: string;
    monthLabel: string;
    records: Array<{
      id: string;
      exerciseId: string;
      exerciseName: string;
      thumbnailUrl: string | null;
      routineTitle: string;
      performedAt: string;
      recordType: "Max Weight" | "Max 1RM" | "Best Volume" | "Max Reps";
      valueLabel: string;
      deltaLabel: string | null;
    }>;
  }>;
}

type StatsSubView = "hub" | "completed" | "exercises" | "muscles" | "prs";

interface Props {
  onBackToPlans: () => void;
  onInspectExercise: (exerciseId: string) => void;
}

function getCurrentMonthStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function buildMonthGrid(monthStr: string): Array<{ dateStr: string | null; dayNum: number | null }> {
  const [y, m] = monthStr.split("-").map(Number);
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
  const offset = firstDow === 0 ? 6 : firstDow - 1; // Monday-first
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
  for (let i = 0; i < offset; i++) cells.push({ dateStr: null, dayNum: null });
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      dateStr: `${monthStr}-${String(day).padStart(2, "0")}`,
      dayNum: day,
    });
  }
  return cells;
}

export function TrainingStatisticsPanel({ onBackToPlans, onInspectExercise }: Props) {
  const { user } = useApp();
  const [subView, setSubView] = useState<StatsSubView>("hub");
  const [month, setMonth] = useState<string>(() => getCurrentMonthStr());
  const [range, setRange] = useState<"30d" | "90d" | "custom" | "all">("30d");
  const [customFrom, setCustomFrom] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [genderOverride, setGenderOverride] = useState<"male" | "female" | null>(null);
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleGroupKey | null>(null);
  const [exSearch, setExSearch] = useState("");
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [showMuscleInfo, setShowMuscleInfo] = useState(false);

  const currentMonth = getCurrentMonthStr();
  const todayStr = new Date().toISOString().slice(0, 10);

  const statsQueryUrl =
    range === "custom"
      ? `/api/client/statistics?range=custom&from=${encodeURIComponent(customFrom)}&to=${encodeURIComponent(customTo)}&month=${encodeURIComponent(month)}`
      : `/api/client/statistics?range=${range}&month=${encodeURIComponent(month)}`;

  const { data: statsData, isLoading: statsLoading } = useQuery({
    queryKey: ["client-statistics", range, range === "custom" ? customFrom : "", range === "custom" ? customTo : "", month],
    queryFn: () => apiFetch<ClientStatisticsResponse>(statsQueryUrl),
  });

  const { data: historyData, isLoading: historyLoading } = useQuery({
    queryKey: ["client-workouts-history"],
    queryFn: () => apiFetch<WorkoutHistoryResponse>("/api/client/workouts/history"),
    enabled: subView === "completed",
  });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [subView]);

  const activeGender: "male" | "female" =
    genderOverride ?? user?.sex ?? statsData?.preferredGender ?? "female";
  const monthCells = buildMonthGrid(month);
  const activeDatesSet = new Set(statsData?.calendar.activeDates ?? []);

  const [mYear, mNum] = month.split("-").map(Number);
  const monthHeading = new Date(Date.UTC(mYear, mNum - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  // --- SUB-VIEW 1: HUB ---
  if (subView === "hub") {
    return (
      <div className="flex flex-col gap-4">
        {/* Top Bar matching reference: Back | Training Statistics | 🔥 Streak */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackToPlans}
            aria-label="Back to My Plans"
            className="w-10 h-10 rounded-full bg-surface-card border border-outline-subtle hover:border-primary flex items-center justify-center text-on-surface cursor-pointer transition-colors shrink-0"
          >
            <Icon name="chevron_left" size={22} />
          </button>
          <h2 className="text-base sm:text-lg font-bold tracking-tight">Training Statistics</h2>
          <div
            title={`${statsData?.streakWeeks ?? 0} week training streak`}
            className="h-10 px-3.5 rounded-full bg-surface-card border border-outline-subtle inline-flex items-center gap-1.5 shrink-0"
          >
            <Icon name="local_fire_department" size={18} className="text-warning" />
            <span className="text-sm font-bold tabular-nums">{statsData?.streakWeeks ?? 0}</span>
          </div>
        </div>

        {/* Monthly Training Calendar */}
        <section className="bg-surface-card border border-outline-subtle rounded-[22px] p-4 flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold">{monthHeading}</h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMonth((cur) => shiftMonth(cur, -1))}
                aria-label="Previous month"
                className="w-8 h-8 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-on-surface cursor-pointer"
              >
                <Icon name="chevron_left" size={18} />
              </button>
              <button
                type="button"
                disabled={month >= currentMonth}
                onClick={() => setMonth((cur) => shiftMonth(cur, 1))}
                aria-label="Next month"
                className="w-8 h-8 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-on-surface disabled:opacity-35 cursor-pointer"
              >
                <Icon name="chevron_right" size={18} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
            {["MO", "TU", "WE", "TH", "FR", "SA", "SU"].map((d) => (
              <span key={d} className="py-1">
                {d}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-1.5 text-center">
            {monthCells.map((cell, idx) => {
              if (!cell.dateStr || cell.dayNum === null) {
                return <span key={`empty-${idx}`} className="h-9" />;
              }
              const isTrained = activeDatesSet.has(cell.dateStr);
              const isToday = cell.dateStr === todayStr;
              const isFuture = cell.dateStr > todayStr;
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  disabled={!isTrained}
                  onClick={() => {
                    if (isTrained) setSubView("completed");
                  }}
                  className={`mx-auto w-9 h-9 rounded-full text-sm tabular-nums flex items-center justify-center transition-colors ${
                    isTrained
                      ? "bg-primary-tint border border-primary-border text-primary font-bold cursor-pointer hover:bg-primary hover:text-on-primary"
                      : isToday
                        ? "text-primary font-bold"
                        : isFuture
                          ? "text-on-surface-muted/45"
                          : "text-on-surface font-medium"
                  }`}
                >
                  {cell.dayNum}
                </button>
              );
            })}
          </div>
        </section>

        {/* 4 Drill-Down Rows matching reference */}
        <section className="bg-surface-card border border-outline-subtle rounded-[22px] overflow-hidden divide-y divide-outline-subtle">
          {(
            [
              {
                id: "completed" as const,
                icon: "fitness_center",
                title: "Completed Workouts",
                subtitle: "Every workout you've logged",
                badge: statsData ? `${statsData.totalCompletedWorkouts}` : null,
              },
              {
                id: "exercises" as const,
                icon: "show_chart",
                title: "Exercise History",
                subtitle: "History and records for each exercise",
                badge: statsData ? `${statsData.exerciseHistory.length}` : null,
              },
              {
                id: "muscles" as const,
                icon: "accessibility_new",
                title: "Muscle Distribution",
                subtitle: "Where your training volume goes",
                badge: null,
              },
              {
                id: "prs" as const,
                icon: "emoji_events",
                title: "Personal Records",
                subtitle: "Every record you've set, month by month",
                badge: null,
              },
            ]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubView(item.id)}
              className="w-full px-4 py-4 flex items-center justify-between gap-3 text-left hover:bg-surface-card-elevated/70 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-surface-card-elevated border border-outline-subtle flex items-center justify-center text-on-surface-secondary shrink-0">
                  <Icon name={item.icon} size={20} />
                </div>
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold text-on-surface">{item.title}</div>
                  <div className="text-xs text-on-surface-muted truncate mt-0.5">{item.subtitle}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {item.badge && Number(item.badge) > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-surface-card-elevated text-[11px] font-semibold text-on-surface-secondary tabular-nums">
                    {item.badge}
                  </span>
                )}
                <Icon name="chevron_right" size={20} className="text-on-surface-muted" />
              </div>
            </button>
          ))}
        </section>

        {statsLoading && (
          <div className="text-center text-xs text-on-surface-muted py-2">Updating training statistics…</div>
        )}
      </div>
    );
  }

  // --- SUB-VIEW 2: MUSCLE DISTRIBUTION ---
  if (subView === "muscles") {
    const md = statsData?.muscleDistribution;
    const groups = md?.groups ?? [];
    const maxSets = Math.max(1, ...groups.map((g) => g.sets));
    const weekly = md?.weeklySets ?? [];
    const maxWeekly = Math.max(1, ...weekly.map((w) => w.sets));
    const yTicks = [maxWeekly, Math.round(maxWeekly * 0.66), Math.round(maxWeekly * 0.33)];

    const matchingExercisesForMuscle = selectedMuscle
      ? (statsData?.exerciseHistory ?? []).filter((e) => e.muscleGroups.includes(selectedMuscle))
      : [];

    return (
      <div className="flex flex-col gap-4">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedMuscle(null);
              setSubView("hub");
            }}
            aria-label="Back to Training Statistics"
            className="w-10 h-10 rounded-full bg-surface-card border border-outline-subtle hover:border-primary flex items-center justify-center text-on-surface cursor-pointer transition-colors shrink-0"
          >
            <Icon name="chevron_left" size={22} />
          </button>
          <h2 className="text-base sm:text-lg font-bold tracking-tight">Muscle Distribution</h2>
          <span className="w-10" />
        </div>

        {/* Range Switcher: 30D | 90D | Custom | All */}
        <div className="grid grid-cols-4 bg-surface-card p-1 rounded-full border border-outline-subtle">
          {(
            [
              { id: "30d", label: "30D" },
              { id: "90d", label: "90D" },
              { id: "custom", label: "Custom" },
              { id: "all", label: "All" },
            ] as const
          ).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={`h-9 rounded-full text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                range === r.id
                  ? "bg-surface-card-header text-on-surface"
                  : "text-on-surface-secondary hover:text-on-surface"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {range === "custom" && (
          <div className="grid grid-cols-2 gap-2.5 bg-surface-card border border-outline-subtle rounded-2xl p-3">
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">From</span>
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="w-full min-w-0 h-9 rounded-xl bg-surface-input border border-outline-subtle px-2 text-xs text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">To</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="w-full min-w-0 h-9 rounded-xl bg-surface-input border border-outline-subtle px-2 text-xs text-on-surface"
              />
            </label>
          </div>
        )}

        {/* 3D-Masked Anatomical Heat Map */}
        <MuscleHeatmap
          groups={groups}
          gender={activeGender}
          onGenderChange={(g) => setGenderOverride(g)}
          selectedMuscle={selectedMuscle}
          onSelectMuscle={setSelectedMuscle}
        />

        {/* Selected Muscle Inspector Pill Drawer */}
        {selectedMuscle && (
          <section className="bg-primary-tint/40 border border-primary-border rounded-2xl p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-on-surface capitalize">
                {groups.find((g) => g.key === selectedMuscle)?.label ?? selectedMuscle} ·{" "}
                <span className="text-primary tabular-nums">
                  {groups.find((g) => g.key === selectedMuscle)?.sets ?? 0} sets
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMuscle(null)}
                className="text-xs text-on-surface-secondary hover:text-on-surface cursor-pointer inline-flex items-center gap-1"
              >
                <Icon name="close" size={16} />
              </button>
            </div>
            {matchingExercisesForMuscle.length === 0 ? (
              <p className="text-xs text-on-surface-muted">No logged exercises targeting this muscle yet.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {matchingExercisesForMuscle.slice(0, 8).map((ex) => (
                  <button
                    key={ex.exerciseId}
                    type="button"
                    onClick={() => onInspectExercise(ex.exerciseId)}
                    className="h-8 px-3 rounded-full bg-surface-card border border-outline-subtle hover:border-primary text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span className="truncate max-w-[180px]">{ex.name}</span>
                    <Icon name="show_chart" size={14} className="text-primary shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 2x2 Summary Cards: Most Trained, Least Trained, Push:Pull, Upper · Lower */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
              MOST TRAINED
            </div>
            <div className="text-lg font-bold mt-1 truncate">{md?.mostTrained?.label ?? "—"}</div>
            <div className="text-xs text-on-surface-secondary mt-0.5 tabular-nums">
              {md?.mostTrained ? `${md.mostTrained.sets} sets` : "No sets logged"}
            </div>
          </div>

          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
              LEAST TRAINED
            </div>
            <div className="text-lg font-bold mt-1 truncate">{md?.leastTrained?.label ?? "—"}</div>
            <div className="text-xs text-on-surface-secondary mt-0.5 tabular-nums">
              {md?.leastTrained ? `${md.leastTrained.sets} ${md.leastTrained.sets === 1 ? "set" : "sets"}` : "—"}
            </div>
          </div>

          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
              PUSH : PULL
            </div>
            <div className="text-lg font-bold mt-1 tabular-nums">{md?.pushPullRatio ?? "0 : 0"}</div>
            <div className="text-xs text-on-surface-secondary mt-0.5">{md?.pushPullLabel ?? "No data"}</div>
          </div>

          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
              UPPER · LOWER
            </div>
            <div className="text-lg font-bold mt-1 tabular-nums">
              {md ? `${md.upperPct}% · ${md.lowerPct}%` : "0% · 0%"}
            </div>
            <div className="text-xs text-on-surface-secondary mt-0.5">of total sets</div>
          </div>
        </div>

        {/* Muscle Groups Horizontal Progress Bars */}
        <section className="bg-surface-card border border-outline-subtle rounded-[22px] p-4 flex flex-col gap-3 overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <h3 className="text-base font-bold">Muscle Groups</h3>
              <button
                type="button"
                onClick={() => setShowMuscleInfo((v) => !v)}
                aria-label="How muscle groups are calculated"
                className="text-on-surface-muted hover:text-on-surface cursor-pointer"
              >
                <Icon name="info" size={16} />
              </button>
            </div>
            <span className="text-xs text-on-surface-muted tabular-nums">
              {md?.totalSets ?? 0} total sets
            </span>
          </div>

          {showMuscleInfo && (
            <p className="text-xs text-on-surface-secondary bg-surface-card-elevated border border-outline-subtle rounded-xl p-3 leading-relaxed">
              Each completed set credits the exercise's primary muscle groups. Tap any muscle row to highlight it on the Heat Map and view matching exercises.
            </p>
          )}

          <div className="flex flex-col gap-2.5">
            {groups.map((g) => {
              const barPct = g.sets > 0 ? Math.max(4, Math.round((g.sets / maxSets) * 100)) : 0;
              const isSelected = selectedMuscle === g.key;
              return (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => setSelectedMuscle(isSelected ? null : g.key)}
                  className={`grid items-center gap-2 sm:gap-3 text-left py-1 rounded-xl transition-colors cursor-pointer ${
                    isSelected ? "bg-primary-tint/35 px-2 -mx-2" : "hover:bg-surface-card-elevated/40"
                  }`}
                  style={{ gridTemplateColumns: "82px minmax(0, 1fr) auto" }}
                >
                  <span className={`text-xs sm:text-sm truncate ${isSelected ? "text-primary font-semibold" : "text-on-surface"}`}>
                    {g.label}
                  </span>
                  <div className="h-2 rounded-full bg-surface-card-elevated overflow-hidden">
                    {barPct > 0 && (
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-300"
                        style={{ width: `${barPct}%` }}
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-xs tabular-nums shrink-0">
                    <span className="font-bold text-on-surface">{g.sets}</span>
                    <span className="text-on-surface-muted">sets · {g.pct}%</span>
                    <Icon name="chevron_right" size={15} className="text-on-surface-muted" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Weekly Sets Vertical Bar Chart */}
        <section className="bg-surface-card border border-outline-subtle rounded-[22px] p-4 flex flex-col gap-3 overflow-hidden">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-base font-bold">Weekly Sets</h3>
            <div className="text-right">
              <div className="text-base font-bold tabular-nums">{md?.avgWeeklySets ?? 0} sets</div>
              <div className="text-[11px] text-on-surface-muted">avg per week</div>
            </div>
          </div>

          <div className="relative pt-2">
            {/* Background horizontal gridlines + right Y ticks */}
            <div className="relative h-40 flex items-end gap-1.5 pr-9">
              <div className="pointer-events-none absolute inset-0 pr-9 flex flex-col justify-between">
                {yTicks.map((tick, idx) => (
                  <div key={idx} className="relative border-t border-outline-subtle/70 w-full">
                    <span className="absolute -right-9 -top-2 text-[10px] text-on-surface-muted tabular-nums w-8 text-right">
                      {tick}
                    </span>
                  </div>
                ))}
              </div>

              {weekly.map((w) => {
                const pct = w.sets > 0 ? Math.max(6, Math.round((w.sets / maxWeekly) * 100)) : 0;
                return (
                  <div key={w.weekStart} className="flex-1 h-full flex flex-col justify-end items-center z-10">
                    <div
                      title={`Week of ${w.weekStart}: ${w.sets} sets (${w.volumeKg.toLocaleString()} kg)`}
                      className="w-full max-w-[26px] rounded-t-lg bg-primary transition-all duration-300"
                      style={{
                        height: `${pct}%`,
                        opacity: w.sets > 0 ? 0.92 : 0,
                      }}
                    />
                  </div>
                );
              })}
            </div>

            {/* X-axis week labels */}
            <div className="flex items-center gap-1.5 pr-9 mt-2">
              {weekly.map((w, idx) => {
                const showLabel = weekly.length <= 8 || idx % 2 === 0 || idx === weekly.length - 1;
                return (
                  <span
                    key={w.weekStart}
                    className="flex-1 text-center text-[10px] text-on-surface-muted tabular-nums truncate"
                  >
                    {showLabel ? w.label : ""}
                  </span>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    );
  }

  // --- SUB-VIEW 3: COMPLETED WORKOUTS + WEEKLY PROGRESS REPORT ---
  if (subView === "completed") {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSubView("hub")}
            aria-label="Back to Training Statistics"
            className="w-10 h-10 rounded-full bg-surface-card border border-outline-subtle hover:border-primary flex items-center justify-center text-on-surface cursor-pointer transition-colors shrink-0"
          >
            <Icon name="chevron_left" size={22} />
          </button>
          <h2 className="text-base sm:text-lg font-bold tracking-tight">Completed Workouts</h2>
          <span className="w-10" />
        </div>

        {historyLoading ? (
          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-8 text-center text-sm text-on-surface-muted">
            Loading your workout history & progress report…
          </div>
        ) : (
          <>
            {/* Weekly Progress Report Hero Card */}
            {historyData?.progressReport && (
              <section className="bg-surface-card border border-outline-subtle rounded-[22px] overflow-hidden">
                <div className="bg-gradient-to-br from-primary/18 via-surface-card to-surface-card p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-9 h-9 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center">
                        <Icon name="insights" size={20} />
                      </span>
                      <div>
                        <h3 className="text-base font-bold">Weekly Progress Report</h3>
                        <p className="text-xs text-on-surface-secondary">Last 7 days vs previous week</p>
                      </div>
                    </div>
                  </div>

                  {historyData.progressReport.highlights.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      {historyData.progressReport.highlights.map((h, i) => (
                        <div
                          key={`${h.kind}-${i}`}
                          className="rounded-2xl bg-primary-tint/60 border border-primary-border px-3.5 py-3 flex items-start gap-3"
                        >
                          <span className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0 mt-0.5">
                            <Icon name={h.icon} size={17} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-on-surface leading-snug">{h.message}</div>
                            <div className="text-xs text-on-surface-secondary mt-0.5">{h.detail}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-on-surface-secondary">
                      Complete workouts and log weights to unlock personalized weekly strength & activity insights.
                    </p>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="rounded-2xl bg-surface-card-elevated border border-outline-subtle p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                        Active Mins (7d)
                      </div>
                      <div className="text-lg font-bold tabular-nums mt-0.5">
                        {historyData.progressReport.activeMinutesThis7d}m
                      </div>
                      {historyData.progressReport.activeMinutesDelta !== 0 && (
                        <div
                          className={`text-[11px] font-semibold tabular-nums ${
                            historyData.progressReport.activeMinutesDelta > 0
                              ? "text-success"
                              : "text-on-surface-muted"
                          }`}
                        >
                          {historyData.progressReport.activeMinutesDelta > 0 ? "+" : ""}
                          {historyData.progressReport.activeMinutesDelta}m vs last wk
                        </div>
                      )}
                    </div>
                    <div className="rounded-2xl bg-surface-card-elevated border border-outline-subtle p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                        Workouts (7d)
                      </div>
                      <div className="text-lg font-bold tabular-nums mt-0.5">
                        {historyData.progressReport.workoutsThis7d}
                      </div>
                      <div className="text-[11px] text-on-surface-muted tabular-nums">
                        Prev wk: {historyData.progressReport.workoutsPrev7d}
                      </div>
                    </div>
                    <div className="rounded-2xl bg-surface-card-elevated border border-outline-subtle p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                        Volume (7d)
                      </div>
                      <div className="text-lg font-bold tabular-nums mt-0.5">
                        {historyData.progressReport.volumeThis7d.toLocaleString()} kg
                      </div>
                      {historyData.progressReport.volumeDeltaKg > 0 && (
                        <div className="text-[11px] font-semibold text-success tabular-nums">
                          +{historyData.progressReport.volumeDeltaKg.toLocaleString()} kg
                        </div>
                      )}
                    </div>
                    <div className="rounded-2xl bg-surface-card-elevated border border-outline-subtle p-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                        Weight Gains
                      </div>
                      <div className="text-lg font-bold tabular-nums mt-0.5">
                        {historyData.progressReport.weightGains.length}
                      </div>
                      <div className="text-[11px] text-on-surface-muted">exercises up</div>
                    </div>
                  </div>

                  {historyData.progressReport.weightGains.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {historyData.progressReport.weightGains.map((g) => (
                        <button
                          key={g.exerciseId}
                          type="button"
                          onClick={() => onInspectExercise(g.exerciseId)}
                          className="h-7 px-2.5 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-primary text-[11px] font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer tabular-nums"
                        >
                          <span className="truncate max-w-[140px]">{g.exerciseName}</span>
                          <span className="text-primary">+{g.deltaKg} kg</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Completed Sessions List */}
            {!historyData || historyData.sessions.length === 0 ? (
              <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-8 text-center flex flex-col items-center gap-2">
                <Icon name="history" size={32} className="text-on-surface-muted" />
                <div className="text-sm font-semibold">No completed workouts yet</div>
                <p className="text-xs text-on-surface-muted">
                  Finish a workout session to see your full log and progress highlights here.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {historyData.sessions.map((sess) => {
                  const expanded = Boolean(expandedHistoryIds[sess.id]);
                  const mins = Math.max(1, Math.round((sess.durationSeconds || 0) / 60));
                  const dateStr = new Date(sess.completedAt ?? sess.startedAt).toLocaleDateString("en-US", {
                    weekday: "short",
                    month: "short",
                    day: "numeric",
                  });
                  return (
                    <div
                      key={sess.id}
                      className="bg-surface-card border border-outline-subtle rounded-[20px] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedHistoryIds((prev) => ({ ...prev, [sess.id]: !prev[sess.id] }))
                        }
                        aria-expanded={expanded}
                        className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-surface-card-elevated/50 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-base font-semibold truncate">{sess.routineTitle}</div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-on-surface-secondary mt-1 tabular-nums">
                            <span>{dateStr}</span>
                            <span>·</span>
                            <span>{mins} min</span>
                            <span>·</span>
                            <span>{sess.totalSets} sets</span>
                            {sess.totalVolumeKg > 0 && (
                              <>
                                <span>·</span>
                                <span className="text-primary font-semibold">
                                  {sess.totalVolumeKg.toLocaleString()} kg vol
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <Icon
                          name={expanded ? "expand_less" : "expand_more"}
                          size={20}
                          className="text-on-surface-muted shrink-0"
                        />
                      </button>

                      {expanded && (
                        <div className="px-4 pb-4 pt-2 border-t border-outline-subtle flex flex-col gap-3">
                          {sess.exercises.length === 0 ? (
                            <p className="text-xs text-on-surface-muted py-2">
                              Session completed without individual set logs.
                            </p>
                          ) : (
                            sess.exercises.map((ex) => {
                              const hasReps = ex.sets.some((st) => st.reps !== null && st.reps > 0);
                              const hasTime = ex.sets.some((st) => st.timeSeconds !== null && st.timeSeconds > 0);
                              const isTimedOnly =
                                hasTime && !hasReps && !ex.sets.some((st) => Number(st.weightKg ?? 0) > 0);
                              return (
                                <div
                                  key={ex.exerciseId}
                                  className="rounded-2xl bg-surface-card-elevated border border-outline-subtle p-3.5 flex flex-col gap-2"
                                >
                                  <button
                                    type="button"
                                    onClick={() => onInspectExercise(ex.exerciseId)}
                                    className="flex items-center justify-between gap-2 text-left group cursor-pointer"
                                  >
                                    <span className="flex items-center gap-2 min-w-0">
                                      <span className="w-3.5 h-3.5 rounded bg-primary shrink-0" />
                                      <span className="text-sm font-semibold group-hover:text-primary transition-colors truncate">
                                        {ex.exerciseName}
                                      </span>
                                    </span>
                                    <span className="text-[11px] text-primary font-semibold inline-flex items-center gap-0.5 shrink-0">
                                      <Icon name="show_chart" size={14} />
                                      <span>Graph</span>
                                    </span>
                                  </button>

                                  {isTimedOnly ? (
                                    <div>
                                      <div
                                        className="grid text-[11px] font-medium text-on-surface-muted pb-1.5 border-b border-outline-subtle"
                                        style={{ gridTemplateColumns: "minmax(48px, 0.7fr) 1fr" }}
                                      >
                                        <span>Set</span>
                                        <span>Time</span>
                                      </div>
                                      {ex.sets.map((st) => (
                                        <div
                                          key={st.setNumber}
                                          className="grid text-xs py-2 border-b border-outline-subtle/50 last:border-b-0 tabular-nums"
                                          style={{ gridTemplateColumns: "minmax(48px, 0.7fr) 1fr" }}
                                        >
                                          <span className="text-on-surface-secondary">{st.setNumber}</span>
                                          <span className="text-on-surface font-medium">
                                            {st.timeSeconds ? `${st.timeSeconds}s` : "-"}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <div>
                                      <div
                                        className="grid gap-1 text-[10px] sm:text-[11px] font-medium text-on-surface-muted pb-1.5 border-b border-outline-subtle"
                                        style={{
                                          gridTemplateColumns: "minmax(26px, 0.45fr) repeat(4, minmax(0, 1fr))",
                                        }}
                                      >
                                        <span>Set</span>
                                        <span>Weight</span>
                                        <span>Reps</span>
                                        <span>1RM</span>
                                        <span>Vol</span>
                                      </div>
                                      {ex.sets.map((st) => (
                                        <div
                                          key={st.setNumber}
                                          className="grid gap-1 text-[11px] sm:text-xs py-2 border-b border-outline-subtle/50 last:border-b-0 tabular-nums"
                                          style={{
                                            gridTemplateColumns: "minmax(26px, 0.45fr) repeat(4, minmax(0, 1fr))",
                                          }}
                                        >
                                          <span className="text-on-surface-secondary">{st.setNumber}</span>
                                          <span className="text-on-surface font-medium truncate">
                                            {Number(st.weightKg ?? 0)} kg
                                          </span>
                                          <span className="text-on-surface font-medium truncate">
                                            {st.reps !== null ? st.reps : "-"}
                                          </span>
                                          <span className="text-on-surface-secondary truncate">
                                            {st.estOneRmKg && st.estOneRmKg > 0 ? `${st.estOneRmKg} kg` : "-"}
                                          </span>
                                          <span className="text-on-surface-secondary truncate">
                                            {st.volumeKg && st.volumeKg > 0 ? `${st.volumeKg} kg` : "-"}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  // --- SUB-VIEW 4: EXERCISE HISTORY DIRECTORY ---
  if (subView === "exercises") {
    const q = exSearch.trim().toLowerCase();
    const filtered = (statsData?.exerciseHistory ?? []).filter((e) => {
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.muscleGroups.some((m) => m.includes(q))
      );
    });

    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSubView("hub")}
            aria-label="Back to Training Statistics"
            className="w-10 h-10 rounded-full bg-surface-card border border-outline-subtle hover:border-primary flex items-center justify-center text-on-surface cursor-pointer transition-colors shrink-0"
          >
            <Icon name="chevron_left" size={22} />
          </button>
          <h2 className="text-base sm:text-lg font-bold tracking-tight">Exercise History</h2>
          <span className="w-10" />
        </div>

        <div className="relative">
          <Icon
            name="search"
            size={18}
            className="text-on-surface-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            value={exSearch}
            onChange={(e) => setExSearch(e.target.value)}
            placeholder="Search logged exercises…"
            className="w-full h-11 rounded-2xl bg-surface-card border border-outline-subtle pl-10 pr-4 text-sm text-on-surface placeholder:text-on-surface-placeholder"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-8 text-center text-sm text-on-surface-muted">
            {exSearch ? "No logged exercises match your search." : "Complete sets in a workout to track per-exercise history."}
          </div>
        ) : (
          <div className="bg-surface-card border border-outline-subtle rounded-[22px] overflow-hidden divide-y divide-outline-subtle">
            {filtered.map((ex) => (
              <button
                key={ex.exerciseId}
                type="button"
                onClick={() => onInspectExercise(ex.exerciseId)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-surface-card-elevated/70 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-surface-media-stage flex items-center justify-center overflow-hidden shrink-0">
                    {ex.thumbnailUrl ? (
                      <img src={ex.thumbnailUrl} alt={ex.name} className="w-full h-full object-contain" />
                    ) : (
                      <Icon name="fitness_center" size={20} className="text-surface" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{ex.name}</div>
                    <div className="text-xs text-on-surface-muted mt-0.5 tabular-nums truncate">
                      {ex.sessionsCount} {ex.sessionsCount === 1 ? "session" : "sessions"} · {ex.totalSets} sets
                      {ex.bestWeightKg > 0 ? ` · Max ${ex.bestWeightKg} kg` : ""}
                    </div>
                  </div>
                </div>
                <Icon name="chevron_right" size={20} className="text-on-surface-muted shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  // --- SUB-VIEW 5: PERSONAL RECORDS (MONTH BY MONTH) ---
  const prMonths = statsData?.personalRecordsByMonth ?? [];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setSubView("hub")}
          aria-label="Back to Training Statistics"
          className="w-10 h-10 rounded-full bg-surface-card border border-outline-subtle hover:border-primary flex items-center justify-center text-on-surface cursor-pointer transition-colors shrink-0"
        >
          <Icon name="chevron_left" size={22} />
        </button>
        <h2 className="text-base sm:text-lg font-bold tracking-tight">Personal Records</h2>
        <span className="w-10" />
      </div>

      {prMonths.length === 0 ? (
        <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-8 text-center flex flex-col items-center gap-2">
          <Icon name="emoji_events" size={32} className="text-on-surface-muted" />
          <div className="text-sm font-semibold">No personal records yet</div>
          <p className="text-xs text-on-surface-muted">
            Log completed workout sets to automatically capture every PR month by month.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {prMonths.map((bucket) => (
            <section key={bucket.monthKey} className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                  {bucket.monthLabel}
                </h3>
                <span className="text-xs text-on-surface-muted tabular-nums">
                  {bucket.records.length} {bucket.records.length === 1 ? "PR" : "PRs"}
                </span>
              </div>
              <div className="bg-surface-card border border-outline-subtle rounded-[22px] overflow-hidden divide-y divide-outline-subtle">
                {bucket.records.map((rec) => {
                  const dayLabel = new Date(rec.performedAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "2-digit",
                  });
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => onInspectExercise(rec.exerciseId)}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-surface-card-elevated/70 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center shrink-0">
                          <Icon name="emoji_events" size={18} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{rec.exerciseName}</div>
                          <div className="text-xs text-on-surface-muted truncate mt-0.5">
                            {rec.recordType} · {rec.routineTitle} · {dayLabel}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-sm font-bold text-on-surface">{rec.valueLabel}</div>
                        {rec.deltaLabel && (
                          <div className="text-[11px] font-semibold text-primary">{rec.deltaLabel}</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
