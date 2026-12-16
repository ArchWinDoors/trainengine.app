/**
 * Import Global Exercises from docs/exercise-library-catalog.md into PostgreSQL.
 *
 * - Skips exact matches (by slug or case/punctuation-insensitive name).
 * - Detects & skips near-matches / slight variations (e.g. "DB Bench Press" vs
 *   "Dumbbell Bench Press", "Bench Press - Bar" vs "Bench Press", plurals, word order)
 *   and prints every skipped match side-by-side so you can review them.
 *
 * Environment flags:
 *   DRY_RUN=1            Preview without inserting into PostgreSQL
 *   INCLUDE_VARIATIONS=1 Import near-variation exercises (still skips exact matches)
 *   CATALOG_PATH=...     Optional override path to catalog .md file
 *
 * Usage:
 *   DRY_RUN=1 npm run db:import-catalog
 *   npm run db:import-catalog
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EXERCISE_CATEGORIES, type ExerciseCategory } from "@trainengine/shared";
import { pool, withRlsTx } from "./pool.js";

const VALID_CATEGORIES = new Set<string>(EXERCISE_CATEGORIES);
const VALID_METRICS = new Set(["reps", "weight", "time", "rir", "distance"]);

interface CatalogExercise {
  name: string;
  slug: string;
  category: ExerciseCategory;
  equipment: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  defaultMetrics: string[];
  description: string;
  steps: string[];
  instructions: string;
}

interface ExistingExercise {
  id: string;
  slug: string;
  name: string;
  category: string;
  equipment: string | null;
  has_video: boolean;
}

const TOKEN_STOPWORDS = new Set(["with", "on", "in", "to", "the", "a", "an", "and", "of", "for", "at", "from"]);

function singularize(word: string): string {
  if (word === "flyes" || word === "flies") return "fly";
  if (word === "calves") return "calf";
  if (word.endsWith("ches") || word.endsWith("shes") || word.endsWith("sses")) {
    return word.slice(0, -2);
  }
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith("s") && word.length > 3 && !word.endsWith("ss") && !word.endsWith("us")) {
    return word.slice(0, -1);
  }
  return word;
}

function normalizeNameBasic(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function expandAndTokenize(name: string): string[] {
  const expanded = name
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/\bpush[- ]?ups?\b/g, "pushup")
    .replace(/\bpull[- ]?ups?\b/g, "pullup")
    .replace(/\bchin[- ]?ups?\b/g, "chinup")
    .replace(/\bstep[- ]?ups?\b/g, "stepup")
    .replace(/\bsit[- ]?ups?\b/g, "situp")
    .replace(/\bmuscle[- ]?ups?\b/g, "muscleup")
    .replace(/\bface[- ]?pulls?\b/g, "facepull")
    .replace(/\bpull[- ]?downs?\b/g, "pulldown")
    .replace(/\bpush[- ]?downs?\b/g, "pushdown")
    .replace(/\bhip[- ]?thrusts?\b/g, "hip thrust")
    .replace(/\bez[- ]?bar\b/g, "ezbar")
    .replace(/\bdbs?\b/g, "dumbbell")
    .replace(/\bbbs?\b/g, "barbell")
    .replace(/\bkbs?\b/g, "kettlebell")
    .replace(/\bbw\b/g, "bodyweight")
    .replace(/\brdl\b/g, "romanian deadlift")
    .replace(/\bohp\b/g, "overhead press")
    .replace(/\bbar\b/g, "barbell")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  return expanded
    .split(/\s+/)
    .filter((w) => w.length > 0 && !TOKEN_STOPWORDS.has(w))
    .map(singularize);
}

const GENERIC_EQUIPMENT_TOKENS = new Set([
  "barbell",
  "dumbbell",
  "kettlebell",
  "cable",
  "machine",
  "bodyweight",
  "band",
  "banded",
  "smith",
  "ezbar",
  "standing",
  "seated",
  "floor",
  "lying",
]);

interface MatchResult {
  kind: "exact" | "variation";
  existing: ExistingExercise;
  reason: string;
}

function findExistingMatch(item: CatalogExercise, existingList: ExistingExercise[]): MatchResult | null {
  const itemBasic = normalizeNameBasic(item.name);
  const itemTokens = expandAndTokenize(item.name);
  const itemTokenSet = new Set(itemTokens);
  const itemSortedKey = [...itemTokenSet].sort().join(" ");

  // 1. Exact slug or exact normalized name match
  for (const ex of existingList) {
    if (ex.slug.toLowerCase() === item.slug.toLowerCase()) {
      return { kind: "exact", existing: ex, reason: "same slug" };
    }
    if (normalizeNameBasic(ex.name) === itemBasic) {
      return { kind: "exact", existing: ex, reason: "exact name" };
    }
  }

  // 2. Slight variation match (shorthand expansion, plurals, word order, equipment suffix)
  let bestVariation: { existing: ExistingExercise; score: number; reason: string } | null = null;

  for (const ex of existingList) {
    const exTokens = expandAndTokenize(ex.name);
    const exTokenSet = new Set(exTokens);
    const exSortedKey = [...exTokenSet].sort().join(" ");

    if (itemSortedKey.length > 0 && itemSortedKey === exSortedKey) {
      return { kind: "variation", existing: ex, reason: "same normalized words (word order / shorthand / plural)" };
    }

    const intersection = [...itemTokenSet].filter((t) => exTokenSet.has(t));
    if (intersection.length === 0) continue;

    const unionSize = new Set([...itemTokenSet, ...exTokenSet]).size;
    const jaccard = intersection.length / unionSize;

    // Strip generic equipment/posture modifiers to catch e.g. "Bench Press - Bar" vs "Bench Press"
    const itemCore = [...itemTokenSet].filter((t) => !GENERIC_EQUIPMENT_TOKENS.has(t));
    const exCore = [...exTokenSet].filter((t) => !GENERIC_EQUIPMENT_TOKENS.has(t));
    const sameCore =
      itemCore.length >= 1 &&
      exCore.length >= 1 &&
      itemCore.sort().join(" ") === exCore.sort().join(" ");

    // Include each exercise's equipment metadata alongside name tokens so Barbell Bench Press
    // is NOT treated as a duplicate of Dumbbell or Smith Machine Bench Press, while
    // "Bench Press" (Barbell) IS caught as a variation of "Bench Press - Bar" (Barbell)
    // and "Crunch" (Bodyweight) IS caught as a variation of "Crunch Floor" (Bodyweight).
    const equipmentKey = (raw: string | null | undefined): string[] => {
      if (!raw) return [];
      const s = raw.toLowerCase();
      const out: string[] = [];
      if (/smith/.test(s)) out.push("smith");
      else if (/barbell|\bbar\b/.test(s)) out.push("barbell");
      if (/dumbbell|\bdb\b/.test(s)) out.push("dumbbell");
      if (/kettlebell|\bkb\b/.test(s)) out.push("kettlebell");
      if (/cable/.test(s)) out.push("cable");
      if (/machine/.test(s) && !/smith/.test(s)) out.push("machine");
      if (/band/.test(s)) out.push("band");
      if (/bodyweight/.test(s)) out.push("bodyweight");
      return out;
    };

    const EQUIP_ONLY = new Set(["barbell", "dumbbell", "kettlebell", "cable", "machine", "band", "banded", "smith", "ezbar", "bodyweight"]);
    const itemEquipTokens = new Set([
      ...[...itemTokenSet].filter((t) => EQUIP_ONLY.has(t)),
      ...equipmentKey(item.equipment),
    ]);
    const exEquipTokens = new Set([
      ...[...exTokenSet].filter((t) => EQUIP_ONLY.has(t)),
      ...equipmentKey(ex.equipment),
    ]);
    const hasEquipmentConflict =
      itemEquipTokens.size > 0 &&
      exEquipTokens.size > 0 &&
      ![...itemEquipTokens].some((t) => exEquipTokens.has(t));

    if (sameCore && !hasEquipmentConflict) {
      const score = 0.92;
      if (!bestVariation || score > bestVariation.score) {
        bestVariation = {
          existing: ex,
          score,
          reason: "same core movement (modifier/equipment shorthand variation)",
        };
      }
      continue;
    }

    if (jaccard >= 0.72 && !hasEquipmentConflict) {
      if (!bestVariation || jaccard > bestVariation.score) {
        bestVariation = {
          existing: ex,
          score: jaccard,
          reason: `high similarity (${Math.round(jaccard * 100)}% word overlap)`,
        };
      }
    }
  }

  if (bestVariation) {
    return { kind: "variation", existing: bestVariation.existing, reason: bestVariation.reason };
  }

  return null;
}

function parseCatalogMarkdown(markdown: string): CatalogExercise[] {
  const blocks = markdown.split(/^### /m).slice(1);
  const parsed: CatalogExercise[] = [];

  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    const name = (lines[0] ?? "").trim();
    if (!name) continue;

    let slug = "";
    let category: ExerciseCategory = "strength";
    let equipment = "Bodyweight";
    let primaryMuscles: string[] = [];
    let secondaryMuscles: string[] = [];
    let defaultMetrics: string[] = ["reps", "weight"];

    const descLines: string[] = [];
    const steps: string[] = [];
    let inSteps = false;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line === "---" || line.startsWith("## ")) break;

      if (line.startsWith("- **Slug:**")) {
        const m = line.match(/`([^`]+)`/);
        if (m) slug = m[1].trim();
        continue;
      }
      if (line.startsWith("- **Category:**")) {
        const m = line.match(/`([^`]+)`/);
        if (m && VALID_CATEGORIES.has(m[1].trim())) {
          category = m[1].trim() as ExerciseCategory;
        }
        continue;
      }
      if (line.startsWith("- **Equipment:**")) {
        equipment = line.replace("- **Equipment:**", "").trim() || "Bodyweight";
        continue;
      }
      if (line.startsWith("- **Primary Muscles:**")) {
        const raw = line.replace("- **Primary Muscles:**", "").trim();
        if (raw && raw !== "—") {
          primaryMuscles = raw.split(",").map((s) => s.trim()).filter(Boolean);
        }
        continue;
      }
      if (line.startsWith("- **Secondary Muscles:**")) {
        const raw = line.replace("- **Secondary Muscles:**", "").trim();
        if (raw && raw !== "—") {
          secondaryMuscles = raw.split(",").map((s) => s.trim()).filter(Boolean);
        }
        continue;
      }
      if (line.startsWith("- **Default Metrics:**")) {
        const ms = [...line.matchAll(/`([^`]+)`/g)]
          .map((m) => m[1].trim())
          .filter((m) => VALID_METRICS.has(m));
        if (ms.length) defaultMetrics = ms;
        continue;
      }
      if (line.startsWith("- **Reference:**")) {
        continue;
      }
      if (/^\*\*How to Perform:\*\*/i.test(line)) {
        inSteps = true;
        continue;
      }
      if (!line) continue;

      if (inSteps) {
        const stepMatch = line.match(/^\d+\.\s+(.*)$/);
        if (stepMatch) {
          steps.push(stepMatch[1].trim());
        } else {
          steps.push(line);
        }
      } else if (!line.startsWith("- **")) {
        descLines.push(line);
      }
    }

    if (!slug) {
      slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 80);
    }

    const description = descLines.join(" ").trim();
    const numberedSteps = steps.map((s, idx) => `${idx + 1}. ${s}`).join("\n");
    const instructions = [description, numberedSteps].filter(Boolean).join("\n\n").slice(0, 4000);

    parsed.push({
      name,
      slug,
      category,
      equipment,
      primaryMuscles,
      secondaryMuscles,
      defaultMetrics,
      description,
      steps,
      instructions,
    });
  }

  return parsed;
}

async function main() {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const defaultCatalogPath = path.resolve(__dirname, "../../../../docs/exercise-library-catalog.md");
  const catalogPath = process.env.CATALOG_PATH || defaultCatalogPath;
  const dryRun = process.env.DRY_RUN === "1" || process.env.DRY_RUN === "true";
  const includeVariations = process.env.INCLUDE_VARIATIONS === "1" || process.env.INCLUDE_VARIATIONS === "true";

  const markdown = await fs.readFile(catalogPath, "utf8");
  const catalog = parseCatalogMarkdown(markdown);

  console.log(`[import-catalog] Parsed ${catalog.length} exercises from ${catalogPath}`);
  if (dryRun) console.log(`[import-catalog] DRY_RUN=1 — no database rows will be written.`);
  if (includeVariations) console.log(`[import-catalog] INCLUDE_VARIATIONS=1 — near-variations will also be imported.`);

  const exactSkipped: Array<{ catalog: CatalogExercise; existing: ExistingExercise; reason: string }> = [];
  const variationSkipped: Array<{ catalog: CatalogExercise; existing: ExistingExercise; reason: string }> = [];
  const toInsert: CatalogExercise[] = [];

  await withRlsTx({ role: "platform_admin" }, async (db) => {
    const existingRes = await db.query<ExistingExercise>(
      `SELECT id, slug, name, category, equipment, (demo_video_key IS NOT NULL) AS has_video
       FROM exercises
       WHERE trainer_id IS NULL
       ORDER BY name ASC`
    );
    const existingList = existingRes.rows;
    console.log(`[import-catalog] Found ${existingList.length} existing global exercises in database.`);

    const usedSlugs = new Set(existingList.map((e) => e.slug.toLowerCase()));

    for (const item of catalog) {
      const match = findExistingMatch(item, existingList);
      if (match?.kind === "exact") {
        exactSkipped.push({ catalog: item, existing: match.existing, reason: match.reason });
        continue;
      }
      if (match?.kind === "variation" && !includeVariations) {
        variationSkipped.push({ catalog: item, existing: match.existing, reason: match.reason });
        continue;
      }

      // Ensure slug uniqueness if importing a variation
      let finalSlug = item.slug;
      let suffix = 2;
      while (usedSlugs.has(finalSlug.toLowerCase())) {
        finalSlug = `${item.slug}-${suffix++}`;
      }
      usedSlugs.add(finalSlug.toLowerCase());
      toInsert.push({ ...item, slug: finalSlug });
    }

    if (!dryRun && toInsert.length > 0) {
      let inserted = 0;
      for (const ex of toInsert) {
        const res = await db.query<{ id: string }>(
          `INSERT INTO exercises (
             trainer_id, slug, name, category, primary_muscles, secondary_muscles,
             equipment, instructions, default_metrics, is_published
           ) VALUES (NULL, $1, $2, $3, $4, $5, $6, $7, $8, TRUE)
           ON CONFLICT (trainer_id, slug) DO NOTHING
           RETURNING id`,
          [
            ex.slug,
            ex.name,
            ex.category,
            ex.primaryMuscles,
            ex.secondaryMuscles,
            ex.equipment,
            ex.instructions,
            ex.defaultMetrics,
          ]
        );
        if (res.rows[0]) inserted++;
      }
      console.log(`[import-catalog] Inserted ${inserted} new global exercises into PostgreSQL.`);
    } else if (dryRun) {
      console.log(`[import-catalog] DRY RUN: would insert ${toInsert.length} new global exercises.`);
    }
  });

  console.log("\n=== SUMMARY ===");
  console.log(`  Catalog total:        ${catalog.length}`);
  console.log(`  New imported:         ${dryRun ? `0 (would import ${toInsert.length})` : toInsert.length}`);
  console.log(`  Exact matches skipped:${exactSkipped.length}`);
  console.log(`  Variations skipped:   ${variationSkipped.length}`);

  if (exactSkipped.length > 0) {
    console.log("\n--- EXACT MATCHES SKIPPED ---");
    for (const s of exactSkipped) {
      console.log(
        `  • Catalog: "${s.catalog.name}" (${s.catalog.slug})  ↔  Existing: "${s.existing.name}" (${s.existing.slug}) [${s.reason}]`
      );
    }
  }

  if (variationSkipped.length > 0) {
    console.log("\n--- VARIATION MATCHES SKIPPED (review in case you want them) ---");
    for (const s of variationSkipped) {
      console.log(
        `  • Catalog: "${s.catalog.name}" (${s.catalog.slug}, ${s.catalog.category})  ↔  Existing: "${s.existing.name}" (${s.existing.slug}, ${s.existing.category}) [${s.reason}]`
      );
    }
  }

  await pool.end();
}

main().catch(async (err) => {
  console.error("[import-catalog] FAILED:", err);
  await pool.end().catch(() => undefined);
  process.exit(1);
});
