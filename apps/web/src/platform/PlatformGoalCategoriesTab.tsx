import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";

interface GoalCategoryRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon_key: string;
  default_unit: string | null;
  default_target: string | number | null;
  sort_order: number;
  is_active: boolean;
}

interface HabitTemplateRow {
  id: string;
  category_id: string | null;
  category_name: string | null;
  title: string;
  icon_key: string;
  target_value: string | number;
  unit: string;
  frequency: string;
  default_coach_cue: string | null;
  is_active: boolean;
}

const ICON_CHOICES = [
  "flag",
  "fitness_center",
  "directions_run",
  "self_improvement",
  "water_drop",
  "bedtime",
  "footprint",
  "restaurant",
  "monitor_weight",
  "favorite",
  "bolt",
  "check_circle",
];

interface PlatformGoalCategoriesTabProps {
  onNotice: (msg: string) => void;
}

export function PlatformGoalCategoriesTab({ onNotice }: PlatformGoalCategoriesTabProps) {
  const qc = useQueryClient();

  // Category modal state
  const [catModal, setCatModal] = useState<"closed" | "new" | "edit">("closed");
  const [catId, setCatId] = useState<string | null>(null);
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catIcon, setCatIcon] = useState("flag");
  const [catUnit, setCatUnit] = useState("");
  const [catTarget, setCatTarget] = useState("");
  const [catSort, setCatSort] = useState("10");
  const [catActive, setCatActive] = useState(true);
  const [catError, setCatError] = useState<string | null>(null);

  // Habit template modal state
  const [tplModal, setTplModal] = useState<"closed" | "new" | "edit">("closed");
  const [tplId, setTplId] = useState<string | null>(null);
  const [tplCategoryId, setTplCategoryId] = useState<string>("");
  const [tplTitle, setTplTitle] = useState("");
  const [tplIcon, setTplIcon] = useState("check_circle");
  const [tplTarget, setTplTarget] = useState("1");
  const [tplUnit, setTplUnit] = useState("times");
  const [tplFrequency, setTplFrequency] = useState("daily");
  const [tplCue, setTplCue] = useState("");
  const [tplActive, setTplActive] = useState(true);
  const [tplError, setTplError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["platform-goal-categories"],
    queryFn: () =>
      apiFetch<{ categories: GoalCategoryRow[]; habitTemplates: HabitTemplateRow[] }>(
        "/api/platform/goal-categories"
      ),
  });

  const categories = data?.categories ?? [];
  const habitTemplates = data?.habitTemplates ?? [];

  const openNewCat = () => {
    setCatId(null);
    setCatName("");
    setCatDesc("");
    setCatIcon("flag");
    setCatUnit("");
    setCatTarget("");
    setCatSort(String((categories.length + 1) * 10));
    setCatActive(true);
    setCatError(null);
    setCatModal("new");
  };

  const openEditCat = (c: GoalCategoryRow) => {
    setCatId(c.id);
    setCatName(c.name);
    setCatDesc(c.description ?? "");
    setCatIcon(c.icon_key || "flag");
    setCatUnit(c.default_unit ?? "");
    setCatTarget(c.default_target != null ? String(c.default_target) : "");
    setCatSort(String(c.sort_order));
    setCatActive(c.is_active);
    setCatError(null);
    setCatModal("edit");
  };

  const saveCategory = useMutation({
    mutationFn: () => {
      const payload = {
        name: catName.trim(),
        description: catDesc.trim() || null,
        iconKey: catIcon,
        defaultUnit: catUnit.trim() || null,
        defaultTarget: catTarget.trim() ? Number(catTarget) : null,
        sortOrder: Number(catSort) || 0,
        isActive: catActive,
      };
      if (catModal === "edit" && catId) {
        return apiFetch(`/api/platform/goal-categories/${catId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      }
      return apiFetch("/api/platform/goal-categories", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-goal-categories"] });
      setCatModal("closed");
      onNotice(
        catModal === "edit"
          ? `Updated goal category "${catName.trim()}".`
          : `Created goal category "${catName.trim()}".`
      );
    },
    onError: (err: Error) => setCatError(err.message),
  });

  const deleteCategory = useMutation({
    mutationFn: (c: GoalCategoryRow) =>
      apiFetch(`/api/platform/goal-categories/${c.id}`, { method: "DELETE" }),
    onSuccess: (_res, c) => {
      qc.invalidateQueries({ queryKey: ["platform-goal-categories"] });
      setCatModal("closed");
      onNotice(`Deleted goal category "${c.name}".`);
    },
    onError: (err: Error) => setCatError(err.message),
  });

  const openNewTpl = () => {
    setTplId(null);
    setTplCategoryId(categories[0]?.id ?? "");
    setTplTitle("");
    setTplIcon("check_circle");
    setTplTarget("1");
    setTplUnit("times");
    setTplFrequency("daily");
    setTplCue("");
    setTplActive(true);
    setTplError(null);
    setTplModal("new");
  };

  const openEditTpl = (t: HabitTemplateRow) => {
    setTplId(t.id);
    setTplCategoryId(t.category_id ?? "");
    setTplTitle(t.title);
    setTplIcon(t.icon_key || "check_circle");
    setTplTarget(String(t.target_value));
    setTplUnit(t.unit);
    setTplFrequency(t.frequency);
    setTplCue(t.default_coach_cue ?? "");
    setTplActive(t.is_active);
    setTplError(null);
    setTplModal("edit");
  };

  const saveTemplate = useMutation({
    mutationFn: () => {
      const payload = {
        categoryId: tplCategoryId || null,
        title: tplTitle.trim(),
        iconKey: tplIcon,
        targetValue: Number(tplTarget),
        unit: tplUnit.trim(),
        frequency: tplFrequency,
        defaultCoachCue: tplCue.trim() || null,
        isActive: tplActive,
      };
      if (tplModal === "edit" && tplId) {
        return apiFetch(`/api/platform/habit-templates/${tplId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      }
      return apiFetch("/api/platform/habit-templates", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["platform-goal-categories"] });
      setTplModal("closed");
      onNotice(
        tplModal === "edit"
          ? `Updated starter goal template "${tplTitle.trim()}".`
          : `Added starter goal template "${tplTitle.trim()}".`
      );
    },
    onError: (err: Error) => setTplError(err.message),
  });

  const deleteTemplate = useMutation({
    mutationFn: (t: HabitTemplateRow) =>
      apiFetch(`/api/platform/habit-templates/${t.id}`, { method: "DELETE" }),
    onSuccess: (_res, t) => {
      qc.invalidateQueries({ queryKey: ["platform-goal-categories"] });
      setTplModal("closed");
      onNotice(`Deleted starter template "${t.title}".`);
    },
    onError: (err: Error) => setTplError(err.message),
  });

  if (isLoading) {
    return <div className="p-10 text-center text-sm text-on-surface-muted">Loading goal categories…</div>;
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Section 1: Goal Categories */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Goal Categories</h2>
            <p className="text-sm text-on-surface-secondary">
              Organize client goals and daily habits across all studios with standardized units and icons.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewCat}
            className="h-10 px-5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <Icon name="add" size={18} />
            <span>Add Category</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {categories.map((c) => (
            <div
              key={c.id}
              className={`bg-surface-card border rounded-[20px] p-5 flex flex-col gap-3 ${
                c.is_active ? "border-outline-subtle" : "border-warning/40 opacity-75"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-primary-tint border border-primary-border text-primary flex items-center justify-center shrink-0">
                    <Icon name={c.icon_key || "flag"} size={22} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-base leading-snug">{c.name}</h3>
                    <div className="font-mono text-[11px] text-on-surface-muted">{c.slug}</div>
                  </div>
                </div>
                {!c.is_active && (
                  <span className="px-2 py-0.5 rounded-full bg-warning/20 text-warning text-[10px] font-semibold uppercase">
                    Hidden
                  </span>
                )}
              </div>

              {c.description && (
                <p className="text-xs text-on-surface-secondary leading-relaxed">{c.description}</p>
              )}

              <div className="flex items-center justify-between pt-2 mt-auto border-t border-outline-subtle text-xs">
                <span className="text-on-surface-muted tabular-nums">
                  Default:{" "}
                  <strong className="text-on-surface">
                    {c.default_target != null ? `${Number(c.default_target)} ${c.default_unit ?? ""}` : "Custom"}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => openEditCat(c)}
                  className="h-8 px-3 rounded-full bg-surface-card-elevated hover:bg-primary hover:text-on-primary border border-outline-subtle text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Icon name="edit" size={14} />
                  <span>Edit</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Global Starter Habit & Goal Templates */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Starter Goal &amp; Habit Templates</h2>
            <p className="text-sm text-on-surface-secondary">
              Pre-built goal presets trainers can assign to clients in one click.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewTpl}
            className="h-10 px-5 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
          >
            <Icon name="add_task" size={18} />
            <span>Add Starter Goal</span>
          </button>
        </div>

        <div className="bg-surface-card border border-outline-subtle rounded-[20px] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-subtle text-[11px] uppercase tracking-wider text-on-surface-muted">
                  <th className="py-3.5 px-6">Goal / Habit</th>
                  <th className="py-3.5 px-4">Category</th>
                  <th className="py-3.5 px-4">Target</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-subtle text-sm">
                {habitTemplates.map((t) => (
                  <tr key={t.id} className="hover:bg-surface-card-elevated/40">
                    <td className="py-3.5 px-6">
                      <div className="flex items-center gap-3">
                        <span className="w-8 h-8 rounded-xl bg-surface-card-elevated flex items-center justify-center text-primary shrink-0">
                          <Icon name={t.icon_key || "check_circle"} size={18} />
                        </span>
                        <div>
                          <div className="font-semibold">{t.title}</div>
                          {t.default_coach_cue && (
                            <div className="text-xs text-on-surface-muted line-clamp-1">
                              {t.default_coach_cue}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-on-surface-secondary">
                      {t.category_name ?? "Uncategorized"}
                    </td>
                    <td className="py-3.5 px-4 tabular-nums font-medium">
                      {Number(t.target_value)} {t.unit}{" "}
                      <span className="text-xs text-on-surface-muted">/ {t.frequency}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          t.is_active
                            ? "bg-success-tint text-success"
                            : "bg-warning/20 text-warning"
                        }`}
                      >
                        {t.is_active ? "Active" : "Hidden"}
                      </span>
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => openEditTpl(t)}
                        className="h-8 px-3.5 rounded-full bg-surface-card-elevated hover:bg-primary hover:text-on-primary border border-outline-subtle text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
                {habitTemplates.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-on-surface-muted">
                      No starter goal templates yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Category Modal */}
      <ModalDialog
        open={catModal !== "closed"}
        onClose={() => setCatModal("closed")}
        title={catModal === "edit" ? "Edit Goal Category" : "New Goal Category"}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveCategory.mutate();
          }}
          className="flex flex-col gap-3.5"
        >
          {catError && (
            <div className="p-3 rounded-xl bg-destructive-tint border border-destructive/40 text-destructive text-xs">
              {catError}
            </div>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface-secondary">Category Name</span>
            <input
              required
              placeholder="e.g. Strength & Hypertrophy"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface-secondary">Description</span>
            <textarea
              rows={2}
              placeholder="Brief guidance on what goals belong here…"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              className="rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
            />
          </label>
          <div>
            <span className="text-xs font-medium text-on-surface-secondary block mb-1.5">Icon</span>
            <div className="flex flex-wrap gap-1.5">
              {ICON_CHOICES.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setCatIcon(ic)}
                  aria-label={ic}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border cursor-pointer ${
                    catIcon === ic
                      ? "bg-primary-tint text-primary border-primary-border"
                      : "bg-surface-input text-on-surface-secondary border-outline-subtle"
                  }`}
                >
                  <Icon name={ic} size={18} />
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Default Target</span>
              <input
                type="number"
                step="any"
                min="0"
                placeholder="e.g. 3"
                value={catTarget}
                onChange={(e) => setCatTarget(e.target.value)}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Default Unit</span>
              <input
                placeholder="L, steps, mins"
                value={catUnit}
                onChange={(e) => setCatUnit(e.target.value)}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Sort Order</span>
              <input
                type="number"
                min="0"
                value={catSort}
                onChange={(e) => setCatSort(e.target.value)}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
              />
            </label>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-on-surface-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={catActive}
              onChange={(e) => setCatActive(e.target.checked)}
              className="rounded border-outline bg-surface-input"
            />
            <span>Active (visible to trainers)</span>
          </label>

          <div className="flex items-center justify-between pt-2 border-t border-outline-subtle">
            {catModal === "edit" && catId ? (
              <button
                type="button"
                onClick={() => {
                  const found = categories.find((c) => c.id === catId);
                  if (found && window.confirm(`Delete category "${found.name}"?`)) {
                    deleteCategory.mutate(found);
                  }
                }}
                className="h-10 px-4 rounded-full bg-destructive-tint text-destructive border border-destructive/30 text-xs font-semibold cursor-pointer"
              >
                Delete
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={saveCategory.isPending}
              className="h-10 px-6 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer"
            >
              {saveCategory.isPending ? "Saving…" : catModal === "edit" ? "Save Category" : "Create Category"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Starter Habit Template Modal */}
      <ModalDialog
        open={tplModal !== "closed"}
        onClose={() => setTplModal("closed")}
        title={tplModal === "edit" ? "Edit Starter Goal Template" : "New Starter Goal Template"}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveTemplate.mutate();
          }}
          className="flex flex-col gap-3.5"
        >
          {tplError && (
            <div className="p-3 rounded-xl bg-destructive-tint border border-destructive/40 text-destructive text-xs">
              {tplError}
            </div>
          )}
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface-secondary">Goal Title</span>
            <input
              required
              placeholder="e.g. Daily Water Intake"
              value={tplTitle}
              onChange={(e) => setTplTitle(e.target.value)}
              className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-on-surface-secondary">Goal Category</span>
            <select
              value={tplCategoryId}
              onChange={(e) => setTplCategoryId(e.target.value)}
              className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
            >
              <option value="">Uncategorized</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-3 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Target</span>
              <input
                required
                type="number"
                step="any"
                min="0.01"
                value={tplTarget}
                onChange={(e) => setTplTarget(e.target.value)}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Unit</span>
              <input
                required
                value={tplUnit}
                onChange={(e) => setTplUnit(e.target.value)}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-on-surface-secondary">Frequency</span>
              <select
                value={tplFrequency}
                onChange={(e) => setTplFrequency(e.target.value)}
                className="h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
          </div>
          <div>
            <span className="text-xs font-medium text-on-surface-secondary block mb-1.5">Icon</span>
            <div className="flex flex-wrap gap-1.5">
              {ICON_CHOICES.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => setTplIcon(ic)}
                  aria-label={ic}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border cursor-pointer ${
                    tplIcon === ic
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
            <span className="text-xs font-medium text-on-surface-secondary">Default Coaching Cue</span>
            <textarea
              rows={2}
              value={tplCue}
              onChange={(e) => setTplCue(e.target.value)}
              placeholder="Tip shown to clients when this goal is assigned…"
              className="rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
            />
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-on-surface-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={tplActive}
              onChange={(e) => setTplActive(e.target.checked)}
              className="rounded border-outline bg-surface-input"
            />
            <span>Active (available to trainers)</span>
          </label>

          <div className="flex items-center justify-between pt-2 border-t border-outline-subtle">
            {tplModal === "edit" && tplId ? (
              <button
                type="button"
                onClick={() => {
                  const found = habitTemplates.find((t) => t.id === tplId);
                  if (found && window.confirm(`Delete starter goal "${found.title}"?`)) {
                    deleteTemplate.mutate(found);
                  }
                }}
                className="h-10 px-4 rounded-full bg-destructive-tint text-destructive border border-destructive/30 text-xs font-semibold cursor-pointer"
              >
                Delete
              </button>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={saveTemplate.isPending}
              className="h-10 px-6 rounded-full bg-primary text-on-primary text-sm font-semibold cursor-pointer"
            >
              {saveTemplate.isPending ? "Saving…" : tplModal === "edit" ? "Save Template" : "Create Template"}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
