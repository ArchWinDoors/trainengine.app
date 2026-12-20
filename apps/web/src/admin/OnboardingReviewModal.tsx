import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { useApp } from "../context/AppContext";
import { ApiError, apiFetch } from "../lib/api";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildPrintableOnboardingHtml(
  req: OnboardingDetailResponse["request"],
  brandName: string,
  autoPrint: boolean
): string {
  const r = (req.responses ?? {}) as Record<string, unknown>;
  const list = (val: unknown) =>
    Array.isArray(val) ? val.filter((v): v is string => typeof v === "string" && v.trim().length > 0) : [];
  const str = (val: unknown) => (typeof val === "string" ? val.trim() : "");

  const injuriesAreas = list(r.injuriesAreas).filter((x) => x.toLowerCase() !== "none");
  const injuriesDetails = str(r.injuriesDetails);
  const medicalConditions = str(r.medicalConditions);
  const exercisesToAvoid = str(r.exercisesToAvoid);
  const hasInjury =
    injuriesAreas.length > 0 || Boolean(injuriesDetails) || Boolean(medicalConditions) || Boolean(exercisesToAvoid);

  const row = (label: string, value: string) =>
    value
      ? `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`
      : "";

  const statsParts = [
    r.age ? `Age: ${r.age}` : "",
    r.sex ? `Sex: ${String(r.sex).replace(/_/g, " ")}` : "",
    r.heightCm ? `Height: ${r.heightCm} cm` : "",
    r.currentWeightKg ? `Current Weight: ${r.currentWeightKg} kg` : "",
    r.goalWeightKg ? `Goal Weight: ${r.goalWeightKg} kg` : "",
  ].filter(Boolean);

  const safeBrand = escapeHtml(brandName);
  const safeClientName = escapeHtml(req.full_name || req.signed_name || req.email);
  const submittedLabel = req.completed_at ? new Date(req.completed_at).toLocaleString() : req.signed_date || "—";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeBrand} — Onboarding &amp; Signed Waiver (${safeClientName})</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      background: #f4f4f5;
      color: #18181b;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      line-height: 1.5;
      font-size: 13px;
    }
    .toolbar {
      max-width: 820px;
      margin: 0 auto 16px;
      display: flex;
      justify-content: flex-end;
      gap: 10px;
    }
    .btn {
      appearance: none;
      border: 1px solid #d4d4d8;
      background: #18181b;
      color: #ffffff;
      font-weight: 600;
      font-size: 13px;
      padding: 9px 18px;
      border-radius: 999px;
      cursor: pointer;
    }
    .sheet {
      max-width: 820px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e4e4e7;
      border-radius: 14px;
      padding: 32px 36px;
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      border-bottom: 2px solid #18181b;
      padding-bottom: 14px;
      margin-bottom: 20px;
    }
    h1 { margin: 0; font-size: 20px; letter-spacing: -0.02em; }
    .sub { color: #52525b; font-size: 12px; margin-top: 3px; }
    .meta { text-align: right; font-size: 12px; color: #52525b; }
    h2 {
      margin: 22px 0 10px;
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #3f3f46;
      border-bottom: 1px solid #e4e4e7;
      padding-bottom: 5px;
    }
    .alert {
      border: 1px solid ${hasInjury ? "#f59e0b" : "#22c55e"};
      background: ${hasInjury ? "#fffbeb" : "#f0fdf4"};
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 14px;
    }
    .alert-title {
      font-weight: 700;
      color: ${hasInjury ? "#b45309" : "#15803d"};
      margin-bottom: 4px;
    }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    th, td {
      text-align: left;
      vertical-align: top;
      padding: 7px 10px;
      border-bottom: 1px solid #f4f4f5;
    }
    th { width: 32%; color: #52525b; font-weight: 600; }
    .waiver-box {
      background: #fafafa;
      border: 1px solid #e4e4e7;
      border-radius: 10px;
      padding: 14px 16px;
      font-size: 12px;
      color: #3f3f46;
    }
    .waiver-box p { margin: 0 0 8px; }
    .waiver-box p:last-child { margin-bottom: 0; }
    .sig-grid {
      display: grid;
      grid-template-columns: 1fr 220px;
      gap: 18px;
      align-items: center;
      margin-top: 14px;
      padding: 14px;
      border: 1px solid #e4e4e7;
      border-radius: 10px;
    }
    .sig-img-wrap {
      border: 1px dashed #d4d4d8;
      border-radius: 8px;
      background: #fafafb;
      padding: 8px;
      text-align: center;
    }
    .sig-img-wrap img { max-height: 92px; max-width: 100%; object-fit: contain; }
    .sig-meta div { margin-bottom: 6px; }
    .sig-label { font-size: 11px; text-transform: uppercase; color: #71717a; letter-spacing: 0.04em; }
    .sig-val { font-size: 14px; font-weight: 700; color: #18181b; }
    .footer {
      margin-top: 22px;
      padding-top: 10px;
      border-top: 1px solid #e4e4e7;
      font-size: 11px;
      color: #71717a;
      display: flex;
      justify-content: space-between;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .toolbar { display: none !important; }
      .sheet { border: none; border-radius: 0; padding: 0; max-width: none; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button class="btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="sheet">
    <header>
      <div>
        <h1>${safeBrand}</h1>
        <div class="sub">Client Onboarding Questionnaire &amp; Signed Liability Waiver</div>
      </div>
      <div class="meta">
        <div><strong>${safeClientName}</strong></div>
        <div>${escapeHtml(req.email)}</div>
        <div>Submitted: ${escapeHtml(submittedLabel)}</div>
      </div>
    </header>

    <div class="alert">
      <div class="alert-title">${hasInjury ? "Injuries, Pain & Health Considerations" : "No Injuries or Limitations Reported"}</div>
      ${
        hasInjury
          ? `<div>${[
              injuriesAreas.length ? `<strong>Areas:</strong> ${escapeHtml(injuriesAreas.join(", "))}` : "",
              injuriesDetails ? `<strong>Details:</strong> ${escapeHtml(injuriesDetails)}` : "",
              medicalConditions ? `<strong>Medical / Medications:</strong> ${escapeHtml(medicalConditions)}` : "",
              exercisesToAvoid ? `<strong>Exercises to Avoid:</strong> ${escapeHtml(exercisesToAvoid)}` : "",
            ]
              .filter(Boolean)
              .join("<br/>")}</div>`
          : `<div>Client indicated no current or recurring injuries or limitations.</div>`
      }
    </div>

    <h2>Questionnaire Responses</h2>
    <table>
      ${row("Fitness Experience", str(r.experienceLevel) || "—")}
      ${row("Weekly Schedule", `${r.daysPerWeek ?? "—"} days/week · ${r.sessionMinutes ?? "—"} min/session`)}
      ${row("Equipment Access", str(r.equipmentAccess) || "—")}
      ${row(
        "Main Reasons for Exercising",
        [...list(r.mainReasons), str(r.mainReasonsOther) ? `Other: ${str(r.mainReasonsOther)}` : ""].filter(Boolean).join(", ")
      )}
      ${row("What Success Looks Like", list(r.successLooksLike).join(", "))}
      ${row("Target Focus Areas", list(r.targetFocusAreas).join(", "))}
      ${row("Enjoyed Activities", list(r.enjoyedActivities).join(", "))}
      ${row(
        "Past Challenges",
        [...list(r.pastChallenges), str(r.pastChallengesOther) ? `Other: ${str(r.pastChallengesOther)}` : ""].filter(Boolean).join(", ")
      )}
      ${row("Body Stats", statsParts.join(" · "))}
      ${row("Dietary Notes / Allergies", str(r.nutritionNotes))}
      ${row("Additional Coach Notes", str(r.additionalNotes))}
    </table>

    <h2>Liability Waiver &amp; Training Agreement</h2>
    <div class="waiver-box">
      <p><strong>INFORMED CONSENT, ASSUMPTION OF RISK &amp; RELEASE OF LIABILITY — ${safeBrand}</strong></p>
      <p>1. <strong>Voluntary Participation &amp; Assumption of Risk:</strong> I understand that personal training, resistance training, cardiovascular conditioning, and physical exercise programs provided by <strong>${safeBrand}</strong> involve inherent physical risks, including but not limited to muscle strains, sprains, fatigue, cardiovascular stress, or accidental injury. I voluntarily choose to participate in these activities and assume full responsibility for all risks associated with my participation, whether in-person, remotely, or using digital training programs.</p>
      <p>2. <strong>Health &amp; Medical Disclosure:</strong> I confirm that the health, injury, and medical information I have disclosed in this onboarding form is complete and accurate to the best of my knowledge. I understand that my coach is not a licensed medical doctor and does not diagnose or treat medical conditions. I accept responsibility for consulting a qualified physician prior to beginning or modifying any exercise or nutrition program, especially if I have pre-existing health conditions, injuries, or feel pain, dizziness, or shortness of breath during training.</p>
      <p>3. <strong>Release &amp; Indemnification:</strong> To the fullest extent permitted by applicable law, I release, waive, and hold harmless <strong>${safeBrand}</strong>, its coaches, contractors, and affiliated platform providers from any claims, liabilities, or damages arising out of my participation in training sessions, workouts, or general nutrition guidance, except where prohibited by law.</p>
      <p>4. <strong>Privacy &amp; Coaching Records:</strong> I consent to <strong>${safeBrand}</strong> securely storing my onboarding answers, workout logs, progress check-ins, and signed agreement for the purpose of delivering personalized coaching services.</p>
    </div>

    <div class="sig-grid">
      <div class="sig-img-wrap">
        ${
          req.signature_data
            ? `<img src="${req.signature_data}" alt="Client Signature" />`
            : `<div style="padding:24px;color:#71717a;">No signature recorded</div>`
        }
      </div>
      <div class="sig-meta">
        <div>
          <div class="sig-label">Agreement Status</div>
          <div class="sig-val" style="color:#15803d;">${req.waiver_accepted ? "Accepted & Electronically Signed" : "Not Accepted"}</div>
        </div>
        <div>
          <div class="sig-label">Signed Name</div>
          <div class="sig-val">${escapeHtml(req.signed_name || "—")}</div>
        </div>
        <div>
          <div class="sig-label">Date Signed</div>
          <div class="sig-val">${escapeHtml(req.signed_date || "—")}</div>
        </div>
      </div>
    </div>

    <div class="footer">
      <span>Record ID: ${escapeHtml(req.id)}</span>
      <span>Generated via ${safeBrand}</span>
    </div>
  </div>
  ${autoPrint ? `<script>window.addEventListener("load", function(){ setTimeout(function(){ window.print(); }, 250); });</script>` : ""}
</body>
</html>`;
}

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
  const { tenant } = useApp();
  const brandName = tenant?.brandName ?? "TrainEngine";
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

  function buildFileSlug() {
    const cleanName = (req?.full_name || req?.signed_name || req?.email || "client")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const datePart = req?.signed_date || new Date().toISOString().slice(0, 10);
    return `Onboarding-Waiver-${cleanName}-${datePart}.html`;
  }

  function handleDownloadCopy() {
    if (!req) return;
    const html = buildPrintableOnboardingHtml(req, brandName, false);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = buildFileSlug();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handlePrintPdf() {
    if (!req) return;
    const html = buildPrintableOnboardingHtml(req, brandName, true);
    const win = window.open("", "_blank");
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
    } else {
      // Fallback if mobile browser blocks popups
      handleDownloadCopy();
    }
  }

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
                  <div className="flex flex-wrap items-center gap-1.5">
                    {req.waiver_accepted && (
                      <span className="px-2.5 py-0.5 rounded-full bg-success-tint text-success text-[11px] font-semibold">
                        Accepted &amp; Signed
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handlePrintPdf}
                      title="Open print-ready view to Save as PDF"
                      className="h-7 px-2.5 rounded-full bg-surface-card border border-outline-subtle hover:border-primary hover:text-primary text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Icon name="picture_as_pdf" size={14} />
                      <span>Print / PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadCopy}
                      title="Download a self-contained copy of the completed onboarding & signed waiver"
                      className="h-7 px-2.5 rounded-full bg-surface-card border border-outline-subtle hover:border-primary hover:text-primary text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Icon name="download" size={14} />
                      <span>Download Copy</span>
                    </button>
                  </div>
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
                                  disabled={Boolean(applySuccess) || applyAiPlan.isPending}
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedSessionIndexes((prev) =>
                                      prev.includes(sIdx) ? prev.filter((i) => i !== sIdx) : [...prev, sIdx]
                                    )
                                  }
                                  className="mt-1 w-4 h-4 accent-primary shrink-0 disabled:opacity-50"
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
                      {applySuccess ? (
                        <div className="flex items-center gap-2 text-xs font-semibold text-success">
                          <Icon name="check_circle" size={16} />
                          <span>{applySuccess}</span>
                        </div>
                      ) : req.client_id ? (
                        <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={applyAiPlan.isPending}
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

                      {applySuccess ? (
                        <button
                          type="button"
                          onClick={onClose}
                          className="h-10 px-5 rounded-full bg-success-tint border border-success/40 text-success hover:bg-success hover:text-on-success text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Icon name="check" size={16} />
                          <span>Saved — Close</span>
                        </button>
                      ) : (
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
                      )}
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
