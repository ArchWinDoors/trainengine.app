import { z } from "zod";
import { config } from "../config.js";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";

export const ExerciseAutofillResultSchema = z.object({
  category: z.enum(["strength", "mobility", "cardio", "rehab", "core"]).default("strength"),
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

/**
 * Calls Gemini 2.5 Flash with structured JSON output to pre-fill an exercise's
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
    `  "category": "strength" | "mobility" | "cardio" | "rehab" | "core",`,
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

  const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(config.GEMINI_TEXT_MODEL)}:generateContent?key=${encodeURIComponent(config.GEMINI_API_KEY)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.25,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 260)}`);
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

export interface VeoGenerationRequest {
  prompt: string;
  referenceImageBase64?: string | null;
  referenceImageMimeType?: string | null;
  aspectRatio?: "16:9" | "9:16";
  durationSeconds?: number;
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
 * Starts an asynchronous Gemini Veo video generation job (predictLongRunning).
 * - On Veo 3.1 models with a character image: uses `referenceImages` (referenceType: "asset")
 *   for true character consistency + `durationSeconds: 8` + `personGeneration: "allow_adult"`.
 * - On Veo 3.0 / 2.0 with a character image: uses `image` + `durationSeconds: 8` + `personGeneration: "allow_adult"`.
 * - For text-to-video (no image): uses `personGeneration: "allow_all"`.
 */
export async function startVeoVideoGeneration(req: VeoGenerationRequest): Promise<{ operationName: string }> {
  if (!isGeminiConfigured()) {
    throw new Error("GEMINI_API_KEY is not configured in .env on the server.");
  }

  const model = config.GEMINI_VEO_MODEL.trim();
  const isVeo31 = model.includes("veo-3.1");
  const hasRefImage = Boolean(req.referenceImageBase64 && req.referenceImageMimeType);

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

  // Veo requires durationSeconds=8 when using referenceImages or Veo 3.0;
  // personGeneration must be "allow_adult" for image/reference-guided and "allow_all" for text-to-video.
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
      "x-goog-api-key": config.GEMINI_API_KEY,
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
  return { operationName: json.name };
}

export interface VeoPollResult {
  done: boolean;
  error?: string;
  videoUri?: string;
  videoBytesBase64?: string;
}

export async function pollVeoOperation(operationName: string): Promise<VeoPollResult> {
  if (!isGeminiConfigured()) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }
  const cleanName = operationName.replace(/^\/+/, "");
  const url = `${GEMINI_API_BASE}/${cleanName}`;
  const res = await fetch(url, {
    headers: { "x-goog-api-key": config.GEMINI_API_KEY },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Veo poll error — ${extractGoogleError(res.status, errText)}`);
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
    throw new Error("Veo completed without returning video bytes or a download URI.");
  }
  const res = await fetch(result.videoUri, {
    headers: { "x-goog-api-key": config.GEMINI_API_KEY },
    redirect: "follow",
  });
  if (!res.ok) {
    throw new Error(`Failed downloading generated video (${res.status})`);
  }
  return Buffer.from(await res.arrayBuffer());
}

export function renderAnimationPrompt(
  template: string,
  vars: { exerciseName: string; equipment?: string | null; instructions?: string | null; gender: "male" | "female" }
): string {
  return template
    .replace(/\{\{\s*exerciseName\s*\}\}/gi, vars.exerciseName)
    .replace(/\{\{\s*equipment\s*\}\}/gi, vars.equipment || "bodyweight")
    .replace(/\{\{\s*instructions\s*\}\}/gi, vars.instructions || "")
    .replace(/\{\{\s*gender\s*\}\}/gi, vars.gender);
}
