import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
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
    title: string;
    questions: CheckInQuestion[];
  }>;
  submissions: Array<{
    id: string;
    title: string;
    submitted_date: string;
    trainer_feedback: string | null;
  }>;
}

export function ClientCheckInPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [submittedMsg, setSubmittedMsg] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["client-checkins"],
    queryFn: () => apiFetch<CheckInsResponse>("/api/client/checkins"),
  });

  const activeTemplate = data?.assigned[0];

  const submitMutation = useMutation({
    mutationFn: () =>
      apiFetch(`/api/client/checkins/${activeTemplate!.template_id}/submit`, {
        method: "POST",
        body: JSON.stringify({ answers }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-home"] });
      qc.invalidateQueries({ queryKey: ["client-checkins"] });
      setSubmittedMsg("Check-in submitted! Your coach has been notified.");
    },
  });

  function setVal(id: string, val: unknown) {
    setAnswers((prev) => ({ ...prev, [id]: val }));
  }

  return (
    <div className="w-full max-w-xl mx-auto px-4 pt-5 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate("/app")}
          className="h-9 px-3.5 rounded-full bg-surface-card border border-outline-subtle text-sm inline-flex items-center gap-1 text-on-surface-secondary"
        >
          <Icon name="chevron_left" size={18} />
          <span>Home</span>
        </button>
        <span className="text-xs font-mono text-on-surface-muted">
          {new Date().toLocaleDateString()}
        </span>
      </div>

      {submittedMsg && (
        <div className="p-4 rounded-2xl bg-success-tint border border-success/30 text-success text-sm">
          {submittedMsg}
        </div>
      )}

      {activeTemplate ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitMutation.mutate();
          }}
          className="flex flex-col gap-3.5"
        >
          <div className="rounded-3xl bg-gradient-to-br from-header-gradient-start to-header-gradient-end p-6 text-on-primary">
            <span className="inline-block px-2.5 py-0.5 rounded-md bg-black/20 text-[11px] font-semibold uppercase tracking-wider mb-2">
              {activeTemplate.questions.length} QUESTIONS
            </span>
            <h1 className="text-2xl font-bold tracking-tight">{activeTemplate.title}</h1>
          </div>

          {activeTemplate.questions.map((q) => (
            <div
              key={q.id}
              className="bg-surface-card border border-outline-subtle rounded-2xl p-4 flex flex-col gap-3"
            >
              <label className="text-[15px] font-semibold text-on-surface">
                {q.order}. {q.label}{" "}
                {q.required && <span className="text-destructive">*</span>}
              </label>

              {q.type === "slider" && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between text-xs text-on-surface-secondary tabular-nums">
                    <span>1 (Low)</span>
                    <span className="text-base font-bold text-primary">
                      {Number(answers[q.id] ?? 5)} / 10
                    </span>
                    <span>10 (Max)</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={Number(answers[q.id] ?? 5)}
                    onChange={(e) => setVal(q.id, Number(e.target.value))}
                    className="w-full h-2 rounded-full cursor-pointer"
                  />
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
                      className="flex items-center gap-3 text-sm text-on-surface cursor-pointer"
                    >
                      <input
                        type="radio"
                        name={q.id}
                        checked={answers[q.id] === opt}
                        onChange={() => setVal(q.id, opt)}
                        className="w-4 h-4"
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
      ) : (
        <div className="bg-surface-card border border-outline-subtle rounded-2xl p-8 text-center text-sm text-on-surface-muted">
          No check-ins assigned yet.
        </div>
      )}
    </div>
  );
}
