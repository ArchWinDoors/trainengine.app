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
