import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { BarcodeScannerModal } from "../components/BarcodeScannerModal";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { apiFetch } from "../lib/api";

type MealSlot = "breakfast" | "lunch" | "dinner" | "snacks";
type AddModalTab = "search" | "recent" | "ai" | "custom";

interface NutritionLog {
  id: string;
  meal_slot: MealSlot;
  food_id: string | null;
  item_name: string;
  calories: number;
  protein_g: string | number;
  carbs_g: string | number;
  fat_g: string | number;
  fiber_g?: string | number;
  servings?: string | number;
  serving_desc?: string | null;
}

interface FoodItem {
  id: string | null;
  name: string;
  brand: string | null;
  barcode: string | null;
  category: string;
  servingDesc: string;
  servingGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  isVerified: boolean;
  source: "curated" | "openfoodfacts" | "custom";
}

interface RawFoodRow {
  id: string;
  name: string;
  brand?: string | null;
  barcode?: string | null;
  category?: string;
  serving_desc: string;
  serving_grams?: string | number;
  calories: number;
  protein_g: string | number;
  carbs_g: string | number;
  fat_g: string | number;
  fiber_g?: string | number;
  is_verified: boolean;
  source?: "curated" | "openfoodfacts" | "custom";
}

interface RecentFoodRow {
  item_name: string;
  food_id: string | null;
  calories: number;
  protein_g: string | number;
  carbs_g: string | number;
  fat_g: string | number;
  fiber_g?: string | number;
  servings?: string | number;
  serving_desc?: string | null;
}

interface SavedMealRow {
  id: string;
  name: string;
  items: Array<{
    itemName: string;
    calories: number;
    proteinG?: number;
    carbsG?: number;
    fatG?: number;
    fiberG?: number;
    servingDesc?: string | null;
  }>;
  calories: number;
  protein_g: string | number;
  carbs_g: string | number;
  fat_g: string | number;
}

interface NutritionTarget {
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
}

interface NutritionResponse {
  date: string;
  logs: NutritionLog[];
  foods: RawFoodRow[];
  recentFoods: RecentFoodRow[];
  savedMeals: SavedMealRow[];
  target: NutritionTarget | null;
  aiEnabled: boolean;
}

interface AiEstimatedItem {
  id: string;
  selected: boolean;
  name: string;
  servingDesc: string;
  servingGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
}

const SLOTS: Array<{ key: MealSlot; label: string; icon: string }> = [
  { key: "breakfast", label: "Breakfast", icon: "wb_sunny" },
  { key: "lunch", label: "Lunch", icon: "lunch_dining" },
  { key: "dinner", label: "Dinner", icon: "dinner_dining" },
  { key: "snacks", label: "Snacks", icon: "cookie" },
];

const FOOD_CATEGORIES: Array<{ key: string; label: string }> = [
  { key: "all", label: "All" },
  { key: "protein", label: "Protein" },
  { key: "dairy", label: "Dairy" },
  { key: "carbs", label: "Carbs" },
  { key: "fruit", label: "Fruit" },
  { key: "veg", label: "Veg" },
  { key: "fats", label: "Fats" },
  { key: "supplements", label: "Supps" },
  { key: "drinks", label: "Drinks" },
  { key: "meals", label: "Meals" },
  { key: "snacks", label: "Snacks" },
];

function getLocalIsoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function formatDisplayDate(iso: string): string {
  const today = getLocalIsoDate(0);
  if (iso === today) return "Today";
  if (iso === getLocalIsoDate(-1)) return "Yesterday";
  if (iso === getLocalIsoDate(1)) return "Tomorrow";
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function defaultMealSlotForNow(): MealSlot {
  const hr = new Date().getHours();
  if (hr < 11) return "breakfast";
  if (hr < 15) return "lunch";
  if (hr < 21) return "dinner";
  return "snacks";
}

function normalizeRawFood(r: RawFoodRow): FoodItem {
  return {
    id: r.id,
    name: r.name,
    brand: r.brand ?? null,
    barcode: r.barcode ?? null,
    category: r.category ?? "general",
    servingDesc: r.serving_desc,
    servingGrams: Number(r.serving_grams ?? 100),
    calories: Number(r.calories),
    proteinG: Number(r.protein_g),
    carbsG: Number(r.carbs_g),
    fatG: Number(r.fat_g),
    fiberG: Number(r.fiber_g ?? 0),
    isVerified: Boolean(r.is_verified),
    source: r.source || "curated",
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

async function compressMealImageToBase64(file: File): Promise<{ base64: string; mimeType: "image/jpeg"; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const maxSide = 1024;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas unavailable");
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
        URL.revokeObjectURL(objectUrl);
        resolve({ base64: dataUrl, mimeType: "image/jpeg", previewUrl: dataUrl });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read selected image"));
    };
    img.src = objectUrl;
  });
}

export function ClientNutritionPage() {
  const qc = useQueryClient();
  const todayIso = getLocalIsoDate(0);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);

  // Main Add Food Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [activeSlot, setActiveSlot] = useState<MealSlot>(defaultMealSlotForNow);
  const [activeTab, setActiveTab] = useState<AddModalTab>("search");

  // Search & Portion Scaler state
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [scaleMode, setScaleMode] = useState<"servings" | "grams">("servings");
  const [servingsInput, setServingsInput] = useState("1");
  const [gramsInput, setGramsInput] = useState("100");

  // Barcode Scanner state
  const [scannerOpen, setScannerOpen] = useState(false);
  const [barcodeLookingUp, setBarcodeLookingUp] = useState(false);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);

  // Custom Food form state
  const [customName, setCustomName] = useState("");
  const [customBrand, setCustomBrand] = useState("");
  const [customServingDesc, setCustomServingDesc] = useState("1 serving");
  const [customBarcode, setCustomBarcode] = useState("");
  const [customCalories, setCustomCalories] = useState("");
  const [customProtein, setCustomProtein] = useState("");
  const [customCarbs, setCustomCarbs] = useState("");
  const [customFat, setCustomFat] = useState("");
  const [saveCustomToMyFoods, setSaveCustomToMyFoods] = useState(true);

  // AI Meal Estimate state
  const [aiDescription, setAiDescription] = useState("");
  const [aiPhotoBase64, setAiPhotoBase64] = useState<string | null>(null);
  const [aiPhotoPreview, setAiPhotoPreview] = useState<string | null>(null);
  const [aiItems, setAiItems] = useState<AiEstimatedItem[]>([]);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiConfidence, setAiConfidence] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const aiPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Edit logged entry modal state
  const [editingLog, setEditingLog] = useState<NutritionLog | null>(null);
  const [editName, setEditName] = useState("");
  const [editSlot, setEditSlot] = useState<MealSlot>("breakfast");
  const [editServingDesc, setEditServingDesc] = useState("");
  const [editCalories, setEditCalories] = useState("");
  const [editProtein, setEditProtein] = useState("");
  const [editCarbs, setEditCarbs] = useState("");
  const [editFat, setEditFat] = useState("");

  // Save Meal modal state
  const [saveMealSlot, setSaveMealSlot] = useState<MealSlot | null>(null);
  const [saveMealName, setSaveMealName] = useState("");

  // Targets modal state
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [tCal, setTCal] = useState("");
  const [tPro, setTPro] = useState("");
  const [tCarb, setTCarb] = useState("");
  const [tFat, setTFat] = useState("");

  // Toast feedback
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  function showToast(msg: string) {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 2800);
  }

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(searchQuery.trim()), 260);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const { data, isLoading } = useQuery({
    queryKey: ["client-nutrition", selectedDate],
    queryFn: () => apiFetch<NutritionResponse>(`/api/client/nutrition?date=${selectedDate}`),
  });

  const shouldRunFoodSearch = addModalOpen && activeTab === "search" && (debouncedQuery.length > 0 || categoryFilter !== "all");
  const { data: searchData, isFetching: isSearching } = useQuery({
    queryKey: ["nutrition-food-search", debouncedQuery, categoryFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (debouncedQuery) params.set("q", debouncedQuery);
      if (categoryFilter !== "all") params.set("category", categoryFilter);
      params.set("external", debouncedQuery.length >= 2 ? "1" : "0");
      return apiFetch<{ local: FoodItem[]; external: FoodItem[]; items: FoodItem[] }>(
        `/api/client/nutrition/foods/search?${params.toString()}`
      );
    },
    enabled: shouldRunFoodSearch,
    staleTime: 60_000,
  });

  const invalidateNutrition = () => {
    qc.invalidateQueries({ queryKey: ["client-nutrition"] });
    qc.invalidateQueries({ queryKey: ["nutrition-food-search"] });
  };

  const addLog = useMutation({
    mutationFn: (payload: {
      loggedDate: string;
      mealSlot: MealSlot;
      itemName: string;
      calories: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
      fiberG?: number;
      servings?: number;
      servingDesc?: string | null;
      foodId?: string | null;
      saveToMyFoods?: boolean;
      servingGrams?: number;
      barcode?: string | null;
      brand?: string | null;
      externalFood?: Omit<FoodItem, "id" | "isVerified" | "source">;
    }) =>
      apiFetch("/api/client/nutrition/log", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_res, vars) => {
      invalidateNutrition();
      setSelectedFood(null);
      setAddModalOpen(false);
      setCustomName("");
      setCustomBrand("");
      setCustomServingDesc("1 serving");
      setCustomBarcode("");
      setCustomCalories("");
      setCustomProtein("");
      setCustomCarbs("");
      setCustomFat("");
      showToast(`Logged ${vars.itemName} (${Math.round(vars.calories)} kcal)`);
    },
  });

  const addBatchLog = useMutation({
    mutationFn: (payload: {
      loggedDate: string;
      mealSlot: MealSlot;
      items: Array<{
        itemName: string;
        calories: number;
        proteinG: number;
        carbsG: number;
        fatG: number;
        fiberG: number;
        servings: number;
        servingDesc: string;
      }>;
    }) =>
      apiFetch("/api/client/nutrition/log-batch", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_res, vars) => {
      invalidateNutrition();
      setAiItems([]);
      setAiSummary(null);
      setAiDescription("");
      setAiPhotoBase64(null);
      setAiPhotoPreview(null);
      setAddModalOpen(false);
      showToast(`Logged ${vars.items.length} item${vars.items.length === 1 ? "" : "s"} to ${vars.mealSlot}`);
    },
  });

  const updateLog = useMutation({
    mutationFn: (payload: {
      id: string;
      mealSlot: MealSlot;
      itemName: string;
      servingDesc: string | null;
      calories: number;
      proteinG: number;
      carbsG: number;
      fatG: number;
    }) =>
      apiFetch(`/api/client/nutrition/log/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      invalidateNutrition();
      setEditingLog(null);
      showToast("Entry updated");
    },
  });

  const deleteLog = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/client/nutrition/log/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidateNutrition();
      setEditingLog(null);
      showToast("Entry removed");
    },
  });

  const saveTargets = useMutation({
    mutationFn: (payload: {
      calories: number | null;
      proteinG: number | null;
      carbsG: number | null;
      fatG: number | null;
    }) =>
      apiFetch("/api/client/nutrition/targets", {
        method: "PUT",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      invalidateNutrition();
      setTargetsOpen(false);
      showToast("Daily nutrition targets saved");
    },
  });

  const createSavedMeal = useMutation({
    mutationFn: (payload: {
      name: string;
      items: Array<{
        itemName: string;
        calories: number;
        proteinG: number;
        carbsG: number;
        fatG: number;
        fiberG: number;
        servingDesc: string | null;
      }>;
    }) =>
      apiFetch("/api/client/nutrition/meals", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (_res, vars) => {
      invalidateNutrition();
      setSaveMealSlot(null);
      setSaveMealName("");
      showToast(`Saved "${vars.name}" to My Meals`);
    },
  });

  const deleteSavedMeal = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/client/nutrition/meals/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidateNutrition();
      showToast("Saved meal deleted");
    },
  });

  const logSavedMeal = useMutation({
    mutationFn: (payload: { id: string; mealSlot: MealSlot; loggedDate: string }) =>
      apiFetch(`/api/client/nutrition/meals/${payload.id}/log`, {
        method: "POST",
        body: JSON.stringify({ mealSlot: payload.mealSlot, loggedDate: payload.loggedDate }),
      }),
    onSuccess: () => {
      invalidateNutrition();
      setAddModalOpen(false);
      showToast("Saved meal logged!");
    },
  });

  const estimateMealAi = useMutation({
    mutationFn: (payload: { description?: string; imageBase64?: string; imageMimeType?: string }) =>
      apiFetch<{
        estimate: {
          mealSummary: string;
          confidence: "high" | "medium" | "low";
          items: Array<{
            name: string;
            servingDesc: string;
            servingGrams: number;
            calories: number;
            proteinG: number;
            carbsG: number;
            fatG: number;
            fiberG: number;
          }>;
        };
      }>("/api/client/nutrition/ai-estimate", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setAiError(null);
      setAiSummary(res.estimate.mealSummary);
      setAiConfidence(res.estimate.confidence);
      setAiItems(
        res.estimate.items.map((it, idx) => ({
          id: `${Date.now()}-${idx}`,
          selected: true,
          ...it,
        }))
      );
    },
    onError: (err) => {
      setAiError(err instanceof Error ? err.message : "Could not estimate meal");
    },
  });

  function openAddModal(slot: MealSlot, tab: AddModalTab = "search") {
    setActiveSlot(slot);
    setActiveTab(tab);
    setSelectedFood(null);
    setBarcodeError(null);
    setAiError(null);
    setAddModalOpen(true);
  }

  function selectFoodForScaling(food: FoodItem) {
    setSelectedFood(food);
    setScaleMode("servings");
    setServingsInput("1");
    setGramsInput(String(Math.round(food.servingGrams || 100)));
  }

  async function handleBarcodeDetected(barcode: string) {
    setBarcodeLookingUp(true);
    setBarcodeError(null);
    try {
      const res = await apiFetch<{ food: FoodItem; cached: boolean }>(
        `/api/client/nutrition/barcode/${encodeURIComponent(barcode)}`
      );
      setScannerOpen(false);
      setAddModalOpen(true);
      setActiveTab("search");
      selectFoodForScaling(res.food);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Product not found";
      setBarcodeError(msg);
      // Offer immediate custom entry pre-filled with scanned barcode
      setScannerOpen(false);
      setAddModalOpen(true);
      setSelectedFood(null);
      setActiveTab("custom");
      setCustomBarcode(barcode);
      showToast(`Barcode ${barcode} not in catalog — add it once & save to My Foods`);
    } finally {
      setBarcodeLookingUp(false);
    }
  }

  function openEditModal(log: NutritionLog) {
    setEditingLog(log);
    setEditName(log.item_name);
    setEditSlot(log.meal_slot);
    setEditServingDesc(log.serving_desc ?? "");
    setEditCalories(String(log.calories));
    setEditProtein(String(Number(log.protein_g)));
    setEditCarbs(String(Number(log.carbs_g)));
    setEditFat(String(Number(log.fat_g)));
  }

  function openTargetsModal() {
    setTCal(data?.target?.calories ? String(data.target.calories) : "2200");
    setTPro(data?.target?.protein_g ? String(data.target.protein_g) : "160");
    setTCarb(data?.target?.carbs_g ? String(data.target.carbs_g) : "220");
    setTFat(data?.target?.fat_g ? String(data.target.fat_g) : "70");
    setTargetsOpen(true);
  }

  const logs = data?.logs ?? [];
  const target = data?.target ?? null;

  const totals = useMemo(
    () =>
      logs.reduce(
        (acc, l) => ({
          cal: acc.cal + Number(l.calories || 0),
          carbs: acc.carbs + Number(l.carbs_g || 0),
          fat: acc.fat + Number(l.fat_g || 0),
          protein: acc.protein + Number(l.protein_g || 0),
          fiber: acc.fiber + Number(l.fiber_g || 0),
        }),
        { cal: 0, carbs: 0, fat: 0, protein: 0, fiber: 0 }
      ),
    [logs]
  );

  const macroSum = Math.max(totals.carbs + totals.fat + totals.protein, 1);
  const cPct = Math.round((totals.carbs / macroSum) * 100);
  const fPct = Math.round((totals.fat / macroSum) * 100);
  const pPct = totals.carbs + totals.fat + totals.protein > 0 ? Math.max(0, 100 - cPct - fPct) : 0;

  // Scaled macros preview for selectedFood
  const scaledFood = useMemo(() => {
    if (!selectedFood) return null;
    const baseGrams = Math.max(1, selectedFood.servingGrams || 100);
    const mult =
      scaleMode === "servings"
        ? Math.max(0.05, Number(servingsInput) || 0)
        : Math.max(0.05, (Number(gramsInput) || 0) / baseGrams);
    return {
      multiplier: round1(mult * 10) / 10,
      servings: Math.round(mult * 100) / 100,
      calories: Math.round(selectedFood.calories * mult),
      proteinG: round1(selectedFood.proteinG * mult),
      carbsG: round1(selectedFood.carbsG * mult),
      fatG: round1(selectedFood.fatG * mult),
      fiberG: round1(selectedFood.fiberG * mult),
      servingLabel:
        scaleMode === "grams"
          ? `${Math.round(Number(gramsInput) || 0)}g`
          : mult === 1
            ? selectedFood.servingDesc
            : `${round1(mult)} × ${selectedFood.servingDesc}`,
    };
  }, [selectedFood, scaleMode, servingsInput, gramsInput]);

  const browseFoods = useMemo<FoodItem[]>(() => {
    if (shouldRunFoodSearch) return searchData?.items ?? [];
    return (data?.foods ?? []).map(normalizeRawFood);
  }, [shouldRunFoodSearch, searchData, data?.foods]);

  const localResultCount = shouldRunFoodSearch ? (searchData?.local.length ?? 0) : browseFoods.length;
  const externalResultCount = shouldRunFoodSearch ? (searchData?.external.length ?? 0) : 0;

  const calRemaining = target?.calories ? target.calories - totals.cal : null;

  return (
    <div className="w-full max-w-xl mx-auto px-4 pt-5 pb-8 flex flex-col gap-4">
      {/* Header + Date Switcher */}
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Nutrition</h1>
        <div className="flex items-center gap-1 bg-surface-card border border-outline-subtle rounded-full px-1.5 py-1">
          <button
            type="button"
            aria-label="Previous day"
            onClick={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
            className="w-7 h-7 rounded-full hover:bg-surface-card-elevated flex items-center justify-center text-on-surface-secondary cursor-pointer"
          >
            <Icon name="chevron_left" size={18} />
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(todayIso)}
            className="px-2 text-xs font-semibold text-on-surface tabular-nums cursor-pointer min-w-[74px] text-center"
          >
            {formatDisplayDate(selectedDate)}
          </button>
          <button
            type="button"
            aria-label="Next day"
            onClick={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
            className="w-7 h-7 rounded-full hover:bg-surface-card-elevated flex items-center justify-center text-on-surface-secondary cursor-pointer"
          >
            <Icon name="chevron_right" size={18} />
          </button>
        </div>
      </div>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="rounded-2xl bg-primary-tint border border-primary-border px-3.5 py-2.5 text-xs font-semibold text-primary-text flex items-center gap-2">
          <Icon name="check_circle" size={16} filled className="text-primary shrink-0" />
          <span className="min-w-0 truncate">{toastMsg}</span>
        </div>
      )}

      {/* Quick Action Bar: Search, Barcode Scan, AI Meal */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => openAddModal(defaultMealSlotForNow(), "search")}
          className="h-11 rounded-2xl bg-surface-card hover:bg-surface-card-elevated border border-outline-subtle px-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold text-on-surface cursor-pointer transition-colors"
        >
          <Icon name="search" size={17} className="text-primary shrink-0" />
          <span className="truncate">Search Food</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveSlot(defaultMealSlotForNow());
            setBarcodeError(null);
            setScannerOpen(true);
          }}
          className="h-11 rounded-2xl bg-surface-card hover:bg-surface-card-elevated border border-outline-subtle px-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold text-on-surface cursor-pointer transition-colors"
        >
          <Icon name="barcode_scanner" size={17} className="text-primary shrink-0" />
          <span className="truncate">Scan Barcode</span>
        </button>
        <button
          type="button"
          onClick={() => openAddModal(defaultMealSlotForNow(), "ai")}
          className="h-11 rounded-2xl bg-primary-tint hover:bg-primary/20 border border-primary-border px-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold text-primary-text cursor-pointer transition-colors"
        >
          <Icon name="auto_awesome" size={17} className="text-primary shrink-0" />
          <span className="truncate">AI Meal</span>
        </button>
      </div>

      {/* Macro Donut & Daily Target Card */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3">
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
              <div className="text-[10px] text-on-surface-muted mt-0.5">
                {target?.calories ? `/ ${target.calories}` : "kcal"}
              </div>
            </div>
          </div>

          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                {calRemaining !== null ? (
                  <div className="text-xs font-semibold tabular-nums">
                    {calRemaining >= 0 ? (
                      <span className="text-on-surface">{calRemaining} kcal left</span>
                    ) : (
                      <span className="text-destructive">+{Math.abs(calRemaining)} kcal over</span>
                    )}
                  </div>
                ) : (
                  <div className="text-xs text-on-surface-secondary">Daily Macros</div>
                )}
              </div>
              <button
                type="button"
                onClick={openTargetsModal}
                className="h-7 px-2.5 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-[11px] font-semibold text-on-surface-secondary inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Icon name="tune" size={13} />
                <span>{target?.calories ? "Targets" : "Set Goals"}</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                {
                  label: "Protein",
                  val: Math.round(totals.protein),
                  goal: target?.protein_g ?? null,
                  pct: pPct,
                  color: "#E9A23A",
                  textClass: "text-macro-protein",
                },
                {
                  label: "Carbs",
                  val: Math.round(totals.carbs),
                  goal: target?.carbs_g ?? null,
                  pct: cPct,
                  color: "#62C5D6",
                  textClass: "text-macro-carbs",
                },
                {
                  label: "Fat",
                  val: Math.round(totals.fat),
                  goal: target?.fat_g ?? null,
                  pct: fPct,
                  color: "#946FF0",
                  textClass: "text-macro-fat",
                },
              ].map((m) => {
                const barPct = m.goal ? Math.min(100, Math.round((m.val / Math.max(1, m.goal)) * 100)) : m.pct;
                return (
                  <div key={m.label} className="min-w-0">
                    <div className="flex items-baseline justify-between gap-1">
                      <span className={`text-[11px] font-semibold ${m.textClass}`}>{m.label}</span>
                      <span className="text-[10px] text-on-surface-muted tabular-nums">
                        {m.goal ? `${m.val}/${m.goal}g` : `${m.pct}%`}
                      </span>
                    </div>
                    <div className="text-sm font-bold tabular-nums leading-tight mt-0.5">{m.val}g</div>
                    <div className="h-1.5 w-full rounded-full bg-surface-card-elevated overflow-hidden mt-1">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${barPct}%`, backgroundColor: m.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Meal Slot Sections */}
      <div className="flex flex-col gap-3">
        {SLOTS.map((slot) => {
          const items = logs.filter((l) => l.meal_slot === slot.key);
          const slotCal = items.reduce((s, i) => s + Number(i.calories || 0), 0);
          const slotPro = Math.round(items.reduce((s, i) => s + Number(i.protein_g || 0), 0));

          return (
            <section
              key={slot.key}
              className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => openAddModal(slot.key, "search")}
                    aria-label={`Add food to ${slot.label}`}
                    className="w-9 h-9 rounded-full bg-surface-card-elevated hover:bg-primary-tint text-primary flex items-center justify-center transition-colors cursor-pointer shrink-0"
                  >
                    <Icon name="add" size={20} />
                  </button>
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold leading-tight">{slot.label}</h2>
                    {items.length > 0 && (
                      <div className="text-[11px] text-on-surface-muted tabular-nums">
                        {slotCal} kcal · {slotPro}g protein
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {items.length > 0 && (
                    <button
                      type="button"
                      title={`Save ${slot.label} as reusable meal`}
                      onClick={() => {
                        setSaveMealSlot(slot.key);
                        setSaveMealName(`My ${slot.label}`);
                      }}
                      className="h-8 px-2.5 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-[11px] font-semibold text-on-surface-secondary inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Icon name="bookmark_add" size={14} />
                      <span className="hidden sm:inline">Save Meal</span>
                    </button>
                  )}
                  <button
                    type="button"
                    title={`Scan barcode for ${slot.label}`}
                    onClick={() => {
                      setActiveSlot(slot.key);
                      setBarcodeError(null);
                      setScannerOpen(true);
                    }}
                    className="w-8 h-8 rounded-full bg-surface-card-elevated hover:bg-primary-tint text-on-surface-secondary hover:text-primary flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Icon name="barcode_scanner" size={16} />
                  </button>
                </div>
              </div>

              {items.length > 0 && (
                <ul className="divide-y divide-outline-subtle pt-1">
                  {items.map((item) => (
                    <li key={item.id} className="py-2 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="flex-1 min-w-0 text-left cursor-pointer group"
                      >
                        <div className="text-sm font-medium truncate group-hover:text-primary transition-colors">
                          {item.item_name}
                        </div>
                        <div className="text-[11px] text-on-surface-secondary tabular-nums truncate">
                          {item.serving_desc ? `${item.serving_desc} · ` : ""}
                          <span className="text-on-surface font-medium">{item.calories} kcal</span>
                          {" · "}P {Math.round(Number(item.protein_g))}g · C {Math.round(Number(item.carbs_g))}g · F{" "}
                          {Math.round(Number(item.fat_g))}g
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${item.item_name}`}
                        onClick={() => deleteLog.mutate(item.id)}
                        className="w-7 h-7 rounded-full hover:bg-destructive-tint text-on-surface-muted hover:text-destructive flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                      >
                        <Icon name="delete" size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {isLoading && (
        <p className="text-center text-xs text-on-surface-muted py-4">Loading nutrition log…</p>
      )}

      {/* ==================== ADD FOOD MODAL ==================== */}
      <ModalDialog
        open={addModalOpen}
        onClose={() => {
          setAddModalOpen(false);
          setSelectedFood(null);
        }}
        title={
          selectedFood
            ? "Adjust Serving Size"
            : `Add to ${activeSlot[0].toUpperCase() + activeSlot.slice(1)}`
        }
      >
        {/* Meal Slot Picker inside Modal */}
        <div className="grid grid-cols-4 gap-1.5 mb-3">
          {SLOTS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setActiveSlot(s.key)}
              className={`h-8 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
                activeSlot === s.key
                  ? "bg-primary text-on-primary"
                  : "bg-surface-card-elevated text-on-surface-secondary border border-outline-subtle"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Portion Scaler View when a Food is selected */}
        {selectedFood && scaledFood ? (
          <div className="flex flex-col gap-3.5">
            <button
              type="button"
              onClick={() => setSelectedFood(null)}
              className="self-start text-xs font-semibold text-primary inline-flex items-center gap-1 cursor-pointer hover:underline"
            >
              <Icon name="arrow_back" size={15} />
              <span>Back to results</span>
            </button>

            <div className="rounded-2xl bg-surface-card-elevated border border-outline-subtle p-3.5 flex flex-col gap-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-semibold text-sm truncate">{selectedFood.name}</span>
                {selectedFood.isVerified && (
                  <Icon name="verified" size={15} filled className="text-success shrink-0" />
                )}
              </div>
              <div className="text-xs text-on-surface-secondary flex flex-wrap items-center gap-1.5">
                {selectedFood.brand && <span className="font-medium text-on-surface">{selectedFood.brand}</span>}
                <span>Base serving: {selectedFood.servingDesc} ({Math.round(selectedFood.servingGrams)}g)</span>
                {selectedFood.source === "openfoodfacts" && (
                  <span className="px-1.5 py-0.5 rounded bg-primary-tint text-primary text-[10px] font-semibold">
                    Open Food Facts
                  </span>
                )}
              </div>
            </div>

            {/* Mode Switch: Servings vs Grams */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-card-elevated border border-outline-subtle">
              <button
                type="button"
                onClick={() => setScaleMode("servings")}
                className={`h-8 rounded-lg text-xs font-semibold cursor-pointer ${
                  scaleMode === "servings" ? "bg-primary text-on-primary" : "text-on-surface-secondary"
                }`}
              >
                By Servings
              </button>
              <button
                type="button"
                onClick={() => {
                  setScaleMode("grams");
                  const currentServ = Math.max(0.1, Number(servingsInput) || 1);
                  setGramsInput(String(Math.round(currentServ * (selectedFood.servingGrams || 100))));
                }}
                className={`h-8 rounded-lg text-xs font-semibold cursor-pointer ${
                  scaleMode === "grams" ? "bg-primary text-on-primary" : "text-on-surface-secondary"
                }`}
              >
                By Grams (g)
              </button>
            </div>

            {scaleMode === "servings" ? (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-5 gap-1.5">
                  {["0.5", "1", "1.5", "2", "3"].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setServingsInput(preset)}
                      className={`h-9 rounded-xl text-xs font-semibold tabular-nums cursor-pointer border ${
                        servingsInput === preset
                          ? "bg-primary-tint border-primary text-primary-text"
                          : "bg-surface-input border-outline-subtle text-on-surface-secondary"
                      }`}
                    >
                      {preset}×
                    </button>
                  ))}
                </div>
                <label className="flex items-center justify-between gap-3">
                  <span className="text-xs text-on-surface-secondary">Custom servings</span>
                  <input
                    type="number"
                    step="0.25"
                    min="0.1"
                    max="20"
                    value={servingsInput}
                    onChange={(e) => setServingsInput(e.target.value)}
                    className="w-28 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm text-right tabular-nums"
                  />
                </label>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-5 gap-1.5">
                  {["50", "100", "150", "200", "250"].map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGramsInput(g)}
                      className={`h-9 rounded-xl text-xs font-semibold tabular-nums cursor-pointer border ${
                        gramsInput === g
                          ? "bg-primary-tint border-primary text-primary-text"
                          : "bg-surface-input border-outline-subtle text-on-surface-secondary"
                      }`}
                    >
                      {g}g
                    </button>
                  ))}
                </div>
                <label className="flex items-center justify-between gap-3">
                  <span className="text-xs text-on-surface-secondary">Exact weight (g / ml)</span>
                  <input
                    type="number"
                    step="5"
                    min="1"
                    max="2000"
                    value={gramsInput}
                    onChange={(e) => setGramsInput(e.target.value)}
                    className="w-28 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm text-right tabular-nums"
                  />
                </label>
              </div>
            )}

            {/* Live Macro Preview */}
            <div className="grid grid-cols-4 gap-2 rounded-2xl bg-surface-card-elevated border border-outline-subtle p-3 text-center">
              <div>
                <div className="text-base font-bold tabular-nums">{scaledFood.calories}</div>
                <div className="text-[10px] text-on-surface-muted">kcal</div>
              </div>
              <div>
                <div className="text-base font-bold tabular-nums text-macro-protein">{scaledFood.proteinG}g</div>
                <div className="text-[10px] text-on-surface-muted">Protein</div>
              </div>
              <div>
                <div className="text-base font-bold tabular-nums text-macro-carbs">{scaledFood.carbsG}g</div>
                <div className="text-[10px] text-on-surface-muted">Carbs</div>
              </div>
              <div>
                <div className="text-base font-bold tabular-nums text-macro-fat">{scaledFood.fatG}g</div>
                <div className="text-[10px] text-on-surface-muted">Fat</div>
              </div>
            </div>

            <button
              type="button"
              disabled={addLog.isPending}
              onClick={() =>
                addLog.mutate({
                  loggedDate: selectedDate,
                  mealSlot: activeSlot,
                  foodId: selectedFood.id,
                  itemName: selectedFood.brand
                    ? `${selectedFood.name} (${selectedFood.brand})`
                    : selectedFood.name,
                  calories: scaledFood.calories,
                  proteinG: scaledFood.proteinG,
                  carbsG: scaledFood.carbsG,
                  fatG: scaledFood.fatG,
                  fiberG: scaledFood.fiberG,
                  servings: scaledFood.servings,
                  servingDesc: scaledFood.servingLabel,
                  externalFood:
                    !selectedFood.id && selectedFood.source === "openfoodfacts"
                      ? {
                          name: selectedFood.name,
                          brand: selectedFood.brand,
                          barcode: selectedFood.barcode,
                          category: selectedFood.category,
                          servingDesc: selectedFood.servingDesc,
                          servingGrams: selectedFood.servingGrams,
                          calories: selectedFood.calories,
                          proteinG: selectedFood.proteinG,
                          carbsG: selectedFood.carbsG,
                          fatG: selectedFood.fatG,
                          fiberG: selectedFood.fiberG,
                        }
                      : undefined,
                })
              }
              className="h-12 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {addLog.isPending ? "Logging…" : `Log ${scaledFood.calories} kcal`}
            </button>
          </div>
        ) : (
          <>
            {/* Tabs: Search | Recent & Meals | AI Meal | Custom */}
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-surface-card-elevated border border-outline-subtle mb-3">
              {[
                { key: "search" as const, label: "Search" },
                { key: "recent" as const, label: "Recent" },
                { key: "ai" as const, label: "AI Meal" },
                { key: "custom" as const, label: "Custom" },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  className={`h-8 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    activeTab === t.key
                      ? "bg-surface-card text-on-surface shadow-sm"
                      : "text-on-surface-secondary hover:text-on-surface"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* ---------- TAB 1: LIVE FOOD SEARCH ---------- */}
            {activeTab === "search" && (
              <div className="flex flex-col gap-3">
                <div className="flex gap-2">
                  <div className="relative flex-1 min-w-0">
                    <Icon
                      name="search"
                      size={17}
                      className="text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      autoFocus
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search foods or brands (e.g. YoPRO, Chicken, Oats)…"
                      className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle pl-9 pr-8 text-sm"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-on-surface-muted hover:text-on-surface cursor-pointer"
                      >
                        <Icon name="close" size={16} />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    title="Scan Barcode"
                    onClick={() => {
                      setAddModalOpen(false);
                      setBarcodeError(null);
                      setScannerOpen(true);
                    }}
                    className="w-11 h-11 rounded-xl bg-surface-card-elevated hover:bg-primary-tint border border-outline-subtle text-primary flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Icon name="barcode_scanner" size={20} />
                  </button>
                </div>

                {/* Category Filter Chips */}
                <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {FOOD_CATEGORIES.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => setCategoryFilter(c.key)}
                      className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer border transition-colors ${
                        categoryFilter === c.key
                          ? "bg-primary text-on-primary border-primary"
                          : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary"
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                {/* Status line */}
                <div className="flex items-center justify-between text-[11px] text-on-surface-muted px-0.5">
                  <span>
                    {isSearching
                      ? "Searching local DB & Open Food Facts…"
                      : debouncedQuery
                        ? `${localResultCount} verified${externalResultCount > 0 ? ` · ${externalResultCount} Open Food Facts` : ""}`
                        : "Verified staples — tap any item to scale portion"}
                  </span>
                </div>

                {/* Results List */}
                <div className="flex flex-col gap-2 max-h-[46vh] overflow-y-auto pr-0.5">
                  {browseFoods.length === 0 && !isSearching ? (
                    <div className="rounded-2xl bg-surface-card-elevated border border-outline-subtle p-4 text-center flex flex-col items-center gap-2">
                      <p className="text-xs text-on-surface-secondary">
                        No matches for "{debouncedQuery}".
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setCustomName(debouncedQuery);
                            setActiveTab("custom");
                          }}
                          className="h-8 px-3 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                        >
                          Add Custom
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAiDescription(debouncedQuery);
                            setActiveTab("ai");
                          }}
                          className="h-8 px-3 rounded-full bg-surface-card border border-outline-subtle text-xs font-semibold cursor-pointer"
                        >
                          Estimate with AI
                        </button>
                      </div>
                    </div>
                  ) : (
                    browseFoods.map((f, idx) => (
                      <div
                        key={f.id ?? f.barcode ?? `${f.name}-${idx}`}
                        className="bg-surface-card-elevated border border-outline-subtle hover:border-primary/50 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => selectFoodForScaling(f)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="text-sm font-medium flex items-center gap-1.5 min-w-0">
                            <span className="truncate">{f.name}</span>
                            {f.isVerified && (
                              <Icon name="verified" size={14} filled className="text-success shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-on-surface-secondary tabular-nums truncate">
                            {f.brand ? `${f.brand} · ` : ""}
                            {f.calories} kcal · P {f.proteinG}g · C {f.carbsG}g · F {f.fatG}g
                          </div>
                          <div className="text-[10px] text-on-surface-muted truncate">
                            {f.servingDesc}
                            {f.source === "openfoodfacts" ? " · Open Food Facts" : ""}
                          </div>
                        </button>
                        <button
                          type="button"
                          title="Quick add 1 serving"
                          onClick={() =>
                            addLog.mutate({
                              loggedDate: selectedDate,
                              mealSlot: activeSlot,
                              foodId: f.id,
                              itemName: f.brand ? `${f.name} (${f.brand})` : f.name,
                              calories: f.calories,
                              proteinG: f.proteinG,
                              carbsG: f.carbsG,
                              fatG: f.fatG,
                              fiberG: f.fiberG,
                              servings: 1,
                              servingDesc: f.servingDesc,
                              externalFood:
                                !f.id && f.source === "openfoodfacts"
                                  ? {
                                      name: f.name,
                                      brand: f.brand,
                                      barcode: f.barcode,
                                      category: f.category,
                                      servingDesc: f.servingDesc,
                                      servingGrams: f.servingGrams,
                                      calories: f.calories,
                                      proteinG: f.proteinG,
                                      carbsG: f.carbsG,
                                      fatG: f.fatG,
                                      fiberG: f.fiberG,
                                    }
                                  : undefined,
                            })
                          }
                          className="w-8 h-8 rounded-full bg-primary-tint hover:bg-primary text-primary hover:text-on-primary flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                        >
                          <Icon name="add" size={18} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ---------- TAB 2: RECENT FOODS & SAVED MEALS ---------- */}
            {activeTab === "recent" && (
              <div className="flex flex-col gap-4 max-h-[54vh] overflow-y-auto pr-0.5">
                {/* Saved Meals */}
                <div className="flex flex-col gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                    Saved Meals ({data?.savedMeals.length ?? 0})
                  </div>
                  {(data?.savedMeals.length ?? 0) === 0 ? (
                    <p className="text-xs text-on-surface-muted rounded-xl bg-surface-card-elevated border border-outline-subtle p-3">
                      Log a breakfast or lunch, then tap <strong>Save Meal</strong> on that card to re-log the whole combo in 1 tap.
                    </p>
                  ) : (
                    data!.savedMeals.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-xl bg-surface-card-elevated border border-outline-subtle px-3 py-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{m.name}</div>
                          <div className="text-[11px] text-on-surface-secondary tabular-nums truncate">
                            {m.calories} kcal · P {Math.round(Number(m.protein_g))}g · C{" "}
                            {Math.round(Number(m.carbs_g))}g · F {Math.round(Number(m.fat_g))}g ·{" "}
                            {(m.items ?? []).length} items
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              logSavedMeal.mutate({ id: m.id, mealSlot: activeSlot, loggedDate: selectedDate })
                            }
                            className="h-8 px-3 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                          >
                            Log
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${m.name}`}
                            onClick={() => deleteSavedMeal.mutate(m.id)}
                            className="w-7 h-7 rounded-full hover:bg-destructive-tint text-on-surface-muted hover:text-destructive flex items-center justify-center cursor-pointer"
                          >
                            <Icon name="delete" size={15} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Recent Foods */}
                <div className="flex flex-col gap-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                    Recently Logged (30 days)
                  </div>
                  {(data?.recentFoods.length ?? 0) === 0 ? (
                    <p className="text-xs text-on-surface-muted">No recent foods yet.</p>
                  ) : (
                    data!.recentFoods.map((rf, i) => (
                      <div
                        key={`${rf.item_name}-${i}`}
                        className="rounded-xl bg-surface-card-elevated border border-outline-subtle px-3 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{rf.item_name}</div>
                          <div className="text-[11px] text-on-surface-secondary tabular-nums truncate">
                            {rf.serving_desc ? `${rf.serving_desc} · ` : ""}
                            {rf.calories} kcal · P {Math.round(Number(rf.protein_g))}g
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            addLog.mutate({
                              loggedDate: selectedDate,
                              mealSlot: activeSlot,
                              foodId: rf.food_id,
                              itemName: rf.item_name,
                              calories: Number(rf.calories),
                              proteinG: Number(rf.protein_g),
                              carbsG: Number(rf.carbs_g),
                              fatG: Number(rf.fat_g),
                              fiberG: Number(rf.fiber_g ?? 0),
                              servings: Number(rf.servings ?? 1),
                              servingDesc: rf.serving_desc ?? null,
                            })
                          }
                          className="w-8 h-8 rounded-full bg-primary-tint text-primary flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Icon name="add" size={18} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* ---------- TAB 3: AI MEAL ESTIMATOR (TEXT + PHOTO) ---------- */}
            {activeTab === "ai" && (
              <div className="flex flex-col gap-3 max-h-[56vh] overflow-y-auto pr-0.5">
                {data && !data.aiEnabled && (
                  <div className="rounded-xl bg-destructive-tint border border-destructive/30 px-3 py-2 text-xs text-destructive">
                    AI Meal Estimation requires `GEMINI_API_KEY` on the server.
                  </div>
                )}

                <textarea
                  rows={3}
                  placeholder="Describe your meal (e.g. 2 poached eggs on 2 slices of sourdough with half an avocado and a regular oat flat white)…"
                  value={aiDescription}
                  onChange={(e) => setAiDescription(e.target.value)}
                  className="w-full rounded-xl bg-surface-input border border-outline-subtle p-3 text-sm"
                />

                <div className="flex items-center gap-2">
                  <input
                    ref={aiPhotoInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (!f) return;
                      try {
                        const compressed = await compressMealImageToBase64(f);
                        setAiPhotoBase64(compressed.base64);
                        setAiPhotoPreview(compressed.previewUrl);
                        setAiError(null);
                      } catch (err) {
                        setAiError(err instanceof Error ? err.message : "Could not process photo");
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => aiPhotoInputRef.current?.click()}
                    className="flex-1 h-10 rounded-xl bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-xs font-semibold text-on-surface flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Icon name="photo_camera" size={16} className="text-primary" />
                    <span>{aiPhotoPreview ? "Change Meal Photo" : "Snap / Upload Meal Photo"}</span>
                  </button>
                  {aiPhotoPreview && (
                    <button
                      type="button"
                      onClick={() => {
                        setAiPhotoBase64(null);
                        setAiPhotoPreview(null);
                      }}
                      className="h-10 px-3 rounded-xl bg-destructive-tint text-destructive text-xs font-semibold cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>

                {aiPhotoPreview && (
                  <img
                    src={aiPhotoPreview}
                    alt="Meal preview"
                    className="w-full max-h-40 object-cover rounded-xl border border-outline-subtle"
                  />
                )}

                <button
                  type="button"
                  disabled={
                    estimateMealAi.isPending || (!aiDescription.trim() && !aiPhotoBase64)
                  }
                  onClick={() =>
                    estimateMealAi.mutate({
                      description: aiDescription.trim() || undefined,
                      imageBase64: aiPhotoBase64 || undefined,
                      imageMimeType: aiPhotoBase64 ? "image/jpeg" : undefined,
                    })
                  }
                  className="h-11 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <Icon name="auto_awesome" size={17} />
                  <span>{estimateMealAi.isPending ? "Analyzing meal…" : "Estimate Calories & Macros"}</span>
                </button>

                {aiError && (
                  <div className="rounded-xl bg-destructive-tint border border-destructive/30 px-3 py-2 text-xs text-destructive">
                    {aiError}
                  </div>
                )}

                {aiItems.length > 0 && (
                  <div className="flex flex-col gap-2.5 pt-2 border-t border-outline-subtle">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-on-surface truncate">
                        {aiSummary || "Estimated Breakdown"}
                      </span>
                      {aiConfidence && (
                        <span className="px-2 py-0.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-[10px] font-semibold uppercase text-on-surface-secondary shrink-0">
                          {aiConfidence} confidence
                        </span>
                      )}
                    </div>

                    {aiItems.map((it) => (
                      <div
                        key={it.id}
                        className={`rounded-xl border p-2.5 flex flex-col gap-2 ${
                          it.selected
                            ? "bg-surface-card-elevated border-primary/40"
                            : "bg-surface-card border-outline-subtle opacity-55"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={it.selected}
                            onChange={(e) =>
                              setAiItems((prev) =>
                                prev.map((x) => (x.id === it.id ? { ...x, selected: e.target.checked } : x))
                              )
                            }
                            className="h-4 w-4 accent-primary cursor-pointer shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold truncate">{it.name}</div>
                            <div className="text-[10px] text-on-surface-muted truncate">{it.servingDesc}</div>
                          </div>
                        </div>
                        <div className="grid grid-cols-4 gap-1.5">
                          {(
                            [
                              { field: "calories", label: "kcal" },
                              { field: "proteinG", label: "P (g)" },
                              { field: "carbsG", label: "C (g)" },
                              { field: "fatG", label: "F (g)" },
                            ] as const
                          ).map((col) => (
                            <label key={col.field} className="flex flex-col gap-0.5">
                              <span className="text-[9px] text-on-surface-muted uppercase">{col.label}</span>
                              <input
                                type="number"
                                step={col.field === "calories" ? "1" : "0.5"}
                                value={it[col.field]}
                                onChange={(e) =>
                                  setAiItems((prev) =>
                                    prev.map((x) =>
                                      x.id === it.id ? { ...x, [col.field]: Number(e.target.value) || 0 } : x
                                    )
                                  )
                                }
                                className="w-full min-w-0 h-8 rounded-lg bg-surface-input border border-outline-subtle px-2 text-xs tabular-nums"
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}

                    <button
                      type="button"
                      disabled={addBatchLog.isPending || aiItems.filter((x) => x.selected).length === 0}
                      onClick={() => {
                        const chosen = aiItems.filter((x) => x.selected);
                        addBatchLog.mutate({
                          loggedDate: selectedDate,
                          mealSlot: activeSlot,
                          items: chosen.map((x) => ({
                            itemName: x.name,
                            calories: x.calories,
                            proteinG: x.proteinG,
                            carbsG: x.carbsG,
                            fatG: x.fatG,
                            fiberG: x.fiberG,
                            servings: 1,
                            servingDesc: x.servingDesc,
                          })),
                        });
                      }}
                      className="h-11 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer disabled:opacity-45"
                    >
                      {addBatchLog.isPending
                        ? "Logging…"
                        : `Log ${aiItems.filter((x) => x.selected).length} Selected (${aiItems
                            .filter((x) => x.selected)
                            .reduce((s, x) => s + Math.round(x.calories), 0)} kcal)`}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ---------- TAB 4: CUSTOM / MANUAL FOOD ---------- */}
            {activeTab === "custom" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addLog.mutate({
                    loggedDate: selectedDate,
                    mealSlot: activeSlot,
                    itemName: customBrand.trim()
                      ? `${customName.trim()} (${customBrand.trim()})`
                      : customName.trim(),
                    calories: Number(customCalories || 0),
                    proteinG: Number(customProtein || 0),
                    carbsG: Number(customCarbs || 0),
                    fatG: Number(customFat || 0),
                    servings: 1,
                    servingDesc: customServingDesc.trim() || "1 serving",
                    saveToMyFoods: saveCustomToMyFoods,
                    barcode: customBarcode.trim() || null,
                    brand: customBrand.trim() || null,
                  });
                }}
                className="flex flex-col gap-3"
              >
                <input
                  required
                  placeholder="Food name (e.g. Homemade Protein Muffin)"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    placeholder="Brand (optional)"
                    value={customBrand}
                    onChange={(e) => setCustomBrand(e.target.value)}
                    className="w-full min-w-0 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                  />
                  <input
                    placeholder="Serving (e.g. 1 muffin)"
                    value={customServingDesc}
                    onChange={(e) => setCustomServingDesc(e.target.value)}
                    className="w-full min-w-0 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    required
                    type="number"
                    placeholder="Calories (kcal)"
                    value={customCalories}
                    onChange={(e) => setCustomCalories(e.target.value)}
                    className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.5"
                    placeholder="Protein (g)"
                    value={customProtein}
                    onChange={(e) => setCustomProtein(e.target.value)}
                    className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.5"
                    placeholder="Carbs (g)"
                    value={customCarbs}
                    onChange={(e) => setCustomCarbs(e.target.value)}
                    className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.5"
                    placeholder="Fat (g)"
                    value={customFat}
                    onChange={(e) => setCustomFat(e.target.value)}
                    className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
                  />
                </div>
                {customBarcode && (
                  <div className="text-[11px] text-on-surface-secondary">
                    Linked barcode: <span className="font-mono text-on-surface">{customBarcode}</span>
                  </div>
                )}
                <label className="flex items-center gap-2 text-xs text-on-surface-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={saveCustomToMyFoods}
                    onChange={(e) => setSaveCustomToMyFoods(e.target.checked)}
                    className="h-4 w-4 accent-primary cursor-pointer"
                  />
                  <span>Save to My Foods so it appears in future searches &amp; barcode scans</span>
                </label>
                <button
                  type="submit"
                  disabled={addLog.isPending}
                  className="h-12 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer disabled:opacity-50"
                >
                  {addLog.isPending ? "Saving…" : "Log Food"}
                </button>
              </form>
            )}
          </>
        )}
      </ModalDialog>

      {/* ==================== BARCODE SCANNER MODAL ==================== */}
      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => void handleBarcodeDetected(code)}
        lookingUp={barcodeLookingUp}
        lookupError={barcodeError}
      />

      {/* ==================== EDIT LOGGED ENTRY MODAL ==================== */}
      <ModalDialog
        open={Boolean(editingLog)}
        onClose={() => setEditingLog(null)}
        title="Edit Logged Food"
      >
        {editingLog && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateLog.mutate({
                id: editingLog.id,
                mealSlot: editSlot,
                itemName: editName.trim(),
                servingDesc: editServingDesc.trim() || null,
                calories: Number(editCalories || 0),
                proteinG: Number(editProtein || 0),
                carbsG: Number(editCarbs || 0),
                fatG: Number(editFat || 0),
              });
            }}
            className="flex flex-col gap-3"
          >
            <div className="grid grid-cols-4 gap-1.5">
              {SLOTS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setEditSlot(s.key)}
                  className={`h-8 rounded-xl text-[11px] font-semibold cursor-pointer ${
                    editSlot === s.key
                      ? "bg-primary text-on-primary"
                      : "bg-surface-card-elevated text-on-surface-secondary border border-outline-subtle"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <input
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Food name"
              className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
            />
            <input
              value={editServingDesc}
              onChange={(e) => setEditServingDesc(e.target.value)}
              placeholder="Serving description (e.g. 150g cooked)"
              className="w-full min-w-0 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-on-surface-secondary">Calories</span>
                <input
                  required
                  type="number"
                  value={editCalories}
                  onChange={(e) => setEditCalories(e.target.value)}
                  className="w-full min-w-0 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-on-surface-secondary">Protein (g)</span>
                <input
                  type="number"
                  step="0.5"
                  value={editProtein}
                  onChange={(e) => setEditProtein(e.target.value)}
                  className="w-full min-w-0 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-on-surface-secondary">Carbs (g)</span>
                <input
                  type="number"
                  step="0.5"
                  value={editCarbs}
                  onChange={(e) => setEditCarbs(e.target.value)}
                  className="w-full min-w-0 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-on-surface-secondary">Fat (g)</span>
                <input
                  type="number"
                  step="0.5"
                  value={editFat}
                  onChange={(e) => setEditFat(e.target.value)}
                  className="w-full min-w-0 h-10 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
                />
              </label>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => deleteLog.mutate(editingLog.id)}
                className="h-11 px-4 rounded-full bg-destructive-tint text-destructive text-sm font-semibold cursor-pointer"
              >
                Delete
              </button>
              <button
                type="submit"
                disabled={updateLog.isPending}
                className="flex-1 h-11 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* ==================== SAVE MEAL COMBO MODAL ==================== */}
      <ModalDialog
        open={Boolean(saveMealSlot)}
        onClose={() => setSaveMealSlot(null)}
        title="Save Reusable Meal"
      >
        {saveMealSlot && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const slotItems = logs.filter((l) => l.meal_slot === saveMealSlot);
              if (slotItems.length === 0) return;
              createSavedMeal.mutate({
                name: saveMealName.trim() || `My ${saveMealSlot}`,
                items: slotItems.map((l) => ({
                  itemName: l.item_name,
                  calories: Number(l.calories || 0),
                  proteinG: Number(l.protein_g || 0),
                  carbsG: Number(l.carbs_g || 0),
                  fatG: Number(l.fat_g || 0),
                  fiberG: Number(l.fiber_g || 0),
                  servingDesc: l.serving_desc ?? null,
                })),
              });
            }}
            className="flex flex-col gap-3"
          >
            <p className="text-xs text-on-surface-secondary">
              Save all {logs.filter((l) => l.meal_slot === saveMealSlot).length} items in{" "}
              <strong className="text-on-surface capitalize">{saveMealSlot}</strong> so you can re-log them in 1 tap anytime.
            </p>
            <input
              required
              autoFocus
              value={saveMealName}
              onChange={(e) => setSaveMealName(e.target.value)}
              placeholder="e.g. Morning Oats & Coffee"
              className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-sm"
            />
            <button
              type="submit"
              disabled={createSavedMeal.isPending}
              className="h-11 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
            >
              Save to My Meals
            </button>
          </form>
        )}
      </ModalDialog>

      {/* ==================== DAILY TARGETS MODAL ==================== */}
      <ModalDialog
        open={targetsOpen}
        onClose={() => setTargetsOpen(false)}
        title="Daily Nutrition Targets"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveTargets.mutate({
              calories: tCal ? Number(tCal) : null,
              proteinG: tPro ? Number(tPro) : null,
              carbsG: tCarb ? Number(tCarb) : null,
              fatG: tFat ? Number(tFat) : null,
            });
          }}
          className="flex flex-col gap-3"
        >
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { label: "Fat Loss", cal: "1800", p: "150", c: "160", f: "60" },
              { label: "Maintain", cal: "2200", p: "165", c: "230", f: "70" },
              { label: "Lean Gain", cal: "2700", p: "185", c: "320", f: "75" },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setTCal(p.cal);
                  setTPro(p.p);
                  setTCarb(p.c);
                  setTFat(p.f);
                }}
                className="h-9 rounded-xl bg-surface-card-elevated hover:bg-primary-tint border border-outline-subtle text-xs font-semibold text-on-surface-secondary hover:text-primary-text cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-on-surface-secondary">Daily Calories (kcal)</span>
              <input
                type="number"
                min="800"
                max="10000"
                value={tCal}
                onChange={(e) => setTCal(e.target.value)}
                className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-on-surface-secondary">Protein (g)</span>
              <input
                type="number"
                min="20"
                max="600"
                value={tPro}
                onChange={(e) => setTPro(e.target.value)}
                className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-on-surface-secondary">Carbs (g)</span>
              <input
                type="number"
                min="0"
                max="1200"
                value={tCarb}
                onChange={(e) => setTCarb(e.target.value)}
                className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-on-surface-secondary">Fat (g)</span>
              <input
                type="number"
                min="10"
                max="400"
                value={tFat}
                onChange={(e) => setTFat(e.target.value)}
                className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3 text-sm tabular-nums"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={saveTargets.isPending}
            className="h-11 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
          >
            {saveTargets.isPending ? "Saving…" : "Save Targets"}
          </button>
        </form>
      </ModalDialog>
    </div>
  );
}
