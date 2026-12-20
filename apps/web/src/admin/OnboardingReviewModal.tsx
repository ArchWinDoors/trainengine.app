import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { ApiError, apiFetch } from "../lib/api";

const DAY_LABELS: Record<number, string> = {
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
  7: "Sun",
};

export interface AiPlanExercise {
  exerciseId: string;
  exerciseName: string;
  prescribedSets: number;
  repRangeLabel: string;
  rirTarget: string;
  restSeconds: number;
  coachCue: string;
}

export interface AiPlanSection {
  title: string;
  sectionType: "regular" | "superset" | "circuit";
  sectionNotes?: string;
  exercises: AiPlanExercise[];
}

export interface AiPlanSession {
  title: string;
  suggestedDays: number[];
  workoutNotes: string;
  sections: AiPlanSection[];
}

export interface AiOnboardingPlan {
  programSummary: string;
  injurySafetyNotes: string;
  recommendedNutrition?: {
    calories?: number | null;
    proteinG?: number | null;
    carbsG?: number | null;
    fatG?: number | null;
    rationale?: string;
  };
  sessions: AiPlanSession[];
}

interface OnboardingDetailResponse {
  aiConfigured: boolean;
  request: {
    id: string;
    client_id: string | null;
    linked_client_name: string | null;
    email: string;
    full_name: string | null;
    status: "pending" | "completed";
    responses: Record<string, unknown>;
    waiver_accepted: boolean;
    signed_name: string | null;
    signed_date: string | null;
    signature_data: string | null;
    ai_plan: AiOnboardingPlan | null;
    ai_generated_at: string | null;
    completed_at: string | null;
    created_at: string;
  };
}

function asStringArray(val: unknown): string[] {
  return Array.isArray(val) ? val.filter((v): v is string => typeof v === "string" && v.trim().length > 0) : [];
}

function asString(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

export function OnboardingReviewModal({
  onboardingId,
  onClose,
  onApplied,
}: {
  onboardingId: string | null;
  onClose: () => void;
  onApplied?: () => void;
}) {
  const qc = useQueryClient();
  const [trainerNotes, setTrainerNotes] = useState("");
  const [selectedSessionIndexes, setSelectedSessionIndexes] = useState<number[]>([]);
  const [assignToClient, setAssignToClient] = useState(true);
  const [applyNutritionTargets, setApplyNutritionTargets] = useState(true);
  const [applySuccess, setApplySuccess] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["trainer-onboarding-detail", onboardingId],
    queryFn: () => apiFetch<OnboardingDetailResponse>(`/api/trainer/onboarding/${onboardingId}`),
    enabled: Boolean(onboardingId),
  });

  const req = data?.request;
  const aiPlan = req?.ai_plan ?? null;

  useEffect(() => {
    setApplySuccess(null);
    setAiError(null);
    setTrainerNotes("");
  }, [onboardingId]);

  useEffect(() => {
    if (aiPlan?.sessions?.length) {
      setSelectedSessionIndexes(aiPlan.sessions.map((_, i) => i));
    } else {
      setSelectedSessionIndexes([]);
    }
  }, [aiPlan]);

  const generateAiPlan = useMutation({
    mutationFn: () =>
      apiFetch<{ aiPlan: AiOnboardingPlan; aiGeneratedAt: string }>(
        `/api/trainer/onboarding/${onboardingId}/ai-plan`,
        {
          method: "POST",
          body: JSON.stringify({ trainerNotes: trainerNotes.trim() || undefined }),
        }
      ),
    onMutate: () => {
      setAiError(null);
      setApplySuccess(null);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-onboarding-detail", onboardingId] });
      qc.invalidateQueries({ queryKey: ["trainer-onboarding-list"] });
    },
    onError: (err) => {
      setAiError(err instanceof ApiError ? err.message : "Failed to generate AI Plan.");
    },
  });

  const applyAiPlan = useMutation({
    mutationFn: () => {
      if (!aiPlan) throw new Error("No AI Plan to apply");
      const chosen = aiPlan.sessions.filter((_, idx) => selectedSessionIndexes.includes(idx));
      return apiFetch<{
        createdSchemas: Array<{ id: string; title: string }>;
        assignedCount: number;
        nutritionApplied: boolean;
      }>(`/api/trainer/onboarding/${onboardingId}/ai-plan/apply`, {
        method: "POST",
        body: JSON.stringify({
          sessions: chosen,
          assignToClient: Boolean(req?.client_id) && assignToClient,
          applyNutritionTargets:
            Boolean(req?.client_id) && applyNutritionTargets && Boolean(aiPlan.recommendedNutrition?.calories),
          recommendedNutrition: aiPlan.recommendedNutrition,
        }),
      });
    },
    onSuccess: (res) => {
      const parts = [`Saved ${res.createdSchemas.length} workout plan${res.createdSchemas.length === 1 ? "" : "s"}`];
      if (res.assignedCount > 0) parts.push(`assigned to client`);
      if (res.nutritionApplied) parts.push(`updated daily nutrition targets`);
      setApplySuccess(parts.join(" · ") + "!");
      qc.invalidateQueries({ queryKey: ["trainer-schemas"] });
      if (req?.client_id) {
        qc.invalidateQueries({ queryKey: ["trainer-client-360", req.client_id] });
      }
      onApplied?.();
    },
    onError: (err) => {
      setAiError(err instanceof ApiError ? err.message : "Could not save workout plans.");
    },
  });

  const r = (req?.responses ?? {}) as Record<string, unknown>;
  const injuriesAreas = asStringArray(r.injuriesAreas).filter((x) => x.toLowerCase() !== "none");
  const injuriesDetails = asString(r.injuriesDetails);
  const medicalConditions = asString(r.medicalConditions);
  const exercisesToAvoid = asString(r.exercisesToAvoid);
  const hasInjuryFlag =
    injuriesAreas.length > 0 || Boolean(injuriesDetails) || Boolean(medicalConditions) || Boolean(exercisesToAvoid);

  const mainReasons = asStringArray(r.mainReasons);
  const successLooksLike = asStringArray(r.successLooksLike);
  const targetFocusAreas = asStringArray(r.targetFocusAreas);
  const enjoyedActivities = asStringArray(r.enjoyedActivities);
  const pastChallenges = asStringArray(r.pastChallenges);

  return (
    <ModalDialog
      open={Boolean(onboardingId)}
      onClose={onClose}
      title={req ? `${req.full_name || req.email} — Onboarding Intake` : "Onboarding Intake"}
      maxWidthClass="max-w-3xl"
    >
      {isLoading || !req ? (
        <div className="py-10 text-center text-sm text-on-surface-muted">Loading onboarding details…</div>
      ) : (
        <div className="flex flex-col gap-5 max-h-[78vh] overflow-y-auto pr-1">
          {/* Status Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-outline-subtle">
            <div className="min-w-0">
              <div className="text-sm font-semibold">{req.full_name || "Prospect"}</div>
              <div className="text-xs text-on-surface-secondary">{req.email}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {req.status === "completed" ? (
                <span className="px-2.5 py-1 rounded-full bg-success-tint border border-success/30 text-success text-xs font-semibold">
                  Completed {req.completed_at ? new Date(req.completed_at).toLocaleDateString() : ""}
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-warning/15 border border-warning/35 text-warning text-xs font-semibold">
                  Pending Client Response
                </span>
              )}
              {req.client_id ? (
                <span className="px-2.5 py-1 rounded-full bg-primary-tint border border-primary-border text-primary text-xs font-semibold">
                  Linked Client
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-full bg-surface-card-elevated border border-outline-subtle text-on-surface-secondary text-xs font-semibold">
                  Prospect (Not Registered Yet)
                </span>
              )}
            </div>
          </div>

          {req.status !== "completed" ? (
            <div className="p-6 rounded-2xl bg-surface-card-elevated border border-outline-subtle text-center text-sm text-on-surface-secondary">
              This onboarding form has not been completed yet. Once submitted, all questionnaire answers, injuries,
              the signed liability waiver, and <strong className="text-on-surface">AI Plan</strong> generation will
              appear here.
            </div>
          ) : (
            <>
              {/* Injuries & Limitations Callout */}
              <div
                className={`p-4 rounded-2xl border space-y-2 ${
                  hasInjuryFlag
                    ? "bg-warning/10 border-warning/40"
                    : "bg-success-tint/60 border-success/30"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Icon
                    name={hasInjuryFlag ? "warning" : "verified_user"}
                    size={18}
                    className={hasInjuryFlag ? "text-warning" : "text-success"}
                  />
                  <h3 className={`text-sm font-bold ${hasInjuryFlag ? "text-warning" : "text-success"}`}>
                    {hasInjuryFlag ? "Injuries, Pain & Health Considerations" : "No Injuries or Limitations Reported"}
                  </h3>
                </div>
                {hasInjuryFlag && (
                  <div className="space-y-1.5 text-xs text-on-surface">
                    {injuriesAreas.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {injuriesAreas.map((area) => (
                          <span
                            key={area}
                            className="px-2.5 py-0.5 rounded-full bg-warning/20 text-warning font-semibold"
                          >
                            {area}
                          </span>
                        ))}
                      </div>
                    )}
                    {injuriesDetails && (
                      <p>
                        <strong className="text-on-surface-secondary">Details:</strong> {injuriesDetails}
                      </p>
                    )}
                    {medicalConditions && (
                      <p>
                        <strong className="text-on-surface-secondary">Medical / Meds:</strong> {medicalConditions}
                      </p>
                    )}
                    {exercisesToAvoid && (
                      <p>
                        <strong className="text-on-surface-secondary">Avoid / Dislikes:</strong> {exercisesToAvoid}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Intake Summary Cards */}
              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-2xl bg-surface-card-elevated border border-outline-subtle space-y-1.5">
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-on-surface-muted">
                    Fitness Experience
                  </div>
                  <div className="text-sm font-semibold">{asString(r.experienceLevel) || "—"}</div>
                  <div className="text-on-surface-secondary pt-1">
                    Schedule:{" "}
                    <strong className="text-on-surface">
                      {String(r.daysPerWeek ?? "—")} days/wk · {String(r.sessionMinutes ?? "—")} min
                    </strong>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-surface-card-elevated border border-outline-subtle space-y-1.5">
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-on-surface-muted">
                    Equipment Access
                  </div>
                  <div className="text-sm font-semibold leading-snug">{asString(r.equipmentAccess) || "—"}</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-surface-card-elevated border border-outline-subtle space-y-2">
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-on-surface-muted">
                    Main Reasons for Exercising
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {mainReasons.map((x) => (
                      <span
                        key={x}
                        className="px-2.5 py-0.5 rounded-full bg-primary-tint text-primary font-semibold"
                      >
                        {x}
                      </span>
                    ))}
                    {mainReasons.length === 0 && <span className="text-on-surface-muted">—</span>}
                  </div>
                  {asString(r.mainReasonsOther) && (
                    <p className="text-on-surface-secondary">Other: {asString(r.mainReasonsOther)}</p>
                  )}
                </div>

                <div className="p-3.5 rounded-2xl bg-surface-card-elevated border border-outline-subtle space-y-2">
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-on-surface-muted">
                    Target Focus Areas
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {targetFocusAreas.map((x) => (
                      <span
                        key={x}
                        className="px-2.5 py-0.5 rounded-full bg-surface-card border border-outline text-on-surface font-medium"
                      >
                        {x}
                      </span>
                    ))}
                    {targetFocusAreas.length === 0 && <span className="text-on-surface-muted">General / Full Body</span>}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-surface-card-elevated border border-outline-subtle space-y-2">
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-on-surface-muted">
                    What Success Looks Like
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {successLooksLike.map((x) => (
                      <span
                        key={x}
                        className="px-2.5 py-0.5 rounded-full bg-surface-card border border-outline text-on-surface-secondary"
                      >
                        {x}
                      </span>
                    ))}
                    {successLooksLike.length === 0 && <span className="text-on-surface-muted">—</span>}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-surface-card-elevated border border-outline-subtle space-y-2">
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-on-surface-muted">
                    Enjoyed Activities &amp; Past Challenges
                  </div>
                  {enjoyedActivities.length > 0 && (
                    <p className="text-on-surface-secondary">
                      <strong className="text-on-surface">Enjoys:</strong> {enjoyedActivities.join(", ")}
                    </p>
                  )}
                  {pastChallenges.length > 0 && (
                    <p className="text-on-surface-secondary">
                      <strong className="text-on-surface">Past blockers:</strong> {pastChallenges.join(", ")}
                      {asString(r.pastChallengesOther) ? ` (${asString(r.pastChallengesOther)})` : ""}
                    </p>
                  )}
                </div>
              </div>

              {/* Optional Stats / Notes */}
              {(r.age || r.sex || r.heightCm || r.currentWeightKg || r.goalWeightKg || asString(r.nutritionNotes) || asString(r.additionalNotes)) && (
                <div className="p-3.5 rounded-2xl bg-surface-card-elevated border border-outline-subtle text-xs space-y-1.5">
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-on-surface-muted">
                    Body Stats &amp; Coach Notes
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-on-surface">
                    {Boolean(r.age) && <span>Age: <strong>{String(r.age)}</strong></span>}
                    {Boolean(r.sex) && <span>Sex: <strong className="capitalize">{String(r.sex).replace(/_/g, " ")}</strong></span>}
                    {Boolean(r.heightCm) && <span>Height: <strong>{String(r.heightCm)} cm</strong></span>}
                    {Boolean(r.currentWeightKg) && <span>Current: <strong>{String(r.currentWeightKg)} kg</strong></span>}
                    {Boolean(r.goalWeightKg) && <span>Goal: <strong>{String(r.goalWeightKg)} kg</strong></span>}
                  </div>
                  {asString(r.nutritionNotes) && (
                    <p className="text-on-surface-secondary">
                      <strong className="text-on-surface">Dietary notes:</strong> {asString(r.nutritionNotes)}
                    </p>
                  )}
                  {asString(r.additionalNotes) && (
                    <p className="text-on-surface-secondary">
                      <strong className="text-on-surface">Additional notes:</strong> {asString(r.additionalNotes)}
                    </p>
                  )}
                </div>
              )}

              {/* Signed Liability Waiver & Finger Signature */}
              <div className="p-4 rounded-2xl bg-surface-card-elevated border border-outline-subtle space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon name="gavel" size={18} className="text-primary" />
                    <h3 className="text-sm font-bold">Signed Liability Waiver &amp; Agreement</h3>
                  </div>
                  {req.waiver_accepted && (
                    <span className="px-2.5 py-0.5 rounded-full bg-success-tint text-success text-[11px] font-semibold">
                      Accepted &amp; Signed
                    </span>
                  )}
                </div>
                <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-center">
                  {req.signature_data ? (
                    <div className="rounded-xl border border-outline bg-[#FAFAFB] p-2 flex items-center justify-center max-w-sm">
                      <img
                        src={req.signature_data}
                        alt={`Signature of ${req.signed_name || "client"}`}
                        className="max-h-24 w-auto object-contain"
                      />
                    </div>
                  ) : (
                    <div className="text-xs text-on-surface-muted">No signature image recorded.</div>
                  )}
                  <div className="text-xs space-y-1 sm:text-right">
                    <div className="text-on-surface-muted">Signed Name</div>
                    <div className="text-sm font-semibold">{req.signed_name || "—"}</div>
                    <div className="text-on-surface-muted pt-1">Date Signed</div>
                    <div className="font-mono text-xs">{req.signed_date || "—"}</div>
                  </div>
                </div>
              </div>

              {/* AI Plan Section */}
              <div className="p-4 rounded-2xl bg-primary-tint/40 border border-primary-border space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Icon name="auto_awesome" size={18} className="text-primary" />
                      <h3 className="text-base font-bold">AI Plan</h3>
                    </div>
                    <p className="text-xs text-on-surface-secondary mt-0.5">
                      Generates a tailored workout program strictly from your TrainEngine Exercise Library, respecting
                      goals, equipment, and injuries.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={generateAiPlan.isPending || !data?.aiConfigured}
                    onClick={() => generateAiPlan.mutate()}
                    className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <Icon name="auto_awesome" size={16} />
                    <span>
                      {generateAiPlan.isPending
                        ? "Building AI Plan…"
                        : aiPlan
                          ? "Regenerate AI Plan"
                          : "AI Plan"}
                    </span>
                  </button>
                </div>

                {!data?.aiConfigured && (
                  <p className="text-xs text-warning">
                    Configure <code>GEMINI_API_KEY</code> on the API server to enable AI Plan generation.
                  </p>
                )}

                <input
                  type="text"
                  value={trainerNotes}
                  onChange={(e) => setTrainerNotes(e.target.value)}
                  placeholder="Optional coach direction before generating (e.g. emphasize glutes, dumbbell-only, 45 min max)…"
                  className="w-full h-10 px-3.5 rounded-xl bg-surface-card border border-outline-subtle text-xs focus:border-primary focus:outline-none"
                />

                {aiError && (
                  <div className="p-3 rounded-xl bg-destructive-tint border border-destructive/40 text-destructive text-xs font-medium">
                    {aiError}
                  </div>
                )}

                {applySuccess && (
                  <div className="p-3 rounded-xl bg-success-tint border border-success/40 text-success text-xs font-semibold flex items-center gap-2">
                    <Icon name="check_circle" size={16} />
                    <span>{applySuccess}</span>
                  </div>
                )}

                {aiPlan && (
                  <div className="space-y-4 pt-1">
                    {aiPlan.programSummary && (
                      <div className="p-3.5 rounded-xl bg-surface-card border border-outline-subtle text-xs leading-relaxed">
                        <div className="font-bold text-on-surface mb-1">Program Overview</div>
                        <p className="text-on-surface-secondary">{aiPlan.programSummary}</p>
                        {aiPlan.injurySafetyNotes && (
                          <p className="text-warning mt-2">
                            <strong>Safety / Injury Notes:</strong> {aiPlan.injurySafetyNotes}
                          </p>
                        )}
                      </div>
                    )}

                    {aiPlan.recommendedNutrition?.calories && (
                      <div className="p-3.5 rounded-xl bg-surface-card border border-outline-subtle text-xs flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="font-bold text-on-surface">Suggested Daily Nutrition Targets</div>
                          <div className="flex flex-wrap gap-3 text-on-surface-secondary">
                            <span>
                              <strong className="text-on-surface">{aiPlan.recommendedNutrition.calories}</strong> kcal
                            </span>
                            {aiPlan.recommendedNutrition.proteinG && (
                              <span>
                                Protein: <strong className="text-macro-protein">{aiPlan.recommendedNutrition.proteinG}g</strong>
                              </span>
                            )}
                            {aiPlan.recommendedNutrition.carbsG && (
                              <span>
                                Carbs: <strong className="text-macro-carbs">{aiPlan.recommendedNutrition.carbsG}g</strong>
                              </span>
                            )}
                            {aiPlan.recommendedNutrition.fatG && (
                              <span>
                                Fat: <strong className="text-macro-fat">{aiPlan.recommendedNutrition.fatG}g</strong>
                              </span>
                            )}
                          </div>
                          {aiPlan.recommendedNutrition.rationale && (
                            <p className="text-on-surface-muted">{aiPlan.recommendedNutrition.rationale}</p>
                          )}
                        </div>
                        {req.client_id && (
                          <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                            <input
                              type="checkbox"
                              checked={applyNutritionTargets}
                              onChange={(e) => setApplyNutritionTargets(e.target.checked)}
                              className="w-4 h-4 accent-primary"
                            />
                            <span className="font-semibold">Apply targets</span>
                          </label>
                        )}
                      </div>
                    )}

                    <div className="space-y-3">
                      {aiPlan.sessions.map((session, sIdx) => {
                        const checked = selectedSessionIndexes.includes(sIdx);
                        return (
                          <div
                            key={`${session.title}-${sIdx}`}
                            className={`rounded-2xl bg-surface-card border p-4 space-y-3 transition-opacity ${
                              checked ? "border-primary/50" : "border-outline-subtle opacity-60"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <label className="flex items-start gap-2.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedSessionIndexes((prev) =>
                                      prev.includes(sIdx) ? prev.filter((i) => i !== sIdx) : [...prev, sIdx]
                                    )
                                  }
                                  className="mt-1 w-4 h-4 accent-primary shrink-0"
                                />
                                <div>
                                  <div className="text-sm font-bold">{session.title}</div>
                                  {session.workoutNotes && (
                                    <div className="text-xs text-on-surface-muted mt-0.5">{session.workoutNotes}</div>
                                  )}
                                </div>
                              </label>
                              {session.suggestedDays?.length > 0 && (
                                <div className="flex gap-1 shrink-0">
                                  {session.suggestedDays.map((d) => (
                                    <span
                                      key={d}
                                      className="px-2 py-0.5 rounded-full bg-primary-tint text-primary text-[10px] font-bold"
                                    >
                                      {DAY_LABELS[d] ?? `D${d}`}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>

                            {session.sections.map((sec, secIdx) => (
                              <div key={`${sec.title}-${secIdx}`} className="space-y-1.5 pl-6">
                                <div className="text-[11px] uppercase tracking-wider font-semibold text-on-surface-muted">
                                  {sec.title} {sec.sectionType !== "regular" ? `(${sec.sectionType})` : ""}
                                </div>
                                <div className="divide-y divide-outline-subtle rounded-xl border border-outline-subtle overflow-hidden bg-surface-card-elevated">
                                  {sec.exercises.map((ex, eIdx) => (
                                    <div
                                      key={`${ex.exerciseId}-${eIdx}`}
                                      className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                                    >
                                      <div className="min-w-0">
                                        <div className="font-semibold text-on-surface">{ex.exerciseName}</div>
                                        {ex.coachCue && (
                                          <div className="text-[11px] text-on-surface-muted">{ex.coachCue}</div>
                                        )}
                                      </div>
                                      <div className="text-on-surface-secondary font-mono text-[11px] shrink-0">
                                        {ex.prescribedSets}×{ex.repRangeLabel} · RIR {ex.rirTarget || "2"} · {ex.restSeconds}s
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-primary-border/60">
                      {req.client_id ? (
                        <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                          <input
                            type="checkbox"
                            checked={assignToClient}
                            onChange={(e) => setAssignToClient(e.target.checked)}
                            className="w-4 h-4 accent-primary"
                          />
                          <span>Also assign selected plans to {req.linked_client_name || req.full_name}</span>
                        </label>
                      ) : (
                        <span className="text-xs text-on-surface-muted">
                          Plans will be saved to your Workout Plans library ready to assign once they join.
                        </span>
                      )}

                      <button
                        type="button"
                        disabled={applyAiPlan.isPending || selectedSessionIndexes.length === 0}
                        onClick={() => applyAiPlan.mutate()}
                        className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <Icon name="check" size={16} />
                        <span>
                          {applyAiPlan.isPending
                            ? "Saving…"
                            : req.client_id && assignToClient
                              ? `Save ${selectedSessionIndexes.length} Plan${selectedSessionIndexes.length === 1 ? "" : "s"} & Assign`
                              : `Save ${selectedSessionIndexes.length} to Workout Plans`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </ModalDialog>
  );
}
