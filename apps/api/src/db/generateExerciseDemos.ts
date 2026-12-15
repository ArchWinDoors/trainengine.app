/**
 * Batch AI Demo Video Generator for Global Exercises (Male & Female variants)
 *
 * Reads all global exercises from PostgreSQL, expands shorthand ("DB" -> "Dumbbell", etc.),
 * uses each exercise's description/instructions + your saved Male & Female character styles
 * from Platform Admin -> AI Studio, generates videos via Veo / Gemini Omni Flash,
 * uploads MP4 + 1st-frame PNG thumbnail (via ffmpeg) to S3, and saves keys back to Postgres.
 *
 * Resumable & idempotent: skips exercises that already have a video for a given gender
 * unless OVERWRITE=1 is set.
 *
 * Examples:
 *   DRY_RUN=1 npm run ai:generate-demos
 *   LIMIT=2 npm run ai:generate-demos
 *   GENDERS=male npm run ai:generate-demos
 *   MATCH="shoulder" npm run ai:generate-demos
 *   npm run ai:generate-demos
 */
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { config } from "../config.js";
import { pool, withRlsTx } from "./pool.js";
import {
  downloadVeoVideoBuffer,
  expandExercisePromptName,
  getActiveVideoModel,
  isGeminiConfigured,
  pollVeoOperation,
  renderAnimationPrompt,
  startVeoVideoGeneration,
} from "../lib/gemini.js";
import { fetchBufferFromS3, resolveCdnUrl, uploadBufferToS3 } from "../lib/s3.js";

const execFileAsync = promisify(execFile);

type Gender = "male" | "female";

interface GlobalExerciseRow {
  id: string;
  slug: string;
  name: string;
  equipment: string | null;
  instructions: string | null;
  demo_video_key: string | null;
  thumbnail_key: string | null;
  female_demo_video_key: string | null;
  female_thumbnail_key: string | null;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseBoolEnv(val: string | undefined): boolean {
  if (!val) return false;
  return ["1", "true", "yes", "on"].includes(val.trim().toLowerCase());
}

async function checkFfmpegAvailable(): Promise<boolean> {
  try {
    await execFileAsync("ffmpeg", ["-version"], { timeout: 5_000 });
    return true;
  } catch {
    return false;
  }
}

async function extractThumbnailFromMp4Buffer(mp4Buffer: Buffer): Promise<Buffer | null> {
  const id = `te-batch-thumb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const inPath = path.join(os.tmpdir(), `${id}.mp4`);
  const outPath = path.join(os.tmpdir(), `${id}.png`);
  try {
    await fs.writeFile(inPath, mp4Buffer);
    const runFfmpeg = async (seekSec: string) => {
      await execFileAsync(
        "ffmpeg",
        ["-y", "-ss", seekSec, "-i", inPath, "-vframes", "1", "-vf", "scale='min(640,iw)':-2", outPath],
        { timeout: 15_000 }
      );
      const buf = await fs.readFile(outPath);
      return buf.length > 0 ? buf : null;
    };
    try {
      const first = await runFfmpeg("0.15");
      if (first) return first;
    } catch {
      // Retry at 0s for short clips
    }
    return await runFfmpeg("0");
  } catch {
    return null;
  } finally {
    await fs.unlink(inPath).catch(() => undefined);
    await fs.unlink(outPath).catch(() => undefined);
  }
}

async function loadCharacterReference(
  key: string | null
): Promise<{ base64: string; mimeType: string } | null> {
  if (!key) return null;
  try {
    const fetched = await fetchBufferFromS3(key);
    return {
      base64: fetched.buffer.toString("base64"),
      mimeType: fetched.contentType || "image/png",
    };
  } catch {
    const cdnUrl = resolveCdnUrl(key);
    if (!cdnUrl) return null;
    try {
      const resp = await fetch(cdnUrl);
      if (!resp.ok) return null;
      return {
        base64: Buffer.from(await resp.arrayBuffer()).toString("base64"),
        mimeType: resp.headers.get("content-type") || "image/png",
      };
    } catch {
      return null;
    }
  }
}

async function main() {
  const dryRun = parseBoolEnv(process.env.DRY_RUN) || process.argv.includes("--dry-run");
  const overwrite = parseBoolEnv(process.env.OVERWRITE) || process.argv.includes("--overwrite");
  const limitRaw = process.env.LIMIT ? Number.parseInt(process.env.LIMIT, 10) : null;
  const limit = limitRaw && Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : null;
  const delaySec = Math.max(0, Number.parseInt(process.env.DELAY_SEC || "8", 10) || 8);
  const slugFilter = (process.env.SLUG || "").trim().toLowerCase();
  const matchFilter = (process.env.MATCH || "").trim().toLowerCase();
  const gendersRaw = (process.env.GENDERS || "male,female")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is Gender => s === "male" || s === "female");
  const genders: Gender[] = gendersRaw.length > 0 ? gendersRaw : ["male", "female"];

  console.log("============================================================");
  console.log("TrainEngine Batch AI Exercise Demo Video Generator");
  console.log("============================================================");
  console.log(`Video model : ${getActiveVideoModel()}`);
  console.log(`Genders     : ${genders.join(", ")}`);
  console.log(`Mode        : ${dryRun ? "DRY RUN (no API calls / no uploads)" : "LIVE GENERATION"}`);
  console.log(`Overwrite   : ${overwrite ? "YES" : "NO (resumable — skips existing videos)"}`);
  if (limit) console.log(`Limit       : ${limit} video(s)`);
  if (slugFilter) console.log(`Slug filter : ${slugFilter}`);
  if (matchFilter) console.log(`Name filter : "${matchFilter}"`);

  if (!dryRun && !isGeminiConfigured()) {
    throw new Error("GEMINI_API_KEY is not configured in .env");
  }
  if (!dryRun && (!config.AWS_ACCESS_KEY_ID || !config.AWS_SECRET_ACCESS_KEY)) {
    throw new Error("AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY not configured in .env");
  }

  const hasFfmpeg = await checkFfmpegAvailable();
  console.log(
    `ffmpeg      : ${
      hasFfmpeg
        ? "installed (auto-extracts 1st-frame PNG thumbnail + poster)"
        : "NOT installed (videos will still upload; run `sudo apt install -y ffmpeg` for auto thumbnails)"
    }`
  );

  // 1. Load AI Studio config + global exercises from Postgres
  const { aiCfg, exercises } = await withRlsTx({ role: "platform_admin" }, async (db) => {
    const cfgRes = await db.query<{ ai_animation_config: Record<string, unknown> }>(
      `SELECT ai_animation_config FROM platform_settings WHERE id = 1`
    );
    const exRes = await db.query<GlobalExerciseRow>(
      `SELECT id, slug, name, equipment, instructions,
              demo_video_key, thumbnail_key,
              female_demo_video_key, female_thumbnail_key
       FROM exercises
       WHERE trainer_id IS NULL
       ORDER BY LOWER(name) ASC`
    );
    return {
      aiCfg: cfgRes.rows[0]?.ai_animation_config ?? {},
      exercises: exRes.rows,
    };
  });

  const template =
    typeof aiCfg.promptTemplate === "string" && aiCfg.promptTemplate.trim().length >= 10
      ? aiCfg.promptTemplate
      : "Clean studio fitness exercise demonstration on a pure solid white #FFFFFF background. The athletic {{gender}} character performs {{exerciseName}} ({{equipment}}) with textbook biomechanics and smooth controlled tempo.";
  const aspectRatio: "16:9" | "9:16" = aiCfg.aspectRatio === "9:16" ? "9:16" : "16:9";
  const durationSeconds = typeof aiCfg.durationSeconds === "number" ? aiCfg.durationSeconds : 6;

  const maleCharKey = typeof aiCfg.maleCharacterKey === "string" ? aiCfg.maleCharacterKey : null;
  const femaleCharKey = typeof aiCfg.femaleCharacterKey === "string" ? aiCfg.femaleCharacterKey : null;

  const refs: Record<Gender, { base64: string; mimeType: string } | null> = {
    male: dryRun ? null : await loadCharacterReference(maleCharKey),
    female: dryRun ? null : await loadCharacterReference(femaleCharKey),
  };
  console.log(
    `Male ref    : ${maleCharKey ? (dryRun ? maleCharKey : refs.male ? `loaded (${maleCharKey})` : `FAILED to load ${maleCharKey}`) : "none configured"}`
  );
  console.log(
    `Female ref  : ${femaleCharKey ? (dryRun ? femaleCharKey : refs.female ? `loaded (${femaleCharKey})` : `FAILED to load ${femaleCharKey}`) : "none configured"}`
  );

  // 2. Build pending job queue
  const queue: Array<{ ex: GlobalExerciseRow; gender: Gender; prompt: string }> = [];
  let skippedExisting = 0;

  for (const ex of exercises) {
    if (slugFilter && ex.slug.toLowerCase() !== slugFilter) continue;
    if (matchFilter && !ex.name.toLowerCase().includes(matchFilter) && !ex.slug.toLowerCase().includes(matchFilter)) {
      continue;
    }

    for (const gender of genders) {
      const existingKey = gender === "female" ? ex.female_demo_video_key : ex.demo_video_key;
      if (existingKey && !overwrite) {
        skippedExisting++;
        continue;
      }
      const prompt = renderAnimationPrompt(template, {
        exerciseName: ex.name,
        equipment: ex.equipment,
        instructions: ex.instructions,
        gender,
      });
      queue.push({ ex, gender, prompt });
    }
  }

  const jobsToRun = limit ? queue.slice(0, limit) : queue;
  console.log("------------------------------------------------------------");
  console.log(`Global exercises found : ${exercises.length}`);
  console.log(`Already have video     : ${skippedExisting} slot(s) skipped`);
  console.log(`Queued to generate     : ${jobsToRun.length}${limit && queue.length > limit ? ` (of ${queue.length} total missing)` : ""}`);
  console.log("------------------------------------------------------------");

  if (jobsToRun.length === 0) {
    console.log("Nothing to generate — all matching global exercises already have demo videos!");
    return;
  }

  if (dryRun) {
    for (const [idx, item] of jobsToRun.entries()) {
      const expanded = expandExercisePromptName(item.ex.name);
      console.log(`\n[${idx + 1}/${jobsToRun.length}] ${item.ex.name} (${item.ex.slug}) [${item.gender.toUpperCase()}]`);
      if (expanded !== item.ex.name) {
        console.log(`  Expanded title -> "${expanded}"`);
      }
      console.log(`  Prompt: ${item.prompt.replace(/\n+/g, " | ")}`);
    }
    console.log("\nDry run complete. Re-run without DRY_RUN=1 to start generating videos.");
    return;
  }

  // 3. Execute sequentially with rate-limit retry + immediate S3 & DB persistence
  let succeeded = 0;
  const failures: Array<{ name: string; gender: Gender; error: string }> = [];

  for (const [idx, item] of jobsToRun.entries()) {
    const label = `[${idx + 1}/${jobsToRun.length}] ${item.ex.name} (${item.gender})`;
    const startedAt = Date.now();
    console.log(`\n▶ ${label}`);
    const expanded = expandExercisePromptName(item.ex.name);
    if (expanded !== item.ex.name) {
      console.log(`  Expanded title: "${item.ex.name}" -> "${expanded}"`);
    }

    try {
      const ref = refs[item.gender];

      // Start operation with automatic backoff retry on HTTP 429 / transient 503
      let started = null as Awaited<ReturnType<typeof startVeoVideoGeneration>> | null;
      for (let retry = 0; retry < 4; retry++) {
        try {
          started = await startVeoVideoGeneration({
            prompt: item.prompt,
            referenceImageBase64: ref?.base64 ?? null,
            referenceImageMimeType: ref?.mimeType ?? null,
            aspectRatio,
            durationSeconds,
          });
          break;
        } catch (err) {
          const msg = (err as Error).message || "";
          const isTransient = msg.includes("(429") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("(503");
          if (isTransient && retry < 3) {
            const waitSec = 30 * (retry + 1);
            console.log(`  ⏳ Rate-limited / transient error (${msg}). Waiting ${waitSec}s before retry ${retry + 2}/4…`);
            await sleep(waitSec * 1000);
            continue;
          }
          throw err;
        }
      }

      if (!started) throw new Error("Failed to start video generation operation.");
      console.log(`  Started (${started.provider}): ${started.operationName}`);

      // Poll until done (up to ~6 minutes per video)
      let pollResult = started.immediateResult ?? null;
      for (let attempt = 0; attempt < 72 && !pollResult?.done; attempt++) {
        await sleep(5_000);
        pollResult = await pollVeoOperation(started.operationName, started.provider);
        if (!pollResult.done && (attempt + 1) % 6 === 0) {
          const elapsed = Math.round((Date.now() - startedAt) / 1000);
          console.log(`  … still rendering (${elapsed}s elapsed)`);
        }
      }

      if (!pollResult?.done) {
        throw new Error("Timed out waiting for video generation after 6 minutes.");
      }
      if (pollResult.error) {
        throw new Error(pollResult.error);
      }

      const mp4Buffer = await downloadVeoVideoBuffer(pollResult);
      const version = `v${Math.floor(Date.now() / 1000)}`;
      const videoKey =
        item.gender === "female"
          ? `exercises/${item.ex.slug}/female/${version}/demo.mp4`
          : `exercises/${item.ex.slug}/${version}/demo.mp4`;

      const uploadedVideo = await uploadBufferToS3({
        objectKey: videoKey,
        body: mp4Buffer,
        contentType: "video/mp4",
      });

      let thumbKey: string | null = null;
      if (hasFfmpeg) {
        const thumbBuf = await extractThumbnailFromMp4Buffer(mp4Buffer);
        if (thumbBuf) {
          const targetThumbKey =
            item.gender === "female"
              ? `exercises/${item.ex.slug}/female/${version}/thumb.png`
              : `exercises/${item.ex.slug}/${version}/thumb.png`;
          const uploadedThumb = await uploadBufferToS3({
            objectKey: targetThumbKey,
            body: thumbBuf,
            contentType: "image/png",
          });
          thumbKey = uploadedThumb.objectKey;
        }
      }

      // Persist immediately in PostgreSQL
      await withRlsTx({ role: "platform_admin" }, async (db) => {
        if (item.gender === "female") {
          await db.query(
            `UPDATE exercises
             SET female_demo_video_key = $2,
                 female_thumbnail_key = COALESCE($3, female_thumbnail_key),
                 female_poster_key = COALESCE($3, female_poster_key)
             WHERE id = $1 AND trainer_id IS NULL`,
            [item.ex.id, uploadedVideo.objectKey, thumbKey]
          );
        } else {
          await db.query(
            `UPDATE exercises
             SET demo_video_key = $2,
                 thumbnail_key = COALESCE($3, thumbnail_key),
                 poster_key = COALESCE($3, poster_key)
             WHERE id = $1 AND trainer_id IS NULL`,
            [item.ex.id, uploadedVideo.objectKey, thumbKey]
          );
        }
      });

      const elapsed = Math.round((Date.now() - startedAt) / 1000);
      const sizeMb = (mp4Buffer.length / (1024 * 1024)).toFixed(2);
      console.log(
        `  ✔ Saved ${uploadedVideo.objectKey} (${sizeMb} MB${thumbKey ? " + thumb.png" : ""}) in ${elapsed}s`
      );
      succeeded++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  ✖ FAILED ${label}: ${msg}`);
      failures.push({ name: item.ex.name, gender: item.gender, error: msg });
    }

    // Polite cooldown between video jobs
    if (idx < jobsToRun.length - 1 && delaySec > 0) {
      await sleep(delaySec * 1000);
    }
  }

  console.log("\n============================================================");
  console.log(`Batch complete: ${succeeded} generated, ${failures.length} failed, ${skippedExisting} skipped.`);
  if (failures.length > 0) {
    console.log("Failed items:");
    for (const f of failures) {
      console.log(`  - ${f.name} (${f.gender}): ${f.error}`);
    }
  }
  console.log("============================================================");
}

main()
  .catch((err) => {
    console.error("[ai:generate-demos] FATAL:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
