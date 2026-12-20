import { EXERCISE_CATEGORIES, ExerciseCategorySchema } from "@trainengine/shared";
import { z } from "zod";
import { config } from "../config.js";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";

export const ExerciseAutofillResultSchema = z.object({
  category: ExerciseCategorySchema.default("strength"),
  equipment: z.string().trim().max(80).default("Bodyweight"),
  primaryMuscles: z.array(z.string().trim().min(1)).max(6).default([]),
  secondaryMuscles: z.array(z.string().trim().min(1)).max(6).default([]),
  defaultMetrics: z
    .array(z.enum(["reps", "weight", "time", "rir", "distance"]))
    .min(1)
    .default(["reps", "weight"]),
  instructions: z.string().trim().max(4000).default(""),
  defaultCoachCue: z.string().trim().max(400).default(""),
});

export type ExerciseAutofillResult = z.infer<typeof ExerciseAutofillResultSchema>;

export function isGeminiConfigured(): boolean {
  return Boolean(config.GEMINI_API_KEY && config.GEMINI_API_KEY.trim().length > 10);
}

export function getVideoApiKey(): string {
  return (config.GEMINI_VIDEO_KEY || config.GEMINI_API_KEY || "").trim();
}

export function isGeminiVideoConfigured(): boolean {
  return getVideoApiKey().length > 10;
}

function getTextModelCandidates(): string[] {
  return Array.from(
    new Set(
      [
        (config.GEMINI_TEXT_MODEL || "gemini-flash-latest").trim(),
        "gemini-flash-latest",
        "gemini-flash-lite-latest",
      ].filter(Boolean)
    )
  );
}

export function getActiveVideoModel(): string {
  return (config.GEMINI_VIDEO_MODEL || config.GEMINI_VEO_MODEL || "gemini-omni-1.2-flash").trim();
}

function extractGoogleError(status: number, bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: string; status?: string } };
    if (parsed?.error?.message) {
      return `Google API (${status} ${parsed.error.status || ""}): ${parsed.error.message}`.trim();
    }
  } catch {
    // Non-JSON error body
  }
  return `Google API (${status}): ${bodyText.slice(0, 320)}`;
}

/**
 * Calls Gemini Flash with structured JSON output to pre-fill an exercise's
 * category, equipment, target muscles, tracking metrics, step-by-step instructions, and coach cue.
 */
export async function autofillExerciseWithGemini(input: {
  name: string;
  equipment?: string | null;
  category?: string | null;
}): Promise<ExerciseAutofillResult> {
  if (!isGeminiConfigured()) {
    throw new Error("GEMINI_API_KEY is not configured in .env on the server.");
  }

  const prompt = [
    `You are a certified strength & conditioning coach writing concise, textbook exercise database entries for a personal training app.`,
    `Exercise name: "${input.name}"`,
    input.equipment ? `Equipment hint: "${input.equipment}"` : "",
    input.category ? `Category hint: "${input.category}"` : "",
    ``,
    `Return ONLY valid JSON matching this exact shape:`,
    `{`,
    `  "category": ${EXERCISE_CATEGORIES.map((c) => `"${c}"`).join(" | ")},`,
    `  "equipment": "short equipment string, e.g. Barbell, Bench or Dumbbells or Bodyweight",`,
    `  "primaryMuscles": ["1 to 3 concise muscle group names, e.g. Chest, Triceps"],`,
    `  "secondaryMuscles": ["0 to 3 secondary muscle group names"],`,
    `  "defaultMetrics": ["subset of reps, weight, time, rir, distance appropriate for this exercise"],`,
    `  "instructions": "4 concise numbered steps (1. ...\\n2. ...\\n3. ...\\n4. ...) describing setup, execution, breathing, and return.",`,
    `  "defaultCoachCue": "One punchy 1-sentence coaching cue for form and control."`,
    `}`,
  ]
    .filter(Boolean)
    .join("\n");

  const candidates = getTextModelCandidates();
  let res: Response | null = null;
  let lastModel = candidates[0];
  let lastStatus = 500;
  let lastErrText = "";

  for (const model of candidates) {
    lastModel = model;
    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`;
    const attempt = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": config.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.25,
          responseMimeType: "application/json",
        },
      }),
    });
    if (attempt.ok) {
      res = attempt;
      break;
    }
    lastStatus = attempt.status;
    lastErrText = await attempt.text().catch(() => "");
    if (attempt.status !== 404 && attempt.status !== 429) {
      throw new Error(`Gemini (${model}) error — ${extractGoogleError(attempt.status, lastErrText)}`);
    }
  }

  if (!res) {
    throw new Error(`Gemini (${lastModel}) error — ${extractGoogleError(lastStatus, lastErrText)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Gemini returned an empty response.");
  }

  const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  const parsedJson = JSON.parse(cleaned) as unknown;
  return ExerciseAutofillResultSchema.parse(parsedJson);
}

export const MealEstimateItemSchema = z.object({
  name: z.string().trim().min(1).max(140),
  servingDesc: z.string().trim().min(1).max(80).default("1 serving"),
  servingGrams: z.coerce.number().min(1).max(3000).default(100),
  calories: z.coerce.number().min(0).max(5000),
  proteinG: z.coerce.number().min(0).max(400).default(0),
  carbsG: z.coerce.number().min(0).max(600).default(0),
  fatG: z.coerce.number().min(0).max(300).default(0),
  fiberG: z.coerce.number().min(0).max(150).default(0),
});

export const MealEstimateResultSchema = z.object({
  mealSummary: z.string().trim().max(240).default("Estimated Meal"),
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
  items: z.array(MealEstimateItemSchema).min(1).max(12),
});

export type MealEstimateResult = z.infer<typeof MealEstimateResultSchema>;

/**
 * Estimates per-item calories and macros from a natural-language meal description
 * and/or a meal photo using Gemini Flash multimodal structured JSON output.
 */
export async function estimateMealWithGemini(input: {
  description?: string | null;
  imageBase64?: string | null;
  imageMimeType?: string | null;
}): Promise<MealEstimateResult> {
  if (!isGeminiConfigured()) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  const desc = input.description?.trim() || "";
  const img = input.imageBase64?.trim() || "";
  if (!desc && !img) {
    throw new Error("Provide a meal description or photo.");
  }

  const prompt = [
    `You are a registered sports dietitian estimating realistic calories and macronutrients for a fitness tracking app (use standard Australian/NZ/metric portion sizes unless specified).`,
    desc ? `User meal description: "${desc}"` : "Analyze the attached meal photo and identify each distinct food/drink component.",
    img && desc ? "Use BOTH the photo and the user description together for best accuracy." : "",
    ``,
    `Break the meal into clear, separate items (e.g. "Poached Eggs (2)", "Sourdough Toast (2 slices)", "Avocado (1/2)", "Flat White (Full Cream)").`,
    `Return ONLY valid JSON matching this exact shape:`,
    `{`,
    `  "mealSummary": "Short 3-6 word meal title",`,
    `  "confidence": "high" | "medium" | "low",`,
    `  "items": [`,
    `    {`,
    `      "name": "Food item name",`,
    `      "servingDesc": "e.g. 2 large eggs (110g) or 150g cooked",`,
    `      "servingGrams": 110,`,
    `      "calories": 156,`,
    `      "proteinG": 13.6,`,
    `      "carbsG": 0.8,`,
    `      "fatG": 10.8,`,
    `      "fiberG": 0`,
    `    }`,
    `  ]`,
    `}`,
  ]
    .filter(Boolean)
    .join("\n");

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];
  if (img) {
    const cleanBase64 = img.replace(/^data:[^;]+;base64,/i, "");
    parts.push({
      inlineData: {
        mimeType: input.imageMimeType || "image/jpeg",
        data: cleanBase64,
      },
    });
  }

  const candidateModels = getTextModelCandidates();

  let res: Response | null = null;
  let usedModel = candidateModels[0];
  let lastStatus = 404;
  let lastErrText = "";

  for (const model of candidateModels) {
    usedModel = model;
    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`;
    const attempt = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": config.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      }),
    });
    if (attempt.ok) {
      res = attempt;
      break;
    }
    lastStatus = attempt.status;
    lastErrText = await attempt.text().catch(() => "");
    // Retry next candidate model on 404 (not found/deprecated) or 429 (quota/free-tier limit)
    if (attempt.status !== 404 && attempt.status !== 429) {
      throw new Error(`Gemini (${model}) error — ${extractGoogleError(attempt.status, lastErrText)}`);
    }
  }

  if (!res) {
    throw new Error(`Gemini (${usedModel}) error — ${extractGoogleError(lastStatus, lastErrText)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Gemini returned an empty nutrition estimate.");
  }

  const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  const parsedJson = JSON.parse(cleaned) as unknown;
  const normalizedInput = Array.isArray(parsedJson)
    ? { mealSummary: "Estimated Meal", confidence: "medium", items: parsedJson }
    : parsedJson && typeof parsedJson === "object"
      ? {
          ...(parsedJson as Record<string, unknown>),
          confidence:
            typeof (parsedJson as Record<string, unknown>).confidence === "string"
              ? String((parsedJson as Record<string, unknown>).confidence).toLowerCase()
              : "medium",
        }
      : parsedJson;
  const validated = MealEstimateResultSchema.parse(normalizedInput);
  return {
    ...validated,
    items: validated.items.map((it) => ({
      ...it,
      calories: Math.round(it.calories),
      proteinG: Math.round(it.proteinG * 10) / 10,
      carbsG: Math.round(it.carbsG * 10) / 10,
      fatG: Math.round(it.fatG * 10) / 10,
      fiberG: Math.round(it.fiberG * 10) / 10,
      servingGrams: Math.round(it.servingGrams * 10) / 10,
    })),
  };
}

export interface OnboardingExerciseCatalogEntry {
  id: string;
  name: string;
  category: string;
  equipment: string | null;
  primaryMuscles: string[];
}

const normalizeSectionType = (val: unknown): "regular" | "superset" | "circuit" => {
  const s = typeof val === "string" ? val.trim().toLowerCase().replace(/[\s_-]+/g, "") : "";
  if (s === "superset") return "superset";
  if (s === "circuit" || s === "hiit" || s === "emom" || s === "amrap") return "circuit";
  return "regular";
};

const safeText = (max: number, fallback = "") =>
  z.preprocess(
    (v) => (v === null || v === undefined ? fallback : String(v).trim().slice(0, max)),
    z.string().max(max)
  );

export const AiPlanExerciseSchema = z.object({
  exerciseId: z.string().trim().min(1),
  exerciseName: z.string().trim().min(1).max(160),
  prescribedSets: z.preprocess(
    (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(10, Math.max(1, Math.round(n))) : 3;
    },
    z.number().int().min(1).max(10)
  ),
  repRangeLabel: safeText(40, "8-12"),
  rirTarget: safeText(20, "2"),
  restSeconds: z.preprocess(
    (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(300, Math.max(15, Math.round(n))) : 90;
    },
    z.number().int().min(15).max(300)
  ),
  coachCue: safeText(300, ""),
});

export const AiPlanSectionSchema = z.object({
  title: safeText(80, "Workout").pipe(z.string().min(1)),
  sectionType: z.preprocess(normalizeSectionType, z.enum(["regular", "superset", "circuit"])),
  sectionNotes: safeText(500, "").optional().default(""),
  exercises: z.array(AiPlanExerciseSchema).min(1).max(12),
});

export const AiPlanSessionSchema = z.object({
  title: safeText(120, "Workout Session").pipe(z.string().min(2)),
  suggestedDays: z.preprocess(
    (v) =>
      Array.isArray(v)
        ? v
            .map((d) => Number(d))
            .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7)
            .slice(0, 7)
        : [],
    z.array(z.number().int().min(1).max(7)).max(7)
  ),
  workoutNotes: safeText(800, ""),
  sections: z.array(AiPlanSectionSchema).min(1).max(6),
});

export const AiOnboardingPlanSchema = z.object({
  programSummary: safeText(1200, ""),
  injurySafetyNotes: safeText(800, ""),
  recommendedNutrition: z
    .object({
      calories: z.coerce.number().int().min(1000).max(6000).nullable().optional(),
      proteinG: z.coerce.number().int().min(40).max(400).nullable().optional(),
      carbsG: z.coerce.number().int().min(20).max(800).nullable().optional(),
      fatG: z.coerce.number().int().min(20).max(250).nullable().optional(),
      rationale: safeText(400, "").optional().default(""),
    })
    .nullable()
    .optional(),
  sessions: z.array(AiPlanSessionSchema).min(1).max(6),
});

export type AiOnboardingPlan = z.infer<typeof AiOnboardingPlanSchema>;

/**
 * Generates a tailored multi-session workout program from a client's onboarding questionnaire,
 * strictly grounded in real exercise IDs from the trainer's TrainEngine Exercise Database.
 */
export async function generateAiPlanFromOnboarding(input: {
  clientName?: string | null;
  responses: Record<string, unknown>;
  exercises: OnboardingExerciseCatalogEntry[];
  trainerNotes?: string | null;
}): Promise<AiOnboardingPlan> {
  if (!isGeminiConfigured()) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  if (input.exercises.length === 0) {
    throw new Error("Exercise library is empty — add exercises before generating an AI Plan.");
  }

  // Send compact pipe-delimited exercise list so Gemini picks ONLY valid DB IDs
  const byId = new Map<string, OnboardingExerciseCatalogEntry>();
  const byNameLower = new Map<string, OnboardingExerciseCatalogEntry>();
  for (const ex of input.exercises) {
    byId.set(ex.id, ex);
    byNameLower.set(ex.name.toLowerCase().trim(), ex);
  }

  // Cap at 350 concise catalog entries to keep prompt fast & focused
  const catalogLines = input.exercises
    .slice(0, 350)
    .map(
      (e) =>
        `${e.id} | ${e.name} | ${e.category} | ${e.equipment || "Bodyweight"} | ${(e.primaryMuscles || []).join(",")}`
    )
    .join("\n");

  const r = input.responses;
  const daysRaw = Number(r.daysPerWeek);
  const targetDays = Number.isFinite(daysRaw) && daysRaw >= 1 && daysRaw <= 6 ? Math.round(daysRaw) : 3;

  const prompt = [
    `You are an expert strength & conditioning coach designing a practical, personalized workout program for a personal training client.`,
    `Client Name: ${input.clientName || "New Client"}`,
    `Client Onboarding Intake JSON:`,
    JSON.stringify(r, null, 2),
    input.trainerNotes ? `Additional Coach Notes: "${input.trainerNotes}"` : "",
    ``,
    `STRICT RULES:`,
    `1. Create ${targetDays} distinct workout sessions tailored to the client's fitness experience, main reasons, target focus areas, enjoyed activities, session duration, and equipment access.`,
    `2. SAFETY FIRST: Respect every injury, joint limitation, or exercise dislike mentioned in the intake. Avoid aggravating movements and add brief injury-aware cues.`,
    `3. CRITICAL: EVERY exercise in your output MUST use an exact "exerciseId" and "exerciseName" copied verbatim from the AVAILABLE EXERCISE DATABASE below. NEVER invent exercise IDs.`,
    `4. Each session should have 1-2 clean sections (e.g. "Warmup / Mobility" if helpful, plus "Main Workout") with 4-7 well-chosen exercises total depending on session duration. IMPORTANT: "sectionType" MUST ALWAYS be strictly one of "regular", "superset", or "circuit" (use "regular" for Warmup, Mobility, Cooldown, and Main Workout sections).`,
    `5. "suggestedDays" uses ISO day numbers: 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat, 7=Sun.`,
    `6. Include realistic daily calorie & macro target suggestions in "recommendedNutrition" if height/weight/goal info is present (or sensible starting guidance).`,
    ``,
    `Return ONLY valid JSON matching this exact shape:`,
    `{`,
    `  "programSummary": "2-3 sentence overview of why this split matches their goals, challenges, and schedule",`,
    `  "injurySafetyNotes": "Short summary of injury/pain modifications or 'No injuries reported'",`,
    `  "recommendedNutrition": { "calories": 2100, "proteinG": 150, "carbsG": 210, "fatG": 65, "rationale": "1 sentence explanation" },`,
    `  "sessions": [`,
    `    {`,
    `      "title": "Day 1 — Full Body Strength",`,
    `      "suggestedDays": [1],`,
    `      "workoutNotes": "Warm up 5 min, focus on controlled tempo.",`,
    `      "sections": [`,
    `        {`,
    `          "title": "Workout",`,
    `          "sectionType": "regular",`,
    `          "sectionNotes": "",`,
    `          "exercises": [`,
    `            {`,
    `              "exerciseId": "<exact-uuid-from-catalog>",`,
    `              "exerciseName": "<exact-name-from-catalog>",`,
    `              "prescribedSets": 3,`,
    `              "repRangeLabel": "8-10",`,
    `              "rirTarget": "2",`,
    `              "restSeconds": 90,`,
    `              "coachCue": "Short form/injury cue"`,
    `            }`,
    `          ]`,
    `        }`,
    `      ]`,
    `    }`,
    `  ]`,
    `}`,
    ``,
    `AVAILABLE EXERCISE DATABASE (id | name | category | equipment | primaryMuscles):`,
    catalogLines,
  ]
    .filter(Boolean)
    .join("\n");

  const candidates = getTextModelCandidates();
  let res: Response | null = null;
  let lastModel = candidates[0];
  let lastStatus = 500;
  let lastErrText = "";

  for (const model of candidates) {
    lastModel = model;
    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`;
    const attempt = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": config.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.3,
          responseMimeType: "application/json",
        },
      }),
    });
    if (attempt.ok) {
      res = attempt;
      break;
    }
    lastStatus = attempt.status;
    lastErrText = await attempt.text().catch(() => "");
    if (attempt.status !== 404 && attempt.status !== 429) {
      throw new Error(`Gemini (${model}) error — ${extractGoogleError(attempt.status, lastErrText)}`);
    }
  }

  if (!res) {
    throw new Error(`Gemini (${lastModel}) error — ${extractGoogleError(lastStatus, lastErrText)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Gemini returned an empty AI Plan.");
  }

  const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
  const parsedJson = JSON.parse(cleaned) as unknown;
  const parsedResult = AiOnboardingPlanSchema.safeParse(parsedJson);
  if (!parsedResult.success) {
    const firstIssue = parsedResult.error.issues[0];
    throw new Error(
      `AI Plan response format issue${firstIssue ? ` (${firstIssue.path.join(".")}: ${firstIssue.message})` : ""}. Please try generating again.`
    );
  }
  const validated = parsedResult.data;

  // Strictly reconcile every exerciseId against the real DB catalog
  const reconciledSessions = validated.sessions
    .map((secSession) => ({
      ...secSession,
      sections: secSession.sections
        .map((sec) => ({
          ...sec,
          exercises: sec.exercises
            .map((ex) => {
              let match = byId.get(ex.exerciseId);
              if (!match) {
                match = byNameLower.get(ex.exerciseName.toLowerCase().trim());
              }
              if (!match) {
                const needle = ex.exerciseName.toLowerCase().trim();
                match = input.exercises.find(
                  (c) => c.name.toLowerCase().includes(needle) || needle.includes(c.name.toLowerCase())
                );
              }
              if (!match) return null;
              return {
                ...ex,
                exerciseId: match.id,
                exerciseName: match.name,
              };
            })
            .filter((x): x is NonNullable<typeof x> => x !== null),
        }))
        .filter((sec) => sec.exercises.length > 0),
    }))
    .filter((s) => s.sections.length > 0);

  if (reconciledSessions.length === 0) {
    throw new Error("AI Plan did not match exercises in your database. Please try again.");
  }

  return {
    ...validated,
    sessions: reconciledSessions,
  };
}

export interface VeoGenerationRequest {
  prompt: string;
  referenceImageBase64?: string | null;
  referenceImageMimeType?: string | null;
  aspectRatio?: "16:9" | "9:16";
  durationSeconds?: number;
}

export interface StartedVideoOperation {
  operationName: string;
  provider: "interactions" | "veo";
  immediateResult?: VeoPollResult;
}

export interface VeoPollResult {
  done: boolean;
  error?: string;
  videoUri?: string;
  videoBytesBase64?: string;
}

/**
 * Recursively extracts the first generated video block (base64 `data` or `uri`)
 * from an Interactions API response (`outputs`, `steps`, `output_video`, etc.).
 */
function extractVideoFromInteraction(payload: unknown): { videoBytesBase64?: string; videoUri?: string } {
  const seen = new Set<unknown>();
  const walk = (node: unknown): { videoBytesBase64?: string; videoUri?: string } | null => {
    if (!node || typeof node !== "object" || seen.has(node)) return null;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const item of node) {
        const hit = walk(item);
        if (hit) return hit;
      }
      return null;
    }
    const rec = node as Record<string, unknown>;
    const typeVal = String(rec.type || "").toLowerCase();
    const mimeVal = String(rec.mime_type || rec.mimeType || "").toLowerCase();
    const isVideoObj = typeVal === "video" || mimeVal.startsWith("video/");
    if (isVideoObj) {
      if (typeof rec.data === "string" && rec.data.length > 64) {
        return { videoBytesBase64: rec.data };
      }
      if (typeof rec.bytesBase64Encoded === "string" && rec.bytesBase64Encoded.length > 64) {
        return { videoBytesBase64: rec.bytesBase64Encoded };
      }
      if (typeof rec.uri === "string" && rec.uri.length > 8) {
        return { videoUri: rec.uri };
      }
    }
    for (const val of Object.values(rec)) {
      const hit = walk(val);
      if (hit) return hit;
    }
    return null;
  };
  return walk(payload) ?? {};
}

/**
 * Starts asynchronous video generation using:
 * - Option 1 (default): Gemini Omni Flash (`gemini-omni-1.2-flash`) via the Interactions API (`/v1beta/interactions`)
 *   with `background: true`, supporting character reference images directly with your AI Studio API key.
 * - Fallback: Veo (`veo-*`) via `:predictLongRunning`.
 */
export async function startVeoVideoGeneration(req: VeoGenerationRequest): Promise<StartedVideoOperation> {
  const videoKey = getVideoApiKey();
  if (videoKey.length <= 10) {
    throw new Error("GEMINI_VIDEO_KEY (or GEMINI_API_KEY) is not configured in .env on the server.");
  }

  const model = getActiveVideoModel();
  const hasRefImage = Boolean(req.referenceImageBase64 && req.referenceImageMimeType);

  // Route 1: Gemini Omni Flash via Interactions API (/v1beta/interactions)
  if (!model.startsWith("veo-")) {
    const durationHint = req.durationSeconds ? `${req.durationSeconds}-second` : "6-second";
    const aspectHint = req.aspectRatio === "9:16" ? "vertical 9:16" : "landscape 16:9";
    const fullPrompt = `${req.prompt}\n\nGenerate a ${durationHint}, ${aspectHint} silent studio demonstration video (MP4).`;

    const inputItems: Array<Record<string, unknown>> = [{ type: "text", text: fullPrompt }];
    if (hasRefImage) {
      inputItems.push({
        type: "image",
        mime_type: req.referenceImageMimeType,
        data: req.referenceImageBase64,
      });
    }

    const res = await fetch(`${GEMINI_API_BASE}/interactions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": videoKey,
      },
      body: JSON.stringify({
        model,
        background: true,
        input: inputItems,
        response_modalities: ["video"],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Gemini Interactions (${model}) rejected request — ${extractGoogleError(res.status, errText)}`);
    }

    const json = (await res.json()) as {
      id?: string;
      status?: string;
      error?: { message?: string };
    };
    if (!json.id) {
      throw new Error("Gemini Interactions API did not return an interaction id.");
    }

    // Handle the case where the interaction already completed synchronously
    const st = (json.status || "").toLowerCase();
    if (st === "completed") {
      const media = extractVideoFromInteraction(json);
      return {
        operationName: `interactions/${json.id}`,
        provider: "interactions",
        immediateResult: { done: true, ...media },
      };
    }
    if (st === "failed" || st === "cancelled") {
      throw new Error(json.error?.message || `Gemini interaction ${st}`);
    }

    return {
      operationName: `interactions/${json.id}`,
      provider: "interactions",
    };
  }

  // Route 2: Legacy / Vertex-style Veo models via :predictLongRunning
  const isVeo31 = model.includes("veo-3.1");
  const instance: Record<string, unknown> = { prompt: req.prompt };
  if (hasRefImage) {
    if (isVeo31) {
      instance.referenceImages = [
        {
          image: {
            bytesBase64Encoded: req.referenceImageBase64,
            mimeType: req.referenceImageMimeType,
          },
          referenceType: "asset",
        },
      ];
    } else {
      instance.image = {
        bytesBase64Encoded: req.referenceImageBase64,
        mimeType: req.referenceImageMimeType,
      };
    }
  }

  const durationSeconds = hasRefImage || !isVeo31 ? 8 : req.durationSeconds || 6;
  const parameters: Record<string, unknown> = {
    aspectRatio: req.aspectRatio || "16:9",
    durationSeconds,
    personGeneration: hasRefImage ? "allow_adult" : "allow_all",
  };

  const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:predictLongRunning`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": videoKey,
    },
    body: JSON.stringify({ instances: [instance], parameters }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Veo (${model}) rejected request — ${extractGoogleError(res.status, errText)}`);
  }

  const json = (await res.json()) as { name?: string };
  if (!json.name) {
    throw new Error("Veo did not return an operation name.");
  }
  return { operationName: json.name, provider: "veo" };
}

export async function pollVeoOperation(
  operationName: string,
  provider: "interactions" | "veo" = "interactions"
): Promise<VeoPollResult> {
  const videoKey = getVideoApiKey();
  if (videoKey.length <= 10) {
    throw new Error("GEMINI_VIDEO_KEY (or GEMINI_API_KEY) is not configured.");
  }
  const cleanName = operationName.replace(/^\/+/, "");
  const url = `${GEMINI_API_BASE}/${cleanName}`;
  const res = await fetch(url, {
    headers: { "x-goog-api-key": videoKey },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Video poll error — ${extractGoogleError(res.status, errText)}`);
  }

  if (provider === "interactions" || cleanName.startsWith("interactions/")) {
    const json = (await res.json()) as {
      status?: string;
      error?: { message?: string };
    };
    const st = (json.status || "").toLowerCase();
    if (st === "in_progress" || st === "queued" || st === "running" || st === "pending" || !st) {
      return { done: false };
    }
    if (st === "failed" || st === "cancelled") {
      return { done: true, error: json.error?.message || `Video generation ${st}` };
    }
    const media = extractVideoFromInteraction(json);
    if (!media.videoBytesBase64 && !media.videoUri) {
      return {
        done: true,
        error: "Gemini completed the interaction without returning an MP4 video output.",
      };
    }
    return { done: true, ...media };
  }

  const json = (await res.json()) as {
    done?: boolean;
    error?: { message?: string };
    response?: {
      generateVideoResponse?: {
        generatedSamples?: Array<{
          video?: { uri?: string; bytesBase64Encoded?: string };
        }>;
      };
      predictions?: Array<{ bytesBase64Encoded?: string; uri?: string }>;
    };
  };

  if (!json.done) return { done: false };
  if (json.error) {
    return { done: true, error: json.error.message || "Veo generation failed" };
  }

  const sample = json.response?.generateVideoResponse?.generatedSamples?.[0]?.video;
  const pred = json.response?.predictions?.[0];
  return {
    done: true,
    videoUri: sample?.uri || pred?.uri,
    videoBytesBase64: sample?.bytesBase64Encoded || pred?.bytesBase64Encoded,
  };
}

export async function downloadVeoVideoBuffer(result: VeoPollResult): Promise<Buffer> {
  if (result.videoBytesBase64) {
    return Buffer.from(result.videoBytesBase64, "base64");
  }
  if (!result.videoUri) {
    throw new Error("Video generation completed without returning video bytes or a download URI.");
  }
  const res = await fetch(result.videoUri, {
    headers: { "x-goog-api-key": getVideoApiKey() },
    redirect: "follow",
  });
  if (!res.ok) {
    throw new Error(`Failed downloading generated video (${res.status})`);
  }
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Expands common strength-training shorthand (especially "DB" -> "Dumbbell")
 * so video models render the exact equipment instead of guessing abbreviations.
 */
export function expandExercisePromptName(name: string): string {
  return name
    .replace(/\bDBs\b/gi, "Dumbbells")
    .replace(/\bDB\b/gi, "Dumbbell")
    .replace(/\bBB\b/gi, "Barbell")
    .replace(/\bKB\b/gi, "Kettlebell")
    .replace(/\bRDL\b/gi, "Romanian Deadlift")
    .replace(/\s+/g, " ")
    .trim();
}

export function renderAnimationPrompt(
  template: string,
  vars: { exerciseName: string; equipment?: string | null; instructions?: string | null; gender: "male" | "female" }
): string {
  const expandedName = expandExercisePromptName(vars.exerciseName);
  const expandedEquipment = vars.equipment ? expandExercisePromptName(vars.equipment) : "bodyweight";
  const cleanInstructions = (vars.instructions || "").replace(/\s+/g, " ").trim();
  const hasInstructionsPlaceholder = /\{\{\s*instructions\s*\}\}/i.test(template);

  let rendered = template
    .replace(/\{\{\s*exerciseName\s*\}\}/gi, expandedName)
    .replace(/\{\{\s*equipment\s*\}\}/gi, expandedEquipment)
    .replace(/\{\{\s*instructions\s*\}\}/gi, cleanInstructions)
    .replace(/\{\{\s*gender\s*\}\}/gi, vars.gender)
    .trim();

  if (!hasInstructionsPlaceholder && cleanInstructions) {
    const snippet = cleanInstructions.slice(0, 450);
    rendered = `${rendered}\n\nMovement execution details: ${snippet}`;
  }

  return rendered;
}
