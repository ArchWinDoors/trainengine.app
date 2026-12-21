import { EXERCISE_CATEGORIES, matchesExerciseCategoryFilter, parseYouTubeInput } from "@trainengine/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useMemo, useRef, useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";
import { uploadTrainerTechniqueVideo } from "../lib/uploadTechniqueVideo";
import { SpotlightTour, WORKOUT_BUILDER_TOUR_STEPS } from "./TrainerWalkthroughTour";

interface LibraryExercise {
  id: string;
  name: string;
  category: string;
  equipment?: string | null;
  primaryMuscles?: string[];
  thumbnailUrl: string | null;
  femaleThumbnailUrl?: string | null;
  defaultMetrics: string[];
}

interface SavedSchemaSummary {
  id: string;
  title: string;
  is_starter?: boolean;
  exercise_count: number;
  assigned_clients: number;
  assigned_client_list?: Array<{ id: string; fullName: string }>;
}

interface ClientOption {
  id: string;
  full_name: string;
  email: string;
}

const QUICK_WEIGHTS_KG = [0, 2.5, 5, 7.5, 10, 12.5, 15, 20, 25, 30, 40, 50];
const EXERCISE_CATEGORIES_FILTER = ["all", ...EXERCISE_CATEGORIES] as const;
const BLOCK_KINDS = ["warmup", "mobility", "workout", "finisher", "cooldown"] as const;
type BlockKind = (typeof BLOCK_KINDS)[number];
const WEEK_DAYS = [
  { num: 1, short: "M", label: "Mon" },
  { num: 2, short: "T", label: "Tue" },
  { num: 3, short: "W", label: "Wed" },
  { num: 4, short: "T", label: "Thu" },
  { num: 5, short: "F", label: "Fri" },
  { num: 6, short: "S", label: "Sat" },
  { num: 7, short: "S", label: "Sun" },
] as const;

interface SavedSectionBlock {
  id: string;
  title: string;
  blockKind: BlockKind;
  sectionType: "regular" | "superset" | "circuit";
  sectionNotes: string | null;
  exercises: Array<{
    exerciseId: string;
    name: string;
    prescribedSets: number;
    repRangeLabel?: string | null;
    rirTarget?: string | null;
    targetWeightKg?: number | null;
    restSeconds?: number | null;
    trackingColumns?: string[];
    coachCue?: string | null;
    techniqueYoutubeUrl?: string | null;
    techniqueVideoKey?: string | null;
    techniqueVideoUrl?: string | null;
  }>;
}

interface PlanAssignmentClientRow {
  id: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  assigned: boolean;
  scheduleDays: number[];
  scheduleWeeks?: number[];
  programTotalWeeks?: number;
}

interface BulkSectionDraft {
  sets: string;
  repRange: string;
  rir: string;
  rest: string;
}

function guessBlockKind(sectionTitle: string): BlockKind {
  const t = sectionTitle.toLowerCase();
  if (t.includes("cool") || t.includes("stretch")) return "cooldown";
  if (t.includes("mobil")) return "mobility";
  if (t.includes("finish") || t.includes("burn") || t.includes("cardio")) return "finisher";
  if (t.includes("warm") || t.includes("prep") || t.includes("activ")) return "warmup";
  return "workout";
}

interface DraftExercise {
  key: string;
  exerciseId: string;
  name: string;
  prescribedSets: string;
  repRangeLabel: string;
  rirTarget: string;
  targetWeightKg: string;
  restSeconds: string;
  coachCue: string;
  techniqueYoutubeUrl: string;
  techniqueVideoKey: string | null;
  techniqueVideoUrl: string | null;
  trackingColumns: string[];
}

interface DraftSection {
  key: string;
  title: string;
  sectionType: "regular" | "superset" | "circuit";
  sectionNotes: string;
  exercises: DraftExercise[];
}

interface SchemaDetailResponse {
  schema: {
    id: string;
    title: string;
    workoutNotes: string | null;
    isTemplate: boolean;
    isStarter?: boolean;
    sections: Array<{
      id: string;
      title: string;
      sectionType: "regular" | "superset" | "circuit";
      sectionNotes: string | null;
      exercises: Array<{
        id: string;
        exerciseId: string;
        name: string;
        prescribedSets: number;
        repRangeLabel: string | null;
        rirTarget: string | null;
        targetWeightKg?: number | null;
        restSeconds: number | null;
        trackingColumns: string[];
        coachCue: string | null;
        techniqueYoutubeUrl: string | null;
        techniqueVideoKey?: string | null;
        techniqueVideoUrl?: string | null;
      }>;
    }>;
  };
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function placeCursorStart(e: React.FocusEvent<HTMLInputElement>) {
  const el = e.currentTarget;
  requestAnimationFrame(() => {
    try {
      el.setSelectionRange(0, 0);
    } catch {
      // Ignore on unsupported input types
    }
  });
}

function makeDefaultSection(title = "Workout"): DraftSection {
  return {
    key: uid(),
    title,
    sectionType: "regular",
    sectionNotes: "",
    exercises: [],
  };
}

export function TrainerSchemasPage() {
  const qc = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loadingSchemaId, setLoadingSchemaId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [isStarter, setIsStarter] = useState(false);
  const [sections, setSections] = useState<DraftSection[]>(() => [makeDefaultSection("Workout")]);
  const [activeSectionIdx, setActiveSectionIdx] = useState(0);
  const [savedPlansMinimized, setSavedPlansMinimized] = useState(false);
  const [planSearch, setPlanSearch] = useState("");
  const [clientFilter, setClientFilter] = useState<string>("all");
  const [libSearch, setLibSearch] = useState("");
  const [libCategory, setLibCategory] = useState<(typeof EXERCISE_CATEGORIES_FILTER)[number]>("all");
  const [leftLibTab, setLeftLibTab] = useState<"exercises" | "blocks">("exercises");
  const [blockSearch, setBlockSearch] = useState("");
  const [blockKindFilter, setBlockKindFilter] = useState<"all" | BlockKind>("all");

  // Duplicate Plan modal
  const [dupTarget, setDupTarget] = useState<{ id: string; title: string } | null>(null);
  const [dupTitle, setDupTitle] = useState("");

  // Assign Plan to Clients modal
  const [assignTarget, setAssignTarget] = useState<{ id: string; title: string } | null>(null);
  const [assignClientSearch, setAssignClientSearch] = useState("");
  const [assignMap, setAssignMap] = useState<
    Record<string, { assigned: boolean; scheduleDays: number[]; scheduleWeeks: number[] }>
  >({});
  const [assignClientsList, setAssignClientsList] = useState<PlanAssignmentClientRow[]>([]);
  const [assignLoading, setAssignLoading] = useState(false);
  const [builderTourOpen, setBuilderTourOpen] = useState(false);
  const [origWeightsByExId, setOrigWeightsByExId] = useState<Record<string, number | null>>({});
  const [weightPromptOpen, setWeightPromptOpen] = useState(false);
  const [changedWeightCount, setChangedWeightCount] = useState(0);
  const [dupClientId, setDupClientId] = useState("");
  const [dupAssignNow, setDupAssignNow] = useState(true);

  // Save Section as Reusable Block modal
  const [saveBlockSecIdx, setSaveBlockSecIdx] = useState<number | null>(null);
  const [saveBlockTitle, setSaveBlockTitle] = useState("");
  const [saveBlockKind, setSaveBlockKind] = useState<BlockKind>("warmup");

  // Bulk Section Defaults toolbar state (keyed by section.key)
  const [bulkOpenKeys, setBulkOpenKeys] = useState<Record<string, boolean>>({});
  const [bulkDrafts, setBulkDrafts] = useState<Record<string, BulkSectionDraft>>({});

  // Drag-and-drop reordering & cross-section move
  const [dragSource, setDragSource] = useState<{ sIdx: number; eIdx: number } | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<{ sIdx: number; eIdx: number | "end" } | null>(null);

  const [collapsedExKeys, setCollapsedExKeys] = useState<Record<string, boolean>>({});
  const [recentlyAddedKey, setRecentlyAddedKey] = useState<string | null>(null);
  const [addedToast, setAddedToast] = useState<{ name: string; sectionTitle: string } | null>(null);
  const [removeConfirmTarget, setRemoveConfirmTarget] = useState<{
    sIdx: number;
    eIdx: number;
    name: string;
  } | null>(null);
  const exerciseCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const libraryPanelRef = useRef<HTMLElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [exUploadPct, setExUploadPct] = useState<Record<string, number>>({});
  const [exUploadErr, setExUploadErr] = useState<Record<string, string>>({});
  const [lastSavedPlan, setLastSavedPlan] = useState<{ id: string; title: string } | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const { data: schemasData } = useQuery({
    queryKey: ["trainer-schemas"],
    queryFn: () => apiFetch<{ schemas: SavedSchemaSummary[] }>("/api/trainer/schemas"),
  });

  const { data: clientsData } = useQuery({
    queryKey: ["trainer-clients"],
    queryFn: () => apiFetch<{ clients: ClientOption[] }>("/api/trainer/clients"),
  });

  const { data: libData } = useQuery({
    queryKey: ["trainer-exercises"],
    queryFn: () => apiFetch<{ exercises: LibraryExercise[] }>("/api/trainer/exercises"),
  });

  const { data: blocksData } = useQuery({
    queryKey: ["trainer-section-blocks"],
    queryFn: () => apiFetch<{ blocks: SavedSectionBlock[] }>("/api/trainer/section-blocks"),
  });

  function resetToNewPlan() {
    setEditingId(null);
    setTitle("");
    setNotes("");
    setIsStarter(false);
    setSections([makeDefaultSection("Workout")]);
    setActiveSectionIdx(0);
    setCollapsedExKeys({});
    setOrigWeightsByExId({});
    setErrMsg(null);
  }

  function openDuplicateModal(target: { id: string; title: string }) {
    setDupTarget(target);
    setDupTitle(`${target.title} (Copy)`);
    setDupClientId("");
    setDupAssignNow(true);
  }

  function toggleExerciseCollapse(exKey: string) {
    setCollapsedExKeys((prev) => ({ ...prev, [exKey]: !prev[exKey] }));
  }

  function setSectionExercisesCollapsed(sec: DraftSection, collapsed: boolean) {
    setCollapsedExKeys((prev) => {
      const next = { ...prev };
      for (const ex of sec.exercises) next[ex.key] = collapsed;
      return next;
    });
  }

  async function loadPlanForEdit(schemaId: string) {
    setLoadingSchemaId(schemaId);
    setErrMsg(null);
    setSavedMsg(null);
    try {
      const res = await apiFetch<SchemaDetailResponse>(`/api/trainer/schemas/${schemaId}`);
      const s = res.schema;
      setEditingId(s.id);
      setTitle(s.title);
      setNotes(s.workoutNotes ?? "");
      setIsStarter(Boolean(s.isStarter));
      const loadedSections: DraftSection[] =
        s.sections.length > 0
          ? s.sections.map((sec) => ({
            key: sec.id || uid(),
            title: sec.title,
            sectionType: sec.sectionType || "regular",
            sectionNotes: sec.sectionNotes ?? "",
            exercises: sec.exercises.map((e) => ({
              key: e.id || uid(),
              exerciseId: e.exerciseId,
              name: e.name,
              prescribedSets: String(e.prescribedSets ?? 3),
              repRangeLabel: e.repRangeLabel ?? "",
              rirTarget: e.rirTarget ?? "",
              targetWeightKg:
                e.targetWeightKg !== null && e.targetWeightKg !== undefined ? String(e.targetWeightKg) : "",
              restSeconds: String(e.restSeconds ?? 60),
              coachCue: e.coachCue ?? "",
              techniqueYoutubeUrl: e.techniqueYoutubeUrl ?? "",
              techniqueVideoKey: e.techniqueVideoKey ?? null,
              techniqueVideoUrl: e.techniqueVideoUrl ?? null,
              trackingColumns: e.trackingColumns?.length ? e.trackingColumns : ["reps", "weight"],
            })),
          }))
          : [makeDefaultSection("Workout")];
      setSections(loadedSections);
      setActiveSectionIdx(0);
      const weightSnap: Record<string, number | null> = {};
      for (const sec of loadedSections) {
        for (const item of sec.exercises) {
          if (!(item.exerciseId in weightSnap)) {
            weightSnap[item.exerciseId] =
              item.targetWeightKg.trim() !== "" && Number.isFinite(Number(item.targetWeightKg))
                ? Number(item.targetWeightKg)
                : null;
          }
        }
      }
      setOrigWeightsByExId(weightSnap);
      // Start all existing exercise cards collapsed for clean mobile & desktop scanning
      const initialCollapsed: Record<string, boolean> = {};
      for (const sec of loadedSections) {
        for (const item of sec.exercises) initialCollapsed[item.key] = true;
      }
      setCollapsedExKeys(initialCollapsed);
      // Auto-minimize Saved Plans while editing so Exercise Library is immediately visible
      setSavedPlansMinimized(true);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Failed to load workout plan");
    } finally {
      setLoadingSchemaId(null);
    }
  }

  const saveSchema = useMutation({
    mutationFn: (opts?: { updateClientWeights?: boolean }) => {
      const payload = {
        title: title.trim(),
        workoutNotes: notes.trim() || null,
        isTemplate: true,
        isStarter,
        ...(opts?.updateClientWeights !== undefined
          ? { updateClientWeights: opts.updateClientWeights }
          : {}),
        sections: sections.map((sec, sIdx) => ({
          title: sec.title.trim() || `Section ${sIdx + 1}`,
          sectionType: sec.sectionType,
          sectionNotes: sec.sectionNotes.trim() || null,
          sortOrder: sIdx,
          exercises: sec.exercises.map((e, idx) => {
            const parsedSets = Math.max(1, Math.min(20, Number.parseInt(e.prescribedSets, 10) || 1));
            const parsedRest = Math.max(0, Math.min(600, Number.parseInt(e.restSeconds, 10) || 60));
            const parsedWeight =
              e.targetWeightKg.trim() !== "" && Number.isFinite(Number(e.targetWeightKg))
                ? Math.max(0, Math.min(1000, Number(e.targetWeightKg)))
                : null;
            return {
              exerciseId: e.exerciseId,
              sortOrder: idx,
              prescribedSets: parsedSets,
              repRangeLabel: e.repRangeLabel.trim() || null,
              rirTarget: e.rirTarget.trim() || null,
              targetWeightKg: parsedWeight,
              restSeconds: parsedRest,
              trackingColumns: e.trackingColumns,
              coachCue: e.coachCue.trim() || null,
              techniqueYoutubeUrl: e.techniqueYoutubeUrl.trim() || null,
              techniqueVideoKey: e.techniqueVideoKey || null,
            };
          }),
        })),
      };

      if (editingId) {
        return apiFetch<{ id: string }>(`/api/trainer/schemas/${editingId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<{ id: string }>("/api/trainer/schemas", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (res, vars) => {
      qc.invalidateQueries({ queryKey: ["trainer-schemas"] });
      setWeightPromptOpen(false);
      setErrMsg(null);
      const savedTitle = title.trim() || "Workout Plan";
      setLastSavedPlan({ id: res.id, title: savedTitle });
      if (editingId) {
        const nextSnap: Record<string, number | null> = {};
        for (const sec of sections) {
          for (const item of sec.exercises) {
            if (!(item.exerciseId in nextSnap)) {
              nextSnap[item.exerciseId] =
                item.targetWeightKg.trim() !== "" && Number.isFinite(Number(item.targetWeightKg))
                  ? Number(item.targetWeightKg)
                  : null;
            }
          }
        }
        setOrigWeightsByExId(nextSnap);
        setSavedMsg(
          vars?.updateClientWeights === true
            ? "Workout plan updated! Assigned clients will be prompted to use the new Goal Weight on their next session."
            : "Workout plan updated! Clients' saved weights remain intact."
        );
      } else {
        resetToNewPlan();
        setSavedMsg(`"${savedTitle}" saved! Assign it to clients right now or continue building.`);
      }
    },
    onError: (err) => {
      setWeightPromptOpen(false);
      setErrMsg(err instanceof Error ? err.message : "Could not save workout plan");
    },
  });

  function handleSaveClick() {
    if (editingId && activeEditingSchema && activeEditingSchema.assigned_clients > 0) {
      let changed = 0;
      for (const sec of sections) {
        for (const item of sec.exercises) {
          const parsed =
            item.targetWeightKg.trim() !== "" && Number.isFinite(Number(item.targetWeightKg))
              ? Number(item.targetWeightKg)
              : null;
          const prev = origWeightsByExId[item.exerciseId] ?? null;
          if (parsed !== null && parsed > 0 && parsed !== prev) {
            changed += 1;
          }
        }
      }
      if (changed > 0) {
        setChangedWeightCount(changed);
        setWeightPromptOpen(true);
        return;
      }
    }
    saveSchema.mutate(undefined);
  }

  const savePlanAssignments = useMutation({
    mutationFn: () => {
      if (!assignTarget) throw new Error("No plan selected");
      const assignments = Object.entries(assignMap)
        .filter(([, state]) => state.assigned)
        .map(([clientId, state]) => ({
          clientId,
          scheduleDays: state.scheduleDays.length > 0 ? state.scheduleDays : undefined,
          scheduleWeeks: state.scheduleWeeks.length > 0 ? state.scheduleWeeks : undefined,
        }));
      return apiFetch<{ ok: boolean; assignedCount: number }>(
        `/api/trainer/schemas/${assignTarget.id}/assignments`,
        {
          method: "PUT",
          body: JSON.stringify({ assignments }),
        }
      );
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["trainer-schemas"] });
      qc.invalidateQueries({ queryKey: ["trainer-client-360"] });
      const planName = assignTarget?.title ?? "Workout plan";
      setAssignTarget(null);
      setSavedMsg(
        `Updated client assignments for "${planName}" (${res.assignedCount} ${res.assignedCount === 1 ? "client" : "clients"} assigned).`
      );
    },
    onError: (err) => {
      setErrMsg(err instanceof Error ? err.message : "Could not save client assignments");
    },
  });

  const saveSectionBlock = useMutation({
    mutationFn: () => {
      if (saveBlockSecIdx === null || !sections[saveBlockSecIdx]) {
        throw new Error("Section not found");
      }
      const sec = sections[saveBlockSecIdx];
      return apiFetch<{ block: SavedSectionBlock }>("/api/trainer/section-blocks", {
        method: "POST",
        body: JSON.stringify({
          title: saveBlockTitle.trim(),
          blockKind: saveBlockKind,
          sectionType: sec.sectionType,
          sectionNotes: sec.sectionNotes.trim() || null,
          exercises: sec.exercises.map((e, idx) => {
            const parsedSets = Math.max(1, Math.min(20, Number.parseInt(e.prescribedSets, 10) || 1));
            const parsedRest = Math.max(0, Math.min(600, Number.parseInt(e.restSeconds, 10) || 60));
            const parsedWeight =
              e.targetWeightKg.trim() !== "" && Number.isFinite(Number(e.targetWeightKg))
                ? Math.max(0, Math.min(1000, Number(e.targetWeightKg)))
                : null;
            return {
              exerciseId: e.exerciseId,
              name: e.name,
              sortOrder: idx,
              prescribedSets: parsedSets,
              repRangeLabel: e.repRangeLabel.trim() || null,
              rirTarget: e.rirTarget.trim() || null,
              targetWeightKg: parsedWeight,
              restSeconds: parsedRest,
              trackingColumns: e.trackingColumns,
              coachCue: e.coachCue.trim() || null,
              techniqueYoutubeUrl: e.techniqueYoutubeUrl.trim() || null,
              techniqueVideoKey: e.techniqueVideoKey || null,
            };
          }),
        }),
      });
    },
    onSuccess: ({ block }) => {
      qc.invalidateQueries({ queryKey: ["trainer-section-blocks"] });
      setSaveBlockSecIdx(null);
      setSaveBlockTitle("");
      setLeftLibTab("blocks");
      setSavedMsg(`Saved reusable block "${block.title}". Insert it into any plan from the Saved Blocks tab.`);
    },
    onError: (err) => {
      setErrMsg(err instanceof Error ? err.message : "Could not save reusable block");
    },
  });

  const deleteSectionBlock = useMutation({
    mutationFn: (blockId: string) =>
      apiFetch(`/api/trainer/section-blocks/${blockId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-section-blocks"] });
      setSavedMsg("Reusable block deleted.");
    },
  });

  async function openAssignModal(target: { id: string; title: string }) {
    setAssignTarget(target);
    setAssignClientSearch("");
    setAssignLoading(true);
    setErrMsg(null);
    try {
      const res = await apiFetch<{ clients: PlanAssignmentClientRow[] }>(
        `/api/trainer/schemas/${target.id}/assignments`
      );
      setAssignClientsList(res.clients);
      const nextMap: Record<string, { assigned: boolean; scheduleDays: number[]; scheduleWeeks: number[] }> = {};
      for (const c of res.clients) {
        nextMap[c.id] = {
          assigned: c.assigned,
          scheduleDays: c.scheduleDays ?? [],
          scheduleWeeks: c.scheduleWeeks ?? [],
        };
      }
      setAssignMap(nextMap);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Failed to load client assignments");
      setAssignTarget(null);
    } finally {
      setAssignLoading(false);
    }
  }

  function insertSavedBlock(block: SavedSectionBlock) {
    const newSec: DraftSection = {
      key: uid(),
      title: block.title,
      sectionType: block.sectionType || "regular",
      sectionNotes: block.sectionNotes ?? "",
      exercises: block.exercises.map((e) => ({
        key: uid(),
        exerciseId: e.exerciseId,
        name: e.name,
        prescribedSets: String(e.prescribedSets ?? 3),
        repRangeLabel: e.repRangeLabel ?? "",
        rirTarget: e.rirTarget ?? "",
        targetWeightKg:
          e.targetWeightKg !== null && e.targetWeightKg !== undefined ? String(e.targetWeightKg) : "",
        restSeconds: String(e.restSeconds ?? 60),
        coachCue: e.coachCue ?? "",
        techniqueYoutubeUrl: e.techniqueYoutubeUrl ?? "",
        techniqueVideoKey: e.techniqueVideoKey ?? null,
        techniqueVideoUrl: e.techniqueVideoUrl ?? null,
        trackingColumns: e.trackingColumns?.length ? e.trackingColumns : ["reps", "weight"],
      })),
    };
    setSections((prev) => {
      // If there is only a single empty default section, replace it cleanly; otherwise append
      if (prev.length === 1 && prev[0].exercises.length === 0 && !prev[0].sectionNotes.trim()) {
        setActiveSectionIdx(0);
        return [newSec];
      }
      setActiveSectionIdx(prev.length);
      return [...prev, newSec];
    });
    setCollapsedExKeys((prev) => {
      const next = { ...prev };
      for (const ex of newSec.exercises) next[ex.key] = true;
      return next;
    });
    setSavedMsg(`Inserted "${block.title}" (${block.exercises.length} exercises) into this plan.`);
  }

  function applyBulkToSection(sIdx: number, secKey: string) {
    const draft = bulkDrafts[secKey];
    if (!draft) return;
    const hasAny =
      draft.sets.trim() !== "" ||
      draft.repRange.trim() !== "" ||
      draft.rir.trim() !== "" ||
      draft.rest.trim() !== "";
    if (!hasAny) return;
    setSections((prev) =>
      prev.map((sec, idx) => {
        if (idx !== sIdx) return sec;
        return {
          ...sec,
          exercises: sec.exercises.map((ex) => ({
            ...ex,
            ...(draft.sets.trim() !== "" ? { prescribedSets: draft.sets.trim() } : {}),
            ...(draft.repRange.trim() !== "" ? { repRangeLabel: draft.repRange.trim() } : {}),
            ...(draft.rir.trim() !== "" ? { rirTarget: draft.rir.trim() } : {}),
            ...(draft.rest.trim() !== "" ? { restSeconds: draft.rest.trim() } : {}),
          })),
        };
      })
    );
    setBulkOpenKeys((prev) => ({ ...prev, [secKey]: false }));
    setSavedMsg(`Applied bulk defaults to all exercises in "${sections[sIdx]?.title || "section"}".`);
  }

  function moveExerciseBetween(
    fromSIdx: number,
    fromEIdx: number,
    toSIdx: number,
    toEIdx: number | "end"
  ) {
    setSections((prev) => {
      if (!prev[fromSIdx] || !prev[toSIdx]) return prev;
      const sourceItem = prev[fromSIdx].exercises[fromEIdx];
      if (!sourceItem) return prev;

      if (fromSIdx === toSIdx) {
        const list = [...prev[fromSIdx].exercises];
        const [moved] = list.splice(fromEIdx, 1);
        let insertAt = toEIdx === "end" ? list.length : toEIdx;
        if (typeof toEIdx === "number" && fromEIdx < toEIdx) {
          insertAt = Math.max(0, toEIdx - 1);
        }
        list.splice(insertAt, 0, moved);
        return prev.map((sec, i) => (i === fromSIdx ? { ...sec, exercises: list } : sec));
      }

      return prev.map((sec, i) => {
        if (i === fromSIdx) {
          return { ...sec, exercises: sec.exercises.filter((_, idx) => idx !== fromEIdx) };
        }
        if (i === toSIdx) {
          const next = [...sec.exercises];
          const insertAt = toEIdx === "end" ? next.length : Math.min(toEIdx, next.length);
          next.splice(insertAt, 0, sourceItem);
          return { ...sec, exercises: next };
        }
        return sec;
      });
    });
    setActiveSectionIdx(toSIdx);
  }

  const deleteSchema = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/trainer/schemas/${id}`, { method: "DELETE" }),
    onSuccess: (_data, deletedId) => {
      qc.invalidateQueries({ queryKey: ["trainer-schemas"] });
      if (editingId === deletedId) resetToNewPlan();
      setSavedMsg("Workout plan deleted.");
    },
  });

  const duplicateSchema = useMutation({
    mutationFn: ({
      id,
      newTitle,
      assignClientId,
    }: {
      id: string;
      newTitle: string;
      assignClientId?: string;
    }) =>
      apiFetch<{ id: string; title: string; assignedClientId?: string | null }>(
        `/api/trainer/schemas/${id}/duplicate`,
        {
          method: "POST",
          body: JSON.stringify({
            title: newTitle.trim() || undefined,
            assignClientId: assignClientId || undefined,
          }),
        }
      ),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ["trainer-schemas"] });
      if (created.assignedClientId) {
        qc.invalidateQueries({ queryKey: ["trainer-client-360", created.assignedClientId] });
      }
      setDupTarget(null);
      setDupTitle("");
      setDupClientId("");
      void loadPlanForEdit(created.id).then(() => {
        setSavedMsg(
          created.assignedClientId
            ? `Created & assigned personalized copy "${created.title}". Customize any Goal Weights or cues below.`
            : `Duplicated plan as "${created.title}". You can now customize and save your changes.`
        );
      });
    },
    onError: (err) => {
      setErrMsg(err instanceof Error ? err.message : "Could not duplicate workout plan");
    },
  });

  function addExercise(ex: LibraryExercise) {
    const safeIdx = Math.min(activeSectionIdx, sections.length - 1);
    const newKey = uid();
    const targetSectionTitle = sections[safeIdx]?.title || "Section";

    // Collapse existing cards so the newly added exercise stands out cleanly on mobile & desktop
    setCollapsedExKeys((prev) => {
      const next: Record<string, boolean> = { ...prev };
      for (const sec of sections) {
        for (const item of sec.exercises) next[item.key] = true;
      }
      next[newKey] = false;
      return next;
    });

    setSections((prev) =>
      prev.map((sec, idx) =>
        idx === safeIdx
          ? {
            ...sec,
            exercises: [
              ...sec.exercises,
              {
                key: newKey,
                exerciseId: ex.id,
                name: ex.name,
                prescribedSets: "3",
                repRangeLabel: "10-12 reps",
                rirTarget: "2",
                targetWeightKg: "",
                restSeconds: "60",
                coachCue: "",
                techniqueYoutubeUrl: "",
                techniqueVideoKey: null,
                techniqueVideoUrl: null,
                trackingColumns: ex.defaultMetrics.length ? ex.defaultMetrics : ["reps", "weight"],
              },
            ],
          }
          : sec
      )
    );

    setRecentlyAddedKey(newKey);
    setAddedToast({ name: ex.name, sectionTitle: targetSectionTitle });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setRecentlyAddedKey((cur) => (cur === newKey ? null : cur));
      setAddedToast(null);
    }, 3200);

    // Smoothly scroll the newly added exercise card into view so it's unmistakable on mobile
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = exerciseCardRefs.current[newKey];
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
    });
  }

  function updateSection(sIdx: number, patch: Partial<DraftSection>) {
    setSections((prev) => prev.map((sec, i) => (i === sIdx ? { ...sec, ...patch } : sec)));
  }

  function updateExercise(sIdx: number, eIdx: number, patch: Partial<DraftExercise>) {
    setSections((prev) =>
      prev.map((sec, i) =>
        i === sIdx
          ? {
            ...sec,
            exercises: sec.exercises.map((item, j) => (j === eIdx ? { ...item, ...patch } : item)),
          }
          : sec
      )
    );
  }

  function removeExercise(sIdx: number, eIdx: number) {
    setSections((prev) =>
      prev.map((sec, i) =>
        i === sIdx ? { ...sec, exercises: sec.exercises.filter((_, j) => j !== eIdx) } : sec
      )
    );
  }

  function moveExercise(sIdx: number, eIdx: number, dir: -1 | 1) {
    setSections((prev) =>
      prev.map((sec, i) => {
        if (i !== sIdx) return sec;
        const target = eIdx + dir;
        if (target < 0 || target >= sec.exercises.length) return sec;
        const next = [...sec.exercises];
        const [item] = next.splice(eIdx, 1);
        next.splice(target, 0, item);
        return { ...sec, exercises: next };
      })
    );
  }

  async function handleRowTechniqueVideoUpload(sIdx: number, eIdx: number, ex: DraftExercise, file: File | null | undefined) {
    if (!file) return;
    setExUploadErr((prev) => {
      const next = { ...prev };
      delete next[ex.key];
      return next;
    });
    setExUploadPct((prev) => ({ ...prev, [ex.key]: 1 }));
    try {
      const uploaded = await uploadTrainerTechniqueVideo({
        file,
        exerciseSlug: ex.name,
        onProgress: (pct) => setExUploadPct((prev) => ({ ...prev, [ex.key]: pct })),
      });
      updateExercise(sIdx, eIdx, {
        techniqueVideoKey: uploaded.objectKey,
        techniqueVideoUrl: uploaded.cdnUrl,
      });
    } catch (err) {
      setExUploadErr((prev) => ({
        ...prev,
        [ex.key]: err instanceof Error ? err.message : "Upload failed",
      }));
    } finally {
      setExUploadPct((prev) => {
        const next = { ...prev };
        delete next[ex.key];
        return next;
      });
    }
  }

  const totalExercises = sections.reduce((sum, s) => sum + s.exercises.length, 0);

  const sortedClients = useMemo(
    () =>
      [...(clientsData?.clients ?? [])].sort((a, b) =>
        a.full_name.localeCompare(b.full_name, undefined, { sensitivity: "base" })
      ),
    [clientsData?.clients]
  );

  const filteredSchemas = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    return [...(schemasData?.schemas ?? [])]
      .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }))
      .filter((s) => {
        if (q && !s.title.toLowerCase().includes(q)) return false;
        const assignedList = s.assigned_client_list ?? [];
        if (clientFilter === "unassigned") return assignedList.length === 0;
        if (clientFilter !== "all") {
          return assignedList.some((c) => c.id === clientFilter);
        }
        return true;
      });
  }, [schemasData?.schemas, planSearch, clientFilter]);

  const filteredLib = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return (libData?.exercises ?? []).filter((ex) => {
      if (!matchesExerciseCategoryFilter(ex, libCategory)) return false;
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.category.toLowerCase().includes(q) ||
        (ex.equipment ?? "").toLowerCase().includes(q) ||
        (ex.primaryMuscles ?? []).some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [libData?.exercises, libSearch, libCategory]);

  const filteredBlocks = useMemo(() => {
    const q = blockSearch.trim().toLowerCase();
    return (blocksData?.blocks ?? []).filter((b) => {
      if (blockKindFilter !== "all" && b.blockKind !== blockKindFilter) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.blockKind.toLowerCase().includes(q) ||
        b.exercises.some((e) => e.name.toLowerCase().includes(q))
      );
    });
  }, [blocksData?.blocks, blockSearch, blockKindFilter]);

  const activeEditingSchema = useMemo(
    () => (editingId ? (schemasData?.schemas ?? []).find((s) => s.id === editingId) ?? null : null),
    [editingId, schemasData?.schemas]
  );

  const filteredAssignClients = useMemo(() => {
    const q = assignClientSearch.trim().toLowerCase();
    if (!q) return assignClientsList;
    return assignClientsList.filter(
      (c) => c.fullName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)
    );
  }, [assignClientsList, assignClientSearch]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Workout Plan Builder</h1>
          <p className="text-sm text-on-surface-secondary">
            Compose, duplicate, or edit reusable workout plans from the Exercise Library and attach YouTube technique links.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setBuilderTourOpen(true)}
            className="h-10 px-4 rounded-full bg-primary-tint/70 hover:bg-primary-tint border border-primary-border text-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Icon name="explore" size={16} />
            <span>Builder Tutorial</span>
          </button>
          {editingId && (
            <button
              type="button"
              onClick={resetToNewPlan}
              className="h-10 px-4 rounded-full bg-surface-card border border-outline-subtle hover:border-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="add" size={18} />
              <span>New Plan</span>
            </button>
          )}
        </div>
      </div>

      {savedMsg && (
        <div className="p-3.5 rounded-2xl bg-success-tint border border-success/30 text-success text-sm flex flex-wrap items-center justify-between gap-2">
          <span>{savedMsg}</span>
          <div className="flex items-center gap-2 shrink-0">
            {lastSavedPlan && (
              <button
                type="button"
                onClick={() => void openAssignModal(lastSavedPlan)}
                className="h-8 px-3 rounded-full bg-success text-on-success text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Icon name="person_add" size={14} />
                <span>Assign to Clients</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSavedMsg(null);
                setLastSavedPlan(null);
              }}
              className="cursor-pointer"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        </div>
      )}
      {errMsg && (
        <div className="p-3.5 rounded-2xl bg-destructive-tint border border-destructive/30 text-destructive text-sm">
          {errMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 4 cols: Minimizable Saved Plans (A-Z, Client Filter, Duplicate) + Sticky Exercise Library */}
        <div className="lg:col-span-4 flex flex-col gap-4 lg:sticky lg:top-6">
          <section
            data-tour="builder-saved-plans"
            className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-base font-semibold truncate">Saved Plans</h2>
                <span className="px-2 py-0.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-[11px] font-semibold text-on-surface-secondary tabular-nums shrink-0">
                  {filteredSchemas.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSavedPlansMinimized((v) => !v)}
                aria-expanded={!savedPlansMinimized}
                className="h-7 px-2.5 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-[11px] font-semibold text-on-surface-secondary hover:text-on-surface inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
              >
                <Icon name={savedPlansMinimized ? "expand_more" : "expand_less"} size={15} />
                <span>{savedPlansMinimized ? "Show Plans" : "Minimize"}</span>
              </button>
            </div>

            {savedPlansMinimized ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-card-elevated/70 border border-outline-subtle px-3 py-2 text-xs">
                <div className="min-w-0">
                  {editingId ? (
                    <span className="text-on-surface-secondary">
                      Editing <strong className="text-on-surface">{title || "Untitled Plan"}</strong>
                    </span>
                  ) : (
                    <span className="text-on-surface-muted">
                      Saved plans minimized — Exercise Library expanded below
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSavedPlansMinimized(false)}
                  className="text-primary font-semibold hover:underline shrink-0 cursor-pointer"
                >
                  Browse
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-2">
                  <div className="relative">
                    <Icon
                      name="search"
                      size={16}
                      className="text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      value={planSearch}
                      onChange={(e) => setPlanSearch(e.target.value)}
                      placeholder="Search plans (A–Z)…"
                      className="w-full h-9 rounded-xl bg-surface-input border border-outline-subtle pl-8 pr-3 text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Filter saved plans by assigned client"
                      value={clientFilter}
                      onChange={(e) => setClientFilter(e.target.value)}
                      className="flex-1 h-9 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs"
                    >
                      <option value="all">All Clients ({(schemasData?.schemas ?? []).length})</option>
                      <option value="unassigned">Unassigned Plans</option>
                      {sortedClients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.full_name}
                        </option>
                      ))}
                    </select>
                    {(clientFilter !== "all" || planSearch.trim() !== "") && (
                      <button
                        type="button"
                        onClick={() => {
                          setClientFilter("all");
                          setPlanSearch("");
                        }}
                        className="h-9 px-2.5 rounded-xl bg-surface-card-elevated border border-outline-subtle text-[11px] font-semibold text-on-surface-secondary hover:text-on-surface cursor-pointer shrink-0"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {filteredSchemas.length === 0 ? (
                  <p className="text-xs text-on-surface-muted py-2">
                    {(schemasData?.schemas ?? []).length === 0
                      ? "No saved plans yet."
                      : "No plans match the current client or search filter."}
                  </p>
                ) : (
                  <div className="flex flex-col gap-2 max-h-72 overflow-y-auto pr-0.5">
                    {filteredSchemas.map((s) => {
                      const isEditing = editingId === s.id;
                      const assigned = s.assigned_client_list ?? [];
                      return (
                        <div
                          key={s.id}
                          className={`w-full border rounded-xl p-2.5 flex items-center justify-between gap-2 text-sm transition-colors ${isEditing
                              ? "bg-primary-tint/50 border-primary-border"
                              : "bg-surface-card-elevated border-outline-subtle hover:border-primary/50"
                            }`}
                        >
                          <button
                            type="button"
                            onClick={() => void loadPlanForEdit(s.id)}
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <div className="font-semibold truncate flex items-center gap-1.5">
                              <span className="truncate">{s.title}</span>
                              {s.is_starter && (
                                <span
                                  title="Automatically assigned to every new client on signup"
                                  className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold shrink-0"
                                >
                                  Starter
                                </span>
                              )}
                              {isEditing && (
                                <span className="px-1.5 py-0.5 rounded bg-primary text-on-primary text-[10px] font-bold shrink-0">
                                  Editing
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-on-surface-muted tabular-nums mt-0.5">
                              {s.exercise_count} ex · {s.assigned_clients}{" "}
                              {s.assigned_clients === 1 ? "client" : "clients"}
                            </div>
                            {assigned.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {assigned.slice(0, 3).map((c) => (
                                  <span
                                    key={c.id}
                                    className="px-1.5 py-0.5 rounded-md bg-surface-card border border-outline-subtle text-[10px] font-medium text-on-surface-secondary truncate max-w-[115px]"
                                  >
                                    {c.fullName}
                                  </span>
                                ))}
                                {assigned.length > 3 && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-surface-card border border-outline-subtle text-[10px] font-semibold text-on-surface-muted">
                                    +{assigned.length - 3}
                                  </span>
                                )}
                              </div>
                            )}
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void openAssignModal({ id: s.id, title: s.title });
                              }}
                              title={`Assign "${s.title}" to clients`}
                              aria-label={`Assign ${s.title}`}
                              className="w-8 h-8 rounded-lg bg-surface-card hover:bg-surface-card-header border border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-primary transition-colors cursor-pointer"
                            >
                              <Icon name="person_add" size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDuplicateModal({ id: s.id, title: s.title });
                              }}
                              title={`Duplicate "${s.title}"`}
                              aria-label={`Duplicate ${s.title}`}
                              className="w-8 h-8 rounded-lg bg-surface-card hover:bg-surface-card-header border border-outline-subtle flex items-center justify-center text-on-surface-secondary hover:text-primary transition-colors cursor-pointer"
                            >
                              <Icon name="content_copy" size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void loadPlanForEdit(s.id)}
                              title={`Edit "${s.title}"`}
                              aria-label={`Edit ${s.title}`}
                              className="w-8 h-8 rounded-lg bg-surface-card hover:bg-surface-card-header border border-outline-subtle flex items-center justify-center text-primary transition-colors cursor-pointer"
                            >
                              {loadingSchemaId === s.id ? (
                                <span className="text-xs font-bold">…</span>
                              ) : (
                                <Icon name="edit" size={15} />
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </section>

          <section
            ref={libraryPanelRef}
            data-tour="builder-library"
            className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-3"
          >
            {/* Segmented Tab: Exercise Library | Saved Blocks */}
            <div className="flex bg-surface-card-elevated p-1 rounded-full border border-outline-subtle">
              <button
                type="button"
                onClick={() => setLeftLibTab("exercises")}
                className={`flex-1 h-8 rounded-full text-xs font-semibold transition-colors cursor-pointer ${leftLibTab === "exercises"
                    ? "bg-surface-card-header text-on-surface"
                    : "text-on-surface-secondary hover:text-on-surface"
                  }`}
              >
                Exercises
              </button>
              <button
                type="button"
                onClick={() => setLeftLibTab("blocks")}
                className={`flex-1 h-8 rounded-full text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer ${leftLibTab === "blocks"
                    ? "bg-surface-card-header text-on-surface"
                    : "text-on-surface-secondary hover:text-on-surface"
                  }`}
              >
                <span>Saved Blocks</span>
                <span className="px-1.5 py-0.2 rounded-full bg-primary-tint text-primary text-[10px] font-bold tabular-nums">
                  {(blocksData?.blocks ?? []).length}
                </span>
              </button>
            </div>

            {leftLibTab === "exercises" ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">Exercise Library</h2>
                  <span className="text-[11px] text-primary font-medium truncate">
                    Adds to: {sections[Math.min(activeSectionIdx, sections.length - 1)]?.title || "Section"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {EXERCISE_CATEGORIES_FILTER.map((cat) => {
                    const active = libCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setLibCategory(cat)}
                        className={`h-7 px-2.5 rounded-full text-[11px] font-semibold capitalize transition-colors cursor-pointer ${active
                            ? "bg-primary text-on-primary"
                            : "bg-surface-card-elevated border border-outline-subtle text-on-surface-secondary hover:text-on-surface"
                          }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
                <div className="relative">
                  <Icon
                    name="search"
                    size={16}
                    className="text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    value={libSearch}
                    onChange={(e) => setLibSearch(e.target.value)}
                    placeholder="Search exercises…"
                    className="w-full h-9 rounded-xl bg-surface-input border border-outline-subtle pl-8 pr-3 text-xs"
                  />
                </div>
                <div
                  className={`flex flex-col gap-2 overflow-y-auto pr-0.5 ${savedPlansMinimized ? "max-h-[calc(100vh-23rem)] min-h-[260px]" : "max-h-80"
                    }`}
                >
                  {filteredLib.length === 0 ? (
                    <p className="text-xs text-on-surface-muted py-4 text-center">No exercises match your search.</p>
                  ) : (
                    filteredLib.map((ex) => {
                      const inPlanCount = sections.reduce(
                        (count, sec) => count + sec.exercises.filter((item) => item.exerciseId === ex.id).length,
                        0
                      );
                      return (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => addExercise(ex)}
                          className="bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle rounded-xl p-2.5 flex items-center justify-between gap-2.5 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-surface-media-stage flex items-center justify-center shrink-0 overflow-hidden">
                              {ex.thumbnailUrl || ex.femaleThumbnailUrl ? (
                                <img
                                  src={(ex.thumbnailUrl || ex.femaleThumbnailUrl)!}
                                  alt={ex.name}
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <Icon name="fitness_center" size={18} className="text-surface" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-medium truncate">{ex.name}</div>
                              <div className="text-[11px] text-on-surface-muted capitalize">{ex.category}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {inPlanCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-success-tint text-success text-[10px] font-bold tabular-nums">
                                {inPlanCount > 1 ? `×${inPlanCount}` : "Added"}
                              </span>
                            )}
                            <Icon name="add_circle" size={20} className="text-primary shrink-0" />
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">Reusable Blocks</h2>
                  <span className="text-[11px] text-on-surface-muted">1-click insert</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(["all", ...BLOCK_KINDS] as const).map((kind) => {
                    const active = blockKindFilter === kind;
                    return (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => setBlockKindFilter(kind)}
                        className={`h-7 px-2.5 rounded-full text-[11px] font-semibold capitalize transition-colors cursor-pointer ${active
                            ? "bg-primary text-on-primary"
                            : "bg-surface-card-elevated border border-outline-subtle text-on-surface-secondary hover:text-on-surface"
                          }`}
                      >
                        {kind}
                      </button>
                    );
                  })}
                </div>
                <div className="relative">
                  <Icon
                    name="search"
                    size={16}
                    className="text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    value={blockSearch}
                    onChange={(e) => setBlockSearch(e.target.value)}
                    placeholder="Search saved blocks…"
                    className="w-full h-9 rounded-xl bg-surface-input border border-outline-subtle pl-8 pr-3 text-xs"
                  />
                </div>
                <div
                  className={`flex flex-col gap-2 overflow-y-auto pr-0.5 ${savedPlansMinimized ? "max-h-[calc(100vh-23rem)] min-h-[260px]" : "max-h-80"
                    }`}
                >
                  {filteredBlocks.length === 0 ? (
                    <div className="py-5 px-3 text-center text-xs text-on-surface-muted border border-dashed border-outline rounded-xl">
                      {(blocksData?.blocks ?? []).length === 0
                        ? 'No saved blocks yet. Click "Save as Block" on any section (like a Warmup or Cooldown) to reuse it across plans.'
                        : "No blocks match your filter."}
                    </div>
                  ) : (
                    filteredBlocks.map((b) => (
                      <div
                        key={b.id}
                        className="bg-surface-card-elevated border border-outline-subtle hover:border-primary/50 rounded-xl p-3 flex flex-col gap-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold truncate">{b.title}</div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span className="px-2 py-0.5 rounded-full bg-primary-tint text-primary text-[10px] font-bold capitalize">
                                {b.blockKind}
                              </span>
                              <span className="text-[11px] text-on-surface-muted capitalize tabular-nums">
                                {b.sectionType} · {b.exercises.length}{" "}
                                {b.exercises.length === 1 ? "ex" : "ex"}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Delete saved block "${b.title}"?`)) {
                                deleteSectionBlock.mutate(b.id);
                              }
                            }}
                            title="Delete block"
                            aria-label={`Delete ${b.title}`}
                            className="w-7 h-7 rounded-lg hover:bg-destructive-tint text-on-surface-muted hover:text-destructive flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <Icon name="delete_outline" size={15} />
                          </button>
                        </div>
                        <p className="text-[11px] text-on-surface-muted line-clamp-2">
                          {b.exercises.map((e) => e.name).join(" · ")}
                        </p>
                        <button
                          type="button"
                          onClick={() => insertSavedBlock(b)}
                          className="h-8 rounded-full bg-primary-tint hover:bg-primary border border-primary-border text-primary hover:text-on-primary text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Icon name="playlist_add" size={16} />
                          <span>Insert Block into Plan</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </section>
        </div>

        {/* Right 8 cols: Workout Plan Composer / Editor */}
        <section className="lg:col-span-8 bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold">
              {editingId ? "Editing Saved Workout Plan" : "Create New Workout Plan"}
            </h2>
            {editingId && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void openAssignModal({ id: editingId, title: title || "Workout Plan" })}
                  className="h-8 px-3 rounded-full bg-primary-tint hover:bg-primary border border-primary-border text-primary hover:text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Icon name="person_add" size={14} />
                  <span>
                    Assign
                    {activeEditingSchema && activeEditingSchema.assigned_clients > 0
                      ? ` (${activeEditingSchema.assigned_clients})`
                      : ""}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => openDuplicateModal({ id: editingId, title: title || "Workout Plan" })}
                  className="h-8 px-3 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-on-surface text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Icon name="content_copy" size={14} />
                  <span>Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Delete "${title}"? This removes it from future workouts.`)) {
                      deleteSchema.mutate(editingId);
                    }
                  }}
                  disabled={deleteSchema.isPending}
                  className="h-8 px-3 rounded-full bg-destructive-tint text-destructive text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Icon name="delete_outline" size={15} />
                  <span>Delete Plan</span>
                </button>
              </div>
            )}
          </div>

          <div data-tour="builder-meta" className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-secondary">Plan Title</span>
              <input
                required
                placeholder="e.g. At Home, PUSH"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm font-semibold"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-secondary">Workout Notes (shown to client)</span>
              <textarea
                rows={2}
                placeholder="e.g. RIR guidance, tempo reminders, warm-up cues…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
              />
            </label>
            <label className="flex items-start gap-2.5 rounded-xl bg-surface-card-elevated/70 border border-outline-subtle px-3.5 py-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isStarter}
                onChange={(e) => setIsStarter(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-primary cursor-pointer shrink-0"
              />
              <span className="flex flex-col gap-0.5 text-xs">
                <span className="font-semibold text-on-surface">
                  Starter Plan (Auto-assign on client signup)
                </span>
                <span className="text-on-surface-muted">
                  Every new client who registers or accepts an invite in this studio will automatically receive this workout plan.
                </span>
              </span>
            </label>
          </div>

          {/* Multi-Section Builder */}
          <div data-tour="builder-sections" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
                Workout Sections ({sections.length}) · Drag handles to reorder or move across sections
              </span>
              <div className="flex items-center gap-2">
                {(blocksData?.blocks ?? []).length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLeftLibTab("blocks")}
                    className="h-8 px-3 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-on-surface-secondary hover:text-on-surface text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Icon name="playlist_add" size={15} />
                    <span>Saved Blocks ({(blocksData?.blocks ?? []).length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSections((prev) => [...prev, makeDefaultSection(`Section ${prev.length + 1}`)]);
                    setActiveSectionIdx(sections.length);
                  }}
                  className="h-8 px-3 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Icon name="add" size={15} />
                  <span>Add Section</span>
                </button>
              </div>
            </div>

            {sections.map((sec, sIdx) => {
              const isTarget = activeSectionIdx === sIdx;
              const isSectionDropHover =
                dragSource !== null && dragOverTarget?.sIdx === sIdx && dragOverTarget?.eIdx === "end";
              const bulkOpen = Boolean(bulkOpenKeys[sec.key]);
              const bulkDraft = bulkDrafts[sec.key] ?? { sets: "", repRange: "", rir: "", rest: "" };
              return (
                <div
                  key={sec.key}
                  onClick={() => setActiveSectionIdx(sIdx)}
                  onDragOver={(e) => {
                    if (!dragSource) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverTarget?.sIdx !== sIdx || dragOverTarget?.eIdx !== "end") {
                      setDragOverTarget({ sIdx, eIdx: "end" });
                    }
                  }}
                  onDrop={(e) => {
                    if (!dragSource) return;
                    e.preventDefault();
                    moveExerciseBetween(dragSource.sIdx, dragSource.eIdx, sIdx, "end");
                    setDragSource(null);
                    setDragOverTarget(null);
                  }}
                  className={`rounded-2xl border p-4 flex flex-col gap-3.5 transition-colors ${isSectionDropHover
                      ? "border-primary bg-primary-tint/25 ring-2 ring-primary/40"
                      : isTarget
                        ? "border-primary-border bg-surface-card-elevated/40"
                        : "border-outline-subtle bg-surface"
                    }`}
                >
                  <div className="grid sm:grid-cols-12 gap-2.5 items-end">
                    <label className="sm:col-span-6 flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                        Section Name
                      </span>
                      <input
                        placeholder="e.g. Warmup, Workout, Cooldown"
                        value={sec.title}
                        onChange={(e) => updateSection(sIdx, { title: e.target.value })}
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm font-semibold"
                      />
                    </label>
                    <label className="sm:col-span-4 flex flex-col gap-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                        Section Format
                      </span>
                      <select
                        value={sec.sectionType}
                        onChange={(e) =>
                          updateSection(sIdx, {
                            sectionType: e.target.value as "regular" | "superset" | "circuit",
                          })
                        }
                        className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                      >
                        <option value="regular">Regular</option>
                        <option value="superset">Superset</option>
                        <option value="circuit">Circuit</option>
                      </select>
                    </label>
                    <div className="sm:col-span-2 flex justify-end">
                      {sections.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSections((prev) => prev.filter((_, idx) => idx !== sIdx));
                            setActiveSectionIdx((cur) => Math.max(0, cur - 1));
                          }}
                          className="h-10 px-3 rounded-xl bg-destructive-tint text-destructive text-xs font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                      Section Notes (optional)
                    </span>
                    <input
                      placeholder="Optional instructions for this section…"
                      value={sec.sectionNotes}
                      onChange={(e) => updateSection(sIdx, { sectionNotes: e.target.value })}
                      className="h-9 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs"
                    />
                  </label>

                  {/* Section Quick Toolbar: Bulk Apply Defaults + Save as Block + Collapse All */}
                  {sec.exercises.length >= 1 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-on-surface-muted px-0.5">
                      <span className="tabular-nums font-medium">
                        {sec.exercises.length} {sec.exercises.length === 1 ? "exercise" : "exercises"}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setBulkOpenKeys((prev) => ({ ...prev, [sec.key]: !prev[sec.key] }));
                          }}
                          className={`h-7 px-2.5 rounded-full border font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${bulkOpen
                              ? "bg-primary-tint border-primary-border text-primary"
                              : "bg-surface-card border-outline-subtle text-on-surface-secondary hover:text-primary"
                            }`}
                        >
                          <Icon name="tune" size={13} />
                          <span>Bulk Apply</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSaveBlockSecIdx(sIdx);
                            setSaveBlockTitle(sec.title.trim() || "Saved Block");
                            setSaveBlockKind(guessBlockKind(sec.title));
                          }}
                          className="h-7 px-2.5 rounded-full bg-surface-card border border-outline-subtle font-semibold text-on-surface-secondary hover:text-primary inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Icon name="bookmark_add" size={13} />
                          <span>Save as Block</span>
                        </button>
                        {sec.exercises.length >= 2 &&
                          (() => {
                            const allCollapsed = sec.exercises.every((item) => collapsedExKeys[item.key]);
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSectionExercisesCollapsed(sec, !allCollapsed);
                                }}
                                className="h-7 px-2.5 rounded-full bg-surface-card border border-outline-subtle font-semibold text-on-surface-secondary hover:text-primary inline-flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <Icon name={allCollapsed ? "unfold_more" : "unfold_less"} size={14} />
                                <span>{allCollapsed ? "Expand All" : "Collapse All"}</span>
                              </button>
                            );
                          })()}
                      </div>
                    </div>
                  )}

                  {/* Bulk Section Defaults Bar */}
                  {bulkOpen && sec.exercises.length >= 1 && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="rounded-xl bg-surface-card border border-primary-border/70 p-3 flex flex-col gap-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-primary">
                          Apply defaults to all {sec.exercises.length} exercises in this section (blank fields stay unchanged)
                        </span>
                        <button
                          type="button"
                          onClick={() => setBulkOpenKeys((prev) => ({ ...prev, [sec.key]: false }))}
                          className="text-on-surface-muted hover:text-on-surface cursor-pointer"
                        >
                          <Icon name="close" size={14} />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                            Sets
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="e.g. 3"
                            value={bulkDraft.sets}
                            onChange={(e) =>
                              setBulkDrafts((prev) => ({
                                ...prev,
                                [sec.key]: {
                                  ...bulkDraft,
                                  sets: e.target.value.replace(/[^0-9]/g, "").slice(0, 2),
                                },
                              }))
                            }
                            className="h-8 rounded-lg bg-surface-input border border-outline-subtle px-2.5 text-xs tabular-nums"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                            Rep Range
                          </span>
                          <input
                            placeholder="e.g. 10-12 reps"
                            value={bulkDraft.repRange}
                            onChange={(e) =>
                              setBulkDrafts((prev) => ({
                                ...prev,
                                [sec.key]: { ...bulkDraft, repRange: e.target.value },
                              }))
                            }
                            className="h-8 rounded-lg bg-surface-input border border-outline-subtle px-2.5 text-xs"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                            Target RIR
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="e.g. 2"
                            value={bulkDraft.rir}
                            onChange={(e) =>
                              setBulkDrafts((prev) => ({
                                ...prev,
                                [sec.key]: {
                                  ...bulkDraft,
                                  rir: e.target.value.replace(/[^0-9.\-]/g, "").slice(0, 6),
                                },
                              }))
                            }
                            className="h-8 rounded-lg bg-surface-input border border-outline-subtle px-2.5 text-xs tabular-nums"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted">
                            Rest (s)
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="e.g. 60"
                            value={bulkDraft.rest}
                            onChange={(e) =>
                              setBulkDrafts((prev) => ({
                                ...prev,
                                [sec.key]: {
                                  ...bulkDraft,
                                  rest: e.target.value.replace(/[^0-9]/g, "").slice(0, 3),
                                },
                              }))
                            }
                            className="h-8 rounded-lg bg-surface-input border border-outline-subtle px-2.5 text-xs tabular-nums"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => applyBulkToSection(sIdx, sec.key)}
                          disabled={
                            !bulkDraft.sets.trim() &&
                            !bulkDraft.repRange.trim() &&
                            !bulkDraft.rir.trim() &&
                            !bulkDraft.rest.trim()
                          }
                          className="h-8 px-3 rounded-lg bg-primary hover:bg-primary-hover disabled:opacity-40 text-on-primary text-xs font-semibold cursor-pointer col-span-2 sm:col-span-1"
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Exercises inside section */}
                  <div data-tour="builder-meta" className="flex flex-col gap-3">
                    {sec.exercises.map((ex, i) => {
                      const ytValid = ex.techniqueYoutubeUrl ? parseYouTubeInput(ex.techniqueYoutubeUrl) : null;
                      const setsNum = Math.max(1, Math.min(10, Number.parseInt(ex.prescribedSets, 10) || 1));
                      const rirNum = Math.max(0, Math.min(10, Number.parseInt(ex.rirTarget, 10) || 0));
                      const isCollapsed = Boolean(collapsedExKeys[ex.key]);
                      const isDraggingThis = dragSource?.sIdx === sIdx && dragSource?.eIdx === i;
                      const isDropBeforeThis =
                        dragSource !== null &&
                        !(dragSource.sIdx === sIdx && dragSource.eIdx === i) &&
                        dragOverTarget?.sIdx === sIdx &&
                        dragOverTarget?.eIdx === i;
                      const weightLabel =
                        ex.targetWeightKg.trim() !== ""
                          ? Number(ex.targetWeightKg) === 0
                            ? "BW"
                            : `${ex.targetWeightKg} kg`
                          : null;
                      const isRecentlyAdded = recentlyAddedKey === ex.key;
                      return (
                        <div
                          key={ex.key}
                          ref={(el) => {
                            if (el) exerciseCardRefs.current[ex.key] = el;
                            else delete exerciseCardRefs.current[ex.key];
                          }}
                          draggable
                          onDragStart={(e) => {
                            e.stopPropagation();
                            setDragSource({ sIdx, eIdx: i });
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", ex.key);
                          }}
                          onDragOver={(e) => {
                            if (!dragSource) return;
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = "move";
                            if (dragOverTarget?.sIdx !== sIdx || dragOverTarget?.eIdx !== i) {
                              setDragOverTarget({ sIdx, eIdx: i });
                            }
                          }}
                          onDrop={(e) => {
                            if (!dragSource) return;
                            e.preventDefault();
                            e.stopPropagation();
                            moveExerciseBetween(dragSource.sIdx, dragSource.eIdx, sIdx, i);
                            setDragSource(null);
                            setDragOverTarget(null);
                          }}
                          onDragEnd={() => {
                            setDragSource(null);
                            setDragOverTarget(null);
                          }}
                          className={`bg-surface-card-elevated border rounded-2xl flex flex-col gap-3 transition-all ${isCollapsed ? "px-3 py-2.5" : "p-4"
                            } ${isDraggingThis
                              ? "opacity-45 border-primary/50 scale-[0.99]"
                              : isDropBeforeThis || isRecentlyAdded
                                ? "border-primary ring-2 ring-primary/70"
                                : "border-outline-subtle"
                            }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-1 min-w-0">
                              <span
                                title="Drag to reorder or move to another section"
                                className="hidden sm:flex text-on-surface-muted hover:text-primary cursor-grab active:cursor-grabbing items-center shrink-0 select-none"
                              >
                                <Icon name="drag_indicator" size={18} />
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleExerciseCollapse(ex.key)}
                                aria-expanded={!isCollapsed}
                                className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer"
                              >
                                <Icon
                                  name={isCollapsed ? "chevron_right" : "expand_more"}
                                  size={18}
                                  className="text-on-surface-muted shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="font-semibold text-sm truncate">
                                      {i + 1}. {ex.name}
                                    </span>
                                    {isRecentlyAdded && (
                                      <span className="px-1.5 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold shrink-0">
                                        Added
                                      </span>
                                    )}
                                  </div>
                                  {isCollapsed && (
                                    <span className="text-[11px] text-on-surface-muted tabular-nums block truncate mt-0.5">
                                      {ex.prescribedSets || "3"} sets
                                      {ex.repRangeLabel ? ` · ${ex.repRangeLabel}` : ""}
                                      {weightLabel ? ` · ${weightLabel}` : ""}
                                      {ex.rirTarget ? ` · RIR ${ex.rirTarget}` : ""}
                                      {ex.restSeconds ? ` · ${ex.restSeconds}s` : ""}
                                    </span>
                                  )}
                                </div>
                              </button>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={i === 0}
                                onClick={() => moveExercise(sIdx, i, -1)}
                                aria-label={`Move ${ex.name} up`}
                                className="w-7 h-7 rounded-full hover:bg-surface-card-header disabled:opacity-30 flex items-center justify-center cursor-pointer"
                              >
                                <Icon name="arrow_upward" size={14} />
                              </button>
                              <button
                                type="button"
                                disabled={i === sec.exercises.length - 1}
                                onClick={() => moveExercise(sIdx, i, 1)}
                                aria-label={`Move ${ex.name} down`}
                                className="w-7 h-7 rounded-full hover:bg-surface-card-header disabled:opacity-30 flex items-center justify-center cursor-pointer"
                              >
                                <Icon name="arrow_downward" size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setRemoveConfirmTarget({ sIdx, eIdx: i, name: ex.name })}
                                title={`Remove ${ex.name}`}
                                aria-label={`Remove ${ex.name}`}
                                className="w-7 h-7 rounded-full text-on-surface-muted hover:text-destructive hover:bg-destructive-tint flex items-center justify-center cursor-pointer transition-colors"
                              >
                                <Icon name="close" size={16} />
                              </button>
                            </div>
                          </div>

                          {!isCollapsed && (
                            <>

                              {/* Labeled Sets (slider + input), Rep Range, Target RIR (slider + input), Rest */}
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                                <div className="sm:col-span-3 flex flex-col gap-1">
                                  <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                                      Sets
                                    </label>
                                    <span className="text-[11px] text-primary font-semibold tabular-nums">
                                      {setsNum}
                                    </span>
                                  </div>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    value={ex.prescribedSets}
                                    onFocus={placeCursorStart}
                                    onChange={(e) =>
                                      updateExercise(sIdx, i, {
                                        prescribedSets: e.target.value.replace(/[^0-9]/g, "").slice(0, 2),
                                      })
                                    }
                                    placeholder="3"
                                    className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs tabular-nums"
                                  />
                                  <input
                                    type="range"
                                    min={1}
                                    max={10}
                                    value={setsNum}
                                    onChange={(e) => updateExercise(sIdx, i, { prescribedSets: e.target.value })}
                                    aria-label={`Sets slider for ${ex.name}`}
                                    className="w-full accent-primary h-1.5 cursor-pointer"
                                  />
                                </div>

                                <label className="sm:col-span-4 flex flex-col gap-1">
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                                    Rep Range / Time
                                  </span>
                                  <input
                                    value={ex.repRangeLabel}
                                    onFocus={placeCursorStart}
                                    onChange={(e) => updateExercise(sIdx, i, { repRangeLabel: e.target.value })}
                                    placeholder="e.g. 10-12 reps"
                                    className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs"
                                  />
                                </label>

                                <div className="sm:col-span-3 flex flex-col gap-1">
                                  <div className="flex items-center justify-between">
                                    <label className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                                      Target RIR
                                    </label>
                                    <span className="text-[11px] text-primary font-semibold tabular-nums">
                                      {ex.rirTarget || "0"}
                                    </span>
                                  </div>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    value={ex.rirTarget}
                                    onFocus={placeCursorStart}
                                    onChange={(e) =>
                                      updateExercise(sIdx, i, {
                                        rirTarget: e.target.value.replace(/[^0-9.\-]/g, "").slice(0, 6),
                                      })
                                    }
                                    placeholder="2"
                                    className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs tabular-nums"
                                  />
                                  <input
                                    type="range"
                                    min={0}
                                    max={10}
                                    value={rirNum}
                                    onChange={(e) => updateExercise(sIdx, i, { rirTarget: e.target.value })}
                                    aria-label={`Target RIR slider for ${ex.name}`}
                                    className="w-full accent-primary h-1.5 cursor-pointer"
                                  />
                                </div>

                                <label className="sm:col-span-2 flex flex-col gap-1">
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                                    Rest (s)
                                  </span>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    value={ex.restSeconds}
                                    onFocus={placeCursorStart}
                                    onChange={(e) =>
                                      updateExercise(sIdx, i, {
                                        restSeconds: e.target.value.replace(/[^0-9]/g, "").slice(0, 3),
                                      })
                                    }
                                    placeholder="60"
                                    className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs tabular-nums"
                                  />
                                </label>
                              </div>

                              {/* Quick Target Weight (kg) Picker */}
                              <div className="flex flex-col gap-1.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                                    Target Weight (kg)
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const cur = Number(ex.targetWeightKg) || 0;
                                        const next = Math.max(0, Math.round((cur - 2.5) * 10) / 10);
                                        updateExercise(sIdx, i, { targetWeightKg: String(next) });
                                      }}
                                      className="h-7 px-2 rounded-lg bg-surface-card border border-outline-subtle text-[11px] font-semibold hover:border-primary cursor-pointer tabular-nums"
                                    >
                                      -2.5
                                    </button>
                                    <input
                                      type="text"
                                      inputMode="decimal"
                                      value={ex.targetWeightKg}
                                      onFocus={placeCursorStart}
                                      onChange={(e) =>
                                        updateExercise(sIdx, i, {
                                          targetWeightKg: e.target.value.replace(/[^0-9.]/g, "").slice(0, 6),
                                        })
                                      }
                                      placeholder="Optional kg"
                                      className="w-20 h-7 rounded-lg bg-surface-input border border-outline-subtle px-2 text-center text-xs font-semibold tabular-nums"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const cur = Number(ex.targetWeightKg) || 0;
                                        const next = Math.min(1000, Math.round((cur + 2.5) * 10) / 10);
                                        updateExercise(sIdx, i, { targetWeightKg: String(next) });
                                      }}
                                      className="h-7 px-2 rounded-lg bg-surface-card border border-outline-subtle text-[11px] font-semibold hover:border-primary cursor-pointer tabular-nums"
                                    >
                                      +2.5
                                    </button>
                                  </div>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {QUICK_WEIGHTS_KG.map((w) => {
                                    const isSelected =
                                      ex.targetWeightKg !== "" && Number(ex.targetWeightKg) === w;
                                    return (
                                      <button
                                        key={w}
                                        type="button"
                                        onClick={() =>
                                          updateExercise(sIdx, i, {
                                            targetWeightKg: isSelected ? "" : String(w),
                                          })
                                        }
                                        className={`h-7 px-2.5 rounded-full text-[11px] font-semibold tabular-nums cursor-pointer transition-colors ${isSelected
                                            ? "bg-primary text-on-primary"
                                            : "bg-surface-card border border-outline-subtle text-on-surface-secondary hover:border-primary hover:text-on-surface"
                                          }`}
                                      >
                                        {w === 0 ? "BW" : `${w} kg`}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              <label className="flex flex-col gap-1">
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                                  Training Cue
                                </span>
                                <input
                                  value={ex.coachCue}
                                  onChange={(e) => updateExercise(sIdx, i, { coachCue: e.target.value })}
                                  placeholder="e.g. Keep elbow locked in place"
                                  className="h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs"
                                />
                              </label>

                              <div className="flex flex-col gap-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                                    Technique Video (Upload Max 40 MB or YouTube)
                                  </span>
                                  <label className="h-7 px-2.5 rounded-full bg-primary-tint border border-primary-border text-primary text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer hover:bg-primary hover:text-on-primary transition-colors">
                                    <Icon name="upload" size={14} />
                                    <span>
                                      {exUploadPct[ex.key] !== undefined
                                        ? `Uploading ${exUploadPct[ex.key]}%`
                                        : ex.techniqueVideoKey
                                          ? "Replace Video"
                                          : "Upload Video (40 MB max)"}
                                    </span>
                                    <input
                                      type="file"
                                      accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                                      disabled={exUploadPct[ex.key] !== undefined}
                                      onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        e.target.value = "";
                                        void handleRowTechniqueVideoUpload(sIdx, i, ex, f);
                                      }}
                                      className="hidden"
                                    />
                                  </label>
                                </div>
                                {exUploadPct[ex.key] !== undefined && (
                                  <div className="h-1.5 w-full rounded-full bg-surface-input overflow-hidden">
                                    <div
                                      className="h-full bg-primary transition-[width] duration-150"
                                      style={{ width: `${exUploadPct[ex.key]}%` }}
                                    />
                                  </div>
                                )}
                                {exUploadErr[ex.key] && (
                                  <span className="text-xs text-destructive">{exUploadErr[ex.key]}</span>
                                )}
                                {ex.techniqueVideoUrl && (
                                  <div className="flex items-center justify-between gap-2 rounded-lg bg-success-tint/60 border border-success/30 px-2.5 py-1.5 text-xs">
                                    <a
                                      href={ex.techniqueVideoUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-success font-semibold inline-flex items-center gap-1 hover:underline truncate"
                                    >
                                      <Icon name="videocam" size={15} />
                                      <span>Uploaded Technique Video Attached</span>
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateExercise(sIdx, i, {
                                          techniqueVideoKey: null,
                                          techniqueVideoUrl: null,
                                        })
                                      }
                                      className="text-destructive text-[11px] font-semibold hover:underline shrink-0 cursor-pointer"
                                    >
                                      Remove
                                    </button>
                                  </div>
                                )}
                                <div className="flex items-center gap-2">
                                  <input
                                    value={ex.techniqueYoutubeUrl}
                                    onChange={(e) => updateExercise(sIdx, i, { techniqueYoutubeUrl: e.target.value })}
                                    placeholder="Or paste YouTube watch, youtu.be, or Shorts URL"
                                    className="flex-1 h-9 rounded-lg bg-surface-input border border-outline-subtle px-3 text-xs"
                                  />
                                  {ytValid && (
                                    <span className="px-2.5 py-1 rounded-full bg-success-tint text-success text-[11px] font-semibold shrink-0">
                                      YouTube Linked
                                    </span>
                                  )}
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                    {sec.exercises.length === 0 && (
                      <div
                        className={`py-7 text-center text-xs border border-dashed rounded-2xl transition-colors ${isSectionDropHover
                            ? "border-primary text-primary bg-primary-tint/20"
                            : "border-outline text-on-surface-muted"
                          }`}
                      >
                        {dragSource
                          ? `Drop exercise here to move it into ${sec.title || "this section"}`
                          : (
                            <>
                              Click exercises from the library on the left (or drag one here) to add to{" "}
                              <strong>{sec.title || "this section"}</strong>.
                            </>
                          )}
                      </div>
                    )}
                    {sec.exercises.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveSectionIdx(sIdx);
                          setLeftLibTab("exercises");
                          libraryPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                        }}
                        className="lg:hidden h-9 rounded-xl bg-surface-card border border-dashed border-outline hover:border-primary text-xs font-semibold text-on-surface-secondary hover:text-primary inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Icon name="arrow_upward" size={15} />
                        <span>Add Another Exercise from Library</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            data-tour="builder-save"
            disabled={!title.trim() || totalExercises === 0 || saveSchema.isPending}
            onClick={handleSaveClick}
            className="h-12 rounded-full bg-primary hover:bg-primary-hover disabled:opacity-50 text-on-primary text-sm font-semibold cursor-pointer"
          >
            {saveSchema.isPending
              ? editingId
                ? "Updating Plan…"
                : "Saving Plan…"
              : editingId
                ? "Update Workout Plan"
                : "Save Workout Plan"}
          </button>
        </section>
      </div>

      <SpotlightTour
        open={builderTourOpen}
        subtitle="Workout Plan Builder Tutorial"
        steps={WORKOUT_BUILDER_TOUR_STEPS}
        onClose={() => setBuilderTourOpen(false)}
      />

      {/* Update Client Equipment / Weights Prompt Modal */}
      <ModalDialog
        open={weightPromptOpen}
        onClose={() => {
          if (!saveSchema.isPending) setWeightPromptOpen(false);
        }}
        title="Update Client Equipment / Weights?"
        maxWidthClass="max-w-md"
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-on-surface-secondary leading-relaxed">
            You changed the Goal Weight on{" "}
            <strong className="text-on-surface">
              {changedWeightCount} exercise{changedWeightCount === 1 ? "" : "s"}
            </strong>{" "}
            in this plan (assigned to{" "}
            <strong className="text-on-surface">
              {activeEditingSchema?.assigned_clients ?? 1}{" "}
              {(activeEditingSchema?.assigned_clients ?? 1) === 1 ? "client" : "clients"}
            </strong>
            ).
          </p>
          <p className="text-xs text-on-surface-muted leading-relaxed">
            Choosing <strong>Yes</strong> keeps their logged history safe and prompts them on their next workout to
            adopt your new Goal Weight. Choosing <strong>No</strong> saves the plan while retaining each client&apos;s
            last logged weights.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              disabled={saveSchema.isPending}
              onClick={() => saveSchema.mutate({ updateClientWeights: false })}
              className="flex-1 h-11 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-outline text-xs font-semibold text-on-surface cursor-pointer"
            >
              No — Keep Client Weights
            </button>
            <button
              type="button"
              disabled={saveSchema.isPending}
              onClick={() => saveSchema.mutate({ updateClientWeights: true })}
              className="flex-1 h-11 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-xs font-bold cursor-pointer"
            >
              {saveSchema.isPending ? "Saving…" : "Yes — Prompt Clients"}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Duplicate Workout Plan Modal */}
      <ModalDialog
        open={Boolean(dupTarget)}
        onClose={() => {
          if (!duplicateSchema.isPending) {
            setDupTarget(null);
            setDupTitle("");
            setDupClientId("");
          }
        }}
        title="Copy Workout Plan"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!dupTarget || !dupTitle.trim()) return;
            duplicateSchema.mutate({
              id: dupTarget.id,
              newTitle: dupTitle.trim(),
              assignClientId: dupClientId && dupAssignNow ? dupClientId : undefined,
            });
          }}
          className="flex flex-col gap-4"
        >
          <p className="text-xs text-on-surface-secondary">
            Create an independent copy of <strong className="text-on-surface">{dupTarget?.title}</strong> so you can
            customize Goal Weights, cues, or swaps for a specific client without affecting other clients.
          </p>

          {(clientsData?.clients?.length ?? 0) > 0 && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-on-surface-secondary">
                Personalize for Client (recommended)
              </span>
              <select
                value={dupClientId}
                onChange={(e) => {
                  const cid = e.target.value;
                  setDupClientId(cid);
                  const chosen = (clientsData?.clients ?? []).find((c) => c.id === cid);
                  if (chosen && dupTarget) {
                    setDupTitle(`${dupTarget.title} — ${chosen.full_name}`);
                  } else if (dupTarget) {
                    setDupTitle(`${dupTarget.title} (Copy)`);
                  }
                }}
                className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              >
                <option value="">General copy (not tied to one client)</option>
                {(clientsData?.clients ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.email})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-on-surface-secondary">New Plan Name</span>
            <input
              required
              autoFocus
              value={dupTitle}
              onChange={(e) => setDupTitle(e.target.value)}
              placeholder="e.g. Session 1 — Push — Sarah"
              className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm font-semibold"
            />
          </label>

          {dupClientId && (
            <label className="flex items-center gap-2 text-xs text-on-surface-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={dupAssignNow}
                onChange={(e) => setDupAssignNow(e.target.checked)}
                className="w-4 h-4 accent-primary rounded"
              />
              <span>Immediately assign this copy to the selected client</span>
            </label>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={duplicateSchema.isPending}
              onClick={() => {
                setDupTarget(null);
                setDupTitle("");
                setDupClientId("");
              }}
              className="h-10 px-4 rounded-full bg-surface-card-elevated border border-outline-subtle text-sm font-semibold text-on-surface-secondary hover:text-on-surface cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!dupTitle.trim() || duplicateSchema.isPending}
              className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover disabled:opacity-50 text-on-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="content_copy" size={16} />
              <span>
                {duplicateSchema.isPending
                  ? "Creating…"
                  : dupClientId && dupAssignNow
                    ? "Copy & Assign"
                    : "Create Copy"}
              </span>
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Assign Workout Plan Directly to Clients Modal */}
      <ModalDialog
        open={Boolean(assignTarget)}
        onClose={() => {
          if (!savePlanAssignments.isPending) setAssignTarget(null);
        }}
        title={assignTarget ? `Assign Plan · ${assignTarget.title}` : "Assign Workout Plan"}
        maxWidthClass="max-w-lg"
      >
        <div className="flex flex-col gap-4">
          <p className="text-xs text-on-surface-secondary">
            Toggle clients who should receive this workout plan and optionally pick their weekly schedule days (Mon–Sun) and program weeks (Week 1, 2, 3…). Other plans assigned to these clients remain untouched.
          </p>

          <div className="relative">
            <Icon
              name="search"
              size={16}
              className="text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              value={assignClientSearch}
              onChange={(e) => setAssignClientSearch(e.target.value)}
              placeholder="Search clients…"
              className="w-full h-9 rounded-xl bg-surface-input border border-outline-subtle pl-8 pr-3 text-xs"
            />
          </div>

          {assignLoading ? (
            <div className="py-8 text-center text-xs text-on-surface-muted">Loading studio clients…</div>
          ) : filteredAssignClients.length === 0 ? (
            <div className="py-6 text-center text-xs text-on-surface-muted">
              {assignClientsList.length === 0
                ? "No active clients in your studio yet."
                : "No clients match your search."}
            </div>
          ) : (
            <div className="flex flex-col gap-2 max-h-[50dvh] overflow-y-auto pr-0.5">
              {filteredAssignClients.map((client) => {
                const st = assignMap[client.id] ?? { assigned: false, scheduleDays: [], scheduleWeeks: [] };
                const clientTotalWeeks = Math.max(
                  client.programTotalWeeks ?? 4,
                  ...(st.scheduleWeeks.length ? st.scheduleWeeks : [1])
                );
                const clientWeekNums = Array.from({ length: clientTotalWeeks }, (_, idx) => idx + 1);
                return (
                  <div
                    key={client.id}
                    className={`rounded-2xl border p-3 flex flex-col gap-2.5 transition-colors ${st.assigned
                        ? "bg-primary-tint/35 border-primary-border"
                        : "bg-surface-card-elevated border-outline-subtle"
                      }`}
                  >
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{client.fullName}</div>
                        <div className="text-[11px] text-on-surface-muted truncate">{client.email}</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={st.assigned}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setAssignMap((prev) => ({
                            ...prev,
                            [client.id]: {
                              assigned: checked,
                              scheduleDays: prev[client.id]?.scheduleDays ?? [],
                              scheduleWeeks: prev[client.id]?.scheduleWeeks ?? [],
                            },
                          }));
                        }}
                        className="w-4 h-4 accent-primary cursor-pointer shrink-0"
                      />
                    </label>

                    {st.assigned && (
                      <div className="flex flex-col gap-2 pt-1.5 border-t border-outline-subtle/70">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-on-surface-secondary font-medium">
                            Schedule Days
                          </span>
                          <div className="flex items-center gap-1">
                            {WEEK_DAYS.map((d) => {
                              const active = st.scheduleDays.includes(d.num);
                              return (
                                <button
                                  key={d.num}
                                  type="button"
                                  title={d.label}
                                  onClick={() => {
                                    setAssignMap((prev) => {
                                      const cur = prev[client.id] ?? {
                                        assigned: true,
                                        scheduleDays: [],
                                        scheduleWeeks: [],
                                      };
                                      const nextDays = active
                                        ? cur.scheduleDays.filter((x) => x !== d.num)
                                        : [...cur.scheduleDays, d.num].sort((a, b) => a - b);
                                      return {
                                        ...prev,
                                        [client.id]: { ...cur, scheduleDays: nextDays },
                                      };
                                    });
                                  }}
                                  className={`w-7 h-7 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${active
                                      ? "bg-primary text-on-primary"
                                      : "bg-surface-card border border-outline-subtle text-on-surface-secondary hover:border-primary"
                                    }`}
                                >
                                  {d.short}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-on-surface-secondary font-medium">
                            Week Schedule
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setAssignMap((prev) => {
                                  const cur = prev[client.id] ?? {
                                    assigned: true,
                                    scheduleDays: [],
                                    scheduleWeeks: [],
                                  };
                                  return {
                                    ...prev,
                                    [client.id]: { ...cur, scheduleWeeks: [] },
                                  };
                                });
                              }}
                              className={`h-6 px-2 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${st.scheduleWeeks.length === 0
                                  ? "bg-primary text-on-primary"
                                  : "bg-surface-card border border-outline-subtle text-on-surface-secondary hover:border-primary"
                                }`}
                            >
                              Every
                            </button>
                            {clientWeekNums.map((w) => {
                              const active = st.scheduleWeeks.includes(w);
                              return (
                                <button
                                  key={w}
                                  type="button"
                                  onClick={() => {
                                    setAssignMap((prev) => {
                                      const cur = prev[client.id] ?? {
                                        assigned: true,
                                        scheduleDays: [],
                                        scheduleWeeks: [],
                                      };
                                      const nextWeeks = active
                                        ? cur.scheduleWeeks.filter((x) => x !== w)
                                        : [...cur.scheduleWeeks, w].sort((a, b) => a - b);
                                      return {
                                        ...prev,
                                        [client.id]: { ...cur, scheduleWeeks: nextWeeks },
                                      };
                                    });
                                  }}
                                  className={`h-6 px-2 rounded-full text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${active
                                      ? "bg-primary text-on-primary"
                                      : "bg-surface-card border border-outline-subtle text-on-surface-secondary hover:border-primary"
                                    }`}
                                >
                                  W{w}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1 border-t border-outline-subtle">
            <span className="text-xs text-on-surface-secondary tabular-nums">
              {Object.values(assignMap).filter((v) => v.assigned).length} selected
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={savePlanAssignments.isPending}
                onClick={() => setAssignTarget(null)}
                className="h-10 px-4 rounded-full bg-surface-card-elevated border border-outline-subtle text-sm font-semibold text-on-surface-secondary hover:text-on-surface cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={assignLoading || savePlanAssignments.isPending}
                onClick={() => savePlanAssignments.mutate()}
                className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover disabled:opacity-50 text-on-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Icon name="check" size={16} />
                <span>{savePlanAssignments.isPending ? "Saving…" : "Save Assignments"}</span>
              </button>
            </div>
          </div>
        </div>
      </ModalDialog>

      {/* Save Section as Reusable Block Modal */}
      <ModalDialog
        open={saveBlockSecIdx !== null}
        onClose={() => {
          if (!saveSectionBlock.isPending) setSaveBlockSecIdx(null);
        }}
        title="Save Section as Reusable Block"
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!saveBlockTitle.trim()) return;
            saveSectionBlock.mutate();
          }}
          className="flex flex-col gap-4"
        >
          <p className="text-xs text-on-surface-secondary">
            Save this section ({saveBlockSecIdx !== null ? sections[saveBlockSecIdx]?.exercises.length ?? 0 : 0} exercises with all sets, reps, weights, cues, and technique videos) so you can insert it into any workout plan in 1 click.
          </p>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-on-surface-secondary">Block Name</span>
            <input
              required
              autoFocus
              value={saveBlockTitle}
              onChange={(e) => setSaveBlockTitle(e.target.value)}
              placeholder="e.g. Lower Body Mobility Warmup"
              className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm font-semibold"
            />
          </label>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-on-surface-secondary">Block Category</span>
            <div className="flex flex-wrap gap-1.5">
              {BLOCK_KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setSaveBlockKind(kind)}
                  className={`h-8 px-3 rounded-full text-xs font-semibold capitalize transition-colors cursor-pointer ${saveBlockKind === kind
                      ? "bg-primary text-on-primary"
                      : "bg-surface-card-elevated border border-outline-subtle text-on-surface-secondary hover:text-on-surface"
                    }`}
                >
                  {kind}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saveSectionBlock.isPending}
              onClick={() => setSaveBlockSecIdx(null)}
              className="h-10 px-4 rounded-full bg-surface-card-elevated border border-outline-subtle text-sm font-semibold text-on-surface-secondary hover:text-on-surface cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!saveBlockTitle.trim() || saveSectionBlock.isPending}
              className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover disabled:opacity-50 text-on-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="bookmark_add" size={16} />
              <span>{saveSectionBlock.isPending ? "Saving…" : "Save Block"}</span>
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Confirm Remove Exercise Modal */}
      <ModalDialog
        open={Boolean(removeConfirmTarget)}
        onClose={() => setRemoveConfirmTarget(null)}
        title="Remove Exercise"
        maxWidthClass="max-w-sm"
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-on-surface-secondary">
            Remove <strong className="text-on-surface">{removeConfirmTarget?.name}</strong> from this section?
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setRemoveConfirmTarget(null)}
              className="h-10 px-4 rounded-full bg-surface-card-elevated border border-outline-subtle text-sm font-semibold text-on-surface-secondary hover:text-on-surface cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (removeConfirmTarget) {
                  removeExercise(removeConfirmTarget.sIdx, removeConfirmTarget.eIdx);
                }
                setRemoveConfirmTarget(null);
              }}
              className="h-10 px-5 rounded-full bg-destructive text-on-destructive text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="delete_outline" size={16} />
              <span>Remove</span>
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Floating Feedback Toast When Adding Exercise */}
      {addedToast && (
        <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-sm z-40 rounded-2xl bg-surface-card/95 backdrop-blur-xl border border-primary-border shadow-2xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Icon name="check_circle" size={18} className="text-success shrink-0" />
            <div className="text-xs min-w-0">
              <div className="font-semibold text-on-surface truncate">Added {addedToast.name}</div>
              <div className="text-[11px] text-on-surface-muted truncate">to {addedToast.sectionTitle}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setAddedToast(null);
              libraryPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            className="lg:hidden h-7 px-2.5 rounded-full bg-primary-tint border border-primary-border text-primary text-[11px] font-semibold shrink-0 cursor-pointer"
          >
            Library ↑
          </button>
        </div>
      )}
    </div>
  );
}
