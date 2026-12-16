import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";
import type { TechniqueVideoInfo } from "../lib/uploadTechniqueVideo";
import { ExerciseDetailModal } from "./ExerciseDetailModal";

const WEEK_DAYS = [
  { num: 1, label: "Mon" },
  { num: 2, label: "Tue" },
  { num: 3, label: "Wed" },
  { num: 4, label: "Thu" },
  { num: 5, label: "Fri" },
  { num: 6, label: "Sat" },
  { num: 7, label: "Sun" },
] as const;

function getTodayIsoDow(): number {
  const d = new Date().getDay();
  return d === 0 ? 7 : d;
}

interface AssignedWorkout {
  assignment_id: string;
  schema_id: string;
  title: string;
  schedule_days?: number[] | null;
  schedule_weeks?: number[] | null;
  workout_notes: string | null;
  exercise_count: number;
}

interface ProgramScheduleInfo {
  currentWeek: number;
  totalWeeks: number;
  startDate: string | null;
}

function formatWeeksLabel(weeks: number[]): string {
  if (weeks.length === 0) return "";
  if (weeks.length === 1) return `Week ${weeks[0]}`;
  const sorted = [...weeks].sort((a, b) => a - b);
  const contiguous = sorted.every((w, i) => i === 0 || w === sorted[i - 1] + 1);
  if (contiguous) return `Weeks ${sorted[0]}–${sorted[sorted.length - 1]}`;
  return sorted.map((w) => `W${w}`).join(" · ");
}

const QUICK_WEIGHTS_KG = [0, 2.5, 5, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50];

interface RoutineExercise {
  id: string;
  exerciseId: string;
  name: string;
  prescribedSets: number;
  repRangeLabel: string | null;
  timeTargetLabel: string | null;
  rirTarget: string | null;
  targetWeightKg?: number | null;
  restSeconds: number | null;
  trackingColumns: string[];
  coachCue: string | null;
  thumbnailUrl: string | null;
  swappedFromName?: string | null;
  techniqueVideo: TechniqueVideoInfo | null;
  lastSets?: Array<{
    setNumber: number;
    reps: number | null;
    weightKg: number | null;
    timeSeconds: number | null;
    rir: number | null;
  }>;
}

interface RoutineSection {
  id: string;
  title: string;
  section_type: string;
  section_notes: string | null;
  exercises: RoutineExercise[];
}

interface RoutineDetail {
  id: string;
  title: string;
  workout_notes: string | null;
  sections: RoutineSection[];
}

interface CatalogExercise {
  id: string;
  name: string;
  category: string;
  equipment: string | null;
  thumbnailUrl: string | null;
  defaultMetrics: { columns?: string[] } | string[] | null;
}

interface WorkoutHistorySession {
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

interface WorkoutHistoryResponse {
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

const SWAP_CATEGORIES = ["all", "strength", "mobility", "core", "cardio", "rehab"] as const;

function SectionThumbMosaic({ exercises }: { exercises: RoutineExercise[] }) {
  if (exercises.length <= 1) {
    const thumb = exercises[0]?.thumbnailUrl;
    return (
      <div className="w-11 h-11 rounded-xl bg-surface-media-stage flex items-center justify-center overflow-hidden shrink-0">
        {thumb ? (
          <img src={thumb} alt={exercises[0].name} className="w-full h-full object-contain p-0.5" />
        ) : (
          <Icon name="fitness_center" size={20} className="text-surface" />
        )}
      </div>
    );
  }
  const thumbs = exercises.slice(0, 4);
  return (
    <div className="w-11 h-11 rounded-xl bg-surface-media-stage p-0.5 grid grid-cols-2 grid-rows-2 gap-[1px] overflow-hidden shrink-0">
      {thumbs.map((ex, idx) => (
        <div key={`${ex.id}-${idx}`} className="w-full h-full bg-white flex items-center justify-center overflow-hidden rounded-[3px]">
          {ex.thumbnailUrl ? (
            <img src={ex.thumbnailUrl} alt={ex.name} className="w-full h-full object-contain" />
          ) : (
            <Icon name="fitness_center" size={11} className="text-surface/70" />
          )}
        </div>
      ))}
    </div>
  );
}

function formatSectionType(t: string): string {
  if (!t) return "Regular";
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
}

interface SetRowState {
  setNumber: number;
  reps: string;
  weightKg: string;
  timeSeconds: string;
  rir: string;
  isCompleted: boolean;
}

interface ActiveExerciseTimer {
  exercise: RoutineExercise | null;
  setNumber: number | null;
  label: string;
  totalSec: number;
  remainingSec: number;
  paused: boolean;
}

function parseSecondsFromLabel(label: string | null | undefined, fallback = 30): number {
  if (!label) return fallback;
  const minMatch = label.match(/(\d+)\s*m/i);
  const secMatch = label.match(/(\d+)\s*s/i);
  if (minMatch || secMatch) {
    return (minMatch ? Number(minMatch[1]) * 60 : 0) + (secMatch ? Number(secMatch[1]) : 0) || fallback;
  }
  const plain = label.match(/(\d+)/);
  return plain ? Math.max(5, Number(plain[1])) : fallback;
}

function parseRepsFromLabel(label: string | null | undefined, fallback = 10): number {
  if (!label) return fallback;
  const plain = label.match(/(\d+)/);
  return plain ? Math.max(1, Number(plain[1])) : fallback;
}

function placeCursorStart(e: React.FocusEvent<HTMLInputElement>) {
  const el = e.currentTarget;
  requestAnimationFrame(() => {
    try {
      el.setSelectionRange(0, 0);
    } catch {
      // Ignore if browser disallows selection range
    }
  });
}

function playTimerChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + i * 0.16);
      gain.gain.setValueAtTime(0.12, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.26);
    });
    setTimeout(() => {
      void ctx.close();
    }, 800);
  } catch {
    // Audio playback is best-effort
  }
}

export function ClientWorkoutsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const [workoutsTab, setWorkoutsTab] = useState<"plans" | "history">(() =>
    searchParams.get("tab") === "history" ? "history" : "plans"
  );
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});
  const [selectedSchemaId, setSelectedSchemaId] = useState<string | null>(() => searchParams.get("schema"));
  const [selectedDayFilter, setSelectedDayFilter] = useState<number | null>(null);
  const [selectedWeekFilter, setSelectedWeekFilter] = useState<number | "all" | null>(null);
  const todayIsoDow = getTodayIsoDow();
  const [swapTarget, setSwapTarget] = useState<{
    sectionId: string;
    routineExId: string;
    currentName: string;
  } | null>(null);
  const [swapSearch, setSwapSearch] = useState("");
  const [swapCategory, setSwapCategory] = useState<(typeof SWAP_CATEGORIES)[number]>("all");
  const [addExSectionId, setAddExSectionId] = useState<string | null>(null);
  const [addExSearch, setAddExSearch] = useState("");
  const [addExCategory, setAddExCategory] = useState<(typeof SWAP_CATEGORIES)[number]>("all");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [restSec, setRestSec] = useState<number | null>(null);
  const [restTotalSec, setRestTotalSec] = useState<number>(60);
  const [restPaused, setRestPaused] = useState(false);
  const [exTimer, setExTimer] = useState<ActiveExerciseTimer | null>(null);
  const [timerModalOpen, setTimerModalOpen] = useState(false);
  const [customTimerSec, setCustomTimerSec] = useState("40");
  const [setsByEx, setSetsByEx] = useState<Record<string, SetRowState[]>>({});
  const [inspectEx, setInspectEx] = useState<{
    id: string;
    yt: RoutineExercise["techniqueVideo"];
    tab?: "how-to" | "history";
  } | null>(null);
  const [collapsedExIds, setCollapsedExIds] = useState<Record<string, boolean>>({});
  const [weightPickerExId, setWeightPickerExId] = useState<string | null>(null);
  const [weightPickerScope, setWeightPickerScope] = useState<"next" | "all">("all");
  const [discardOpen, setDiscardOpen] = useState(false);
  const [finishedBanner, setFinishedBanner] = useState<string | null>(null);
  const [liveSections, setLiveSections] = useState<RoutineSection[]>([]);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [repositionMode, setRepositionMode] = useState(false);
  const [addSectionOpen, setAddSectionOpen] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [newSectionType, setNewSectionType] = useState<"regular" | "superset" | "circuit">("regular");
  const [newSectionSelectedIds, setNewSectionSelectedIds] = useState<string[]>([]);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [exerciseSearch, setExerciseSearch] = useState("");

  const setsByExRef = useRef(setsByEx);
  setsByExRef.current = setsByEx;
  const overflowRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!overflowOpen) return;
    function handleOutside(e: MouseEvent) {
      if (overflowRef.current && !overflowRef.current.contains(e.target as Node)) {
        setOverflowOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [overflowOpen]);

  const { data: catalogData } = useQuery({
    queryKey: ["client-exercises-catalog"],
    queryFn: () => apiFetch<{ exercises: CatalogExercise[] }>("/api/client/exercises"),
    enabled: addSectionOpen || Boolean(editingSectionId) || Boolean(swapTarget) || Boolean(addExSectionId),
  });

  const { data: listData } = useQuery({
    queryKey: ["client-workouts"],
    queryFn: () =>
      apiFetch<{ workouts: AssignedWorkout[]; programSchedule?: ProgramScheduleInfo }>("/api/client/workouts"),
  });

  const { data: historyData, isLoading: historyLoading } = useQuery({
    queryKey: ["client-workouts-history"],
    queryFn: () => apiFetch<WorkoutHistoryResponse>("/api/client/workouts/history"),
    enabled: workoutsTab === "history",
  });

  const { data: detailData } = useQuery({
    queryKey: ["client-routine", selectedSchemaId],
    queryFn: () => apiFetch<{ routine: RoutineDetail }>(`/api/client/workouts/${selectedSchemaId}`),
    enabled: Boolean(selectedSchemaId),
  });

  // Live workout elapsed timer
  useEffect(() => {
    if (!activeSessionId) return;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [activeSessionId]);

  // Live floating rest timer countdown
  useEffect(() => {
    if (restSec === null || restPaused) return;
    if (restSec <= 0) {
      playTimerChime();
      setRestSec(null);
      return;
    }
    const t = setInterval(() => setRestSec((s) => (s !== null && s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [restSec, restPaused]);

  // Live per-set exercise countdown timer
  useEffect(() => {
    if (!exTimer || exTimer.paused) return;
    if (exTimer.remainingSec <= 0) {
      playTimerChime();
      const finishedTimer = exTimer;
      setExTimer(null);
      if (finishedTimer.exercise && finishedTimer.setNumber !== null) {
        const row = (setsByExRef.current[finishedTimer.exercise.exerciseId] ?? []).find(
          (r) => r.setNumber === finishedTimer.setNumber
        );
        if (row && !row.isCompleted) {
          void toggleSet(finishedTimer.exercise, row);
        }
      }
      return;
    }
    const t = setInterval(() => {
      setExTimer((prev) =>
        prev && !prev.paused ? { ...prev, remainingSec: Math.max(0, prev.remainingSec - 1) } : prev
      );
    }, 1000);
    return () => clearInterval(t);
  }, [exTimer?.remainingSec, exTimer?.paused, exTimer?.label]);

  const startSession = useMutation({
    mutationFn: async (routine: RoutineDetail) => {
      const res = await apiFetch<{ session: { id: string } }>("/api/client/workouts/sessions", {
        method: "POST",
        body: JSON.stringify({ schemaId: routine.id, routineTitle: routine.title }),
      });
      return { sessionId: res.session.id, routine };
    },
    onSuccess: ({ sessionId, routine }) => {
      const initial: Record<string, SetRowState[]> = {};
      for (const sec of routine.sections) {
        for (const ex of sec.exercises) {
          const defaultReps = String(parseRepsFromLabel(ex.repRangeLabel, 10));
          const defaultTime = String(parseSecondsFromLabel(ex.timeTargetLabel, 30));
          const defaultRir = ex.rirTarget?.match(/\d+/)?.[0] ?? "2";
          const defaultWeight =
            ex.targetWeightKg !== null && ex.targetWeightKg !== undefined ? String(ex.targetWeightKg) : "0";
          const prevSets = ex.lastSets ?? [];
          initial[ex.exerciseId] = Array.from({ length: ex.prescribedSets }, (_, i) => {
            const prev = prevSets[i] ?? prevSets[prevSets.length - 1];
            return {
              setNumber: i + 1,
              reps: prev?.reps !== null && prev?.reps !== undefined ? String(prev.reps) : defaultReps,
              weightKg:
                prev?.weightKg !== null && prev?.weightKg !== undefined ? String(prev.weightKg) : defaultWeight,
              timeSeconds:
                prev?.timeSeconds !== null && prev?.timeSeconds !== undefined
                  ? String(prev.timeSeconds)
                  : defaultTime,
              rir: prev?.rir !== null && prev?.rir !== undefined ? String(prev.rir) : defaultRir,
              isCompleted: false,
            };
          });
        }
      }
      setSetsByEx(initial);
      setLiveSections(routine.sections.map((s) => ({ ...s, exercises: [...s.exercises] })));
      setActiveSectionId(null);
      setRepositionMode(false);
      setOverflowOpen(false);
      setElapsedSec(0);
      setExTimer(null);
      setRestSec(null);
      setActiveSessionId(sessionId);
    },
  });

  function makeRoutineExerciseFromCatalog(cat: CatalogExercise): RoutineExercise {
    let cols = ["reps", "weight"];
    if (Array.isArray(cat.defaultMetrics) && cat.defaultMetrics.length > 0) {
      cols = cat.defaultMetrics;
    } else if (
      cat.defaultMetrics &&
      !Array.isArray(cat.defaultMetrics) &&
      Array.isArray(cat.defaultMetrics.columns) &&
      cat.defaultMetrics.columns.length > 0
    ) {
      cols = cat.defaultMetrics.columns;
    }
    return {
      id: `adhoc-${cat.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      exerciseId: cat.id,
      name: cat.name,
      prescribedSets: 3,
      repRangeLabel: cols.includes("time") ? null : "8-12 reps",
      timeTargetLabel: cols.includes("time") ? "30s" : null,
      rirTarget: "2",
      restSeconds: 60,
      trackingColumns: cols,
      coachCue: null,
      thumbnailUrl: cat.thumbnailUrl,
      techniqueVideo: null,
    };
  }

  function ensureSetsInitialized(ex: RoutineExercise) {
    setSetsByEx((prev) => {
      if (prev[ex.exerciseId]?.length) return prev;
      const defaultReps = String(parseRepsFromLabel(ex.repRangeLabel, 10));
      const defaultTime = String(parseSecondsFromLabel(ex.timeTargetLabel, 30));
      return {
        ...prev,
        [ex.exerciseId]: Array.from({ length: ex.prescribedSets }, (_, i) => ({
          setNumber: i + 1,
          reps: defaultReps,
          weightKg: "0",
          timeSeconds: defaultTime,
          rir: ex.rirTarget?.match(/\d+/)?.[0] ?? "2",
          isCompleted: false,
        })),
      };
    });
  }

  function moveSection(index: number, dir: -1 | 1) {
    setLiveSections((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function handleAddSectionSubmit(e: React.FormEvent) {
    e.preventDefault();
    const title = newSectionTitle.trim() || `Section ${liveSections.length + 1}`;
    const catalogMap = new Map((catalogData?.exercises ?? []).map((c) => [c.id, c]));
    const picked: RoutineExercise[] = [];
    for (const id of newSectionSelectedIds) {
      const cat = catalogMap.get(id);
      if (cat) {
        const re = makeRoutineExerciseFromCatalog(cat);
        picked.push(re);
        ensureSetsInitialized(re);
      }
    }
    const newSec: RoutineSection = {
      id: `adhoc-sec-${Date.now()}`,
      title,
      section_type: newSectionType,
      section_notes: null,
      exercises: picked,
    };
    setLiveSections((prev) => [...prev, newSec]);
    setNewSectionTitle("");
    setNewSectionType("regular");
    setNewSectionSelectedIds([]);
    setExerciseSearch("");
    setAddSectionOpen(false);
  }

  function addExerciseToSection(sectionId: string, cat: CatalogExercise) {
    const re = makeRoutineExerciseFromCatalog(cat);
    ensureSetsInitialized(re);
    setLiveSections((prev) =>
      prev.map((sec) =>
        sec.id === sectionId ? { ...sec, exercises: [...sec.exercises, re] } : sec
      )
    );
  }

  function removeExerciseFromSection(sectionId: string, routineExId: string) {
    setLiveSections((prev) =>
      prev.map((sec) =>
        sec.id === sectionId
          ? { ...sec, exercises: sec.exercises.filter((e) => e.id !== routineExId) }
          : sec
      )
    );
  }

  function swapExerciseInSection(sectionId: string, routineExId: string, replacement: CatalogExercise) {
    const rawCols = Array.isArray(replacement.defaultMetrics)
      ? replacement.defaultMetrics
      : Array.isArray(replacement.defaultMetrics?.columns)
        ? replacement.defaultMetrics.columns
        : ["reps", "weight"];
    const trackingCols = rawCols.length ? rawCols : ["reps", "weight"];

    const targetSection = liveSections.find((s) => s.id === sectionId);
    const targetExercise = targetSection?.exercises.find((e) => e.id === routineExId);
    if (!targetExercise) {
      setSwapTarget(null);
      return;
    }

    const swappedEx: RoutineExercise = {
      ...targetExercise,
      id: `swap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      exerciseId: replacement.id,
      name: replacement.name,
      thumbnailUrl: replacement.thumbnailUrl,
      trackingColumns: trackingCols,
      coachCue: null,
      techniqueVideo: null,
      lastSets: [],
      swappedFromName: targetExercise.swappedFromName ?? targetExercise.name,
    };

    setLiveSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId) return sec;
        return {
          ...sec,
          exercises: sec.exercises.map((ex) => (ex.id === routineExId ? swappedEx : ex)),
        };
      })
    );

    ensureSetsInitialized(swappedEx);
    setSwapTarget(null);
    setSwapSearch("");
    setSwapCategory("all");
  }

  function moveExerciseInSection(sectionId: string, index: number, dir: -1 | 1) {
    setLiveSections((prev) =>
      prev.map((sec) => {
        if (sec.id !== sectionId) return sec;
        const target = index + dir;
        if (target < 0 || target >= sec.exercises.length) return sec;
        const nextEx = [...sec.exercises];
        const [item] = nextEx.splice(index, 1);
        nextEx.splice(target, 0, item);
        return { ...sec, exercises: nextEx };
      })
    );
  }

  function updateSectionMeta(sectionId: string, patch: Partial<Pick<RoutineSection, "title" | "section_type">>) {
    setLiveSections((prev) => prev.map((sec) => (sec.id === sectionId ? { ...sec, ...patch } : sec)));
  }

  function deleteSection(sectionId: string) {
    setLiveSections((prev) => prev.filter((s) => s.id !== sectionId));
    if (activeSectionId === sectionId) setActiveSectionId(null);
    setEditingSectionId(null);
  }

  function startRestTimer(seconds: number) {
    const safeSec = Math.max(5, seconds);
    setExTimer(null);
    setRestTotalSec(safeSec);
    setRestSec(safeSec);
    setRestPaused(false);
  }

  function startExerciseSetTimer(ex: RoutineExercise, row: SetRowState) {
    const target = Math.max(5, Number(row.timeSeconds) || parseSecondsFromLabel(ex.timeTargetLabel, 30));
    setRestSec(null);
    setExTimer({
      exercise: ex,
      setNumber: row.setNumber,
      label: `${ex.name} · Set ${row.setNumber}`,
      totalSec: target,
      remainingSec: target,
      paused: false,
    });
  }

  async function persistSet(ex: RoutineExercise, row: SetRowState, isCompleted: boolean) {
    if (!activeSessionId) return;
    await apiFetch(`/api/client/workouts/sessions/${activeSessionId}/sets`, {
      method: "PUT",
      body: JSON.stringify({
        exerciseId: ex.exerciseId,
        setNumber: row.setNumber,
        reps: row.reps ? Number(row.reps) : null,
        weightKg: row.weightKg ? Number(row.weightKg) : null,
        timeSeconds: row.timeSeconds ? Number(row.timeSeconds) : null,
        rir: row.rir ? Number(row.rir) : null,
        isCompleted,
      }),
    });
  }

  async function toggleSet(ex: RoutineExercise, row: SetRowState) {
    if (!activeSessionId) return;
    const nextCompleted = !row.isCompleted;
    setSetsByEx((prev) => ({
      ...prev,
      [ex.exerciseId]: (prev[ex.exerciseId] ?? []).map((r) =>
        r.setNumber === row.setNumber ? { ...r, isCompleted: nextCompleted } : r
      ),
    }));

    if (nextCompleted && (ex.restSeconds ?? 60) > 0) {
      startRestTimer(ex.restSeconds ?? 60);
    }

    await persistSet(ex, row, nextCompleted);
  }

  async function completeAllSets(ex: RoutineExercise) {
    if (!activeSessionId) return;
    const rows = setsByEx[ex.exerciseId] ?? [];
    const incomplete = rows.filter((r) => !r.isCompleted);
    if (incomplete.length === 0) return;

    setSetsByEx((prev) => ({
      ...prev,
      [ex.exerciseId]: (prev[ex.exerciseId] ?? []).map((r) => ({ ...r, isCompleted: true })),
    }));
    if ((ex.restSeconds ?? 60) > 0) {
      startRestTimer(ex.restSeconds ?? 60);
    }
    await Promise.all(incomplete.map((r) => persistSet(ex, r, true)));
  }

  function updateCell(exerciseId: string, setNumber: number, field: keyof SetRowState, val: string) {
    setSetsByEx((prev) => ({
      ...prev,
      [exerciseId]: (prev[exerciseId] ?? []).map((r) =>
        r.setNumber === setNumber ? { ...r, [field]: val } : r
      ),
    }));
  }

  function applyQuickWeight(exerciseId: string, weightKg: number, scope: "next" | "all") {
    const clean = String(Math.max(0, Math.round(weightKg * 10) / 10));
    setSetsByEx((prev) => {
      const list = prev[exerciseId] ?? [];
      if (scope === "all") {
        return {
          ...prev,
          [exerciseId]: list.map((r) => (r.isCompleted ? r : { ...r, weightKg: clean })),
        };
      }
      const nextTarget = list.find((r) => !r.isCompleted) ?? list[list.length - 1];
      if (!nextTarget) return prev;
      return {
        ...prev,
        [exerciseId]: list.map((r) => (r.setNumber === nextTarget.setNumber ? { ...r, weightKg: clean } : r)),
      };
    });
  }

  function nudgeQuickWeight(exerciseId: string, delta: number, scope: "next" | "all") {
    const list = setsByEx[exerciseId] ?? [];
    const refRow = list.find((r) => !r.isCompleted) ?? list[list.length - 1];
    const current = Number(refRow?.weightKg || 0);
    applyQuickWeight(exerciseId, Math.max(0, current + delta), scope);
  }

  function stepCellValue(
    exerciseId: string,
    setNumber: number,
    field: "reps" | "weightKg",
    delta: number
  ) {
    setSetsByEx((prev) => ({
      ...prev,
      [exerciseId]: (prev[exerciseId] ?? []).map((r) => {
        if (r.setNumber !== setNumber) return r;
        const cur = Number(r[field] || 0);
        const nextVal = Math.max(0, Math.round((cur + delta) * 10) / 10);
        return { ...r, [field]: String(nextVal) };
      }),
    }));
  }

  function addSet(exerciseId: string) {
    setSetsByEx((prev) => {
      const list = prev[exerciseId] ?? [];
      const last = list[list.length - 1];
      return {
        ...prev,
        [exerciseId]: [
          ...list,
          {
            setNumber: list.length + 1,
            reps: last?.reps ?? "10",
            weightKg: last?.weightKg ?? "0",
            timeSeconds: last?.timeSeconds ?? "30",
            rir: last?.rir ?? "2",
            isCompleted: false,
          },
        ],
      };
    });
  }

  function removeLastSet(exerciseId: string) {
    setSetsByEx((prev) => {
      const list = prev[exerciseId] ?? [];
      if (list.length <= 1) return prev;
      // Prefer removing the last incomplete set; if all are done, remove the last set
      const last = list[list.length - 1];
      if (last.isCompleted) {
        const lastOpenIdx = [...list].reverse().findIndex((r) => !r.isCompleted);
        if (lastOpenIdx >= 0) {
          const idxToRemove = list.length - 1 - lastOpenIdx;
          const remaining = list
            .filter((_, i) => i !== idxToRemove)
            .map((r, i) => ({ ...r, setNumber: i + 1 }));
          return { ...prev, [exerciseId]: remaining };
        }
      }
      return { ...prev, [exerciseId]: list.slice(0, -1) };
    });
  }

  async function finishWorkout(discard = false) {
    if (!activeSessionId) return;
    const currentSessionId = activeSessionId;
    const currentRoutineTitle = routine?.title ?? "Workout";
    const res = await apiFetch<{ session: { id: string }; postWorkoutTemplateId?: string | null }>(
      `/api/client/workouts/sessions/${currentSessionId}/finish`,
      {
        method: "POST",
        body: JSON.stringify({ durationSeconds: elapsedSec, discard }),
      }
    );
    qc.invalidateQueries({ queryKey: ["client-workouts-history"] });
    qc.invalidateQueries({ queryKey: ["client-home"] });
    setActiveSessionId(null);
    setActiveSectionId(null);
    setLiveSections([]);
    setRepositionMode(false);
    setOverflowOpen(false);
    setRestSec(null);
    setExTimer(null);
    setDiscardOpen(false);
    setSelectedSchemaId(null);

    if (!discard && res.postWorkoutTemplateId) {
      const params = new URLSearchParams({
        sessionId: currentSessionId,
        templateId: res.postWorkoutTemplateId,
        routine: currentRoutineTitle,
        duration: String(elapsedSec),
      });
      navigate(`/app/check-in?${params.toString()}`);
      return;
    }

    setFinishedBanner(discard ? "Workout discarded." : "Workout saved! Your coach can now view your progress.");
  }

  const fmtTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  const routine = detailData?.routine;
  const activeSectionIdx = activeSectionId ? liveSections.findIndex((s) => s.id === activeSectionId) : -1;
  const activeSection = activeSectionIdx >= 0 ? liveSections[activeSectionIdx] : null;
  const nextSection = activeSectionIdx >= 0 && activeSectionIdx + 1 < liveSections.length
    ? liveSections[activeSectionIdx + 1]
    : null;
  const editingSection = editingSectionId ? liveSections.find((s) => s.id === editingSectionId) ?? null : null;
  const filteredCatalog = (catalogData?.exercises ?? []).filter((ex) => {
    const q = exerciseSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      ex.name.toLowerCase().includes(q) ||
      ex.category.toLowerCase().includes(q) ||
      (ex.equipment ?? "").toLowerCase().includes(q)
    );
  });

  function getSectionProgress(sec: RoutineSection) {
    let total = 0;
    let done = 0;
    for (const ex of sec.exercises) {
      const rows = setsByEx[ex.exerciseId] ?? [];
      total += rows.length;
      done += rows.filter((r) => r.isCompleted).length;
    }
    return { done, total };
  }

  return (
    <div className="w-full max-w-2xl mx-auto px-4 pt-5 flex flex-col gap-4">
      {finishedBanner && (
        <div className="px-4 py-3 rounded-2xl bg-success-tint border border-success/30 text-success text-sm flex flex-wrap items-center justify-between gap-2">
          <span>{finishedBanner}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setFinishedBanner(null);
                setWorkoutsTab("history");
              }}
              className="h-7 px-3 rounded-full bg-success text-on-success text-xs font-semibold cursor-pointer"
            >
              View History
            </button>
            <button type="button" onClick={() => setFinishedBanner(null)} className="cursor-pointer">
              <Icon name="close" size={18} />
            </button>
          </div>
        </div>
      )}

      {/* Active Workout View (Section Overview + Individual Section Set Logger) */}
      {activeSessionId && routine ? (
        <div className="flex flex-col gap-4 pb-28">
          {/* Sticky Glass Top Bar */}
          <div className="sticky top-2 z-30 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (activeSection) setActiveSectionId(null);
              }}
              aria-label={activeSection ? "Back to workout overview" : "Elapsed workout time"}
              className="h-10 px-3.5 rounded-full bg-surface-pill-glass/90 backdrop-blur-lg border border-outline flex items-center gap-1.5 font-mono text-sm tabular-nums cursor-pointer hover:border-primary/60 transition-colors"
            >
              <Icon
                name={activeSection ? "chevron_left" : "expand_more"}
                size={18}
                className="text-on-surface-secondary"
              />
              <span>{fmtTime(elapsedSec)}</span>
            </button>

            <h1 className="text-base font-semibold truncate">
              {activeSection ? activeSection.title : routine.title}
            </h1>

            <div className="flex items-center gap-1.5 relative" ref={overflowRef}>
              <button
                type="button"
                onClick={() => setTimerModalOpen(true)}
                aria-label="Open exercise and rest timers"
                className="w-10 h-10 rounded-full bg-surface-pill-glass/90 backdrop-blur-lg border border-outline flex items-center justify-center text-on-surface hover:border-primary cursor-pointer"
              >
                <Icon name="av_timer" size={20} />
              </button>
              <button
                type="button"
                onClick={() => setOverflowOpen((v) => !v)}
                aria-label="Workout options"
                aria-expanded={overflowOpen}
                className={`w-10 h-10 rounded-full bg-surface-pill-glass/90 backdrop-blur-lg border flex items-center justify-center text-on-surface cursor-pointer transition-colors ${
                  overflowOpen ? "border-primary text-primary" : "border-outline hover:border-primary"
                }`}
              >
                <Icon name="more_horiz" size={20} />
              </button>

              {overflowOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-12 w-56 rounded-2xl bg-surface-modal-glass/95 backdrop-blur-xl border border-outline shadow-2xl py-1.5 z-40"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOverflowOpen(false);
                      setExerciseSearch("");
                      setNewSectionTitle("");
                      setNewSectionType("regular");
                      setNewSectionSelectedIds([]);
                      setAddSectionOpen(true);
                    }}
                    className="w-full px-4 py-3 text-left text-sm font-medium text-on-surface hover:bg-surface-card-elevated flex items-center gap-3 cursor-pointer"
                  >
                    <Icon name="library_add" size={20} className="text-on-surface-secondary" />
                    <span>Add Section</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOverflowOpen(false);
                      setActiveSectionId(null);
                      setRepositionMode((v) => !v);
                    }}
                    className="w-full px-4 py-3 text-left text-sm font-medium text-on-surface hover:bg-surface-card-elevated flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <Icon name="swap_vert" size={20} className="text-on-surface-secondary" />
                      <span>{repositionMode ? "Done Repositioning" : "Reposition"}</span>
                    </span>
                    {repositionMode && <Icon name="check" size={16} className="text-primary" />}
                  </button>
                  <div className="my-1 border-t border-outline-subtle" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOverflowOpen(false);
                      setDiscardOpen(true);
                    }}
                    className="w-full px-4 py-3 text-left text-sm font-semibold text-destructive hover:bg-destructive-tint/50 flex items-center gap-3 cursor-pointer"
                  >
                    <Icon name="delete_outline" size={20} className="text-destructive" />
                    <span>Discard Workout</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* SECTION OVERVIEW (Screenshot 4) */}
          {!activeSection ? (
            <>
              {repositionMode && (
                <div className="rounded-2xl bg-primary-tint border border-primary-border px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-primary font-semibold">
                    <Icon name="swap_vert" size={18} />
                    <span>Use arrows to reorder workout sections</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRepositionMode(false)}
                    className="h-8 px-3.5 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              )}

              {routine.workout_notes && (
                <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted mb-2">
                    WORKOUT NOTES
                  </div>
                  <p className="text-sm text-on-surface-secondary leading-relaxed whitespace-pre-line">
                    {routine.workout_notes}
                  </p>
                </section>
              )}

              {liveSections.map((sec, secIdx) => {
                const prog = getSectionProgress(sec);
                const isDone = prog.total > 0 && prog.done === prog.total;
                const isStarted = prog.done > 0 && !isDone;
                return (
                  <section
                    key={sec.id}
                    className="rounded-[22px] overflow-hidden border border-outline-subtle bg-surface-card"
                  >
                    {/* Section Header Band */}
                    <div className="bg-surface-card-header/70 px-4 py-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <SectionThumbMosaic exercises={sec.exercises} />
                        <h2 className="text-base font-bold truncate">{sec.title}</h2>
                      </div>

                      {repositionMode ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={secIdx === 0}
                            onClick={() => moveSection(secIdx, -1)}
                            aria-label={`Move ${sec.title} up`}
                            className="w-8 h-8 rounded-full bg-surface-card-elevated border border-outline-subtle disabled:opacity-35 flex items-center justify-center hover:border-primary cursor-pointer"
                          >
                            <Icon name="arrow_upward" size={16} />
                          </button>
                          <button
                            type="button"
                            disabled={secIdx === liveSections.length - 1}
                            onClick={() => moveSection(secIdx, 1)}
                            aria-label={`Move ${sec.title} down`}
                            className="w-8 h-8 rounded-full bg-surface-card-elevated border border-outline-subtle disabled:opacity-35 flex items-center justify-center hover:border-primary cursor-pointer"
                          >
                            <Icon name="arrow_downward" size={16} />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="px-2.5 py-1 rounded-full bg-surface-card-elevated/90 border border-outline-subtle text-[11px] font-medium text-on-surface-secondary tabular-nums">
                            {sec.exercises.length} {sec.exercises.length === 1 ? "Exercise" : "Exercises"}
                          </span>
                          <span className="px-2.5 py-1 rounded-full bg-surface-card-elevated/90 border border-outline-subtle text-[11px] font-medium text-on-surface-secondary">
                            {formatSectionType(sec.section_type)}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Numbered Exercise List */}
                    <div className="p-4 flex flex-col gap-3">
                      {sec.exercises.length === 0 ? (
                        <p className="text-xs text-on-surface-muted py-2">
                          No exercises in this section yet. Tap Edit to add exercises.
                        </p>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {sec.exercises.map((ex, exIdx) => {
                            const exRows = setsByEx[ex.exerciseId] ?? [];
                            const exDone = exRows.filter((r) => r.isCompleted).length;
                            const exAllDone = exRows.length > 0 && exDone === exRows.length;
                            const hasNext = exIdx < sec.exercises.length - 1;
                            return (
                              <div key={ex.id} className="relative flex items-center gap-3">
                                {hasNext && (
                                  <span
                                    aria-hidden="true"
                                    className="absolute left-[17px] top-9 h-3 w-[2px] bg-outline"
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={() => setInspectEx({ id: ex.exerciseId, yt: ex.techniqueVideo })}
                                  className="w-9 h-9 rounded-lg bg-surface-media-stage flex items-center justify-center overflow-hidden shrink-0 cursor-pointer"
                                  aria-label={`View How To for ${ex.name}`}
                                >
                                  {ex.thumbnailUrl ? (
                                    <img
                                      src={ex.thumbnailUrl}
                                      alt={ex.name}
                                      className="w-full h-full object-contain p-0.5"
                                    />
                                  ) : (
                                    <Icon name="fitness_center" size={16} className="text-surface" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setActiveSectionId(sec.id)}
                                  className="min-w-0 flex-1 text-left cursor-pointer group"
                                >
                                  <div className="text-sm font-medium text-on-surface group-hover:text-primary transition-colors truncate flex items-center gap-1.5">
                                    <span className="truncate">{exIdx + 1}. {ex.name}</span>
                                    {ex.swappedFromName && (
                                      <span className="px-1.5 py-0.5 rounded bg-primary-tint text-primary text-[9px] font-bold uppercase shrink-0">
                                        Swapped
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-on-surface-muted tabular-nums">
                                    {exRows.length || ex.prescribedSets} sets
                                    {ex.repRangeLabel ? ` · ${ex.repRangeLabel}` : ""}
                                    {ex.timeTargetLabel ? ` · ${ex.timeTargetLabel}` : ""}
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInspectEx({ id: ex.exerciseId, yt: ex.techniqueVideo, tab: "history" })}
                                  title={`${ex.name} history`}
                                  aria-label={`View history for ${ex.name}`}
                                  className="w-8 h-8 rounded-full bg-surface-card-elevated hover:bg-primary-tint border border-outline-subtle hover:border-primary-border text-on-surface-secondary hover:text-primary flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                                >
                                  <Icon name="show_chart" size={16} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSwapSearch("");
                                    setSwapCategory("all");
                                    setSwapTarget({
                                      sectionId: sec.id,
                                      routineExId: ex.id,
                                      currentName: ex.name,
                                    });
                                  }}
                                  title={`Swap ${ex.name}`}
                                  aria-label={`Swap ${ex.name}`}
                                  className="w-8 h-8 rounded-full bg-surface-card-elevated hover:bg-primary-tint border border-outline-subtle hover:border-primary-border text-on-surface-secondary hover:text-primary flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                                >
                                  <Icon name="swap_horiz" size={16} />
                                </button>
                                {exAllDone ? (
                                  <span className="w-6 h-6 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
                                    <Icon name="check" size={14} />
                                  </span>
                                ) : exDone > 0 ? (
                                  <span className="px-2 py-0.5 rounded-full bg-primary-tint text-primary text-[11px] font-semibold tabular-nums shrink-0">
                                    {exDone}/{exRows.length}
                                  </span>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Edit + Start Section Action Row */}
                      <div className="flex items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setExerciseSearch("");
                            setEditingSectionId(sec.id);
                          }}
                          className="h-10 px-4 rounded-full bg-surface-card-header hover:bg-surface-card-elevated text-on-surface-secondary hover:text-on-surface text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Icon name="edit" size={15} />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveSectionId(sec.id)}
                          className={`flex-1 h-10 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                            isDone
                              ? "bg-success-tint border border-success/30 text-success hover:bg-success/20"
                              : isStarted
                                ? "bg-primary-tint border border-primary-border text-primary hover:bg-primary hover:text-on-primary"
                                : "bg-surface-card-header hover:bg-primary hover:text-on-primary text-on-surface"
                          }`}
                        >
                          <Icon name={isDone ? "check_circle" : "play_arrow"} size={18} />
                          <span>
                            {isDone
                              ? "Section Completed"
                              : isStarted
                                ? `Resume Section (${prog.done}/${prog.total})`
                                : "Start Section"}
                          </span>
                        </button>
                      </div>
                    </div>
                  </section>
                );
              })}

              <button
                type="button"
                onClick={() => void finishWorkout(false)}
                className="w-full h-[52px] rounded-full bg-primary hover:bg-primary-hover text-on-primary font-semibold text-[15px] cursor-pointer mt-1"
              >
                Finish Workout
              </button>
            </>
          ) : (
            /* ACTIVE SECTION SET LOGGER */
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveSectionId(null)}
                    className="h-8 px-3 rounded-full bg-surface-card border border-outline-subtle text-xs font-semibold text-on-surface-secondary hover:text-on-surface inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Icon name="chevron_left" size={16} />
                    <span>All Sections</span>
                  </button>
                  <span className="px-2.5 py-1 rounded-lg bg-primary-tint border border-primary-border text-primary text-xs font-semibold">
                    {formatSectionType(activeSection.section_type)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setExerciseSearch("");
                    setEditingSectionId(activeSection.id);
                  }}
                  className="h-8 px-3 rounded-full bg-surface-card border border-outline-subtle text-xs font-semibold text-on-surface-secondary hover:text-on-surface inline-flex items-center gap-1 cursor-pointer"
                >
                  <Icon name="edit" size={14} />
                  <span>Edit</span>
                </button>
              </div>

              {activeSection.section_notes && (
                <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted mb-1.5">
                    SECTION NOTES
                  </div>
                  <p className="text-sm text-on-surface-secondary leading-relaxed whitespace-pre-line">
                    {activeSection.section_notes}
                  </p>
                </section>
              )}

              {activeSection.exercises.length === 0 && (
                <div className="bg-surface-card border border-outline-subtle rounded-2xl p-6 text-center text-sm text-on-surface-muted">
                  No exercises in this section yet. Tap Edit to add one.
                </div>
              )}

              {activeSection.exercises.map((ex) => {
                const cols = ex.trackingColumns.length ? ex.trackingColumns : ["reps", "weight"];
                const hasTimeCol = cols.includes("time");
                const rows = setsByEx[ex.exerciseId] ?? [];
                const allDone = rows.length > 0 && rows.every((r) => r.isCompleted);
                const nextTimedRow = hasTimeCol ? rows.find((r) => !r.isCompleted) ?? rows[0] : null;
                const isCollapsed = Boolean(collapsedExIds[ex.id]);
                const lastSummary =
                  ex.lastSets && ex.lastSets.length > 0
                    ? (() => {
                        const first = ex.lastSets[0];
                        if (first.weightKg && first.weightKg > 0) {
                          return `Last: ${first.weightKg} kg × ${first.reps ?? "-"}`;
                        }
                        if (first.timeSeconds && first.timeSeconds > 0) {
                          return `Last: ${first.timeSeconds}s`;
                        }
                        if (first.reps && first.reps > 0) {
                          return `Last: ${first.reps} reps`;
                        }
                        return null;
                      })()
                    : null;
                return (
                  <section
                    key={ex.id}
                    className="rounded-[20px] overflow-hidden border border-outline-subtle bg-surface-card-body"
                  >
                    {/* Header Band (#2C2F32) */}
                    <div className="bg-surface-card-header p-4 flex flex-col gap-2.5">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setInspectEx({ id: ex.exerciseId, yt: ex.techniqueVideo, tab: "how-to" })}
                          className="w-11 h-11 rounded-xl bg-surface-media-stage flex items-center justify-center overflow-hidden shrink-0 cursor-pointer"
                          aria-label={`View How To for ${ex.name}`}
                        >
                          {ex.thumbnailUrl ? (
                            <img src={ex.thumbnailUrl} alt={ex.name} className="w-full h-full object-contain" />
                          ) : (
                            <Icon name="fitness_center" size={22} className="text-surface" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <h2 className="text-base font-semibold truncate">{ex.name}</h2>
                            {ex.swappedFromName && (
                              <span
                                title={`Swapped from ${ex.swappedFromName}`}
                                className="px-1.5 py-0.5 rounded bg-primary-tint text-primary text-[10px] font-bold uppercase shrink-0"
                              >
                                Swapped
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5 mt-1">
                            <span className="px-2 py-0.5 rounded-md bg-surface-card-elevated text-[11px] text-on-surface-secondary">
                              {rows.length || ex.prescribedSets} sets
                            </span>
                            {ex.repRangeLabel && (
                              <span className="px-2 py-0.5 rounded-md bg-surface-card-elevated text-[11px] text-on-surface-secondary">
                                {ex.repRangeLabel}
                              </span>
                            )}
                            {ex.timeTargetLabel && (
                              <span className="px-2 py-0.5 rounded-md bg-surface-card-elevated text-[11px] text-on-surface-secondary">
                                {ex.timeTargetLabel}
                              </span>
                            )}
                            {ex.targetWeightKg !== null && ex.targetWeightKg !== undefined && ex.targetWeightKg > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-primary-tint/70 text-primary text-[11px] font-semibold tabular-nums">
                                Target: {ex.targetWeightKg} kg
                              </span>
                            )}
                            {lastSummary && (
                              <span className="px-2 py-0.5 rounded-md bg-surface-card/70 text-[11px] text-on-surface-muted tabular-nums">
                                {lastSummary}
                              </span>
                            )}
                            {nextTimedRow && (
                              <button
                                type="button"
                                onClick={() => startExerciseSetTimer(ex, nextTimedRow)}
                                className="px-2 py-0.5 rounded-md bg-primary-tint border border-primary-border text-primary text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Icon name="timer" size={13} />
                                <span>Start {nextTimedRow.timeSeconds || 30}s</span>
                              </button>
                            )}
                            {ex.techniqueVideo && (
                              <button
                                type="button"
                                onClick={() => setInspectEx({ id: ex.exerciseId, yt: ex.techniqueVideo, tab: "how-to" })}
                                className="px-2 py-0.5 rounded-md bg-primary-tint text-primary text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Icon name="smart_display" size={13} />
                                <span>Coach Video</span>
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setSwapSearch("");
                              setSwapCategory("all");
                              setSwapTarget({
                                sectionId: activeSection.id,
                                routineExId: ex.id,
                                currentName: ex.name,
                              });
                            }}
                            title={`Swap ${ex.name} for another exercise`}
                            aria-label={`Swap ${ex.name}`}
                            className="w-8 h-8 rounded-full bg-surface-card-elevated hover:bg-primary-tint border border-outline-subtle hover:border-primary-border flex items-center justify-center text-on-surface-secondary hover:text-primary shrink-0 cursor-pointer transition-colors"
                          >
                            <Icon name="swap_horiz" size={18} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setCollapsedExIds((p) => ({ ...p, [ex.id]: !p[ex.id] }))}
                            aria-label={isCollapsed ? `Expand ${ex.name}` : `Collapse ${ex.name}`}
                            className="w-8 h-8 rounded-full hover:bg-surface-card-elevated flex items-center justify-center text-on-surface-secondary shrink-0 cursor-pointer"
                          >
                            <Icon name={isCollapsed ? "expand_more" : "expand_less"} size={20} />
                          </button>
                        </div>
                      </div>
                      {ex.coachCue && (
                        <p className="text-xs text-on-surface-secondary leading-relaxed whitespace-pre-line">
                          {ex.coachCue}
                        </p>
                      )}
                    </div>

                    {/* Dynamic Logging Grid (#242528) */}
                    {!isCollapsed && (
                    <div className="p-3 sm:p-3.5 flex flex-col gap-2">
                      <div
                        className="grid items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted text-center"
                        style={{ gridTemplateColumns: `28px repeat(${cols.length}, minmax(0, 1fr)) 36px` }}
                      >
                        <span>Set</span>
                        {cols.map((c) => (
                          <span key={c}>{c === "time" ? "Time (s)" : c === "weight" ? "Weight (kg)" : c}</span>
                        ))}
                        <span />
                      </div>

                      {rows.map((row) => {
                        const isTimingThisRow =
                          exTimer?.exercise?.exerciseId === ex.exerciseId &&
                          exTimer.setNumber === row.setNumber;
                        return (
                          <div
                            key={row.setNumber}
                            className="grid items-center gap-1.5"
                            style={{ gridTemplateColumns: `28px repeat(${cols.length}, minmax(0, 1fr)) 36px` }}
                          >
                            <span className="h-7 rounded-md bg-surface-card-header text-xs font-semibold flex items-center justify-center tabular-nums">
                              {row.setNumber}
                            </span>
                            {cols.map((c) => {
                              const field: keyof SetRowState =
                                c === "weight"
                                  ? "weightKg"
                                  : c === "time"
                                    ? "timeSeconds"
                                    : c === "rir"
                                      ? "rir"
                                      : "reps";
                              if (c === "time") {
                                return (
                                  <div key={c} className="relative flex items-center">
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]*"
                                      value={String(row[field])}
                                      onFocus={placeCursorStart}
                                      onChange={(e) =>
                                        updateCell(
                                          ex.exerciseId,
                                          row.setNumber,
                                          field,
                                          e.target.value.replace(/[^0-9]/g, "")
                                        )
                                      }
                                      className={`w-full h-10 pl-2 pr-9 rounded-xl bg-surface-input border text-center text-base font-semibold tabular-nums focus:outline-none focus:border-primary ${
                                        isTimingThisRow
                                          ? "border-primary text-primary"
                                          : "border-outline-subtle " +
                                            (row.isCompleted ? "text-on-surface" : "text-on-surface-secondary")
                                      }`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        isTimingThisRow
                                          ? setExTimer((p) => (p ? { ...p, paused: !p.paused } : null))
                                          : startExerciseSetTimer(ex, row)
                                      }
                                      aria-label={
                                        isTimingThisRow
                                          ? `Pause set ${row.setNumber} timer`
                                          : `Start ${row.timeSeconds}s timer for set ${row.setNumber}`
                                      }
                                      className={`absolute right-1.5 w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                                        isTimingThisRow
                                          ? "bg-primary text-on-primary"
                                          : "bg-surface-card-header hover:bg-primary hover:text-on-primary text-primary"
                                      }`}
                                    >
                                      <Icon
                                        name={isTimingThisRow && !exTimer.paused ? "pause" : "play_arrow"}
                                        size={16}
                                      />
                                    </button>
                                  </div>
                                );
                              }
                              if (c === "reps" || c === "weight") {
                                const step = c === "weight" ? 2.5 : 1;
                                const stepField = c === "weight" ? "weightKg" : "reps";
                                return (
                                  <div
                                    key={c}
                                    className="flex items-center h-10 rounded-xl bg-surface-input border border-outline-subtle focus-within:border-primary overflow-hidden"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => stepCellValue(ex.exerciseId, row.setNumber, stepField, -step)}
                                      aria-label={`Decrease ${c} for set ${row.setNumber}`}
                                      className="w-7 h-full flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-surface-card-header active:bg-primary active:text-on-primary transition-colors cursor-pointer shrink-0"
                                    >
                                      <Icon name="remove" size={14} />
                                    </button>
                                    <input
                                      type="text"
                                      inputMode={c === "reps" ? "numeric" : "decimal"}
                                      value={String(row[field])}
                                      onFocus={placeCursorStart}
                                      onChange={(e) =>
                                        updateCell(
                                          ex.exerciseId,
                                          row.setNumber,
                                          field,
                                          c === "reps"
                                            ? e.target.value.replace(/[^0-9]/g, "")
                                            : e.target.value.replace(/[^0-9.]/g, "")
                                        )
                                      }
                                      className={`min-w-0 flex-1 w-full h-full bg-transparent text-center text-base font-semibold tabular-nums focus:outline-none ${
                                        row.isCompleted ? "text-on-surface" : "text-on-surface-secondary"
                                      }`}
                                    />
                                    <button
                                      type="button"
                                      onClick={() => stepCellValue(ex.exerciseId, row.setNumber, stepField, step)}
                                      aria-label={`Increase ${c} for set ${row.setNumber}`}
                                      className="w-7 h-full flex items-center justify-center text-on-surface-muted hover:text-on-surface hover:bg-surface-card-header active:bg-primary active:text-on-primary transition-colors cursor-pointer shrink-0"
                                    >
                                      <Icon name="add" size={14} />
                                    </button>
                                  </div>
                                );
                              }
                              return (
                                <input
                                  key={c}
                                  type="text"
                                  inputMode="decimal"
                                  value={String(row[field])}
                                  onFocus={placeCursorStart}
                                  onChange={(e) =>
                                    updateCell(
                                      ex.exerciseId,
                                      row.setNumber,
                                      field,
                                      e.target.value.replace(/[^0-9.]/g, "")
                                    )
                                  }
                                  className={`h-10 rounded-xl bg-surface-input border border-outline-subtle text-center text-base font-semibold tabular-nums focus:outline-none focus:border-primary ${
                                    row.isCompleted ? "text-on-surface" : "text-on-surface-secondary"
                                  }`}
                                />
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => void toggleSet(ex, row)}
                              aria-pressed={row.isCompleted}
                              aria-label={`Complete set ${row.setNumber}`}
                              className={`w-9 h-9 rounded-full flex items-center justify-center mx-auto transition-colors cursor-pointer ${
                                row.isCompleted
                                  ? "bg-primary text-on-primary"
                                  : "bg-surface-card-header border border-outline-strong text-on-surface-muted hover:border-primary"
                              }`}
                            >
                              <Icon name="check" size={18} />
                            </button>
                          </div>
                        );
                      })}

                      <div className="flex items-center gap-2 pt-2">
                        {/* Add Set (+ / -) Pill */}
                        <div className="flex-1 min-w-0 h-10 rounded-full bg-surface-card-header border border-outline-subtle flex items-center overflow-hidden">
                          <button
                            type="button"
                            onClick={() => addSet(ex.exerciseId)}
                            className="flex-1 min-w-0 h-full px-3.5 flex items-center gap-2 text-xs sm:text-sm font-semibold text-on-surface hover:bg-surface-card-elevated cursor-pointer transition-colors"
                          >
                            <Icon name="add_circle" size={18} className="text-on-surface-secondary shrink-0" />
                            <span className="truncate">Add Set</span>
                          </button>
                          <button
                            type="button"
                            disabled={rows.length <= 1}
                            onClick={() => removeLastSet(ex.exerciseId)}
                            title="Remove last set"
                            aria-label={`Remove a set from ${ex.name}`}
                            className="w-9 h-full border-l border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-on-surface hover:bg-surface-card-elevated disabled:opacity-30 cursor-pointer shrink-0 transition-colors"
                          >
                            <Icon name="remove" size={16} />
                          </button>
                        </div>
                        {cols.includes("weight") && (
                          <button
                            type="button"
                            onClick={() =>
                              setWeightPickerExId((cur) => (cur === ex.id ? null : ex.id))
                            }
                            title="Quick weight picker"
                            aria-label={`Quick weight picker for ${ex.name}`}
                            aria-expanded={weightPickerExId === ex.id}
                            className={`w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                              weightPickerExId === ex.id
                                ? "bg-primary border-primary text-on-primary"
                                : "bg-surface-card-header border-outline-subtle hover:bg-surface-card-elevated text-on-surface-secondary hover:text-on-surface"
                            }`}
                          >
                            <Icon name="fitness_center" size={17} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setInspectEx({ id: ex.exerciseId, yt: ex.techniqueVideo, tab: "history" })}
                          className="h-10 px-3.5 sm:px-4 rounded-full bg-surface-card-header hover:bg-surface-card-elevated border border-outline-subtle text-xs sm:text-sm font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                        >
                          <Icon name="show_chart" size={17} className="text-on-surface-secondary" />
                          <span>History</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void completeAllSets(ex)}
                          disabled={allDone}
                          aria-label={`Complete all sets for ${ex.name}`}
                          title="Complete all sets"
                          className={`w-10 h-10 rounded-full border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                            allDone
                              ? "bg-primary-tint text-primary border-primary-border"
                              : "bg-surface-card-header border-outline-subtle hover:bg-primary hover:border-primary hover:text-on-primary text-on-surface-secondary"
                          }`}
                        >
                          <Icon name="done_all" size={18} />
                        </button>
                      </div>

                      {/* Quick Weight Picker Drawer inside Exercise Card */}
                      {cols.includes("weight") && weightPickerExId === ex.id && (
                        <div className="mt-2 rounded-2xl bg-surface-card border border-outline-subtle p-3 flex flex-col gap-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex bg-surface-card-elevated p-0.5 rounded-full border border-outline-subtle">
                              {(
                                [
                                  { id: "all", label: "All Open Sets" },
                                  { id: "next", label: "Next Set Only" },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setWeightPickerScope(opt.id)}
                                  className={`px-2.5 h-7 rounded-full text-[11px] font-semibold cursor-pointer ${
                                    weightPickerScope === opt.id
                                      ? "bg-primary text-on-primary"
                                      : "text-on-surface-secondary"
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => nudgeQuickWeight(ex.exerciseId, -2.5, weightPickerScope)}
                                className="h-7 px-2.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-[11px] font-semibold hover:border-primary cursor-pointer tabular-nums"
                              >
                                -2.5 kg
                              </button>
                              <button
                                type="button"
                                onClick={() => nudgeQuickWeight(ex.exerciseId, 2.5, weightPickerScope)}
                                className="h-7 px-2.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-[11px] font-semibold hover:border-primary cursor-pointer tabular-nums"
                              >
                                +2.5 kg
                              </button>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_WEIGHTS_KG.map((w) => {
                              const activeRow = rows.find((r) => !r.isCompleted) ?? rows[rows.length - 1];
                              const isSelected = activeRow && Number(activeRow.weightKg) === w;
                              return (
                                <button
                                  key={w}
                                  type="button"
                                  onClick={() => applyQuickWeight(ex.exerciseId, w, weightPickerScope)}
                                  className={`h-8 px-3 rounded-full text-xs font-semibold tabular-nums cursor-pointer transition-colors ${
                                    isSelected
                                      ? "bg-primary text-on-primary"
                                      : "bg-surface-card-elevated border border-outline-subtle text-on-surface-secondary hover:border-primary hover:text-on-surface"
                                  }`}
                                >
                                  {w === 0 ? "BW" : `${w} kg`}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                    )}
                  </section>
                );
              })}

              <div className="flex flex-col gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setAddExSearch("");
                    setAddExCategory("all");
                    setAddExSectionId(activeSection.id);
                  }}
                  className="w-full h-12 rounded-full bg-surface-card-header hover:bg-surface-card-elevated border border-outline-subtle text-sm font-semibold text-on-surface inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Icon name="add" size={18} />
                  <span>Add Exercise</span>
                </button>

                {nextSection ? (
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveSectionId(null)}
                      className="h-12 px-5 rounded-full bg-surface-card border border-outline-subtle text-sm font-semibold text-on-surface hover:border-primary cursor-pointer"
                    >
                      Overview
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSectionId(nextSection.id);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="flex-1 h-12 rounded-full bg-primary hover:bg-primary-hover text-on-primary font-semibold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>Next: {nextSection.title}</span>
                      <Icon name="arrow_forward" size={18} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void finishWorkout(false)}
                    className="w-full h-[52px] rounded-full bg-primary hover:bg-primary-hover text-on-primary font-semibold text-[15px] cursor-pointer"
                  >
                    Finish Workout
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Floating Exercise Countdown Timer Dock */}
          {exTimer && (
            <div className="fixed bottom-20 md:bottom-4 left-4 right-4 max-w-xl mx-auto z-40 rounded-2xl bg-surface-card/95 backdrop-blur-xl border border-primary-border overflow-hidden shadow-2xl">
              <div
                className="h-1.5 bg-primary transition-all duration-300"
                style={{ width: `${Math.min(100, (exTimer.remainingSec / Math.max(1, exTimer.totalSec)) * 100)}%` }}
              />
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-primary truncate">
                    Exercise Timer · {exTimer.label}
                  </div>
                  <div className="text-2xl font-bold tabular-nums">{fmtTime(exTimer.remainingSec)}</div>
                </div>
                <div className="flex items-center gap-1 bg-surface-card-elevated rounded-full p-1 border border-outline-subtle shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setExTimer((p) => (p ? { ...p, remainingSec: Math.max(0, p.remainingSec - 10) } : null))
                    }
                    className="w-9 h-9 rounded-full hover:bg-surface-card-header flex items-center justify-center cursor-pointer"
                    aria-label="Subtract 10 seconds"
                  >
                    <Icon name="remove" size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setExTimer((p) =>
                        p
                          ? {
                              ...p,
                              remainingSec: p.remainingSec + 10,
                              totalSec: Math.max(p.totalSec, p.remainingSec + 10),
                            }
                          : null
                      )
                    }
                    className="w-9 h-9 rounded-full hover:bg-surface-card-header flex items-center justify-center cursor-pointer"
                    aria-label="Add 10 seconds"
                  >
                    <Icon name="add" size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setExTimer((p) => (p ? { ...p, paused: !p.paused } : null))}
                    className="w-9 h-9 rounded-full hover:bg-surface-card-header flex items-center justify-center cursor-pointer"
                    aria-label={exTimer.paused ? "Resume exercise timer" : "Pause exercise timer"}
                  >
                    <Icon name={exTimer.paused ? "play_arrow" : "pause"} size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setExTimer(null)}
                    className="w-9 h-9 rounded-full hover:bg-surface-card-header flex items-center justify-center text-on-surface-secondary cursor-pointer"
                    aria-label="Dismiss exercise timer"
                  >
                    <Icon name="close" size={18} />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Floating Rest Timer Dock */}
          {!exTimer && restSec !== null && (
            <div className="fixed bottom-20 md:bottom-4 left-4 right-4 max-w-xl mx-auto z-40 rounded-2xl bg-surface-card/95 backdrop-blur-xl border border-outline overflow-hidden shadow-2xl">
              <div
                className="h-1 bg-primary transition-all"
                style={{ width: `${Math.min(100, (restSec / Math.max(1, restTotalSec)) * 100)}%` }}
              />
              <div className="px-4 py-3 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                    Rest Timer
                  </div>
                  <div className="text-2xl font-bold tabular-nums">{fmtTime(restSec)}</div>
                </div>
                <div className="flex items-center gap-1 bg-surface-card-elevated rounded-full p-1 border border-outline-subtle">
                  <button
                    type="button"
                    onClick={() => setRestSec((s) => Math.max(0, (s ?? 0) - 15))}
                    className="w-9 h-9 rounded-full hover:bg-surface-card-header flex items-center justify-center cursor-pointer"
                    aria-label="Subtract 15 seconds"
                  >
                    <Icon name="remove" size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRestSec((s) => (s ?? 0) + 15);
                      setRestTotalSec((t) => Math.max(t, (restSec ?? 0) + 15));
                    }}
                    className="w-9 h-9 rounded-full hover:bg-surface-card-header flex items-center justify-center cursor-pointer"
                    aria-label="Add 15 seconds"
                  >
                    <Icon name="add" size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestPaused((p) => !p)}
                    className="w-9 h-9 rounded-full hover:bg-surface-card-header flex items-center justify-center cursor-pointer"
                    aria-label={restPaused ? "Resume timer" : "Pause timer"}
                  >
                    <Icon name={restPaused ? "play_arrow" : "pause"} size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestSec(null)}
                    className="w-9 h-9 rounded-full hover:bg-surface-card-header flex items-center justify-center text-on-surface-secondary cursor-pointer"
                    aria-label="Dismiss timer"
                  >
                    <Icon name="close" size={18} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : selectedSchemaId && routine ? (
        /* Routine Preview Sheet */
        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={() => setSelectedSchemaId(null)}
            className="self-start h-9 px-3.5 rounded-full bg-surface-card border border-outline-subtle text-sm inline-flex items-center gap-1 text-on-surface-secondary hover:text-on-surface cursor-pointer"
          >
            <Icon name="chevron_left" size={18} />
            <span>All Routines</span>
          </button>

          <div className="rounded-3xl overflow-hidden border border-outline-subtle bg-surface-card">
            <div className="bg-gradient-to-br from-header-gradient-start to-header-gradient-end p-6 text-on-primary">
              <span className="inline-block px-2.5 py-0.5 rounded-md bg-black/20 text-[11px] font-semibold uppercase tracking-wider mb-2">
                {routine.sections.reduce((acc, s) => acc + s.exercises.length, 0)} EXERCISES
              </span>
              <h1 className="text-2xl font-bold tracking-tight">{routine.title}</h1>
            </div>

            <div className="p-4 flex flex-col gap-3">
              {routine.sections.map((sec) => (
                <div key={sec.id} className="flex flex-col gap-2">
                  <span className="self-start px-2.5 py-0.5 rounded-md bg-primary-tint text-primary text-xs font-semibold">
                    {sec.title}
                  </span>
                  {sec.exercises.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => setInspectEx({ id: ex.exerciseId, yt: ex.techniqueVideo })}
                      className="w-full text-left bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle rounded-2xl p-3 flex items-center gap-3 transition-colors cursor-pointer"
                    >
                      <div className="w-11 h-11 rounded-xl bg-surface-media-stage flex items-center justify-center shrink-0 overflow-hidden">
                        {ex.thumbnailUrl ? (
                          <img src={ex.thumbnailUrl} alt={ex.name} className="w-full h-full object-contain" />
                        ) : (
                          <Icon name="fitness_center" size={20} className="text-surface" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold truncate">{ex.name}</div>
                        <div className="text-xs text-on-surface-secondary">
                          {ex.prescribedSets} sets {ex.repRangeLabel ? `· ${ex.repRangeLabel}` : ""}{" "}
                          {ex.timeTargetLabel ? `· ${ex.timeTargetLabel}` : ""}
                        </div>
                      </div>
                      <Icon name="chevron_right" size={20} className="text-on-surface-muted" />
                    </button>
                  ))}
                </div>
              ))}

              <button
                type="button"
                onClick={() => startSession.mutate(routine)}
                disabled={startSession.isPending}
                className="w-full h-[52px] mt-2 rounded-full bg-primary hover:bg-primary-hover text-on-primary font-semibold text-[15px] cursor-pointer"
              >
                {startSession.isPending ? "Starting…" : "Start Workout"}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Assigned Workouts Directory + Week Schedule + Mon–Sun Weekly Planner Strip */
        (() => {
          const allWorkouts = listData?.workouts ?? [];
          const hasWeekSchedules = allWorkouts.some((w) => (w.schedule_weeks?.length ?? 0) > 0);
          const currentWeek = listData?.programSchedule?.currentWeek ?? 1;
          const totalWeeks = Math.max(
            listData?.programSchedule?.totalWeeks ?? 4,
            ...allWorkouts.flatMap((w) => w.schedule_weeks ?? [1])
          );
          const weekNums = Array.from({ length: totalWeeks }, (_, idx) => idx + 1);
          const effectiveWeek: number | "all" =
            selectedWeekFilter !== null ? selectedWeekFilter : hasWeekSchedules ? currentWeek : "all";

          const weekFilteredWorkouts = allWorkouts.filter((w) => {
            if (effectiveWeek === "all") return true;
            const wks = w.schedule_weeks ?? [];
            return wks.length === 0 || wks.includes(effectiveWeek);
          });

          const visibleWorkouts = weekFilteredWorkouts.filter((w) =>
            selectedDayFilter === null ? true : (w.schedule_days ?? []).includes(selectedDayFilter)
          );

          return (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight">Workouts</h1>
                  {workoutsTab === "plans" && hasWeekSchedules && (
                    <span className="px-2.5 py-0.5 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-bold tabular-nums">
                      Week {currentWeek}
                    </span>
                  )}
                </div>

                {/* Plans | History Segmented Switch */}
                <div className="inline-flex bg-surface-card p-1 rounded-full border border-outline-subtle">
                  <button
                    type="button"
                    onClick={() => setWorkoutsTab("plans")}
                    className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                      workoutsTab === "plans"
                        ? "bg-primary text-on-primary"
                        : "text-on-surface-secondary hover:text-on-surface"
                    }`}
                  >
                    My Plans
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkoutsTab("history")}
                    className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer ${
                      workoutsTab === "history"
                        ? "bg-primary text-on-primary"
                        : "text-on-surface-secondary hover:text-on-surface"
                    }`}
                  >
                    <Icon name="history" size={15} />
                    <span>History</span>
                  </button>
                </div>
              </div>

              {workoutsTab === "history" ? (
                /* POST-WORKOUT HISTORY & PROGRESS REPORT */
                <div className="flex flex-col gap-4 pb-8">
                  {historyLoading ? (
                    <div className="py-12 text-center text-sm text-on-surface-muted">
                      Loading workout history &amp; progress…
                    </div>
                  ) : (
                    <>
                      {/* Progress Report Hero Card */}
                      <section className="rounded-3xl bg-gradient-to-br from-primary-tint/80 via-surface-card to-surface-card border border-primary-border/70 p-5 flex flex-col gap-4">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="w-8 h-8 rounded-xl bg-primary text-on-primary flex items-center justify-center shrink-0">
                              <Icon name="insights" size={18} />
                            </span>
                            <div>
                              <h2 className="text-base font-bold leading-tight">Weekly Progress Report</h2>
                              <p className="text-[11px] text-on-surface-secondary">
                                Your strength &amp; activity trends over the last 7 days
                              </p>
                            </div>
                          </div>
                        </div>

                        {/* Motivating Coach Highlights */}
                        {(historyData?.progressReport.highlights ?? []).length > 0 ? (
                          <div className="flex flex-col gap-2">
                            {(historyData?.progressReport.highlights ?? []).map((h, idx) => (
                              <div
                                key={idx}
                                className="rounded-2xl bg-surface-card/90 border border-outline-subtle p-3.5 flex items-start gap-3"
                              >
                                <span className="w-8 h-8 rounded-xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center shrink-0 mt-0.5">
                                  <Icon name={h.icon} size={17} />
                                </span>
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-on-surface leading-snug">
                                    {h.message}
                                  </div>
                                  <div className="text-xs text-on-surface-secondary mt-0.5 tabular-nums">
                                    {h.detail}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="rounded-2xl bg-surface-card/80 border border-outline-subtle p-4 text-xs text-on-surface-secondary">
                            Complete your workouts and log weights to unlock personalized progress highlights like weight increases and weekly active time gains!
                          </div>
                        )}

                        {/* 4-Tile Weekly Stats Summary */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div className="rounded-2xl bg-surface-card/85 border border-outline-subtle p-3">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                              Active Mins (7d)
                            </div>
                            <div className="text-xl font-bold tabular-nums mt-0.5">
                              {historyData?.progressReport.activeMinutesThis7d ?? 0}
                              <span className="text-xs font-medium text-on-surface-muted ml-1">min</span>
                            </div>
                            {(historyData?.progressReport.activeMinutesDelta ?? 0) !== 0 && (
                              <div
                                className={`text-[11px] font-semibold tabular-nums mt-0.5 ${
                                  (historyData?.progressReport.activeMinutesDelta ?? 0) > 0
                                    ? "text-success"
                                    : "text-on-surface-muted"
                                }`}
                              >
                                {(historyData?.progressReport.activeMinutesDelta ?? 0) > 0 ? "+" : ""}
                                {historyData?.progressReport.activeMinutesDelta} min vs last wk
                              </div>
                            )}
                          </div>

                          <div className="rounded-2xl bg-surface-card/85 border border-outline-subtle p-3">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                              Workouts (7d)
                            </div>
                            <div className="text-xl font-bold tabular-nums mt-0.5">
                              {historyData?.progressReport.workoutsThis7d ?? 0}
                            </div>
                            <div className="text-[11px] text-on-surface-muted tabular-nums mt-0.5">
                              Last wk: {historyData?.progressReport.workoutsPrev7d ?? 0}
                            </div>
                          </div>

                          <div className="rounded-2xl bg-surface-card/85 border border-outline-subtle p-3">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                              Volume (7d)
                            </div>
                            <div className="text-xl font-bold tabular-nums mt-0.5">
                              {(historyData?.progressReport.volumeThis7d ?? 0).toLocaleString()}
                              <span className="text-xs font-medium text-on-surface-muted ml-1">kg</span>
                            </div>
                            {(historyData?.progressReport.volumeDeltaKg ?? 0) > 0 && (
                              <div className="text-[11px] font-semibold text-success tabular-nums mt-0.5">
                                +{(historyData?.progressReport.volumeDeltaKg ?? 0).toLocaleString()} kg
                              </div>
                            )}
                          </div>

                          <div className="rounded-2xl bg-surface-card/85 border border-outline-subtle p-3">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                              Weight Gains
                            </div>
                            <div className="text-xl font-bold tabular-nums mt-0.5">
                              {(historyData?.progressReport.weightGains ?? []).length}
                            </div>
                            <div className="text-[11px] text-on-surface-muted truncate mt-0.5">
                              {(historyData?.progressReport.weightGains ?? [])[0]
                                ? `+${historyData!.progressReport.weightGains[0].deltaKg} kg top`
                                : "Keep pushing"}
                            </div>
                          </div>
                        </div>

                        {/* Weight Gains Chips (if multiple lifts progressed) */}
                        {(historyData?.progressReport.weightGains ?? []).length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {(historyData?.progressReport.weightGains ?? []).map((g) => (
                              <button
                                key={g.exerciseId}
                                type="button"
                                onClick={() => setInspectEx({ id: g.exerciseId, yt: null, tab: "history" })}
                                className="px-2.5 py-1 rounded-full bg-success-tint border border-success/30 text-success text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:opacity-90"
                              >
                                <Icon name="arrow_upward" size={12} />
                                <span>
                                  {g.exerciseName} +{g.deltaKg} kg ({g.latestMaxKg} kg)
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </section>

                      {/* Completed Workouts Feed */}
                      <div className="flex items-center justify-between px-1">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                          Completed Workouts ({(historyData?.sessions ?? []).length})
                        </h3>
                      </div>

                      {(historyData?.sessions ?? []).length === 0 ? (
                        <div className="bg-surface-card border border-outline-subtle rounded-2xl p-8 text-center text-sm text-on-surface-muted">
                          No completed workouts logged yet. Start a plan from <strong>My Plans</strong> to build your history!
                        </div>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {(historyData?.sessions ?? []).map((sess) => {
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
                                className="rounded-2xl bg-surface-card border border-outline-subtle overflow-hidden"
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
                                              onClick={() =>
                                                setInspectEx({ id: ex.exerciseId, yt: null, tab: "history" })
                                              }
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
                                                  className="grid text-[11px] font-medium text-on-surface-muted pb-1.5 border-b border-outline-subtle"
                                                  style={{
                                                    gridTemplateColumns: "minmax(34px, 0.55fr) repeat(4, minmax(0, 1fr))",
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
                                                    className="grid text-xs py-2 border-b border-outline-subtle/50 last:border-b-0 tabular-nums"
                                                    style={{
                                                      gridTemplateColumns: "minmax(34px, 0.55fr) repeat(4, minmax(0, 1fr))",
                                                    }}
                                                  >
                                                    <span className="text-on-surface-secondary">{st.setNumber}</span>
                                                    <span className="text-on-surface font-medium">
                                                      {Number(st.weightKg ?? 0)} kg
                                                    </span>
                                                    <span className="text-on-surface font-medium">
                                                      {st.reps !== null ? st.reps : "-"}
                                                    </span>
                                                    <span className="text-on-surface-secondary">
                                                      {st.estOneRmKg && st.estOneRmKg > 0 ? `${st.estOneRmKg} kg` : "-"}
                                                    </span>
                                                    <span className="text-on-surface-secondary">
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
              ) : (
                <>
                  {(selectedDayFilter !== null || (hasWeekSchedules && effectiveWeek !== "all")) && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDayFilter(null);
                          setSelectedWeekFilter("all");
                        }}
                        className="h-8 px-3 rounded-full bg-surface-card border border-outline-subtle text-xs font-semibold text-on-surface-secondary hover:text-on-surface cursor-pointer"
                      >
                        Show All Plans
                      </button>
                    </div>
                  )}

              {/* Multi-Week Schedule Bar (Week 1, Week 2, Week 3, ...) */}
              {hasWeekSchedules && (
                <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-3.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                      Week Schedule
                    </span>
                    <span className="text-[11px] text-primary font-semibold">
                      {effectiveWeek === "all" ? "All Weeks" : `Viewing Week ${effectiveWeek}`}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedWeekFilter("all")}
                      className={`h-8 px-3 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                        effectiveWeek === "all"
                          ? "bg-primary border-primary text-on-primary"
                          : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary hover:border-primary/50"
                      }`}
                    >
                      All
                    </button>
                    {weekNums.map((w) => {
                      const isSelected = effectiveWeek === w;
                      const isCurrent = w === currentWeek;
                      return (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setSelectedWeekFilter(w)}
                          className={`h-8 px-3 rounded-full text-xs font-semibold border cursor-pointer transition-colors inline-flex items-center gap-1.5 tabular-nums ${
                            isSelected
                              ? "bg-primary border-primary text-on-primary"
                              : isCurrent
                                ? "bg-primary-tint/60 border-primary-border text-primary"
                                : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary hover:border-primary/50"
                          }`}
                        >
                          <span>Week {w}</span>
                          {isCurrent && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${isSelected ? "bg-on-primary" : "bg-primary"}`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Mon–Sun Weekly Schedule Strip */}
              {weekFilteredWorkouts.some((w) => (w.schedule_days?.length ?? 0) > 0) && (
                <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                      Weekly Schedule
                    </span>
                    <span className="text-[11px] text-primary font-semibold">
                      {selectedDayFilter
                        ? `${WEEK_DAYS.find((d) => d.num === selectedDayFilter)?.label}`
                        : `Today: ${WEEK_DAYS.find((d) => d.num === todayIsoDow)?.label}`}
                    </span>
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {WEEK_DAYS.map((day) => {
                      const scheduledCount = weekFilteredWorkouts.filter((w) =>
                        (w.schedule_days ?? []).includes(day.num)
                      ).length;
                      const isToday = day.num === todayIsoDow;
                      const isSelected = selectedDayFilter === day.num;
                      return (
                        <button
                          key={day.num}
                          type="button"
                          onClick={() => setSelectedDayFilter((cur) => (cur === day.num ? null : day.num))}
                          className={`py-2 px-1 rounded-xl border flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-primary text-on-primary border-primary"
                              : isToday
                                ? "bg-primary-tint/60 border-primary-border text-primary"
                                : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary hover:border-primary/50"
                          }`}
                        >
                          <span className="text-[11px] font-bold">{day.label}</span>
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              scheduledCount > 0
                                ? isSelected
                                  ? "bg-on-primary"
                                  : "bg-primary"
                                : "bg-transparent"
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              <div className="flex flex-col gap-3">
                {visibleWorkouts.map((w) => {
                  const days = w.schedule_days ?? [];
                  const weeks = w.schedule_weeks ?? [];
                  const appliesToCurrentWeek = weeks.length === 0 || weeks.includes(currentWeek);
                  const isScheduledToday = days.includes(todayIsoDow) && appliesToCurrentWeek;
                  const weekTag = formatWeeksLabel(weeks);
                  return (
                    <button
                      key={w.assignment_id}
                      type="button"
                      onClick={() => setSelectedSchemaId(w.schema_id)}
                      className={`text-left rounded-3xl overflow-hidden bg-surface-card border transition-colors cursor-pointer ${
                        isScheduledToday
                          ? "border-primary-border hover:border-primary"
                          : "border-outline-subtle hover:border-primary-border"
                      }`}
                    >
                      <div className="bg-gradient-to-r from-primary-tint to-surface-card-elevated p-5 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 mb-2">
                            <span className="inline-block px-2.5 py-0.5 rounded-md bg-primary-tint border border-primary-border text-primary text-[11px] font-semibold uppercase tracking-wider">
                              {w.exercise_count} EXERCISES
                            </span>
                            {isScheduledToday && (
                              <span className="inline-block px-2.5 py-0.5 rounded-md bg-primary text-on-primary text-[11px] font-bold uppercase tracking-wider">
                                Today
                              </span>
                            )}
                            {weekTag && (
                              <span className="inline-block px-2.5 py-0.5 rounded-md bg-surface-card/80 border border-primary-border/60 text-primary text-[11px] font-semibold">
                                {weekTag}
                              </span>
                            )}
                            {days.length > 0 && (
                              <span className="inline-block px-2.5 py-0.5 rounded-md bg-surface-card/80 border border-outline-subtle text-on-surface-secondary text-[11px] font-medium">
                                {days.map((d) => WEEK_DAYS.find((x) => x.num === d)?.label).filter(Boolean).join(" · ")}
                              </span>
                            )}
                          </div>
                          <h2 className="text-lg font-bold">{w.title}</h2>
                          {w.workout_notes && (
                            <p className="text-xs text-on-surface-secondary mt-1 line-clamp-2">{w.workout_notes}</p>
                          )}
                        </div>
                        <span className="w-11 h-11 rounded-full bg-primary text-on-primary flex items-center justify-center shrink-0">
                          <Icon name="play_arrow" size={24} filled />
                        </span>
                      </div>
                    </button>
                  );
                })}
                {selectedDayFilter !== null && visibleWorkouts.length === 0 && (
                  <div className="bg-surface-card border border-outline-subtle rounded-2xl p-6 text-center text-sm text-on-surface-muted">
                    Rest day! No workouts scheduled on{" "}
                    <strong>{WEEK_DAYS.find((d) => d.num === selectedDayFilter)?.label}</strong>
                    {typeof effectiveWeek === "number" ? ` in Week ${effectiveWeek}` : ""}.
                  </div>
                )}
                {allWorkouts.length === 0 && (
                  <div className="bg-surface-card border border-outline-subtle rounded-2xl p-8 text-center text-sm text-on-surface-muted">
                    No workouts assigned yet. Your coach will publish your program here shortly.
                  </div>
                )}
              </div>
                </>
              )}
            </>
          );
        })()
      )}

      {/* Exercise / Rest Timer Quick Launcher Modal */}
      <ModalDialog open={timerModalOpen} onClose={() => setTimerModalOpen(false)} title="Workout Timers">
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
              Start Exercise Countdown
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[20, 30, 40, 60].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => {
                    setRestSec(null);
                    setExTimer({
                      exercise: null,
                      setNumber: null,
                      label: `${sec}s Hold / Interval`,
                      totalSec: sec,
                      remainingSec: sec,
                      paused: false,
                    });
                    setTimerModalOpen(false);
                  }}
                  className="h-11 rounded-xl bg-primary-tint border border-primary-border text-primary font-semibold text-sm tabular-nums cursor-pointer hover:bg-primary hover:text-on-primary transition-colors"
                >
                  {sec}s
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const sec = Math.max(5, Number(customTimerSec) || 40);
                setRestSec(null);
                setExTimer({
                  exercise: null,
                  setNumber: null,
                  label: `${sec}s Custom Timer`,
                  totalSec: sec,
                  remainingSec: sec,
                  paused: false,
                });
                setTimerModalOpen(false);
              }}
              className="flex gap-2 mt-1"
            >
              <input
                type="number"
                min={5}
                max={3600}
                value={customTimerSec}
                onChange={(e) => setCustomTimerSec(e.target.value)}
                placeholder="Seconds"
                className="flex-1 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
              />
              <button
                type="submit"
                className="h-10 px-4 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer"
              >
                Start Exercise Timer
              </button>
            </form>
          </div>

          <div className="border-t border-outline-subtle pt-4 flex flex-col gap-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
              Rest Timer Presets
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[30, 60, 90, 120].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => {
                    startRestTimer(sec);
                    setTimerModalOpen(false);
                  }}
                  className="h-11 rounded-xl bg-surface-card-elevated border border-outline-subtle text-on-surface font-semibold text-sm tabular-nums cursor-pointer hover:border-primary"
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>
        </div>
      </ModalDialog>

      {/* Exercise Detail Modal ("How To" with CloudFront/R2 + YouTube & "History" PRs) */}
      <ExerciseDetailModal
        exerciseId={inspectEx?.id ?? null}
        initialTab={inspectEx?.tab ?? "how-to"}
        routineTechniqueVideo={inspectEx?.yt}
        onClose={() => setInspectEx(null)}
      />

      {/* Add Section Modal (from ··· overflow menu) */}
      <ModalDialog open={addSectionOpen} onClose={() => setAddSectionOpen(false)} title="Add Section">
        <form onSubmit={handleAddSectionSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 flex flex-col gap-1">
              <span className="text-xs text-on-surface-secondary">Section Name</span>
              <input
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
                placeholder="e.g. Finisher, Core, Cooldown"
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs text-on-surface-secondary">Format</span>
              <select
                value={newSectionType}
                onChange={(e) => setNewSectionType(e.target.value as "regular" | "superset" | "circuit")}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-2.5 text-sm"
              >
                <option value="regular">Regular</option>
                <option value="superset">Superset</option>
                <option value="circuit">Circuit</option>
              </select>
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                Pick Exercises ({newSectionSelectedIds.length} selected)
              </span>
            </div>
            <input
              value={exerciseSearch}
              onChange={(e) => setExerciseSearch(e.target.value)}
              placeholder="Search exercise library…"
              className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
            />
            <div className="max-h-56 overflow-y-auto divide-y divide-outline-subtle rounded-xl border border-outline-subtle bg-surface-card-elevated">
              {filteredCatalog.slice(0, 40).map((cat) => {
                const picked = newSectionSelectedIds.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() =>
                      setNewSectionSelectedIds((prev) =>
                        picked ? prev.filter((id) => id !== cat.id) : [...prev, cat.id]
                      )
                    }
                    className="w-full px-3 py-2.5 flex items-center gap-3 text-left hover:bg-surface-card-header cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-surface-media-stage flex items-center justify-center overflow-hidden shrink-0">
                      {cat.thumbnailUrl ? (
                        <img src={cat.thumbnailUrl} alt={cat.name} className="w-full h-full object-contain" />
                      ) : (
                        <Icon name="fitness_center" size={16} className="text-surface" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">{cat.name}</div>
                      <div className="text-[11px] text-on-surface-muted truncate">
                        {cat.category}
                        {cat.equipment ? ` · ${cat.equipment}` : ""}
                      </div>
                    </div>
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                        picked
                          ? "bg-primary text-on-primary"
                          : "border border-outline-strong text-transparent"
                      }`}
                    >
                      <Icon name="check" size={14} />
                    </span>
                  </button>
                );
              })}
              {filteredCatalog.length === 0 && (
                <div className="p-4 text-center text-xs text-on-surface-muted">No matching exercises</div>
              )}
            </div>
          </div>

          <button
            type="submit"
            className="w-full h-11 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
          >
            Add Section
          </button>
        </form>
      </ModalDialog>

      {/* Edit Section Modal */}
      <ModalDialog
        open={Boolean(editingSection)}
        onClose={() => setEditingSectionId(null)}
        title={editingSection ? `Edit ${editingSection.title}` : "Edit Section"}
      >
        {editingSection && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-3 gap-2">
              <label className="col-span-2 flex flex-col gap-1">
                <span className="text-xs text-on-surface-secondary">Section Name</span>
                <input
                  value={editingSection.title}
                  onChange={(e) => updateSectionMeta(editingSection.id, { title: e.target.value })}
                  className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs text-on-surface-secondary">Format</span>
                <select
                  value={editingSection.section_type}
                  onChange={(e) => updateSectionMeta(editingSection.id, { section_type: e.target.value })}
                  className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-2.5 text-sm"
                >
                  <option value="regular">Regular</option>
                  <option value="superset">Superset</option>
                  <option value="circuit">Circuit</option>
                </select>
              </label>
            </div>

            <div className="flex flex-col gap-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                Exercises in Section ({editingSection.exercises.length})
              </div>
              {editingSection.exercises.length === 0 ? (
                <p className="text-xs text-on-surface-muted">No exercises yet. Add from the library below.</p>
              ) : (
                <ul className="divide-y divide-outline-subtle rounded-xl border border-outline-subtle bg-surface-card-elevated">
                  {editingSection.exercises.map((ex, idx) => (
                    <li key={ex.id} className="px-3 py-2 flex items-center gap-2">
                      <span className="text-xs text-on-surface-muted w-4 tabular-nums">{idx + 1}.</span>
                      <span className="text-sm font-medium flex-1 truncate">{ex.name}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSwapSearch("");
                          setSwapCategory("all");
                          setSwapTarget({
                            sectionId: editingSection.id,
                            routineExId: ex.id,
                            currentName: ex.name,
                          });
                        }}
                        title={`Swap ${ex.name}`}
                        aria-label={`Swap ${ex.name}`}
                        className="w-7 h-7 rounded-full hover:bg-primary-tint text-on-surface-secondary hover:text-primary flex items-center justify-center cursor-pointer"
                      >
                        <Icon name="swap_horiz" size={16} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveExerciseInSection(editingSection.id, idx, -1)}
                        className="w-7 h-7 rounded-full hover:bg-surface-card-header disabled:opacity-30 flex items-center justify-center cursor-pointer"
                        aria-label={`Move ${ex.name} up`}
                      >
                        <Icon name="arrow_upward" size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={idx === editingSection.exercises.length - 1}
                        onClick={() => moveExerciseInSection(editingSection.id, idx, 1)}
                        className="w-7 h-7 rounded-full hover:bg-surface-card-header disabled:opacity-30 flex items-center justify-center cursor-pointer"
                        aria-label={`Move ${ex.name} down`}
                      >
                        <Icon name="arrow_downward" size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeExerciseFromSection(editingSection.id, ex.id)}
                        className="w-7 h-7 rounded-full text-destructive hover:bg-destructive-tint flex items-center justify-center cursor-pointer"
                        aria-label={`Remove ${ex.name}`}
                      >
                        <Icon name="close" size={15} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-col gap-2 pt-1 border-t border-outline-subtle">
              <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                Add Exercise to Section
              </div>
              <input
                value={exerciseSearch}
                onChange={(e) => setExerciseSearch(e.target.value)}
                placeholder="Search exercise library…"
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
              <div className="max-h-40 overflow-y-auto divide-y divide-outline-subtle rounded-xl border border-outline-subtle bg-surface-card-elevated">
                {filteredCatalog.slice(0, 30).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => addExerciseToSection(editingSection.id, cat)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-surface-card-header cursor-pointer"
                  >
                    <span className="text-sm truncate">{cat.name}</span>
                    <span className="text-xs text-primary font-semibold shrink-0">+ Add</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              {liveSections.length > 1 ? (
                <button
                  type="button"
                  onClick={() => deleteSection(editingSection.id)}
                  className="h-10 px-4 rounded-full bg-destructive-tint text-destructive text-xs font-semibold cursor-pointer"
                >
                  Remove Section
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setEditingSectionId(null)}
                className="h-10 px-6 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Discard Workout Confirmation Modal */}
      <ModalDialog open={discardOpen} onClose={() => setDiscardOpen(false)} title="Discard Workout">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-on-surface-secondary">
            Are you sure you want to discard this workout session? Your sets from this session will not be counted toward progress.
          </p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setDiscardOpen(false)}
              className="flex-1 h-11 rounded-full bg-surface-card-elevated border border-outline-subtle text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void finishWorkout(true)}
              className="flex-1 h-11 rounded-full bg-destructive text-on-destructive text-sm font-semibold cursor-pointer"
            >
              Discard Workout
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Quick Add Exercise to Active Section Modal */}
      <ModalDialog
        open={Boolean(addExSectionId)}
        onClose={() => setAddExSectionId(null)}
        title="Add Exercise"
        maxWidthClass="max-w-lg"
      >
        {addExSectionId && (
          <div className="flex flex-col gap-3.5">
            <div className="flex flex-wrap gap-1.5">
              {SWAP_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAddExCategory(cat)}
                  className={`h-7 px-2.5 rounded-full text-[11px] font-semibold capitalize cursor-pointer transition-colors border ${
                    addExCategory === cat
                      ? "bg-primary border-primary text-on-primary"
                      : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary hover:text-on-surface"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative">
              <Icon
                name="search"
                size={16}
                className="text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                autoFocus
                value={addExSearch}
                onChange={(e) => setAddExSearch(e.target.value)}
                placeholder="Search exercise library…"
                className="w-full h-10 rounded-xl bg-surface-input border border-outline-subtle pl-9 pr-3 text-sm"
              />
            </div>

            <div className="max-h-72 overflow-y-auto flex flex-col gap-2 pr-0.5">
              {(catalogData?.exercises ?? [])
                .filter((cat) => {
                  if (addExCategory !== "all" && cat.category.toLowerCase() !== addExCategory) return false;
                  const q = addExSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    cat.name.toLowerCase().includes(q) ||
                    cat.category.toLowerCase().includes(q) ||
                    (cat.equipment ?? "").toLowerCase().includes(q)
                  );
                })
                .slice(0, 50)
                .map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      addExerciseToSection(addExSectionId, cat);
                      setAddExSectionId(null);
                      setAddExSearch("");
                      setAddExCategory("all");
                    }}
                    className="bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle hover:border-primary/60 rounded-xl p-2.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-surface-media-stage flex items-center justify-center shrink-0 overflow-hidden">
                        {cat.thumbnailUrl ? (
                          <img src={cat.thumbnailUrl} alt={cat.name} className="w-full h-full object-contain" />
                        ) : (
                          <Icon name="fitness_center" size={18} className="text-surface" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{cat.name}</div>
                        <div className="text-[11px] text-on-surface-muted capitalize truncate">
                          {cat.category}
                          {cat.equipment ? ` · ${cat.equipment}` : ""}
                        </div>
                      </div>
                    </div>
                    <span className="h-8 px-3 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold inline-flex items-center gap-1 shrink-0">
                      <Icon name="add" size={15} />
                      <span>Add</span>
                    </span>
                  </button>
                ))}
            </div>
          </div>
        )}
      </ModalDialog>

      {/* Swap Exercise Mid-Workout Modal (1-Click Search & Replace) */}
      <ModalDialog
        open={Boolean(swapTarget)}
        onClose={() => setSwapTarget(null)}
        title="Swap Exercise"
        maxWidthClass="max-w-lg"
      >
        {swapTarget && (
          <div className="flex flex-col gap-3.5">
            <div className="rounded-xl bg-surface-card-elevated border border-outline-subtle px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="text-on-surface-secondary truncate">
                Replacing: <strong className="text-on-surface">{swapTarget.currentName}</strong>
              </span>
              <span className="text-[11px] text-primary font-semibold shrink-0">Tap to swap</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {SWAP_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSwapCategory(cat)}
                  className={`h-7 px-2.5 rounded-full text-[11px] font-semibold capitalize cursor-pointer transition-colors border ${
                    swapCategory === cat
                      ? "bg-primary border-primary text-on-primary"
                      : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary hover:text-on-surface"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative">
              <Icon
                name="search"
                size={16}
                className="text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                autoFocus
                value={swapSearch}
                onChange={(e) => setSwapSearch(e.target.value)}
                placeholder="Search replacement exercise (e.g. Dumbbell Row)…"
                className="w-full h-10 rounded-xl bg-surface-input border border-outline-subtle pl-9 pr-3 text-sm"
              />
            </div>

            <div className="max-h-72 overflow-y-auto flex flex-col gap-2 pr-0.5">
              {(catalogData?.exercises ?? [])
                .filter((cat) => {
                  if (swapCategory !== "all" && cat.category.toLowerCase() !== swapCategory) return false;
                  const q = swapSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    cat.name.toLowerCase().includes(q) ||
                    cat.category.toLowerCase().includes(q) ||
                    (cat.equipment ?? "").toLowerCase().includes(q)
                  );
                })
                .slice(0, 50)
                .map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => swapExerciseInSection(swapTarget.sectionId, swapTarget.routineExId, cat)}
                    className="bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle hover:border-primary/60 rounded-xl p-2.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-surface-media-stage flex items-center justify-center shrink-0 overflow-hidden">
                        {cat.thumbnailUrl ? (
                          <img src={cat.thumbnailUrl} alt={cat.name} className="w-full h-full object-contain" />
                        ) : (
                          <Icon name="fitness_center" size={18} className="text-surface" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{cat.name}</div>
                        <div className="text-[11px] text-on-surface-muted capitalize truncate">
                          {cat.category}
                          {cat.equipment ? ` · ${cat.equipment}` : ""}
                        </div>
                      </div>
                    </div>
                    <span className="h-8 px-3 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold inline-flex items-center gap-1 shrink-0">
                      <Icon name="swap_horiz" size={15} />
                      <span>Swap</span>
                    </span>
                  </button>
                ))}
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
