import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useMemo, useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";
import { formatDate } from "../lib/formatDate";

interface HabitTemplateRow {
  id: string;
  title: string;
  icon_key: string;
  target_value: string | number;
  unit: string;
  frequency: string;
  default_coach_cue: string | null;
  category_name: string | null;
}

interface HabitRow {
  id: string;
  title: string;
  icon_key: string;
  target_value: string;
  unit: string;
  frequency: string;
  coach_note: string | null;
  logged_value: string;
  completed: boolean;
  recentLogs: Record<string, { completed: boolean; value: number }>;
}

interface HabitDetailResponse {
  habit: {
    id: string;
    title: string;
    icon_key: string;
    target_value: string;
    unit: string;
    frequency: string;
    coach_note: string | null;
  };
  month: string;
  monthLogs: Record<string, { value: number; completed: boolean }>;
  stats: {
    totalCompletedDays: number;
    completionRatePct: number;
    currentStreakDays: number;
    bestStreakDays: number;
    volumeTotal: number;
    averageValue: number;
  };
}

interface ActivityLogRow {
  id: string;
  activity_type: string;
  title: string;
  icon_key: string;
  duration_minutes: number;
  distance_km: string | number | null;
  intensity: "light" | "moderate" | "vigorous";
  notes: string | null;
  logged_date: string;
}

const WEEK_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const SHORT_DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const ACTIVITY_PRESETS = [
  { type: "walking", title: "Walking", icon: "directions_walk", defaultMins: 30, hasDistance: true },
  { type: "swimming", title: "Swimming", icon: "pool", defaultMins: 30, hasDistance: true },
  { type: "cardio", title: "Cardio", icon: "directions_run", defaultMins: 25, hasDistance: true },
  { type: "housework", title: "Housework", icon: "cleaning_services", defaultMins: 30, hasDistance: false },
  { type: "yardwork", title: "Yardwork", icon: "yard", defaultMins: 45, hasDistance: false },
  { type: "cycling", title: "Cycling", icon: "directions_bike", defaultMins: 40, hasDistance: true },
  { type: "yoga", title: "Yoga / Stretch", icon: "self_improvement", defaultMins: 20, hasDistance: false },
  { type: "custom", title: "Custom Activity", icon: "bolt", defaultMins: 30, hasDistance: false },
] as const;

const DEFAULT_STARTER_HABITS = [
  { title: "Drink Water", targetValue: 2.5, unit: "L", iconKey: "water_drop", note: "Stay hydrated throughout the day" },
  { title: "Daily Steps", targetValue: 8000, unit: "steps", iconKey: "directions_walk", note: "Keep daily movement consistent" },
  { title: "15 Min Mobility", targetValue: 15, unit: "min", iconKey: "self_improvement", note: "Light stretching or mobility flow" },
  { title: "Quality Sleep", targetValue: 8, unit: "hrs", iconKey: "bedtime", note: "Aim for steady recovery sleep" },
] as const;

const HABIT_ICONS = [
  "directions_run",
  "water_drop",
  "directions_walk",
  "self_improvement",
  "bedtime",
  "pool",
  "yard",
  "cleaning_services",
  "restaurant",
  "check_circle",
];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getCurrentWeekDates(): Array<{ label: string; iso: string; isToday: boolean }> {
  const now = new Date();
  const todayIso = toIsoDate(now);
  const mondayOffset = (now.getDay() + 6) % 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - mondayOffset);
  return SHORT_DAYS.map((label, idx) => {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
    const iso = toIsoDate(d);
    return { label, iso, isToday: iso === todayIso };
  });
}

function buildMonthGrid(monthStr: string): Array<{ iso: string; dayNum: number; inMonth: boolean }> {
  const [yStr, mStr] = monthStr.split("-");
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const firstOfMonth = new Date(year, monthIdx, 1);
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const startOffset = (firstOfMonth.getDay() + 6) % 7; // Mon = 0 .. Sun = 6

  const cells: Array<{ iso: string; dayNum: number; inMonth: boolean }> = [];
  for (let i = startOffset - 1; i >= 0; i--) {
    const d = new Date(year, monthIdx, -i);
    cells.push({ iso: toIsoDate(d), dayNum: d.getDate(), inMonth: false });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const d = new Date(year, monthIdx, day);
    cells.push({ iso: toIsoDate(d), dayNum: day, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    const nextIdx = cells.length - startOffset - daysInMonth + 1;
    const d = new Date(year, monthIdx + 1, nextIdx);
    cells.push({ iso: toIsoDate(d), dayNum: d.getDate(), inMonth: false });
  }
  return cells;
}

function shiftMonth(monthStr: string, delta: number): string {
  const [y, m] = monthStr.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function ClientHabitsPage() {
  const qc = useQueryClient();
  const todayIso = toIsoDate(new Date());
  const weekDates = useMemo(() => getCurrentWeekDates(), []);

  // Active Habit Detail View state
  const [selectedHabitId, setSelectedHabitId] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => todayIso.slice(0, 7));
  const [noteExpanded, setNoteExpanded] = useState(false);

  // Circular Ring Logger Sheet state (Screenshot 1)
  const [logSheetOpen, setLogSheetOpen] = useState(false);
  const [logDate, setLogDate] = useState(todayIso);
  const [logValue, setLogValue] = useState("0");

  // Non-planned Activity Modal state (Walking, Swimming, Cardio, Housework, Yardwork, Custom)
  const [activityModalOpen, setActivityModalOpen] = useState(false);
  const [actType, setActType] = useState<string>("walking");
  const [actTitle, setActTitle] = useState("Walking");
  const [actIcon, setActIcon] = useState("directions_walk");
  const [actDuration, setActDuration] = useState("30");
  const [actDistance, setActDistance] = useState("");
  const [actIntensity, setActIntensity] = useState<"light" | "moderate" | "vigorous">("moderate");
  const [actNotes, setActNotes] = useState("");
  const [actDate, setActDate] = useState(todayIso);

  // Personal Recurring Habit Modal state
  const [newHabitOpen, setNewHabitOpen] = useState(false);
  const [newHabitTitle, setNewHabitTitle] = useState("");
  const [newHabitIcon, setNewHabitIcon] = useState("directions_walk");
  const [newHabitTarget, setNewHabitTarget] = useState("20");
  const [newHabitUnit, setNewHabitUnit] = useState("min");
  const [newHabitNote, setNewHabitNote] = useState("");

  const { data: habitsData } = useQuery({
    queryKey: ["client-habits"],
    queryFn: () =>
      apiFetch<{ habits: HabitRow[]; habitTemplates?: HabitTemplateRow[] }>("/api/client/habits"),
  });

  const { data: detailData } = useQuery({
    queryKey: ["client-habit-detail", selectedHabitId, calendarMonth],
    queryFn: () =>
      apiFetch<HabitDetailResponse>(
        `/api/client/habits/${selectedHabitId}/detail?month=${calendarMonth}`
      ),
    enabled: Boolean(selectedHabitId),
  });

  const { data: activitiesData } = useQuery({
    queryKey: ["client-activities"],
    queryFn: () => apiFetch<{ activities: ActivityLogRow[] }>("/api/client/activities"),
  });

  const logMutation = useMutation({
    mutationFn: ({ id, value, loggedDate }: { id: string; value: number; loggedDate: string }) =>
      apiFetch(`/api/client/habits/${id}/log`, {
        method: "POST",
        body: JSON.stringify({ value, loggedDate }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-home"] });
      qc.invalidateQueries({ queryKey: ["client-habits"] });
      qc.invalidateQueries({ queryKey: ["client-habit-detail"] });
      setLogSheetOpen(false);
    },
  });

  const createHabitMutation = useMutation({
    mutationFn: () =>
      apiFetch("/api/client/habits", {
        method: "POST",
        body: JSON.stringify({
          title: newHabitTitle.trim(),
          iconKey: newHabitIcon,
          targetValue: Number(newHabitTarget) || 1,
          unit: newHabitUnit.trim() || "min",
          frequency: "daily",
          coachNote: newHabitNote.trim() || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-home"] });
      qc.invalidateQueries({ queryKey: ["client-habits"] });
      setNewHabitOpen(false);
      setNewHabitTitle("");
      setNewHabitNote("");
    },
  });

  const createActivityMutation = useMutation({
    mutationFn: () =>
      apiFetch("/api/client/activities", {
        method: "POST",
        body: JSON.stringify({
          activityType: actType,
          title: actTitle.trim() || "Activity",
          iconKey: actIcon,
          durationMinutes: Math.max(1, Number(actDuration) || 20),
          distanceKm: actDistance.trim() ? Number(actDistance) : null,
          intensity: actIntensity,
          notes: actNotes.trim() || null,
          loggedDate: actDate,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-activities"] });
      setActivityModalOpen(false);
      setActDistance("");
      setActNotes("");
    },
  });

  const deleteActivityMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/client/activities/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["client-activities"] }),
  });

  function openActivityPreset(preset: (typeof ACTIVITY_PRESETS)[number]) {
    setActType(preset.type);
    setActTitle(preset.type === "custom" ? "" : preset.title);
    setActIcon(preset.icon);
    setActDuration(String(preset.defaultMins));
    setActDistance("");
    setActIntensity("moderate");
    setActNotes("");
    setActDate(todayIso);
    setActivityModalOpen(true);
  }

  function openRingLoggerForDate(dateIso: string, existingVal: number) {
    setLogDate(dateIso);
    setLogValue(String(existingVal));
    setLogSheetOpen(true);
  }

  // ============================================================
  // HABIT DETAIL SCREEN (Matches Screenshots 1, 2 & 3)
  // ============================================================
  if (selectedHabitId && detailData) {
    const h = detailData.habit;
    const targetNum = Math.max(0.01, Number(h.target_value));
    const currentNum = Math.max(0, Number(logValue) || 0);
    const ringPct = Math.min(100, Math.round((currentNum / targetNum) * 100));
    const ringCircumference = 2 * Math.PI * 76;
    const monthCells = buildMonthGrid(detailData.month);
    const [mYear, mNum] = detailData.month.split("-").map(Number);
    const monthLabel = new Date(mYear, mNum - 1, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });

    const todayLoggedVal = detailData.monthLogs[todayIso]?.value ?? 0;

    return (
      <div className="w-full max-w-xl mx-auto px-4 pt-5 pb-12 flex flex-col gap-4">
        {/* Top Bar with Back Arrow & Centered Habit Title */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedHabitId(null);
              setNoteExpanded(false);
            }}
            aria-label="Back to habits"
            className="w-10 h-10 rounded-full bg-surface-card border border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-on-surface cursor-pointer shrink-0"
          >
            <Icon name="chevron_left" size={22} />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <Icon name={h.icon_key || "target"} size={20} className="text-primary shrink-0" />
            <h1 className="text-base font-bold truncate">{h.title}</h1>
          </div>
          <button
            type="button"
            onClick={() => openRingLoggerForDate(todayIso, todayLoggedVal)}
            className="h-9 px-3 sm:px-3.5 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer shrink-0 whitespace-nowrap"
          >
            Log Today
          </button>
        </div>

        {/* Goal Note & Frequency Card (Screenshot 2) */}
        <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-primary-tint text-primary flex items-center justify-center">
              <Icon name="track_changes" size={18} />
            </div>
            <span className="font-semibold text-sm">Goal</span>
          </div>

          <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl divide-y divide-outline-subtle">
            <button
              type="button"
              onClick={() => setNoteExpanded((v) => !v)}
              className="w-full px-3.5 py-3 flex items-center justify-between text-left text-sm cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 text-on-surface-secondary">
                <Icon name="sticky_note_2" size={17} />
                <span>Note</span>
              </span>
              <Icon
                name={noteExpanded ? "expand_less" : "chevron_right"}
                size={18}
                className="text-on-surface-muted"
              />
            </button>
            {noteExpanded && (
              <div className="px-3.5 py-3 text-xs text-on-surface-secondary leading-relaxed">
                {h.coach_note || "Tap any date on the calendar below to record or update your daily progress."}
              </div>
            )}
            <div className="px-3.5 py-3 flex items-center justify-between text-sm">
              <span className="inline-flex items-center gap-2.5 text-on-surface-secondary">
                <Icon name="repeat" size={17} />
                <span>Frequency</span>
              </span>
              <span className="text-on-surface-secondary tabular-nums">
                {Number(h.target_value)} / {h.unit} {h.frequency === "daily" ? "every day" : h.frequency}
              </span>
            </div>
          </div>
        </section>

        {/* Interactive Monthly Calendar (Screenshots 1, 2 & 3) */}
        <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3.5">
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={() => setCalendarMonth((m) => shiftMonth(m, -1))}
              aria-label="Previous month"
              className="w-8 h-8 rounded-full hover:bg-surface-card-elevated flex items-center justify-center text-on-surface-secondary cursor-pointer"
            >
              <Icon name="chevron_left" size={20} />
            </button>
            <span className="text-sm font-semibold text-on-surface-secondary">{monthLabel}</span>
            <button
              type="button"
              onClick={() => setCalendarMonth((m) => shiftMonth(m, 1))}
              aria-label="Next month"
              className="w-8 h-8 rounded-full hover:bg-surface-card-elevated flex items-center justify-center text-on-surface-secondary cursor-pointer"
            >
              <Icon name="chevron_right" size={20} />
            </button>
          </div>

          <div className="grid grid-cols-7 text-center text-[11px] font-medium text-on-surface-muted">
            {WEEK_LABELS.map((w) => (
              <span key={w} className="py-1">
                {w}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-2 text-center">
            {monthCells.map((cell) => {
              const logEntry = detailData.monthLogs[cell.iso];
              const isToday = cell.iso === todayIso;
              const isFuture = cell.iso > todayIso;
              const isCompleted = Boolean(logEntry?.completed);
              const hasPartial = Boolean(logEntry && logEntry.value > 0 && !logEntry.completed);

              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={!cell.inMonth || isFuture}
                  onClick={() => openRingLoggerForDate(cell.iso, logEntry?.value ?? 0)}
                  className={`mx-auto w-9 h-9 rounded-full text-xs font-semibold tabular-nums flex items-center justify-center transition-colors ${
                    !cell.inMonth
                      ? "text-on-surface-muted/25 cursor-default"
                      : isFuture
                        ? "text-on-surface-muted/40 cursor-default"
                        : isCompleted
                          ? "bg-primary text-on-primary cursor-pointer"
                          : hasPartial
                            ? "bg-primary-tint border border-primary text-primary cursor-pointer"
                            : isToday
                              ? "border border-primary text-primary cursor-pointer"
                              : "bg-surface-card-elevated/80 border border-outline-subtle text-on-surface-secondary hover:border-primary cursor-pointer"
                  }`}
                >
                  {cell.dayNum}
                </button>
              );
            })}
          </div>
        </section>

        {/* 6 Analytics Stat Tiles (Screenshots 2 & 3) */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-2">
            <Icon name="verified" size={22} className="text-primary" />
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-2xl font-bold tabular-nums">{detailData.stats.totalCompletedDays}</span>
              <span className="text-xs text-on-surface-secondary">Days</span>
            </div>
            <div className="text-xs text-on-surface-muted">Total Completed</div>
          </div>

          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-2">
            <Icon name="percent" size={22} className="text-primary" />
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-2xl font-bold tabular-nums">{detailData.stats.completionRatePct}</span>
              <span className="text-xs text-on-surface-secondary">%</span>
            </div>
            <div className="text-xs text-on-surface-muted">Completion Rate</div>
          </div>

          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-2">
            <Icon name="local_fire_department" size={22} className="text-primary" />
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-2xl font-bold tabular-nums">{detailData.stats.currentStreakDays}</span>
              <span className="text-xs text-on-surface-secondary">Days</span>
            </div>
            <div className="text-xs text-on-surface-muted">Current Streak</div>
          </div>

          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-2">
            <Icon name="military_tech" size={22} className="text-primary" />
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-2xl font-bold tabular-nums">{detailData.stats.bestStreakDays}</span>
              <span className="text-xs text-on-surface-secondary">Days</span>
            </div>
            <div className="text-xs text-on-surface-muted">Best Streak</div>
          </div>

          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-2">
            <Icon name="bar_chart" size={22} className="text-primary" />
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-2xl font-bold tabular-nums">{detailData.stats.volumeTotal}</span>
              <span className="text-xs text-on-surface-secondary">{h.unit}</span>
            </div>
            <div className="text-xs text-on-surface-muted">Vol. Total</div>
          </div>

          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-2">
            <Icon name="show_chart" size={22} className="text-primary" />
            <div className="flex items-baseline gap-1.5 mt-1">
              <span className="text-2xl font-bold tabular-nums">{detailData.stats.averageValue}</span>
              <span className="text-xs text-on-surface-secondary">{h.unit}</span>
            </div>
            <div className="text-xs text-on-surface-muted">Average</div>
          </div>
        </div>

        {/* Circular Ring Logger Sheet (Matches Screenshot 1) */}
        <ModalDialog
          open={logSheetOpen}
          onClose={() => setLogSheetOpen(false)}
          title={`${h.title} · ${logDate}`}
          maxWidthClass="max-w-sm"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              logMutation.mutate({ id: h.id, value: Number(logValue || 0), loggedDate: logDate });
            }}
            className="flex flex-col gap-5"
          >
            <div className="flex flex-col items-center py-2">
              <div className="relative w-44 h-44 flex items-center justify-center">
                <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
                  <circle cx="90" cy="90" r="76" fill="none" stroke="#2C2F32" strokeWidth="8" />
                  <circle
                    cx="90"
                    cy="90"
                    r="76"
                    fill="none"
                    stroke="var(--brand-primary)"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray={`${(ringPct / 100) * ringCircumference} ${ringCircumference}`}
                    className="transition-all duration-300"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <div className="text-3xl font-bold tabular-nums">
                    {logValue || 0}{" "}
                    <span className="text-sm font-medium text-on-surface-secondary">{h.unit}</span>
                  </div>
                  <div className="text-sm text-on-surface-muted tabular-nums">
                    /{Number(h.target_value)}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-2">
              {[1, 5, 10, 15].map((inc) => (
                <button
                  key={inc}
                  type="button"
                  onClick={() => setLogValue(String((Number(logValue) || 0) + inc))}
                  className="h-8 px-3 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-primary text-xs font-semibold tabular-nums cursor-pointer"
                >
                  +{inc}
                </button>
              ))}
            </div>

            <input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              value={logValue}
              onChange={(e) => setLogValue(e.target.value)}
              className="w-full h-11 rounded-xl bg-surface-input border border-outline-subtle text-center text-lg font-semibold tabular-nums focus:outline-none focus:border-primary"
            />

            {/* Bottom Controls matching Screenshot 1: Reset (↺) | Add | Check (✓) */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setLogValue("0")}
                aria-label="Reset progress"
                className="w-12 h-12 rounded-full bg-surface-card-elevated border border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-on-surface cursor-pointer shrink-0"
              >
                <Icon name="refresh" size={20} />
              </button>
              <button
                type="submit"
                disabled={logMutation.isPending}
                className="flex-1 h-12 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
              >
                {logMutation.isPending ? "Saving…" : "Add"}
              </button>
              <button
                type="button"
                onClick={() =>
                  logMutation.mutate({
                    id: h.id,
                    value: Math.max(Number(h.target_value), Number(logValue) || 0),
                    loggedDate: logDate,
                  })
                }
                aria-label="Mark goal complete"
                className="w-12 h-12 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-primary text-primary flex items-center justify-center cursor-pointer shrink-0"
              >
                <Icon name="check" size={20} />
              </button>
            </div>
          </form>
        </ModalDialog>
      </div>
    );
  }

  const quickAddHabitMutation = useMutation({
    mutationFn: (h: { title: string; targetValue: number; unit: string; iconKey: string; note?: string | null }) =>
      apiFetch("/api/client/habits", {
        method: "POST",
        body: JSON.stringify({
          title: h.title,
          targetValue: h.targetValue,
          unit: h.unit,
          iconKey: h.iconKey,
          frequency: "daily",
          coachNote: h.note || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-habits"] });
      qc.invalidateQueries({ queryKey: ["client-home"] });
    },
  });

  // ============================================================
  // MAIN HABITS & NON-PLANNED ACTIVITIES SCREEN
  // ============================================================
  const habits = habitsData?.habits ?? [];
  const activities = activitiesData?.activities ?? [];
  const completedCount = habits.filter((h) => h.completed).length;
  const pct = habits.length ? Math.round((completedCount / habits.length) * 100) : 0;

  return (
    <div className="w-full max-w-xl mx-auto px-4 pt-5 pb-16 flex flex-col gap-5">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Habits &amp; Goals</h1>
        <button
          type="button"
          onClick={() => setNewHabitOpen(true)}
          className="h-9 px-3.5 rounded-full bg-surface-card border border-outline-subtle hover:border-primary text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <Icon name="add" size={16} />
          <span>New Habit</span>
        </button>
      </div>

      {/* Today's Progress Ring Card */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex items-center justify-between">
        <div>
          <div className="text-sm text-on-surface-secondary">Today&apos;s Progress</div>
          <div className="text-3xl font-bold tabular-nums mt-1">{pct}%</div>
          <div className="text-xs text-on-surface-muted mt-0.5 tabular-nums">
            {habits.length > 0
              ? `${completedCount} of ${habits.length} daily goals complete`
              : "Pick a starter habit below to begin your streak"}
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

      {/* 7-Day Habit Matrix with REAL Completion Dots */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-3.5 sm:p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-semibold truncate">Daily Habits</h2>
          <div className="flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-[11px] text-on-surface-muted shrink-0">
            {weekDates.map((d) => (
              <span
                key={d.iso}
                className={`w-5 sm:w-6 text-center py-0.5 rounded-md ${
                  d.isToday ? "bg-surface-card-header text-on-surface font-semibold" : ""
                }`}
              >
                {d.label}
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
                setSelectedHabitId(h.id);
                setCalendarMonth(todayIso.slice(0, 7));
              }}
              className="py-3 sm:py-3.5 flex items-center justify-between gap-2 sm:gap-3 text-left hover:bg-surface-card-elevated/40 rounded-xl px-1 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-surface-card-elevated border border-outline-subtle text-primary flex items-center justify-center shrink-0">
                  <Icon name={h.icon_key || "target"} size={18} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold truncate">{h.title}</div>
                  <div className="text-[11px] sm:text-xs text-on-surface-secondary tabular-nums truncate">
                    {Number(h.logged_value)}/{Number(h.target_value)} {h.unit}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                {weekDates.map((d) => {
                  const done = Boolean(h.recentLogs?.[d.iso]?.completed);
                  const partial = Boolean(!done && (h.recentLogs?.[d.iso]?.value ?? 0) > 0);
                  return (
                    <span key={d.iso} className="w-5 sm:w-6 flex justify-center">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          done
                            ? "bg-primary"
                            : partial
                              ? "bg-primary/40 border border-primary"
                              : "bg-primary-tint border border-primary-border/40"
                        }`}
                      />
                    </span>
                  );
                })}
              </div>
            </button>
          ))}
          {habits.length === 0 && (
            <div className="py-4 flex flex-col gap-3">
              <div className="text-center">
                <div className="text-xs font-semibold text-on-surface">Get started with 1-tap starter habits</div>
                <p className="text-[11px] text-on-surface-muted mt-0.5">
                  Tap any habit below to add it to your daily tracker, or create a custom one.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {((habitsData?.habitTemplates?.length ?? 0) > 0
                  ? habitsData!.habitTemplates!.slice(0, 4).map((t) => ({
                      title: t.title,
                      targetValue: Number(t.target_value) || 1,
                      unit: t.unit,
                      iconKey: t.icon_key || "check_circle",
                      note: t.default_coach_cue,
                    }))
                  : DEFAULT_STARTER_HABITS.map((s) => ({ ...s }))
                ).map((s) => (
                  <button
                    key={s.title}
                    type="button"
                    disabled={quickAddHabitMutation.isPending}
                    onClick={() => quickAddHabitMutation.mutate(s)}
                    className="p-3 rounded-2xl bg-surface-card-elevated hover:bg-primary-tint/50 border border-outline-subtle hover:border-primary-border flex items-center justify-between gap-2.5 text-left cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-primary-tint text-primary flex items-center justify-center shrink-0">
                        <Icon name={s.iconKey} size={17} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-on-surface truncate">{s.title}</div>
                        <div className="text-[11px] text-on-surface-muted tabular-nums">
                          {s.targetValue} {s.unit} / day
                        </div>
                      </div>
                    </div>
                    <span className="w-7 h-7 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
                      <Icon name="add" size={16} />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Non-Planned Goals & Extra Activities (Walking, Swimming, Cardio, Housework, Yardwork, Custom) */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Log Extra Activity</h2>
            <p className="text-xs text-on-surface-muted">
              Track non-planned movement so your coach sees everything you do.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {ACTIVITY_PRESETS.map((p) => (
            <button
              key={p.type}
              type="button"
              onClick={() => openActivityPreset(p)}
              className="p-3 rounded-2xl bg-surface-card-elevated hover:bg-primary-tint hover:border-primary-border border border-outline-subtle flex flex-col items-center gap-1.5 text-center transition-colors cursor-pointer"
            >
              <Icon name={p.icon} size={22} className="text-primary" />
              <span className="text-xs font-semibold leading-tight">{p.title}</span>
            </button>
          ))}
        </div>

        {activities.length > 0 && (
          <div className="flex flex-col divide-y divide-outline-subtle pt-1">
            {activities.slice(0, 10).map((act) => (
              <div key={act.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center shrink-0">
                    <Icon name={act.icon_key || "directions_walk"} size={18} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{act.title}</div>
                    <div className="text-xs text-on-surface-secondary tabular-nums">
                      {act.duration_minutes} min
                      {act.distance_km ? ` · ${Number(act.distance_km)} km` : ""} ·{" "}
                      <span className="capitalize">{act.intensity}</span> · {formatDate(act.logged_date)}
                    </div>
                    {act.notes && (
                      <div className="text-[11px] text-on-surface-muted truncate mt-0.5">{act.notes}</div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteActivityMutation.mutate(act.id)}
                  aria-label={`Delete ${act.title}`}
                  className="w-8 h-8 rounded-full hover:bg-destructive-tint text-on-surface-muted hover:text-destructive flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Icon name="delete_outline" size={17} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Log Non-Planned Activity Modal */}
      <ModalDialog
        open={activityModalOpen}
        onClose={() => setActivityModalOpen(false)}
        title="Log Non-Planned Activity"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createActivityMutation.mutate();
          }}
          className="flex flex-col gap-3.5"
        >
          <label className="flex flex-col gap-1 min-w-0">
            <span className="text-xs font-medium text-on-surface-secondary">Activity Name</span>
            <input
              required
              placeholder="e.g. Evening Walk, Mowing the Lawn, Lap Swim"
              value={actTitle}
              onChange={(e) => setActTitle(e.target.value)}
              className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-xs font-medium text-on-surface-secondary truncate">Duration (min)</span>
              <input
                required
                type="number"
                min={1}
                max={1440}
                value={actDuration}
                onChange={(e) => setActDuration(e.target.value)}
                className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-xs font-medium text-on-surface-secondary truncate">Distance km</span>
              <input
                type="number"
                step="0.1"
                min={0}
                placeholder="e.g. 3.5"
                value={actDistance}
                onChange={(e) => setActDistance(e.target.value)}
                className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-xs font-medium text-on-surface-secondary">Intensity</span>
              <select
                value={actIntensity}
                onChange={(e) => setActIntensity(e.target.value as "light" | "moderate" | "vigorous")}
                className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm capitalize"
              >
                <option value="light">Light</option>
                <option value="moderate">Moderate</option>
                <option value="vigorous">Vigorous</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-xs font-medium text-on-surface-secondary">Date</span>
              <input
                type="date"
                value={actDate}
                max={todayIso}
                onChange={(e) => setActDate(e.target.value)}
                className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-2.5 text-sm font-mono"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface-secondary">Notes (optional)</span>
            <textarea
              rows={2}
              placeholder="How did it feel? Any notes for your coach…"
              value={actNotes}
              onChange={(e) => setActNotes(e.target.value)}
              className="rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
            />
          </label>

          <button
            type="submit"
            disabled={createActivityMutation.isPending}
            className="h-12 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer mt-1"
          >
            {createActivityMutation.isPending ? "Saving…" : "Save Activity"}
          </button>
        </form>
      </ModalDialog>

      {/* Add Personal Daily Habit Modal */}
      <ModalDialog
        open={newHabitOpen}
        onClose={() => setNewHabitOpen(false)}
        title="Add Personal Daily Habit"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createHabitMutation.mutate();
          }}
          className="flex flex-col gap-3.5"
        >
          {(habitsData?.habitTemplates?.length ?? 0) > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-on-surface-secondary">
                Quick-Fill from Goal Templates
              </span>
              <div className="flex flex-wrap gap-1.5">
                {habitsData!.habitTemplates!.map((tpl) => {
                  const selected = newHabitTitle.trim().toLowerCase() === tpl.title.trim().toLowerCase();
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setNewHabitTitle(tpl.title);
                        setNewHabitTarget(String(Number(tpl.target_value) || 1));
                        setNewHabitUnit(tpl.unit);
                        setNewHabitIcon(tpl.icon_key || "check_circle");
                        setNewHabitNote(tpl.default_coach_cue || "");
                      }}
                      className={`px-2.5 py-1.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        selected
                          ? "bg-primary-tint border-primary text-primary"
                          : "bg-surface-input border-outline-subtle text-on-surface-secondary hover:text-on-surface hover:border-primary"
                      }`}
                    >
                      <Icon name={tpl.icon_key || "check_circle"} size={14} />
                      <span>{tpl.title}</span>
                      <span className="text-[10px] opacity-75 tabular-nums">
                        {Number(tpl.target_value)} {tpl.unit}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <label className="flex flex-col gap-1 min-w-0">
            <span className="text-xs font-medium text-on-surface-secondary">Habit Name</span>
            <input
              required
              placeholder="e.g. 20 Min Walk, Morning Stretch, 3L Water"
              value={newHabitTitle}
              onChange={(e) => setNewHabitTitle(e.target.value)}
              className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
            />
          </label>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-xs font-medium text-on-surface-secondary">Daily Target</span>
              <input
                required
                type="number"
                step="any"
                min="0.1"
                value={newHabitTarget}
                onChange={(e) => setNewHabitTarget(e.target.value)}
                className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1 min-w-0">
              <span className="text-xs font-medium text-on-surface-secondary">Unit</span>
              <input
                required
                placeholder="min, cups, L, steps"
                value={newHabitUnit}
                onChange={(e) => setNewHabitUnit(e.target.value)}
                className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
            </label>
          </div>
          <div>
            <span className="text-xs font-medium text-on-surface-secondary block mb-1.5">Icon</span>
            <div className="flex flex-wrap gap-1.5">
              {HABIT_ICONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setNewHabitIcon(ic)}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border cursor-pointer ${
                    newHabitIcon === ic
                      ? "bg-primary-tint text-primary border-primary-border"
                      : "bg-surface-input text-on-surface-secondary border-outline-subtle"
                  }`}
                >
                  <Icon name={ic} size={18} />
                </button>
              ))}
            </div>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface-secondary">Personal Note (optional)</span>
            <input
              value={newHabitNote}
              onChange={(e) => setNewHabitNote(e.target.value)}
              placeholder="e.g. Right after dinner"
              className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={createHabitMutation.isPending}
            className="h-12 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer mt-1"
          >
            {createHabitMutation.isPending ? "Creating…" : "Create Personal Habit"}
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}
