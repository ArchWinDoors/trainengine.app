import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { apiFetch } from "../lib/api";

interface CheckInQuestion {
  id: string;
  order: number;
  label: string;
  type: "slider" | "boolean" | "radio" | "text";
  required: boolean;
  options?: string[];
  flagAttentionOn?: {
    equals?: boolean | string;
    lte?: number;
    nonEmptyText?: boolean;
  };
}

interface CheckInTemplateRow {
  id: string;
  title: string;
  trigger_mode?: "post_workout" | "daily" | "weekly";
  reminder_enabled?: boolean;
  reminder_time?: string | null;
  questions: CheckInQuestion[];
  assigned_clients?: number;
  submission_count?: number;
}

export function TrainerCheckInsPage() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | "new" | null>(null);
  const [title, setTitle] = useState("");
  const [triggerMode, setTriggerMode] = useState<"post_workout" | "daily" | "weekly">("post_workout");
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderTime, setReminderTime] = useState("18:00");
  const [questions, setQuestions] = useState<CheckInQuestion[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["trainer-checkin-templates"],
    queryFn: () => apiFetch<{ templates: CheckInTemplateRow[] }>("/api/trainer/checkin-templates"),
  });

  const templates = data?.templates ?? [];

  useEffect(() => {
    if (selectedId === null && templates.length > 0) {
      loadTemplate(templates[0]);
    }
  }, [templates.length]);

  function loadTemplate(tpl: CheckInTemplateRow) {
    setSelectedId(tpl.id);
    setTitle(tpl.title);
    setTriggerMode(tpl.trigger_mode ?? "post_workout");
    setReminderEnabled(Boolean(tpl.reminder_enabled));
    setReminderTime(tpl.reminder_time || "18:00");
    setQuestions(
      (tpl.questions ?? []).map((q, idx) => ({
        ...q,
        order: idx + 1,
        required: Boolean(q.required),
      }))
    );
    setError(null);
  }

  function startNewTemplate() {
    setSelectedId("new");
    setTitle("Daily Check-In");
    setTriggerMode("daily");
    setReminderEnabled(true);
    setReminderTime("18:00");
    setQuestions([
      {
        id: `q_${Date.now()}`,
        order: 1,
        label: "How did your training feel overall this week?",
        type: "slider",
        required: true,
      },
      {
        id: `q_${Date.now() + 1}`,
        order: 2,
        label: "Any aches, pains, or recovery issues to flag?",
        type: "text",
        required: false,
        flagAttentionOn: { nonEmptyText: true },
      },
    ]);
    setError(null);
  }

  function addQuestion() {
    setQuestions((prev) => [
      ...prev,
      {
        id: `q_${Date.now()}_${prev.length + 1}`,
        order: prev.length + 1,
        label: "",
        type: "text",
        required: true,
      },
    ]);
  }

  function updateQuestion(idx: number, patch: Partial<CheckInQuestion>) {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== idx) return q;
        const next = { ...q, ...patch };
        if (patch.type === "radio" && (!next.options || next.options.length === 0)) {
          next.options = ["Poor", "Good", "Excellent"];
        }
        return next;
      })
    );
  }

  function moveQuestion(idx: number, dir: -1 | 1) {
    setQuestions((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy.map((q, i) => ({ ...q, order: i + 1 }));
    });
  }

  function removeQuestion(idx: number) {
    setQuestions((prev) =>
      prev.filter((_, i) => i !== idx).map((q, i) => ({ ...q, order: i + 1 }))
    );
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      const cleaned = questions.map((q, idx) => ({
        id: q.id || `q_${idx + 1}`,
        order: idx + 1,
        label: q.label.trim(),
        type: q.type,
        required: q.required,
        options:
          q.type === "radio"
            ? (q.options ?? ["Poor", "Good", "Excellent"]).map((o) => o.trim()).filter(Boolean)
            : undefined,
        flagAttentionOn: q.flagAttentionOn,
      }));
      const payload = {
        title: title.trim(),
        triggerMode,
        reminderEnabled: triggerMode === "daily" ? reminderEnabled : false,
        reminderTime: triggerMode === "daily" && reminderEnabled ? reminderTime : null,
        questions: cleaned,
      };
      if (selectedId && selectedId !== "new") {
        return apiFetch<{ template: CheckInTemplateRow }>(`/api/trainer/checkin-templates/${selectedId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<{ template: CheckInTemplateRow }>("/api/trainer/checkin-templates", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["trainer-checkin-templates"] });
      setSelectedId(res.template.id);
      setError(null);
      setNotice(`Saved "${res.template.title}"! Clients will see these updated questions immediately.`);
    },
    onError: (err: Error) => setError(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/trainer/checkin-templates/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["trainer-checkin-templates"] });
      setSelectedId(null);
      setNotice("Check-in template deleted.");
    },
    onError: (err: Error) => setError(err.message),
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Check-In Forms</h1>
          <p className="text-sm text-on-surface-secondary">
            Customize the Post Workout Check In shown automatically when clients finish a session, or create weekly check-in forms.
          </p>
        </div>
        <button
          type="button"
          onClick={startNewTemplate}
          className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <Icon name="add" size={18} />
          <span>New Check-In Form</span>
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-2xl bg-success-tint border border-success/30 text-success text-sm flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <Icon name="close" size={18} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 4 cols: Template List */}
        <div className="lg:col-span-4 flex flex-col gap-3">
          <div className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-2.5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-on-surface-muted px-1">
              Your Check-In Templates
            </h2>
            {isLoading && <p className="text-xs text-on-surface-muted p-2">Loading…</p>}
            {templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => loadTemplate(tpl)}
                className={`text-left p-3.5 rounded-2xl border transition-colors cursor-pointer ${
                  selectedId === tpl.id
                    ? "bg-primary-tint border-primary-border"
                    : "bg-surface-card-elevated border-outline-subtle hover:border-outline-strong"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-sm truncate">{tpl.title}</div>
                  <span className="px-2 py-0.5 rounded-full bg-surface-card border border-outline-subtle text-[10px] font-semibold uppercase tracking-wide text-primary shrink-0">
                    {(tpl.trigger_mode ?? "post_workout") === "post_workout"
                      ? "Post Workout"
                      : (tpl.trigger_mode ?? "post_workout") === "daily"
                        ? "Daily · Tasks"
                        : "Weekly · Tasks"}
                  </span>
                </div>
                <div className="text-xs text-on-surface-muted mt-1 tabular-nums">
                  {tpl.questions.length} questions · {tpl.submission_count ?? 0} submissions
                  {tpl.reminder_enabled && tpl.trigger_mode === "daily" ? ` · Reminder ${tpl.reminder_time || "18:00"}` : ""}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Right 8 cols: Form Builder */}
        <div className="lg:col-span-8">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4"
          >
            {error && (
              <div className="p-3 rounded-xl bg-destructive-tint border border-destructive/40 text-destructive text-xs">
                {error}
              </div>
            )}

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Form Title</span>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Post Workout Check In"
                className="h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-base font-semibold"
              />
            </label>

            {/* Trigger / Delivery Mode + Daily Reminder */}
            <div className="rounded-2xl bg-surface-card-elevated border border-outline-subtle p-4 flex flex-col gap-3">
              <div className="text-xs font-semibold text-on-surface">When should clients complete this check-in?</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: "post_workout",
                      label: "Post Workout",
                      desc: "Opens automatically when a workout finishes",
                      icon: "fitness_center",
                    },
                    {
                      id: "daily",
                      label: "Daily Check-In",
                      desc: "Shows in Home Tasks only — never interrupts workouts",
                      icon: "today",
                    },
                    {
                      id: "weekly",
                      label: "Weekly Check-In",
                      desc: "Shows in Home Tasks — never interrupts workouts",
                      icon: "calendar_month",
                    },
                  ] as const
                ).map((opt) => {
                  const active = triggerMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTriggerMode(opt.id)}
                      className={`text-left p-3 rounded-xl border transition-colors cursor-pointer flex flex-col gap-1 ${
                        active
                          ? "bg-primary-tint/50 border-primary text-on-surface"
                          : "bg-surface-card border-outline-subtle text-on-surface-secondary hover:border-outline-strong"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <Icon name={opt.icon} size={15} className={active ? "text-primary" : "text-on-surface-muted"} />
                        <span>{opt.label}</span>
                      </div>
                      <span className="text-[11px] text-on-surface-muted leading-snug">{opt.desc}</span>
                    </button>
                  );
                })}
              </div>

              {triggerMode === "daily" && (
                <div className="pt-2 border-t border-outline-subtle flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-on-surface cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reminderEnabled}
                      onChange={(e) => setReminderEnabled(e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>Send daily notification &amp; email reminder if not completed</span>
                  </label>
                  {reminderEnabled && (
                    <label className="inline-flex items-center gap-2 text-xs text-on-surface-secondary">
                      <span>Reminder time</span>
                      <input
                        type="time"
                        value={reminderTime}
                        onChange={(e) => setReminderTime(e.target.value)}
                        className="h-8 rounded-lg bg-surface-input border border-outline-subtle px-2.5 text-xs font-mono text-on-surface"
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3">
              {questions.map((q, idx) => (
                <div
                  key={q.id}
                  className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-4 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-primary">
                      Question {idx + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveQuestion(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Move up"
                        className="w-7 h-7 rounded-lg bg-surface-card border border-outline-subtle disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <Icon name="arrow_upward" size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveQuestion(idx, 1)}
                        disabled={idx === questions.length - 1}
                        aria-label="Move down"
                        className="w-7 h-7 rounded-lg bg-surface-card border border-outline-subtle disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <Icon name="arrow_downward" size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeQuestion(idx)}
                        disabled={questions.length <= 1}
                        aria-label="Remove question"
                        className="w-7 h-7 rounded-lg bg-destructive-tint text-destructive disabled:opacity-30 flex items-center justify-center cursor-pointer"
                      >
                        <Icon name="delete" size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <input
                      required
                      value={q.label}
                      onChange={(e) => updateQuestion(idx, { label: e.target.value })}
                      placeholder="Question prompt…"
                      className="sm:col-span-8 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                    />
                    <select
                      value={q.type}
                      onChange={(e) =>
                        updateQuestion(idx, { type: e.target.value as CheckInQuestion["type"] })
                      }
                      className="sm:col-span-4 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                    >
                      <option value="slider">1–10 Slider</option>
                      <option value="boolean">No / Yes Toggle</option>
                      <option value="radio">Multiple Choice (Radio)</option>
                      <option value="text">Text Answer</option>
                    </select>
                  </div>

                  {q.type === "radio" && (
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] text-on-surface-muted">
                        Options (comma separated)
                      </span>
                      <input
                        value={(q.options ?? []).join(", ")}
                        onChange={(e) =>
                          updateQuestion(idx, {
                            options: e.target.value.split(",").map((s) => s.trim()),
                          })
                        }
                        placeholder="Poor, Good, Excellent"
                        className="h-9 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs"
                      />
                    </label>
                  )}

                  <div className="flex flex-wrap items-center gap-4 text-xs text-on-surface-secondary">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={q.required}
                        onChange={(e) => updateQuestion(idx, { required: e.target.checked })}
                        className="rounded border-outline bg-surface-input"
                      />
                      <span>Required</span>
                    </label>
                    {q.type === "text" && (
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(q.flagAttentionOn?.nonEmptyText)}
                          onChange={(e) =>
                            updateQuestion(idx, {
                              flagAttentionOn: e.target.checked ? { nonEmptyText: true } : undefined,
                            })
                          }
                          className="rounded border-outline bg-surface-input"
                        />
                        <span>Flag for attention if client enters text (e.g. pain)</span>
                      </label>
                    )}
                    {q.type === "slider" && (
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={q.flagAttentionOn?.lte !== undefined}
                          onChange={(e) =>
                            updateQuestion(idx, {
                              flagAttentionOn: e.target.checked ? { lte: 4 } : undefined,
                            })
                          }
                          className="rounded border-outline bg-surface-input"
                        />
                        <span>Flag for attention if score ≤ 4</span>
                      </label>
                    )}
                    {q.type === "boolean" && (
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={q.flagAttentionOn?.equals === false}
                          onChange={(e) =>
                            updateQuestion(idx, {
                              flagAttentionOn: e.target.checked ? { equals: false } : undefined,
                            })
                          }
                          className="rounded border-outline bg-surface-input"
                        />
                        <span>Flag for attention if answered &ldquo;No&rdquo;</span>
                      </label>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addQuestion}
              className="h-10 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Icon name="add" size={16} />
              <span>Add Question</span>
            </button>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-outline-subtle">
              {selectedId && selectedId !== "new" && templates.length > 1 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Delete "${title}"?`)) {
                      deleteMutation.mutate(selectedId);
                    }
                  }}
                  className="h-10 px-4 rounded-full bg-destructive-tint text-destructive border border-destructive/30 text-xs font-semibold cursor-pointer"
                >
                  Delete Form
                </button>
              ) : (
                <span />
              )}

              <button
                type="submit"
                disabled={saveMutation.isPending || !title.trim() || questions.length === 0}
                className="h-11 px-6 rounded-full bg-primary hover:bg-primary-hover disabled:opacity-50 text-on-primary text-sm font-semibold cursor-pointer"
              >
                {saveMutation.isPending ? "Saving…" : "Save Check-In Form"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
