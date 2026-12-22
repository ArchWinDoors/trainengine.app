import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { UserAvatar } from "../components/UserAvatar";
import { apiFetch } from "../lib/api";
import { OnboardingReviewModal } from "./OnboardingReviewModal";

const WEEK_DAYS = [
  { num: 1, short: "M", label: "Mon" },
  { num: 2, short: "T", label: "Tue" },
  { num: 3, short: "W", label: "Wed" },
  { num: 4, short: "T", label: "Thu" },
  { num: 5, short: "F", label: "Fri" },
  { num: 6, short: "S", label: "Sat" },
  { num: 7, short: "S", label: "Sun" },
] as const;

interface Client360Response {
  client: {
    id: string;
    full_name: string;
    email: string;
    avatar_url?: string | null;
    is_active?: boolean;
    sex?: string | null;
    goal_summary: string | null;
    program_current_week?: number;
    program_total_weeks?: number;
    program_start_date?: string | null;
  };
  assignments: Array<{
    id: string;
    schema_id: string;
    title: string;
    schedule_days: number[] | null;
    schedule_weeks?: number[] | null;
    is_active: boolean;
  }>;
  checkinAssignments?: Array<{ id: string; template_id: string; cadence: string; title: string }>;
  recentSessions: Array<{ id: string; routine_title: string; status: string; started_at: string; duration_seconds: number | null }>;
  habits: Array<{ id: string; title: string; icon_key?: string; target_value: string; unit: string; completed_last_7d: number }>;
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
  latestOnboarding?: {
    id: string;
    status: "pending" | "completed";
    responses: Record<string, unknown>;
    waiver_accepted: boolean;
    signed_name: string | null;
    signed_date: string | null;
    has_ai_plan: boolean;
    completed_at: string | null;
    created_at: string;
  } | null;
}

export function TrainerClient360Page() {
  const { clientId } = useParams();
  const qc = useQueryClient();
  const [noteBody, setNoteBody] = useState("");
  const [habitTitle, setHabitTitle] = useState("");
  const [habitTarget, setHabitTarget] = useState("10");
  const [habitUnit, setHabitUnit] = useState("min");
  const [selectedSchemaId, setSelectedSchemaId] = useState("");
  const [newAssignDays, setNewAssignDays] = useState<number[]>([]);
  const [newAssignWeeks, setNewAssignWeeks] = useState<number[]>([]);
  const [viewingWeek, setViewingWeek] = useState<number | "all">("all");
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

  const { data: goalTemplatesData } = useQuery({
    queryKey: ["trainer-goal-categories"],
    queryFn: () =>
      apiFetch<{
        categories: Array<{ id: string; name: string; icon_key: string }>;
        habitTemplates: Array<{
          id: string;
          title: string;
          icon_key: string;
          target_value: string | number;
          unit: string;
          frequency: string;
          default_coach_cue: string | null;
          category_name: string | null;
        }>;
      }>("/api/trainer/goal-categories"),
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
    mutationFn: (override?: {
      title: string;
      targetValue: number;
      unit: string;
      iconKey?: string;
      frequency?: string;
      coachNote?: string | null;
    }) =>
      apiFetch(`/api/trainer/clients/${clientId}/habits`, {
        method: "POST",
        body: JSON.stringify(
          override
            ? {
                title: override.title,
                targetValue: override.targetValue,
                unit: override.unit,
                iconKey: override.iconKey || "check_circle",
                frequency: override.frequency || "daily",
                coachNote: override.coachNote ?? undefined,
              }
            : {
                title: habitTitle,
                targetValue: Number(habitTarget || 1),
                unit: habitUnit,
              }
        ),
      }),
    onSuccess: (_res, vars) => {
      if (!vars) setHabitTitle("");
      qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] });
    },
  });

  const removeHabit = useMutation({
    mutationFn: (habitId: string) =>
      apiFetch(`/api/trainer/clients/${clientId}/habits/${habitId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] }),
  });

  const saveAssignments = useMutation({
    mutationFn: (
      nextList: Array<{ schemaId: string; scheduleDays?: number[]; scheduleWeeks?: number[]; sortOrder: number }>
    ) =>
      apiFetch(`/api/trainer/clients/${clientId}/assignments`, {
        method: "PUT",
        body: JSON.stringify({ assignments: nextList }),
      }),
    onSuccess: () => {
      setSelectedSchemaId("");
      setNewAssignDays([]);
      setNewAssignWeeks([]);
      qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] });
      qc.invalidateQueries({ queryKey: ["trainer-schemas"] });
    },
  });

  const cloneAndAssignSchema = useMutation({
    mutationFn: () => {
      const base = (schemasData?.schemas ?? []).find((s) => s.id === selectedSchemaId);
      if (!base || !data?.client) throw new Error("Select a workout plan first");
      const effectiveWeeks =
        newAssignWeeks.length > 0
          ? newAssignWeeks
          : typeof viewingWeek === "number"
            ? [viewingWeek]
            : [];
      return apiFetch<{ id: string; title: string }>(`/api/trainer/schemas/${base.id}/duplicate`, {
        method: "POST",
        body: JSON.stringify({
          title: `${base.title} — ${data.client.full_name}`,
          assignClientId: data.client.id,
          scheduleDays: newAssignDays.length > 0 ? newAssignDays : undefined,
          scheduleWeeks: effectiveWeeks.length > 0 ? effectiveWeeks : undefined,
        }),
      });
    },
    onSuccess: () => {
      setSelectedSchemaId("");
      setNewAssignDays([]);
      setNewAssignWeeks([]);
      qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] });
      qc.invalidateQueries({ queryKey: ["trainer-schemas"] });
    },
  });

  const saveProgramSchedule = useMutation({
    mutationFn: (patch: { currentWeek?: number; totalWeeks?: number }) =>
      apiFetch(`/api/trainer/clients/${clientId}/program-schedule`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] });
    },
  });

  function activeAssignments() {
    return (data?.assignments ?? []).filter((a) => a.is_active);
  }

  function planAppliesToWeek(a: { schedule_weeks?: number[] | null }, week: number | "all") {
    if (week === "all") return true;
    const wks = a.schedule_weeks ?? [];
    return wks.length === 0 || wks.includes(week);
  }

  function handleAssignSchema() {
    if (!selectedSchemaId) return;
    const current = activeAssignments();
    const existingIdx = current.findIndex((a) => a.schema_id === selectedSchemaId);
    const effectiveWeeks =
      newAssignWeeks.length > 0
        ? newAssignWeeks
        : typeof viewingWeek === "number"
          ? [viewingWeek]
          : [];
    const next = current.map((a, idx) => ({
      schemaId: a.schema_id,
      scheduleDays: a.schedule_days?.length ? a.schedule_days : undefined,
      scheduleWeeks: a.schedule_weeks?.length ? a.schedule_weeks : undefined,
      sortOrder: idx,
    }));
    if (existingIdx >= 0) {
      if (newAssignDays.length > 0) {
        const mergedDays = Array.from(new Set([...(next[existingIdx].scheduleDays ?? []), ...newAssignDays])).sort(
          (a, b) => a - b
        );
        next[existingIdx].scheduleDays = mergedDays;
      }
      if (effectiveWeeks.length > 0) {
        const mergedWeeks = Array.from(
          new Set([...(next[existingIdx].scheduleWeeks ?? []), ...effectiveWeeks])
        ).sort((a, b) => a - b);
        next[existingIdx].scheduleWeeks = mergedWeeks;
      }
    } else {
      next.push({
        schemaId: selectedSchemaId,
        scheduleDays: newAssignDays.length > 0 ? [...newAssignDays].sort((a, b) => a - b) : undefined,
        scheduleWeeks: effectiveWeeks.length > 0 ? [...effectiveWeeks].sort((a, b) => a - b) : undefined,
        sortOrder: next.length,
      });
    }
    saveAssignments.mutate(next);
  }

  function toggleAssignmentDay(schemaId: string, dayNum: number | "any") {
    const current = activeAssignments();
    const next = current.map((a, idx) => {
      const days = [...(a.schedule_days ?? [])];
      const weeks = [...(a.schedule_weeks ?? [])];
      if (a.schema_id === schemaId) {
        if (dayNum === "any") {
          return {
            schemaId: a.schema_id,
            scheduleDays: undefined,
            scheduleWeeks: weeks.length ? weeks : undefined,
            sortOrder: idx,
          };
        }
        const has = days.includes(dayNum);
        const updated = has ? days.filter((d) => d !== dayNum) : [...days, dayNum].sort((x, y) => x - y);
        return {
          schemaId: a.schema_id,
          scheduleDays: updated.length ? updated : undefined,
          scheduleWeeks: weeks.length ? weeks : undefined,
          sortOrder: idx,
        };
      }
      return {
        schemaId: a.schema_id,
        scheduleDays: days.length ? days : undefined,
        scheduleWeeks: weeks.length ? weeks : undefined,
        sortOrder: idx,
      };
    });
    saveAssignments.mutate(next);
  }

  function toggleAssignmentWeek(schemaId: string, weekNum: number | "all") {
    const current = activeAssignments();
    const next = current.map((a, idx) => {
      const days = [...(a.schedule_days ?? [])];
      const weeks = [...(a.schedule_weeks ?? [])];
      if (a.schema_id === schemaId) {
        if (weekNum === "all") {
          return {
            schemaId: a.schema_id,
            scheduleDays: days.length ? days : undefined,
            scheduleWeeks: undefined,
            sortOrder: idx,
          };
        }
        const has = weeks.includes(weekNum);
        const updated = has ? weeks.filter((w) => w !== weekNum) : [...weeks, weekNum].sort((x, y) => x - y);
        return {
          schemaId: a.schema_id,
          scheduleDays: days.length ? days : undefined,
          scheduleWeeks: updated.length ? updated : undefined,
          sortOrder: idx,
        };
      }
      return {
        schemaId: a.schema_id,
        scheduleDays: days.length ? days : undefined,
        scheduleWeeks: weeks.length ? weeks : undefined,
        sortOrder: idx,
      };
    });
    saveAssignments.mutate(next);
  }

  function removeAssignment(schemaId: string) {
    const remaining = activeAssignments()
      .filter((a) => a.schema_id !== schemaId)
      .map((a, idx) => ({
        schemaId: a.schema_id,
        scheduleDays: a.schedule_days?.length ? a.schedule_days : undefined,
        scheduleWeeks: a.schedule_weeks?.length ? a.schedule_weeks : undefined,
        sortOrder: idx,
      }));
    saveAssignments.mutate(remaining);
  }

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

  const [checkinRemindMsg, setCheckinRemindMsg] = useState<string | null>(null);
  const sendCheckinReminder = useMutation({
    mutationFn: (assignmentId: string) =>
      apiFetch<{ ok: boolean; emailed: boolean; error?: string | null }>(
        `/api/trainer/clients/${clientId}/checkins/${assignmentId}/remind`,
        { method: "POST" }
      ),
    onSuccess: (res) => {
      setCheckinRemindMsg(
        res.emailed
          ? "Check-in reminder email sent to client!"
          : `Reminder recorded (${res.error || "email delivery not configured"}).`
      );
      setTimeout(() => setCheckinRemindMsg(null), 4000);
    },
  });

  const navigate = useNavigate();
  const [deleteClientOpen, setDeleteClientOpen] = useState(false);
  const [resetLinkResult, setResetLinkResult] = useState<{
    resetUrl: string;
    emailed: boolean;
    email: string;
  } | null>(null);
  const [copiedResetLink, setCopiedResetLink] = useState(false);
  const [onboardingLinkResult, setOnboardingLinkResult] = useState<{
    onboardingUrl: string;
    emailed: boolean;
  } | null>(null);
  const [copiedOnboardingLink, setCopiedOnboardingLink] = useState(false);
  const [reviewOnboardingId, setReviewOnboardingId] = useState<string | null>(null);

  const sendOnboardingForm = useMutation({
    mutationFn: () =>
      apiFetch<{ onboardingUrl: string; emailed?: boolean }>("/api/trainer/onboarding", {
        method: "POST",
        body: JSON.stringify({
          email: data!.client.email,
          fullName: data!.client.full_name,
          clientId: data!.client.id,
        }),
      }),
    onSuccess: (res) => {
      setCopiedOnboardingLink(false);
      setOnboardingLinkResult({ onboardingUrl: res.onboardingUrl, emailed: Boolean(res.emailed) });
      qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] });
      qc.invalidateQueries({ queryKey: ["trainer-onboarding-list"] });
    },
  });

  const updateClientSex = useMutation({
    mutationFn: (sex: "female" | "male" | null) =>
      apiFetch(`/api/trainer/clients/${clientId}/profile`, {
        method: "PATCH",
        body: JSON.stringify({ sex }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] }),
  });

  const toggleClientActive = useMutation({
    mutationFn: (isActive: boolean) =>
      apiFetch(`/api/trainer/clients/${clientId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] });
      qc.invalidateQueries({ queryKey: ["trainer-clients"] });
    },
  });

  const deleteClient = useMutation({
    mutationFn: () => apiFetch(`/api/trainer/clients/${clientId}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-clients"] });
      navigate("/admin/clients", { replace: true });
    },
  });

  const generatePasswordReset = useMutation({
    mutationFn: () =>
      apiFetch<{ resetUrl: string; emailed: boolean; email: string }>(
        `/api/trainer/clients/${clientId}/password-reset-link`,
        { method: "POST" }
      ),
    onSuccess: (res) => {
      setCopiedResetLink(false);
      setResetLinkResult(res);
    },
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
          <UserAvatar
            avatarUrl={data.client.avatar_url}
            fullName={data.client.full_name}
            sizeClass="w-11 h-11"
            textClass="text-sm"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">{data.client.full_name} — 360° Workspace</h1>
              {data.client.is_active === false && (
                <span className="px-2.5 py-0.5 rounded-full bg-destructive-tint text-destructive border border-destructive/30 text-xs font-semibold">
                  Deactivated
                </span>
              )}
            </div>
            <p className="text-sm text-on-surface-secondary">
              {data.client.email} {data.client.goal_summary ? `· ${data.client.goal_summary}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Client Figure / Sex preference for Muscle Heat Map & Demo Videos */}
          <div className="inline-flex items-center gap-1 bg-surface-card p-1 rounded-full border border-outline-subtle">
            {(["female", "male"] as const).map((g) => {
              const currentSex = (data.client.sex ?? "").toLowerCase();
              const selected = currentSex === g;
              return (
                <button
                  key={g}
                  type="button"
                  disabled={updateClientSex.isPending}
                  onClick={() => updateClientSex.mutate(g)}
                  title={`Use ${g} figure for muscle map & exercise demos`}
                  className={`h-8 px-3 rounded-full text-xs font-semibold capitalize inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    selected
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-secondary hover:text-on-surface"
                  }`}
                >
                  <Icon name={g} size={15} />
                  <span>{g}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={generatePasswordReset.isPending || data.client.is_active === false}
            onClick={() => generatePasswordReset.mutate()}
            title="Send or copy a password reset / setup link for this client"
            className="h-9 px-3.5 rounded-full bg-surface-card border border-outline-subtle hover:border-primary hover:text-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40"
          >
            <Icon name="key" size={16} />
            <span>{generatePasswordReset.isPending ? "Generating…" : "Reset Password"}</span>
          </button>

          <button
            type="button"
            disabled={toggleClientActive.isPending}
            onClick={() => toggleClientActive.mutate(data.client.is_active === false)}
            className={`h-9 px-4 rounded-full border text-xs font-semibold cursor-pointer transition-colors ${
              data.client.is_active === false
                ? "bg-success-tint border-success/30 text-success hover:bg-success hover:text-on-success"
                : "bg-surface-card border-outline-subtle text-on-surface-secondary hover:border-warning hover:text-warning"
            }`}
          >
            {data.client.is_active === false ? "Reactivate Client" : "Deactivate"}
          </button>

          <button
            type="button"
            onClick={() => setDeleteClientOpen(true)}
            className="h-9 px-3.5 rounded-full bg-surface-card border border-outline-subtle hover:border-destructive hover:text-destructive text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Icon name="delete_outline" size={16} />
            <span>Delete</span>
          </button>
        </div>
      </div>

      <ModalDialog
        open={Boolean(resetLinkResult)}
        onClose={() => setResetLinkResult(null)}
        title="Client Password Reset Link"
      >
        {resetLinkResult && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-on-surface-secondary leading-relaxed">
              {resetLinkResult.emailed ? (
                <>
                  We emailed a 60-minute password reset link to{" "}
                  <strong className="text-on-surface">{resetLinkResult.email}</strong>. You can also copy the link below directly.
                </>
              ) : (
                <>
                  Share this 60-minute one-time link with{" "}
                  <strong className="text-on-surface">{resetLinkResult.email}</strong> so they can set or reset their password.
                </>
              )}
            </p>
            <div className="flex gap-2">
              <input
                readOnly
                value={resetLinkResult.resetUrl}
                className="flex-1 min-w-0 w-full h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs font-mono text-on-surface-secondary"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(resetLinkResult.resetUrl);
                    setCopiedResetLink(true);
                  } catch {
                    // Best-effort clipboard
                  }
                }}
                className="h-10 px-4 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer shrink-0"
              >
                {copiedResetLink ? "Copied!" : "Copy Link"}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        open={deleteClientOpen}
        onClose={() => setDeleteClientOpen(false)}
        title="Permanently Delete Client?"
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-on-surface-secondary leading-relaxed">
            Permanently remove <strong className="text-on-surface">{data.client.full_name}</strong> ({data.client.email})
            and all their workouts, habits, check-ins, and logs? Use <strong>Deactivate</strong> instead if you only want
            to revoke access without deleting their records.
          </p>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => setDeleteClientOpen(false)}
              className="flex-1 h-11 rounded-full bg-surface-card-elevated border border-outline-subtle text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleteClient.isPending}
              onClick={() => deleteClient.mutate()}
              className="flex-1 h-11 rounded-full bg-destructive text-on-destructive text-sm font-semibold cursor-pointer"
            >
              {deleteClient.isPending ? "Deleting…" : "Delete Client"}
            </button>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={Boolean(onboardingLinkResult)}
        onClose={() => setOnboardingLinkResult(null)}
        title="Onboarding Questionnaire Sent"
      >
        {onboardingLinkResult && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-on-surface-secondary leading-relaxed">
              {onboardingLinkResult.emailed ? (
                <>
                  We emailed the onboarding questionnaire &amp; liability waiver to{" "}
                  <strong className="text-on-surface">{data.client.email}</strong>. You can also copy the link below:
                </>
              ) : (
                <>
                  Share this direct onboarding &amp; waiver link with{" "}
                  <strong className="text-on-surface">{data.client.full_name}</strong>:
                </>
              )}
            </p>
            <div className="flex gap-2">
              <input
                readOnly
                value={onboardingLinkResult.onboardingUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 w-full h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs font-mono text-on-surface-secondary"
              />
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(onboardingLinkResult.onboardingUrl);
                    setCopiedOnboardingLink(true);
                  } catch {
                    // Best-effort clipboard
                  }
                }}
                className="h-10 px-4 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer shrink-0"
              >
                {copiedOnboardingLink ? "Copied!" : "Copy Link"}
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      <OnboardingReviewModal
        onboardingId={reviewOnboardingId}
        onClose={() => setReviewOnboardingId(null)}
        onApplied={() => qc.invalidateQueries({ queryKey: ["trainer-client-360", clientId] })}
      />

      {/* Onboarding Questionnaire, Waiver & AI Plan Card */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5">
        {(() => {
          const ob = data.latestOnboarding;
          if (!ob) {
            return (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-primary-tint text-primary flex items-center justify-center shrink-0">
                    <Icon name="assignment" size={20} />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold">Client Onboarding Questionnaire &amp; Waiver</h2>
                    <p className="text-xs text-on-surface-secondary">
                      Collect goals, equipment, injuries, and a signed waiver — then build an AI Plan in one click.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={sendOnboardingForm.isPending}
                  onClick={() => sendOnboardingForm.mutate()}
                  className="h-9 px-4 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Icon name="send" size={15} />
                  <span>{sendOnboardingForm.isPending ? "Sending…" : "Onboard Client"}</span>
                </button>
              </div>
            );
          }

          if (ob.status !== "completed") {
            return (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-warning/15 text-warning flex items-center justify-center shrink-0">
                    <Icon name="hourglass_top" size={20} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold">Onboarding Form Sent</h2>
                      <span className="px-2 py-0.5 rounded-full bg-warning/15 text-warning text-[10px] font-semibold">
                        Awaiting Client
                      </span>
                    </div>
                    <p className="text-xs text-on-surface-secondary">
                      Sent on {new Date(ob.created_at).toLocaleDateString()} to {data.client.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={sendOnboardingForm.isPending}
                  onClick={() => sendOnboardingForm.mutate()}
                  className="h-9 px-4 rounded-full bg-primary-tint border border-primary-border text-primary hover:bg-primary hover:text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Icon name="send" size={15} />
                  <span>{sendOnboardingForm.isPending ? "Sending…" : "Resend / New Link"}</span>
                </button>
              </div>
            );
          }

          const r = (ob.responses ?? {}) as Record<string, unknown>;
          const reasons = Array.isArray(r.mainReasons)
            ? r.mainReasons.filter((x): x is string => typeof x === "string")
            : [];
          const injuries = Array.isArray(r.injuriesAreas)
            ? r.injuriesAreas.filter((x): x is string => typeof x === "string" && x.toLowerCase() !== "none")
            : [];
          const hasInjury =
            injuries.length > 0 ||
            (typeof r.injuriesDetails === "string" && r.injuriesDetails.trim().length > 0) ||
            (typeof r.medicalConditions === "string" && r.medicalConditions.trim().length > 0);

          return (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Icon name="assignment_turned_in" size={18} className="text-success" />
                  <h2 className="text-sm font-bold">Onboarding Intake Completed</h2>
                  {ob.waiver_accepted && (
                    <span className="px-2 py-0.5 rounded-full bg-success-tint text-success text-[10px] font-semibold">
                      Waiver Signed {ob.signed_date ? `· ${ob.signed_date}` : ""}
                    </span>
                  )}
                  {hasInjury ? (
                    <span className="px-2 py-0.5 rounded-full bg-warning/15 border border-warning/35 text-warning text-[10px] font-semibold">
                      Injuries: {injuries.length > 0 ? injuries.join(", ") : "See details"}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full bg-surface-card-elevated text-on-surface-secondary text-[10px] font-semibold">
                      No injuries reported
                    </span>
                  )}
                </div>
                <div className="text-xs text-on-surface-secondary flex flex-wrap gap-x-3 gap-y-1">
                  {reasons.length > 0 && <span>Goals: <strong className="text-on-surface">{reasons.join(", ")}</strong></span>}
                  {typeof r.equipmentAccess === "string" && <span>Equipment: <strong className="text-on-surface">{r.equipmentAccess.split("(")[0].trim()}</strong></span>}
                  {Boolean(r.daysPerWeek) && <span>Schedule: <strong className="text-on-surface">{String(r.daysPerWeek)}d/wk · {String(r.sessionMinutes ?? 45)}m</strong></span>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setReviewOnboardingId(ob.id)}
                  className="h-9 px-3.5 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Icon name="visibility" size={15} />
                  <span>View Intake &amp; Waiver</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReviewOnboardingId(ob.id)}
                  className="h-9 px-4 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Icon name="auto_awesome" size={15} />
                  <span>AI Plan</span>
                </button>
              </div>
            </div>
          );
        })()}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 8 cols: Assigned Programs, Habits & Sessions */}
        <div className="lg:col-span-8 flex flex-col gap-5">
          <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
            {(() => {
              const totalWeeks = Math.max(
                data.client.program_total_weeks ?? 4,
                ...activeAssignments().flatMap((a) => a.schedule_weeks ?? [1])
              );
              const currentWeek = data.client.program_current_week ?? 1;
              const weekNums = Array.from({ length: totalWeeks }, (_, idx) => idx + 1);
              const visibleAssignments = activeAssignments().filter((a) => planAppliesToWeek(a, viewingWeek));

              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold">Weekly &amp; Multi-Week Workout Planner</h2>
                      <p className="text-xs text-on-surface-secondary">
                        Schedule plans by day of week (Mon–Sun) and program week (Week 1, 2, 3…) for {data.client.full_name}.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-on-surface-secondary bg-surface-card-elevated border border-outline-subtle rounded-full pl-3 pr-2 py-1">
                        <span className="font-medium">Active:</span>
                        <select
                          aria-label="Client's active program week"
                          value={currentWeek}
                          disabled={saveProgramSchedule.isPending}
                          onChange={(e) =>
                            saveProgramSchedule.mutate({ currentWeek: Number(e.target.value) })
                          }
                          className="bg-transparent text-primary font-bold text-xs focus:outline-none cursor-pointer"
                        >
                          {weekNums.map((w) => (
                            <option key={w} value={w} className="bg-surface-card text-on-surface">
                              Week {w}
                            </option>
                          ))}
                        </select>
                      </label>
                      <span className="text-xs text-on-surface-muted tabular-nums">
                        {activeAssignments().length} plans
                      </span>
                    </div>
                  </div>

                  {/* Week Schedule Tabs (All Weeks | Week 1 | Week 2 | Week 3 | ... + Add Week) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted mr-1">
                      Week Schedule:
                    </span>
                    <button
                      type="button"
                      onClick={() => setViewingWeek("all")}
                      className={`h-7 px-3 rounded-full text-xs font-semibold cursor-pointer transition-colors border ${
                        viewingWeek === "all"
                          ? "bg-primary border-primary text-on-primary"
                          : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary hover:text-on-surface"
                      }`}
                    >
                      All Weeks
                    </button>
                    {weekNums.map((w) => {
                      const active = viewingWeek === w;
                      const isCurrent = currentWeek === w;
                      return (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setViewingWeek(w)}
                          className={`h-7 px-3 rounded-full text-xs font-semibold cursor-pointer transition-colors border inline-flex items-center gap-1.5 ${
                            active
                              ? "bg-primary border-primary text-on-primary"
                              : isCurrent
                                ? "bg-primary-tint/60 border-primary-border text-primary"
                                : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary hover:text-on-surface"
                          }`}
                        >
                          <span>Week {w}</span>
                          {isCurrent && (
                            <span
                              title="Client's current active week"
                              className={`w-1.5 h-1.5 rounded-full ${active ? "bg-on-primary" : "bg-primary"}`}
                            />
                          )}
                        </button>
                      );
                    })}
                    {totalWeeks < 16 && (
                      <button
                        type="button"
                        disabled={saveProgramSchedule.isPending}
                        onClick={() => saveProgramSchedule.mutate({ totalWeeks: totalWeeks + 1 })}
                        className="h-7 px-2.5 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-dashed border-outline text-xs font-semibold text-primary inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Icon name="add" size={14} />
                        <span>Week {totalWeeks + 1}</span>
                      </button>
                    )}
                  </div>

                  {/* Mon–Sun Visual Weekly Schedule Strip (Filtered by selected Week) */}
                  <div className="grid grid-cols-7 gap-1.5">
                    {WEEK_DAYS.map((day) => {
                      const dayPlans = visibleAssignments.filter((a) => (a.schedule_days ?? []).includes(day.num));
                      return (
                        <div
                          key={day.num}
                          className={`rounded-xl p-2 border flex flex-col gap-1 min-h-[76px] ${
                            dayPlans.length > 0
                              ? "bg-primary-tint/35 border-primary-border"
                              : "bg-surface-card-elevated/60 border-outline-subtle"
                          }`}
                        >
                          <span
                            className={`text-[10px] font-bold uppercase tracking-wider ${
                              dayPlans.length > 0 ? "text-primary" : "text-on-surface-muted"
                            }`}
                          >
                            {day.label}
                          </span>
                          {dayPlans.length === 0 ? (
                            <span className="text-[10px] text-on-surface-muted mt-auto">Rest</span>
                          ) : (
                            <div className="flex flex-col gap-1">
                              {dayPlans.map((p) => (
                                <span
                                  key={p.id}
                                  title={p.title}
                                  className="text-[10px] leading-tight font-semibold text-on-surface bg-surface-card/90 rounded-md px-1.5 py-1 line-clamp-2"
                                >
                                  {p.title.replace(/^Session \d+\s*[—-]\s*/i, "")}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Assigned Plans with Per-Plan Mon-Sun Day Toggles + Week 1..N Toggles */}
                  <div className="flex flex-col gap-2">
                    {visibleAssignments.map((a) => {
                      const wks = a.schedule_weeks ?? [];
                      return (
                        <div
                          key={a.id}
                          className="rounded-2xl bg-surface-card-elevated border border-outline-subtle p-3 flex flex-col gap-2.5"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <span className="text-sm font-semibold truncate">{a.title}</span>
                            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                              <div className="flex items-center gap-1 flex-wrap">
                                <button
                                  type="button"
                                  disabled={saveAssignments.isPending}
                                  onClick={() => toggleAssignmentDay(a.schema_id, "any")}
                                  title="Any day — let the client choose which day to do this workout"
                                  className={`h-7 px-2.5 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                                    (a.schedule_days ?? []).length === 0
                                      ? "bg-primary text-on-primary"
                                      : "bg-surface-card border border-outline-subtle text-on-surface-muted hover:border-primary hover:text-on-surface"
                                  }`}
                                >
                                  Any
                                </button>
                                {WEEK_DAYS.map((day) => {
                                  const scheduled = (a.schedule_days ?? []).includes(day.num);
                                  return (
                                    <button
                                      key={day.num}
                                      type="button"
                                      disabled={saveAssignments.isPending}
                                      onClick={() => toggleAssignmentDay(a.schema_id, day.num)}
                                      title={`${scheduled ? "Remove from" : "Schedule on"} ${day.label}`}
                                      className={`w-7 h-7 rounded-full text-[11px] font-bold cursor-pointer transition-colors ${
                                        scheduled
                                          ? "bg-primary text-on-primary"
                                          : "bg-surface-card border border-outline-subtle text-on-surface-muted hover:border-primary hover:text-on-surface"
                                      }`}
                                    >
                                      {day.short}
                                    </button>
                                  );
                                })}
                              </div>
                              <button
                                type="button"
                                disabled={saveAssignments.isPending}
                                onClick={() => removeAssignment(a.schema_id)}
                                aria-label={`Unassign ${a.title}`}
                                className="w-7 h-7 rounded-full hover:bg-destructive-tint text-on-surface-muted hover:text-destructive flex items-center justify-center cursor-pointer"
                              >
                                <Icon name="close" size={15} />
                              </button>
                            </div>
                          </div>

                          {/* Per-Plan Program Week Schedule Toggles */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-outline-subtle/70">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-on-surface-muted mr-1">
                              Weeks:
                            </span>
                            <button
                              type="button"
                              disabled={saveAssignments.isPending}
                              onClick={() => toggleAssignmentWeek(a.schema_id, "all")}
                              className={`h-6 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                                wks.length === 0
                                  ? "bg-primary text-on-primary"
                                  : "bg-surface-card border border-outline-subtle text-on-surface-muted hover:border-primary hover:text-on-surface"
                              }`}
                            >
                              Every Week
                            </button>
                            {weekNums.map((w) => {
                              const scheduled = wks.includes(w);
                              return (
                                <button
                                  key={w}
                                  type="button"
                                  disabled={saveAssignments.isPending}
                                  onClick={() => toggleAssignmentWeek(a.schema_id, w)}
                                  className={`h-6 px-2.5 rounded-full text-[11px] font-bold tabular-nums cursor-pointer transition-colors ${
                                    scheduled
                                      ? "bg-primary text-on-primary"
                                      : "bg-surface-card border border-outline-subtle text-on-surface-muted hover:border-primary hover:text-on-surface"
                                  }`}
                                >
                                  W{w}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                    {visibleAssignments.length === 0 && (
                      <p className="text-xs text-on-surface-muted">
                        {activeAssignments().length === 0
                          ? "No workout plans assigned yet. Pick a plan below to schedule it."
                          : `No plans scheduled specifically for Week ${viewingWeek} yet. Pick a plan below or assign an existing plan to W${viewingWeek}.`}
                      </p>
                    )}
                  </div>

                  {/* Assign New Plan + Optional Day & Week Picker */}
                  <div className="flex flex-col gap-2.5 pt-2 border-t border-outline-subtle">
                    <div className="flex flex-wrap gap-2">
                      <select
                        value={selectedSchemaId}
                        onChange={(e) => setSelectedSchemaId(e.target.value)}
                        className="flex-1 min-w-[200px] h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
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
                        disabled={!selectedSchemaId || cloneAndAssignSchema.isPending || saveAssignments.isPending}
                        onClick={() => cloneAndAssignSchema.mutate()}
                        title={`Create a personal copy named for ${data.client.full_name} and assign it`}
                        className="h-10 px-4 rounded-full bg-primary disabled:opacity-50 text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Icon name="content_copy" size={14} />
                        <span>
                          {cloneAndAssignSchema.isPending
                            ? "Copying…"
                            : `Copy & Assign for ${data.client.full_name.split(" ")[0]}`}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={!selectedSchemaId || saveAssignments.isPending || cloneAndAssignSchema.isPending}
                        onClick={handleAssignSchema}
                        title="Assign the shared workout plan without making a separate copy"
                        className="h-10 px-3.5 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-primary disabled:opacity-50 text-on-surface text-xs font-semibold cursor-pointer"
                      >
                        {typeof viewingWeek === "number" && newAssignWeeks.length === 0
                          ? `Assign Shared (W${viewingWeek})`
                          : "Assign Shared"}
                      </button>
                    </div>
                    {selectedSchemaId && (
                      <div className="flex flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-on-surface-muted mr-1">Schedule days:</span>
                          <button
                            type="button"
                            onClick={() => setNewAssignDays([])}
                            title="Wildcard — client can choose their preferred day"
                            className={`h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                              newAssignDays.length === 0
                                ? "bg-primary text-on-primary"
                                : "bg-surface-input border border-outline-subtle text-on-surface-secondary"
                            }`}
                          >
                            Any Day
                          </button>
                          {WEEK_DAYS.map((day) => {
                            const active = newAssignDays.includes(day.num);
                            return (
                              <button
                                key={day.num}
                                type="button"
                                onClick={() =>
                                  setNewAssignDays((prev) =>
                                    active ? prev.filter((d) => d !== day.num) : [...prev, day.num]
                                  )
                                }
                                className={`h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                                  active
                                    ? "bg-primary text-on-primary"
                                    : "bg-surface-input border border-outline-subtle text-on-surface-secondary"
                                }`}
                              >
                                {day.label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-on-surface-muted mr-1">Program weeks:</span>
                          <button
                            type="button"
                            onClick={() => setNewAssignWeeks([])}
                            className={`h-7 px-2.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                              newAssignWeeks.length === 0
                                ? "bg-primary text-on-primary"
                                : "bg-surface-input border border-outline-subtle text-on-surface-secondary"
                            }`}
                          >
                            {typeof viewingWeek === "number" ? `Week ${viewingWeek} (Default)` : "Every Week"}
                          </button>
                          {weekNums.map((w) => {
                            const active = newAssignWeeks.includes(w);
                            return (
                              <button
                                key={w}
                                type="button"
                                onClick={() =>
                                  setNewAssignWeeks((prev) =>
                                    active ? prev.filter((x) => x !== w) : [...prev, w].sort((a, b) => a - b)
                                  )
                                }
                                className={`h-7 px-2.5 rounded-full text-[11px] font-semibold tabular-nums cursor-pointer ${
                                  active
                                    ? "bg-primary text-on-primary"
                                    : "bg-surface-input border border-outline-subtle text-on-surface-secondary"
                                }`}
                              >
                                Week {w}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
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
                    disabled={sendCheckinReminder.isPending}
                    onClick={() => sendCheckinReminder.mutate(a.id)}
                    title={`Send check-in reminder to ${data.client.full_name}`}
                    className="text-on-surface-secondary hover:text-primary inline-flex items-center gap-0.5 text-[11px] cursor-pointer"
                  >
                    <Icon name="notifications_active" size={14} />
                    <span>Remind</span>
                  </button>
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
              {checkinRemindMsg && (
                <div className="w-full text-xs text-primary font-medium">{checkinRemindMsg}</div>
              )}
              {(data.checkinAssignments?.length ?? 0) === 0 && (
                <span className="text-xs text-on-surface-muted">
                  Uses your default Post Workout Check In automatically after finished workouts.
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={selectedCheckinId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSelectedCheckinId(nextId);
                  const tpl = (checkinTemplatesData?.templates ?? []).find((t) => t.id === nextId) as
                    | { id: string; title: string; trigger_mode?: "post_workout" | "daily" | "weekly" }
                    | undefined;
                  if (tpl?.trigger_mode) {
                    setCheckinCadence(tpl.trigger_mode);
                  }
                }}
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
            {data.habits.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-2.5">
                {data.habits.map((h) => (
                  <div
                    key={h.id}
                    className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-3.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-primary-tint text-primary flex items-center justify-center shrink-0">
                        <Icon name={h.icon_key || "check_circle"} size={17} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate">{h.title}</div>
                        <div className="text-xs text-on-surface-secondary tabular-nums">
                          Target: {Number(h.target_value)} {h.unit}/day
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2.5 py-1 rounded-full bg-primary-tint text-primary text-xs font-semibold tabular-nums">
                        {h.completed_last_7d}/7d
                      </span>
                      <button
                        type="button"
                        disabled={removeHabit.isPending}
                        onClick={() => removeHabit.mutate(h.id)}
                        title={`Remove ${h.title}`}
                        aria-label={`Remove ${h.title}`}
                        className="w-7 h-7 rounded-full hover:bg-destructive-tint text-on-surface-muted hover:text-destructive flex items-center justify-center cursor-pointer"
                      >
                        <Icon name="close" size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {(goalTemplatesData?.habitTemplates?.length ?? 0) > 0 && (
              <div className="flex flex-col gap-2 pt-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                  Quick-Assign Starter Goal Templates
                </span>
                <div className="flex flex-wrap gap-2">
                  {goalTemplatesData!.habitTemplates.map((tpl) => {
                    const alreadyAssigned = data.habits.some(
                      (h) => h.title.trim().toLowerCase() === tpl.title.trim().toLowerCase()
                    );
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        disabled={alreadyAssigned || addHabit.isPending}
                        onClick={() =>
                          addHabit.mutate({
                            title: tpl.title,
                            targetValue: Number(tpl.target_value) || 1,
                            unit: tpl.unit,
                            iconKey: tpl.icon_key,
                            frequency: tpl.frequency || "daily",
                            coachNote: tpl.default_coach_cue,
                          })
                        }
                        title={tpl.default_coach_cue || `Assign ${tpl.title}`}
                        className={`px-3 py-1.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                          alreadyAssigned
                            ? "bg-success-tint/60 border-success/30 text-success cursor-default"
                            : "bg-surface-card-elevated border-outline-subtle hover:border-primary hover:text-primary cursor-pointer"
                        }`}
                      >
                        <Icon name={alreadyAssigned ? "check" : tpl.icon_key || "add"} size={14} />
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

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (habitTitle.trim()) addHabit.mutate(undefined);
              }}
              className="grid sm:grid-cols-4 gap-2 pt-1 border-t border-outline-subtle"
            >
              <input
                placeholder="Custom habit (e.g. Mobility)"
                value={habitTitle}
                onChange={(e) => setHabitTitle(e.target.value)}
                className="sm:col-span-2 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
              <input
                type="number"
                step="any"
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
                  disabled={addHabit.isPending}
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

        {/* Right 4 cols: Live Trainer Notes Composer */}
        <aside className="lg:col-span-4 bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4 self-start">
          <h2 className="text-lg font-semibold">Trainer Notes &amp; Updates</h2>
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
