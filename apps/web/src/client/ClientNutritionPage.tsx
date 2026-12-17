import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";

interface NutritionLog {
  id: string;
  meal_slot: "breakfast" | "lunch" | "dinner" | "snacks";
  item_name: string;
  calories: number;
  protein_g: string;
  carbs_g: string;
  fat_g: string;
}

interface NutritionResponse {
  logs: NutritionLog[];
  foods: Array<{
    id: string;
    name: string;
    serving_desc: string;
    calories: number;
    protein_g: string;
    carbs_g: string;
    fat_g: string;
    is_verified: boolean;
  }>;
}

const SLOTS: Array<{ key: NutritionLog["meal_slot"]; label: string }> = [
  { key: "breakfast", label: "Breakfast" },
  { key: "lunch", label: "Lunch" },
  { key: "dinner", label: "Dinner" },
  { key: "snacks", label: "Snacks" },
];

export function ClientNutritionPage() {
  const qc = useQueryClient();
  const [quickSlot, setQuickSlot] = useState<NutritionLog["meal_slot"] | null>(null);
  const [name, setName] = useState("");
  const [calories, setCalories] = useState("");
  const [protein, setProtein] = useState("");
  const [carbs, setCarbs] = useState("");
  const [fat, setFat] = useState("");

  const { data } = useQuery({
    queryKey: ["client-nutrition"],
    queryFn: () => apiFetch<NutritionResponse>("/api/client/nutrition"),
  });

  const addLog = useMutation({
    mutationFn: (payload: {
      mealSlot: NutritionLog["meal_slot"];
      itemName: string;
      calories: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
      foodId?: string;
    }) =>
      apiFetch("/api/client/nutrition/log", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-nutrition"] });
      setQuickSlot(null);
      setName("");
      setCalories("");
      setProtein("");
      setCarbs("");
      setFat("");
    },
  });

  const logs = data?.logs ?? [];
  const totals = logs.reduce(
    (acc, l) => ({
      cal: acc.cal + Number(l.calories),
      carbs: acc.carbs + Number(l.carbs_g),
      fat: acc.fat + Number(l.fat_g),
      protein: acc.protein + Number(l.protein_g),
    }),
    { cal: 0, carbs: 0, fat: 0, protein: 0 }
  );
  const macroSum = Math.max(totals.carbs + totals.fat + totals.protein, 1);
  const cPct = Math.round((totals.carbs / macroSum) * 100);
  const fPct = Math.round((totals.fat / macroSum) * 100);
  const pPct = totals.carbs + totals.fat + totals.protein > 0 ? Math.max(0, 100 - cPct - fPct) : 0;

  return (
    <div className="w-full max-w-xl mx-auto px-4 pt-5 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Nutrition</h1>
        <span className="px-3 py-1 rounded-full bg-surface-card border border-outline-subtle text-xs text-on-surface-secondary">
          Today
        </span>
      </div>

      {/* Macro Donut Card (Fixed Semantic Trio: Carbs #62C5D6, Fat #946FF0, Protein #E9A23A) */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex items-center justify-between gap-4">
        <div className="relative w-20 h-20 shrink-0 flex items-center justify-center">
          <svg viewBox="0 0 64 64" className="w-20 h-20 -rotate-90">
            <circle cx="32" cy="32" r="25" fill="none" stroke="#262629" strokeWidth="6" />
            <circle
              cx="32"
              cy="32"
              r="25"
              fill="none"
              stroke="#62C5D6"
              strokeWidth="6"
              strokeDasharray={`${(cPct / 100) * 157} 157`}
            />
            <circle
              cx="32"
              cy="32"
              r="25"
              fill="none"
              stroke="#946FF0"
              strokeWidth="6"
              strokeDasharray={`${(fPct / 100) * 157} 157`}
              strokeDashoffset={`-${(cPct / 100) * 157}`}
            />
            <circle
              cx="32"
              cy="32"
              r="25"
              fill="none"
              stroke="#E9A23A"
              strokeWidth="6"
              strokeDasharray={`${(pPct / 100) * 157} 157`}
              strokeDashoffset={`-${((cPct + fPct) / 100) * 157}`}
            />
          </svg>
          <div className="absolute text-center">
            <div className="text-sm font-bold tabular-nums leading-none">{totals.cal}</div>
            <div className="text-[10px] text-on-surface-muted">cal</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 flex-1 text-center">
          <div>
            <div className="text-xs font-semibold text-macro-carbs tabular-nums">{cPct}%</div>
            <div className="text-base font-bold tabular-nums">{Math.round(totals.carbs)}g</div>
            <div className="text-[11px] text-on-surface-secondary">Carbs</div>
          </div>
          <div>
            <div className="text-xs font-semibold text-macro-fat tabular-nums">{fPct}%</div>
            <div className="text-base font-bold tabular-nums">{Math.round(totals.fat)}g</div>
            <div className="text-[11px] text-on-surface-secondary">Fat</div>
          </div>
          <div>
            <div className="text-xs font-semibold text-macro-protein tabular-nums">{pPct}%</div>
            <div className="text-base font-bold tabular-nums">{Math.round(totals.protein)}g</div>
            <div className="text-[11px] text-on-surface-secondary">Protein</div>
          </div>
        </div>
      </section>

      {/* Meal Sections */}
      <div className="flex flex-col gap-3">
        {SLOTS.map((slot) => {
          const items = logs.filter((l) => l.meal_slot === slot.key);
          return (
            <section
              key={slot.key}
              className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setQuickSlot(slot.key)}
                    aria-label={`Add food to ${slot.label}`}
                    className="w-9 h-9 rounded-full bg-surface-card-elevated hover:bg-primary-tint text-primary flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Icon name="add" size={20} />
                  </button>
                  <h2 className="text-base font-semibold">{slot.label}</h2>
                </div>
                <span className="text-xs text-on-surface-muted tabular-nums">
                  {items.reduce((s, i) => s + i.calories, 0)} kcal
                </span>
              </div>

              {items.length > 0 && (
                <ul className="divide-y divide-outline-subtle pt-1">
                  {items.map((item) => (
                    <li key={item.id} className="py-2 flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate">{item.item_name}</span>
                      <span className="text-xs text-on-surface-secondary tabular-nums shrink-0">
                        {item.calories} kcal · P {Number(item.protein_g)}g
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {/* Quick Log + Verified Suggestions Modal */}
      <ModalDialog
        open={Boolean(quickSlot)}
        onClose={() => setQuickSlot(null)}
        title={`Log ${quickSlot ? quickSlot[0].toUpperCase() + quickSlot.slice(1) : "Food"}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!quickSlot) return;
            addLog.mutate({
              mealSlot: quickSlot,
              itemName: name,
              calories: Number(calories || 0),
              proteinG: Number(protein || 0),
              carbsG: Number(carbs || 0),
              fatG: Number(fat || 0),
            });
          }}
          className="flex flex-col gap-3"
        >
          <input
            required
            placeholder="Food name (e.g. Chicken Sandwich)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              required
              type="number"
              placeholder="Calories"
              value={calories}
              onChange={(e) => setCalories(e.target.value)}
              className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
            />
            <input
              type="number"
              placeholder="Protein (g)"
              value={protein}
              onChange={(e) => setProtein(e.target.value)}
              className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
            />
            <input
              type="number"
              placeholder="Carbs (g)"
              value={carbs}
              onChange={(e) => setCarbs(e.target.value)}
              className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
            />
            <input
              type="number"
              placeholder="Fat (g)"
              value={fat}
              onChange={(e) => setFat(e.target.value)}
              className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
            />
          </div>
          <button
            type="submit"
            className="h-12 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
          >
            Quick Log Food
          </button>
        </form>

        {(data?.foods.length ?? 0) > 0 && (
          <div className="mt-5 pt-4 border-t border-outline-subtle">
            <div className="text-xs font-semibold uppercase tracking-wider text-on-surface-secondary mb-2.5">
              Verified Suggestions
            </div>
            <div className="flex flex-col gap-2">
              {data!.foods.slice(0, 6).map((f) => (
                <div
                  key={f.id}
                  className="bg-surface-card-elevated border border-outline-subtle rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{f.name}</span>
                      {f.is_verified && <Icon name="verified" size={15} filled className="text-success shrink-0" />}
                    </div>
                    <div className="text-xs text-on-surface-secondary tabular-nums truncate">
                      {f.calories} kcals · {f.serving_desc}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      quickSlot &&
                      addLog.mutate({
                        mealSlot: quickSlot,
                        foodId: f.id,
                        itemName: f.name,
                        calories: f.calories,
                        proteinG: Number(f.protein_g),
                        carbsG: Number(f.carbs_g),
                        fatG: Number(f.fat_g),
                      })
                    }
                    className="w-8 h-8 rounded-full bg-primary-tint text-primary flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Icon name="add" size={18} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
