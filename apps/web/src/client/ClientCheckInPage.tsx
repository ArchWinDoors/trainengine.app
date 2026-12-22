import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "../components/Icon";
import { apiFetch } from "../lib/api";

interface CheckInQuestion {
  id: string;
  order: number;
  label: string;
  type: "slider" | "boolean" | "radio" | "text";
  required?: boolean;
  options?: string[];
}

interface CheckInsResponse {
  assigned: Array<{
    assignment_id: string;
    template_id: string;
    cadence?: string;
    title: string;
    questions: CheckInQuestion[];
  }>;
  submissions: Array<{
    id: string;
    title: string;
    submitted_date: string;
    needs_attention?: boolean;
    trainer_feedback: string | null;
  }>;
}

const SLIDER_TICKS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export function ClientCheckInPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const sessionId = searchParams.get("sessionId");
  const requestedTemplateId = searchParams.get("templateId") || searchParams.get("template");
  const routineTitle = searchParams.get("routine");
  const durationParam = searchParams.get("duration");

  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(requestedTemplateId);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);
  const [validationErr, setValidationErr] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["client-checkins"],
    queryFn: () => apiFetch<CheckInsResponse>("/api/client/checkins"),
  });

  const assigned = data?.assigned ?? [];
  const activeTemplate =
    assigned.find((t) => t.template_id === selectedTemplateId) ?? assigned[0];

  // Pre-populate slider defaults to 5 when template loads so required sliders are valid even if untouched
  useEffect(() => {
    if (!activeTemplate) return;
    setAnswers((prev) => {
      const next = { ...prev };
      for (const q of activeTemplate.questions) {
        if (q.type === "slider" && next[q.id] === undefined) {
          next[q.id] = 5;
        }
      }
      return next;
    });
  }, [activeTemplate?.template_id]);

  const submitMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/client/checkins/${activeTemplate!.template_id}/submit`, {
        method: "POST",
        body: JSON.stringify({
          sessionId: sessionId || undefined,
          answers,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-home"] });
      qc.invalidateQueries({ queryKey: ["client-checkins"] });
      setValidationErr(null);
      setSubmittedMsg("Post-workout check-in submitted! Your coach can now review your session.");
    },
    onError: (err: Error) => setValidationErr(err.message),
  });

  function setVal(id: string, val: unknown) {
    setAnswers((prev) => ({ ...prev, [id]: val }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTemplate) return;
    for (const q of activeTemplate.questions) {
      if (!q.required) continue;
      const val = answers[q.id];
      if (val === undefined || val === null || (typeof val === "string" && !val.trim())) {
        setValidationErr(`Please answer question ${q.order}: "${q.label}"`);
        return;
      }
    }
    setValidationErr(null);
    submitMutation.mutate();
  }

  const todayFormatted = new Date()
    .toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    .toUpperCase();

  const durationMins = durationParam ? Math.max(1, Math.round(Number(durationParam) / 60)) : null;

  return (
    <div className="w-full max-w-xl mx-auto px-4 pt-5 pb-12 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate(sessionId ? "/app/workouts" : "/app")}
          className="h-9 px-3.5 rounded-full bg-surface-card border border-outline-subtle text-sm inline-flex items-center gap-1 text-on-surface-secondary hover:text-on-surface cursor-pointer"
        >
          <Icon name="chevron_left" size={18} />
          <span>{sessionId ? "Workouts" : "Home"}</span>
        </button>

        {sessionId && !submittedMsg && (
          <button
            type="button"
            onClick={() => navigate("/app/workouts")}
            className="h-9 px-4 rounded-full bg-surface-card border border-outline-subtle text-xs font-semibold text-on-surface-secondary hover:text-on-surface cursor-pointer"
          >
            Skip for now
          </button>
        )}
      </div>

      {sessionId && !submittedMsg && (
        <div className="px-4 py-3 rounded-2xl bg-primary-tint border border-primary-border text-primary text-xs sm:text-sm flex items-center gap-2.5">
          <Icon name="check_circle" size={18} />
          <span>
            <strong>{routineTitle || "Workout"}</strong> saved
            {durationMins ? ` (${durationMins} min)` : ""}! Share a quick check-in with your coach below.
          </span>
        </div>
      )}

      {submittedMsg && (
        <div className="p-4 rounded-2xl bg-success-tint border border-success/30 text-success text-sm flex flex-col gap-3">
          <div className="flex items-center gap-2 font-semibold">
            <Icon name="task_alt" size={20} />
            <span>{submittedMsg}</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => navigate("/app")}
              className="h-9 px-4 rounded-full bg-success text-on-success text-xs font-semibold cursor-pointer"
            >
              Back to Home
            </button>
            <button
              type="button"
              onClick={() => navigate("/app/workouts")}
              className="h-9 px-4 rounded-full bg-surface-card text-on-surface border border-outline-subtle text-xs font-semibold cursor-pointer"
            >
              View Workouts
            </button>
          </div>
        </div>
      )}

      {assigned.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {assigned.map((tpl) => (
            <button
              key={tpl.template_id}
              type="button"
              onClick={() => {
                setSelectedTemplateId(tpl.template_id);
                setSubmittedMsg(null);
              }}
              className={`h-8 px-3.5 rounded-full text-xs font-semibold shrink-0 cursor-pointer ${
                activeTemplate?.template_id === tpl.template_id
                  ? "bg-primary text-on-primary"
                  : "bg-surface-card border border-outline-subtle text-on-surface-secondary"
              }`}
            >
              {tpl.title}
            </button>
          ))}
        </div>
      )}

      {activeTemplate && !submittedMsg ? (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          {/* Branded Header Card matching mobile sheet aesthetic */}
          <div className="rounded-3xl bg-gradient-to-br from-header-gradient-start to-header-gradient-end p-6 text-on-primary flex flex-col gap-2">
            <h1 className="text-2xl font-bold tracking-tight">{activeTemplate.title}</h1>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-block px-2.5 py-0.5 rounded-md bg-black/20 text-[11px] font-semibold uppercase tracking-wider">
                {activeTemplate.questions.length} QUESTIONS
              </span>
              <span className="inline-block px-2.5 py-0.5 rounded-md bg-black/20 text-[11px] font-semibold uppercase tracking-wider font-mono">
                {todayFormatted}
              </span>
            </div>
          </div>

          {validationErr && (
            <div className="p-3.5 rounded-2xl bg-destructive-tint border border-destructive/40 text-destructive text-xs font-medium">
              {validationErr}
            </div>
          )}

          {activeTemplate.questions.map((q) => (
            <div
              key={q.id}
              className="bg-surface-card border border-outline-subtle rounded-2xl p-4 flex flex-col gap-3"
            >
              <label className="text-[15px] font-semibold text-on-surface">
                {q.order}. {q.label} {q.required && <span className="text-destructive">*</span>}
              </label>

              {q.type === "slider" && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs text-on-surface-secondary tabular-nums">
                    <span>Selected</span>
                    <span className="text-sm font-bold text-primary">
                      {Number(answers[q.id] ?? 5)} / 10
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    step={1}
                    value={Number(answers[q.id] ?? 5)}
                    onChange={(e) => setVal(q.id, Number(e.target.value))}
                    className="w-full h-2 rounded-full cursor-pointer accent-primary"
                  />
                  <div className="grid grid-cols-10 text-center text-[11px] text-on-surface-muted tabular-nums">
                    {SLIDER_TICKS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setVal(q.id, n)}
                        className={`py-0.5 rounded cursor-pointer ${
                          Number(answers[q.id] ?? 5) === n ? "text-primary font-bold" : ""
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {q.type === "boolean" && (
                <div className="inline-flex bg-surface-input rounded-xl p-1 border border-outline-subtle self-start">
                  {[
                    { label: "No", v: false },
                    { label: "Yes", v: true },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setVal(q.id, opt.v)}
                      className={`px-6 h-9 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                        answers[q.id] === opt.v
                          ? "bg-primary text-on-primary"
                          : "text-on-surface-secondary hover:text-on-surface"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              {q.type === "radio" && (
                <div className="flex flex-col gap-2">
                  {(q.options ?? ["Poor", "Good", "Excellent"]).map((opt) => (
                    <label
                      key={opt}
                      className="flex items-center gap-3 text-sm text-on-surface cursor-pointer py-1"
                    >
                      <input
                        type="radio"
                        name={q.id}
                        checked={answers[q.id] === opt}
                        onChange={() => setVal(q.id, opt)}
                        className="w-4 h-4 accent-primary"
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              )}

              {q.type === "text" && (
                <textarea
                  rows={2}
                  required={q.required}
                  value={String(answers[q.id] ?? "")}
                  onChange={(e) => setVal(q.id, e.target.value)}
                  placeholder="Enter your answer here"
                  className="w-full bg-surface-input border border-outline-subtle rounded-xl p-3 text-sm text-on-surface placeholder:text-on-surface-placeholder focus:outline-none focus:border-primary"
                />
              )}
            </div>
          ))}

          <button
            type="submit"
            disabled={submitMutation.isPending}
            className="w-full h-[52px] rounded-full bg-primary hover:bg-primary-hover text-on-primary font-semibold text-[15px] cursor-pointer"
          >
            {submitMutation.isPending ? "Submitting…" : "Submit Check-In"}
          </button>
        </form>
      ) : !activeTemplate ? (
        <div className="bg-surface-card border border-outline-subtle rounded-2xl p-8 text-center text-sm text-on-surface-muted">
          No check-ins assigned yet.
        </div>
      ) : null}

      {/* Recent Check-In History & Coach Feedback */}
      {(data?.submissions.length ?? 0) > 0 && (
        <section className="mt-4 flex flex-col gap-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-on-surface-muted">
            Recent Submissions
          </h2>
          {(data?.submissions ?? []).slice(0, 5).map((sub) => (
            <div
              key={sub.id}
              className="bg-surface-card border border-outline-subtle rounded-2xl p-4 flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-on-surface">{sub.title}</span>
                <span className="font-mono text-on-surface-muted">
                  {String(sub.submitted_date).slice(0, 10)}
                </span>
              </div>
              {sub.trainer_feedback ? (
                <div className="p-2.5 rounded-xl bg-primary-tint/50 border border-primary-border/40 text-xs text-on-surface-secondary">
                  <span className="font-semibold text-primary">Coach feedback: </span>
                  {sub.trainer_feedback}
                </div>
              ) : (
                <div className="text-xs text-on-surface-muted">Waiting for coach review</div>
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
