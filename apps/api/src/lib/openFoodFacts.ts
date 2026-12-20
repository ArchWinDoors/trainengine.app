import { withRlsTx } from "../db/pool.js";

const USER_AGENT = "TrainEngine/1.0 (https://trainengine.app; support@trainengine.app)";
const OFF_SEARCH_URL = "https://search.openfoodfacts.org/search";
const OFF_PRODUCT_URL = "https://world.openfoodfacts.net/api/v2/product";

export interface NormalizedFoodResult {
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

interface RawOffNutriments {
  "energy-kcal_serving"?: number | string;
  "energy-kcal_100g"?: number | string;
  "energy-kj_serving"?: number | string;
  "energy-kj_100g"?: number | string;
  proteins_serving?: number | string;
  proteins_100g?: number | string;
  carbohydrates_serving?: number | string;
  carbohydrates_100g?: number | string;
  fat_serving?: number | string;
  fat_100g?: number | string;
  fiber_serving?: number | string;
  fiber_100g?: number | string;
}

interface RawOffProduct {
  code?: string;
  product_name?: string;
  brands?: string | string[];
  serving_size?: string;
  serving_quantity?: number | string;
  nutriments?: RawOffNutriments;
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function cleanBrand(raw: string | string[] | undefined): string | null {
  if (!raw) return null;
  const first = Array.isArray(raw) ? raw[0] : raw.split(",")[0];
  if (!first) return null;
  const stripped = first.replace(/^[a-z]{2}:/i, "").trim();
  return stripped ? stripped.slice(0, 80) : null;
}

function parseServingGrams(servingSize: string | undefined, servingQuantity: unknown): number {
  const q = toNum(servingQuantity);
  if (q && q >= 1 && q <= 2000) return round1(q);
  if (servingSize) {
    const match = servingSize.match(/(\d+(?:\.\d+)?)\s*(?:g|ml)\b/i);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 2000) return round1(parsed);
    }
  }
  return 100;
}

function normalizeOffProduct(p: RawOffProduct): NormalizedFoodResult | null {
  const rawName = (p.product_name || "").trim();
  if (!rawName || rawName.length < 2) return null;
  const n = p.nutriments;
  if (!n) return null;

  const servingGrams = parseServingGrams(p.serving_size, p.serving_quantity);
  const ratio = servingGrams / 100;

  // Resolve calories (kcal) for 1 serving (fall back to kJ / 4.184, then per-100g * ratio)
  let kcal = toNum(n["energy-kcal_serving"]);
  if (kcal === null) {
    const kjServ = toNum(n["energy-kj_serving"]);
    if (kjServ !== null) kcal = kjServ / 4.184;
  }
  if (kcal === null) {
    let kcal100 = toNum(n["energy-kcal_100g"]);
    if (kcal100 === null) {
      const kj100 = toNum(n["energy-kj_100g"]);
      if (kj100 !== null) kcal100 = kj100 / 4.184;
    }
    if (kcal100 !== null) kcal = kcal100 * ratio;
  }

  const protein100 = toNum(n.proteins_100g);
  const carbs100 = toNum(n.carbohydrates_100g);
  const fat100 = toNum(n.fat_100g);
  const fiber100 = toNum(n.fiber_100g);

  const protein = toNum(n.proteins_serving) ?? (protein100 !== null ? protein100 * ratio : 0);
  const carbs = toNum(n.carbohydrates_serving) ?? (carbs100 !== null ? carbs100 * ratio : 0);
  const fat = toNum(n.fat_serving) ?? (fat100 !== null ? fat100 * ratio : 0);
  const fiber = toNum(n.fiber_serving) ?? (fiber100 !== null ? fiber100 * ratio : 0);

  if (kcal === null) {
    // Estimate from macros if energy was missing but macros exist
    if (protein > 0 || carbs > 0 || fat > 0) {
      kcal = protein * 4 + carbs * 4 + fat * 9;
    } else {
      return null;
    }
  }
  if (kcal > 4000) return null; // Discard obvious corrupt entries

  const servingDesc =
    p.serving_size && p.serving_size.trim().length > 0 && p.serving_size.trim().length <= 60
      ? p.serving_size.trim()
      : `${servingGrams}g`;

  const barcode = p.code && /^\d{6,18}$/.test(p.code.trim()) ? p.code.trim() : null;

  return {
    id: null,
    name: rawName.slice(0, 140),
    brand: cleanBrand(p.brands),
    barcode,
    category: "packaged",
    servingDesc,
    servingGrams,
    calories: Math.round(kcal),
    proteinG: round1(protein),
    carbsG: round1(carbs),
    fatG: round1(fat),
    fiberG: round1(fiber),
    isVerified: true,
    source: "openfoodfacts",
  };
}

/**
 * Queries Open Food Facts Search-a-licious engine (fast ~50-200ms) for packaged foods.
 * Never throws on upstream outage — returns [] gracefully so local DB results always work.
 */
export async function searchOpenFoodFacts(query: string, limit = 10): Promise<NormalizedFoodResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const params = new URLSearchParams({
      q,
      page_size: String(Math.min(20, Math.max(1, limit))),
      fields: "code,product_name,brands,serving_size,serving_quantity,nutriments",
    });
    const res = await fetch(`${OFF_SEARCH_URL}?${params.toString()}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { hits?: RawOffProduct[] };
    const results: NormalizedFoodResult[] = [];
    const seen = new Set<string>();
    for (const hit of data.hits ?? []) {
      const norm = normalizeOffProduct(hit);
      if (!norm) continue;
      const dedupeKey = norm.barcode || `${norm.name.toLowerCase()}|${(norm.brand || "").toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      results.push(norm);
    }
    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Looks up a barcode via Open Food Facts (Search-a-licious first for speed, then v2 Product API).
 */
export async function lookupOpenFoodFactsBarcode(rawCode: string): Promise<NormalizedFoodResult | null> {
  const code = rawCode.replace(/\D/g, "");
  if (code.length < 6 || code.length > 18) return null;

  // 1. Fast path: Search-a-licious exact code query
  const ctrl1 = new AbortController();
  const t1 = setTimeout(() => ctrl1.abort(), 3500);
  try {
    const params = new URLSearchParams({
      q: `code:${code}`,
      page_size: "1",
      fields: "code,product_name,brands,serving_size,serving_quantity,nutriments",
    });
    const res = await fetch(`${OFF_SEARCH_URL}?${params.toString()}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: ctrl1.signal,
    });
    if (res.ok) {
      const data = (await res.json()) as { hits?: RawOffProduct[] };
      const hit = data.hits?.[0];
      if (hit) {
        const norm = normalizeOffProduct({ ...hit, code: hit.code || code });
        if (norm) return norm;
      }
    }
  } catch {
    // Fall through to v2 API
  } finally {
    clearTimeout(t1);
  }

  // 2. Fallback: Open Food Facts v2 product endpoint
  const ctrl2 = new AbortController();
  const t2 = setTimeout(() => ctrl2.abort(), 6000);
  try {
    const fields = "code,product_name,brands,serving_size,serving_quantity,nutriments";
    const res = await fetch(`${OFF_PRODUCT_URL}/${encodeURIComponent(code)}?fields=${fields}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: ctrl2.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { status?: number; product?: RawOffProduct };
    if (data.status !== 1 || !data.product) return null;
    return normalizeOffProduct({ ...data.product, code });
  } catch {
    return null;
  } finally {
    clearTimeout(t2);
  }
}

/**
 * Persists a validated Open Food Facts product into the global Postgres `foods` catalog
 * so future barcode scans and searches hit local Postgres in <5ms across all studios.
 */
export async function cacheOpenFoodFactsFood(item: NormalizedFoodResult): Promise<NormalizedFoodResult> {
  try {
    const savedId = await withRlsTx({ role: "platform_admin" }, async (db) => {
      if (item.barcode) {
        const existing = await db.query<{ id: string }>(
          `SELECT id FROM foods WHERE barcode = $1 AND trainer_id IS NULL LIMIT 1`,
          [item.barcode]
        );
        if (existing.rows[0]) return existing.rows[0].id;
      }
      const inserted = await db.query<{ id: string }>(
        `INSERT INTO foods (
           trainer_id, client_id, name, brand, barcode, category,
           serving_desc, serving_grams, calories, protein_g, carbs_g, fat_g, fiber_g,
           is_verified, source
         ) VALUES (NULL, NULL, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, TRUE, 'openfoodfacts')
         RETURNING id`,
        [
          item.name,
          item.brand,
          item.barcode,
          item.category || "packaged",
          item.servingDesc,
          item.servingGrams,
          item.calories,
          item.proteinG,
          item.carbsG,
          item.fatG,
          item.fiberG,
        ]
      );
      return inserted.rows[0]?.id ?? null;
    });
    return { ...item, id: savedId };
  } catch {
    return item;
  }
}
