import { pool, withRlsTx } from "./pool.js";

function parseArg(name: string, fallback: string): string {
  const prefix = `--${name}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length).trim() : fallback;
}

function normalizeTitle(s: string): string {
  return s
    .toLowerCase()
    .replace(/[—–-]+/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

async function run() {
  const fromQuery = parseArg("from", "");
  const toQuery = parseArg("to", "");
  const workoutQuery = parseArg("workout", "");
  const assignQuery = parseArg("assign", "");
  const forceNew = process.argv.includes("--force-new");
  const isWildcardAssign = assignQuery === "*" || assignQuery.toLowerCase() === "all";
  const markAsStarter = process.argv.includes("--starter") || isWildcardAssign;

  if (!fromQuery || !toQuery || !workoutQuery) {
    throw new Error(
      'Missing required arguments. Usage:\n  npm run db:copy-workout -- --from=<source-slug> --to=<target-slug> --workout="<title>" [--assign="<client-or-*>"] [--starter]'
    );
  }

  console.log(
    `[copy-workout] Source trainer="${fromQuery}" -> Target trainer="${toQuery}" | Workout="${workoutQuery}" | Assign="${assignQuery || "(none)"}" | Starter=${markAsStarter}`
  );

  await withRlsTx({ role: "platform_admin" }, async (db) => {
    const allTrainersRes = await db.query<{ id: string; slug: string; business_name: string }>(
      `SELECT id, slug, business_name FROM trainers ORDER BY created_at ASC`
    );
    const findTrainer = (q: string) => {
      const ql = q.toLowerCase();
      return (
        allTrainersRes.rows.find((t) => t.slug.toLowerCase() === ql) ??
        allTrainersRes.rows.find(
          (t) => t.slug.toLowerCase().includes(ql) || t.business_name.toLowerCase().includes(ql)
        )
      );
    };

    const sourceTrainer = findTrainer(fromQuery);
    if (!sourceTrainer) {
      throw new Error(
        `Source trainer "${fromQuery}" not found. Available: ${allTrainersRes.rows
          .map((t) => `${t.slug} (${t.business_name})`)
          .join(", ")}`
      );
    }

    const targetTrainer = findTrainer(toQuery);
    if (!targetTrainer) {
      throw new Error(
        `Target trainer "${toQuery}" not found. Available: ${allTrainersRes.rows
          .map((t) => `${t.slug} (${t.business_name})`)
          .join(", ")}`
      );
    }

    // 1. Find source workout schema (exact or normalized substring match)
    const schemasRes = await db.query<{
      id: string;
      title: string;
      hero_image_url: string | null;
      workout_notes: string | null;
      is_template: boolean;
    }>(
      `SELECT id, title, hero_image_url, workout_notes, is_template
       FROM workout_schemas
       WHERE trainer_id = $1
       ORDER BY created_at ASC`,
      [sourceTrainer.id]
    );

    const normTarget = normalizeTitle(workoutQuery);
    const sourceSchema =
      schemasRes.rows.find((s) => normalizeTitle(s.title) === normTarget) ??
      schemasRes.rows.find((s) => normalizeTitle(s.title).includes(normTarget));

    if (!sourceSchema) {
      throw new Error(
        `Workout "${workoutQuery}" not found under ${sourceTrainer.slug}. Available: ${schemasRes.rows
          .map((s) => `"${s.title}"`)
          .join(", ")}`
      );
    }

    console.log(
      `[copy-workout] Found "${sourceSchema.title}" under ${sourceTrainer.business_name} (${sourceTrainer.slug})`
    );

    // 2. Check if target trainer already has this workout title (idempotent unless --force-new)
    let targetSchemaId: string;
    const existingTargetRes = await db.query<{ id: string; title: string }>(
      `SELECT id, title FROM workout_schemas WHERE trainer_id = $1 AND title = $2 LIMIT 1`,
      [targetTrainer.id, sourceSchema.title]
    );

    if (existingTargetRes.rows[0] && !forceNew) {
      targetSchemaId = existingTargetRes.rows[0].id;
      console.log(
        `[copy-workout] Target trainer ${targetTrainer.slug} already has "${sourceSchema.title}" (${targetSchemaId}) — reusing existing copy.`
      );
    } else {
      const insertedSchema = await db.query<{ id: string }>(
        `INSERT INTO workout_schemas (trainer_id, title, hero_image_url, workout_notes, is_template)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
          targetTrainer.id,
          sourceSchema.title,
          sourceSchema.hero_image_url,
          sourceSchema.workout_notes,
          sourceSchema.is_template,
        ]
      );
      targetSchemaId = insertedSchema.rows[0].id;

      // Copy sections in order
      const sectionsRes = await db.query<{
        id: string;
        title: string;
        section_type: string;
        section_notes: string | null;
        sort_order: number;
      }>(
        `SELECT id, title, section_type, section_notes, sort_order
         FROM workout_schema_sections
         WHERE schema_id = $1
         ORDER BY sort_order ASC, id ASC`,
        [sourceSchema.id]
      );

      let copiedExercises = 0;
      let clonedPrivateExercises = 0;

      for (const sec of sectionsRes.rows) {
        const newSecRes = await db.query<{ id: string }>(
          `INSERT INTO workout_schema_sections (trainer_id, schema_id, title, section_type, section_notes, sort_order)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id`,
          [targetTrainer.id, targetSchemaId, sec.title, sec.section_type, sec.section_notes, sec.sort_order]
        );
        const newSecId = newSecRes.rows[0].id;

        const exRows = await db.query<{
          exercise_id: string;
          sort_order: number;
          prescribed_sets: number;
          rep_range_label: string | null;
          time_target_label: string | null;
          rir_target: string | null;
          target_weight_kg: string | null;
          rest_seconds: number | null;
          tracking_columns: string[];
          coach_cue: string | null;
          technique_yt_id: string | null;
          technique_yt_start: number | null;
          technique_video_key: string | null;
        }>(
          `SELECT exercise_id, sort_order, prescribed_sets, rep_range_label, time_target_label,
                  rir_target, target_weight_kg, rest_seconds, tracking_columns, coach_cue,
                  technique_yt_id, technique_yt_start, technique_video_key
           FROM workout_schema_exercises
           WHERE section_id = $1
           ORDER BY sort_order ASC, id ASC`,
          [sec.id]
        );

        for (const ex of exRows.rows) {
          let resolvedExerciseId = ex.exercise_id;

          // If exercise is a private custom exercise owned by sourceTrainer, clone/match into targetTrainer so RLS allows access
          const exMetaRes = await db.query<{
            id: string;
            trainer_id: string | null;
            slug: string;
            name: string;
            category: string;
            primary_muscles: string[];
            secondary_muscles: string[];
            equipment: string | null;
            thumbnail_key: string | null;
            poster_key: string | null;
            demo_video_key: string | null;
            demo_video_webm_key: string | null;
            youtube_video_id: string | null;
            youtube_start_sec: number | null;
            technique_video_key: string | null;
            instructions: string | null;
            default_metrics: string[];
          }>(
            `SELECT id, trainer_id, slug, name, category, primary_muscles, secondary_muscles,
                    equipment, thumbnail_key, poster_key, demo_video_key, demo_video_webm_key,
                    youtube_video_id, youtube_start_sec, technique_video_key, instructions, default_metrics
             FROM exercises
             WHERE id = $1
             LIMIT 1`,
            [ex.exercise_id]
          );
          const meta = exMetaRes.rows[0];
          if (meta && meta.trainer_id && meta.trainer_id !== targetTrainer.id) {
            const matchGlobalOrTarget = await db.query<{ id: string }>(
              `SELECT id FROM exercises
               WHERE slug = $1 AND (trainer_id IS NULL OR trainer_id = $2)
               ORDER BY (trainer_id IS NULL) DESC
               LIMIT 1`,
              [meta.slug, targetTrainer.id]
            );
            if (matchGlobalOrTarget.rows[0]) {
              resolvedExerciseId = matchGlobalOrTarget.rows[0].id;
            } else {
              const clonedEx = await db.query<{ id: string }>(
                `INSERT INTO exercises (
                   trainer_id, slug, name, category, primary_muscles, secondary_muscles,
                   equipment, thumbnail_key, poster_key, demo_video_key, demo_video_webm_key,
                   youtube_video_id, youtube_start_sec, technique_video_key, instructions, default_metrics, is_published
                 )
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,TRUE)
                 RETURNING id`,
                [
                  targetTrainer.id,
                  meta.slug,
                  meta.name,
                  meta.category,
                  meta.primary_muscles,
                  meta.secondary_muscles,
                  meta.equipment,
                  meta.thumbnail_key,
                  meta.poster_key,
                  meta.demo_video_key,
                  meta.demo_video_webm_key,
                  meta.youtube_video_id,
                  meta.youtube_start_sec,
                  meta.technique_video_key,
                  meta.instructions,
                  meta.default_metrics,
                ]
              );
              resolvedExerciseId = clonedEx.rows[0].id;
              clonedPrivateExercises += 1;
            }
          }

          await db.query(
            `INSERT INTO workout_schema_exercises (
               trainer_id, section_id, exercise_id, sort_order, prescribed_sets,
               rep_range_label, time_target_label, rir_target, target_weight_kg,
               rest_seconds, tracking_columns, coach_cue,
               technique_yt_id, technique_yt_start, technique_video_key
             )
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
            [
              targetTrainer.id,
              newSecId,
              resolvedExerciseId,
              ex.sort_order,
              ex.prescribed_sets,
              ex.rep_range_label,
              ex.time_target_label,
              ex.rir_target,
              ex.target_weight_kg,
              ex.rest_seconds,
              ex.tracking_columns,
              ex.coach_cue,
              ex.technique_yt_id,
              ex.technique_yt_start,
              ex.technique_video_key,
            ]
          );
          copiedExercises += 1;
        }
      }

      console.log(
        `[copy-workout] Cloned "${sourceSchema.title}" -> ${targetTrainer.slug} (${sectionsRes.rows.length} sections, ${copiedExercises} exercises, ${clonedPrivateExercises} private exercises cloned).`
      );
    }

    // 3. If --starter or --assign="*" was requested, mark the plan as a Starter Plan so ALL future signups auto-receive it
    if (markAsStarter) {
      await db.query(
        `UPDATE workout_schemas SET is_starter = TRUE, updated_at = now() WHERE id = $1`,
        [targetSchemaId]
      );
      console.log(
        `[copy-workout] Marked "${sourceSchema.title}" as a Starter Plan on ${targetTrainer.slug} — every new client signup will receive it automatically!`
      );
    }

    // 4. Assign to existing client(s) if --assign was provided
    if (assignQuery) {
      const clientsRes = await db.query<{ id: string; full_name: string; email: string }>(
        `SELECT id, full_name, email
         FROM users
         WHERE trainer_id = $1 AND role = 'client' AND is_active = TRUE
         ORDER BY created_at ASC`,
        [targetTrainer.id]
      );

      let targetClients: Array<{ id: string; full_name: string; email: string }> = [];
      if (isWildcardAssign) {
        targetClients = clientsRes.rows;
        if (targetClients.length === 0) {
          console.log(
            `[copy-workout] No existing clients under ${targetTrainer.slug} yet — future signups will receive "${sourceSchema.title}" automatically.`
          );
        }
      } else {
        const qLower = assignQuery.toLowerCase();
        const found =
          clientsRes.rows.find((c) => c.email.toLowerCase() === qLower) ??
          clientsRes.rows.find((c) => c.full_name.toLowerCase() === qLower) ??
          clientsRes.rows.find(
            (c) => c.full_name.toLowerCase().includes(qLower) || c.email.toLowerCase().includes(qLower)
          );

        if (!found) {
          throw new Error(
            `Client "${assignQuery}" not found under ${targetTrainer.slug}. Active clients: ${
              clientsRes.rows.map((c) => `${c.full_name} <${c.email}>`).join(", ") || "(none)"
            }`
          );
        }
        targetClients = [found];
      }

      let newlyAssigned = 0;
      let alreadyAssigned = 0;

      for (const targetClient of targetClients) {
        const existingAssign = await db.query<{ id: string; is_active: boolean }>(
          `SELECT id, is_active
           FROM client_workout_assignments
           WHERE trainer_id = $1 AND client_id = $2 AND schema_id = $3
           LIMIT 1`,
          [targetTrainer.id, targetClient.id, targetSchemaId]
        );

        if (existingAssign.rows[0]) {
          if (!existingAssign.rows[0].is_active) {
            await db.query(`UPDATE client_workout_assignments SET is_active = TRUE WHERE id = $1`, [
              existingAssign.rows[0].id,
            ]);
            newlyAssigned += 1;
          } else {
            alreadyAssigned += 1;
          }
          if (!isWildcardAssign) {
            console.log(
              `[copy-workout] "${sourceSchema.title}" is already assigned to ${targetClient.full_name} (${targetClient.email}) under ${targetTrainer.slug}.`
            );
          }
        } else {
          const maxOrderRes = await db.query<{ next_order: number }>(
            `SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order
             FROM client_workout_assignments
             WHERE trainer_id = $1 AND client_id = $2 AND is_active = TRUE`,
            [targetTrainer.id, targetClient.id]
          );
          await db.query(
            `INSERT INTO client_workout_assignments (trainer_id, client_id, schema_id, sort_order, is_active)
             VALUES ($1, $2, $3, $4, TRUE)`,
            [targetTrainer.id, targetClient.id, targetSchemaId, maxOrderRes.rows[0].next_order]
          );
          newlyAssigned += 1;
          if (!isWildcardAssign) {
            console.log(
              `[copy-workout] Assigned "${sourceSchema.title}" to ${targetClient.full_name} (${targetClient.email}) under ${targetTrainer.slug}!`
            );
          }
        }
      }

      if (isWildcardAssign && targetClients.length > 0) {
        console.log(
          `[copy-workout] Wildcard assign complete for ${targetTrainer.slug}: ${newlyAssigned} newly assigned, ${alreadyAssigned} already assigned (${targetClients.length} total active clients).`
        );
      }
    }
  });

  await pool.end();
}

run().catch(async (err) => {
  console.error("[copy-workout] ERROR:", err instanceof Error ? err.message : err);
  await pool.end();
  process.exit(1);
});
