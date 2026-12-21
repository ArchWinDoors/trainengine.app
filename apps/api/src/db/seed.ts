import { deriveBrandTokens } from "@trainengine/shared";
import { config } from "../config.js";
import { hashPassword } from "../lib/crypto.js";
import { withRlsTx, pool } from "./pool.js";

async function seed() {
  const adminPasswordHash = await hashPassword(config.SEED_PLATFORM_ADMIN_PASSWORD);
  const demoTrainerPasswordHash = await hashPassword("CoachPass123!");
  const demoClientPasswordHash = await hashPassword("ClientPass123!");

  await withRlsTx({ role: "platform_admin" }, async (db) => {
    // 1. Platform Super-Admin
    await db.query(
      `INSERT INTO users (trainer_id, role, email, password_hash, full_name)
       VALUES (NULL, 'platform_admin', $1, $2, 'Train Engine Admin')
       ON CONFLICT (trainer_id, email) DO NOTHING`,
      [config.SEED_PLATFORM_ADMIN_EMAIL.toLowerCase(), adminPasswordHash]
    );

    // 2. Demo Trainer ("Apex Training") matching Stitch designs
    const trainerRes = await db.query<{ id: string }>(
      `INSERT INTO trainers (slug, business_name, owner_email, status, allow_self_signup)
       VALUES ('apex', 'Apex Training', 'marcus@apextraining.io', 'active', true)
       ON CONFLICT (slug) DO UPDATE SET business_name = EXCLUDED.business_name
       RETURNING id`
    );
    const trainerId = trainerRes.rows[0].id;

    // Domains: subdomain + custom domain
    await db.query(
      `INSERT INTO trainer_domains (trainer_id, hostname, is_primary, domain_type, verification_status, verified_at)
       VALUES
         ($1, $2, true,  'subdomain', 'ssl_active', now()),
         ($1, 'app.apextraining.io', false, 'custom', 'verified', now())
       ON CONFLICT (hostname) DO NOTHING`,
      [trainerId, `apex.${config.PLATFORM_DOMAIN}`]
    );

    // White-label branding (Athletic Emerald #34D399 default from Stitch)
    const tokens = deriveBrandTokens("#34D399", "#11C28A");
    await db.query(
      `INSERT INTO trainer_branding (
         trainer_id, brand_name, primary_color_hex, on_primary_hex,
         header_gradient_end_hex, show_powered_by, support_email
       ) VALUES ($1, 'Apex Training', $2, $3, $4, true, 'support@apextraining.io')
       ON CONFLICT (trainer_id) DO NOTHING`,
      [trainerId, tokens.primary, tokens.onPrimary, tokens.headerGradientEnd]
    );

    // Trainer owner account
    const coachRes = await db.query<{ id: string }>(
      `INSERT INTO users (trainer_id, role, email, password_hash, full_name)
       VALUES ($1, 'trainer', 'marcus@apextraining.io', $2, 'Coach Marcus')
       ON CONFLICT (trainer_id, email) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id`,
      [trainerId, demoTrainerPasswordHash]
    );
    const coachId = coachRes.rows[0].id;

    // Demo Client ("Ivy Chen")
    const clientRes = await db.query<{ id: string }>(
      `INSERT INTO users (trainer_id, role, email, password_hash, full_name)
       VALUES ($1, 'client', 'ivy.chen@gmail.com', $2, 'Ivy Chen')
       ON CONFLICT (trainer_id, email) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id`,
      [trainerId, demoClientPasswordHash]
    );
    const clientId = clientRes.rows[0].id;

    await db.query(
      `INSERT INTO client_profiles (user_id, trainer_id, sex, height_cm, date_of_birth, timezone, goal_summary)
       VALUES ($1, $2, 'Female', 168, '2005-10-27', 'Australia/Brisbane', 'Build core stability and lower-body strength')
       ON CONFLICT (user_id) DO NOTHING`,
      [clientId, trainerId]
    );

    // 3. Global Exercise Library (S3/CloudFront relative keys)
    const starterExercises = [
      {
        slug: "crunch-floor",
        name: "Crunch Floor",
        category: "core",
        muscles: ["Rectus Abdominis"],
        equipment: "Bodyweight",
        thumb: "exercises/crunch-floor/v1/thumb.webp",
        poster: "exercises/crunch-floor/v1/poster.webp",
        video: "exercises/crunch-floor/v1/demo.mp4",
        instructions:
          "Begin lying on your back with knees bent and feet flat on the floor. Lift your shoulders off the ground by engaging your core, then slowly lower back down while maintaining control.",
        metrics: ["reps", "time"],
      },
      {
        slug: "static-lunge",
        name: "Static Lunge",
        category: "strength",
        muscles: ["Quadriceps", "Glutes"],
        equipment: "Bodyweight",
        thumb: "exercises/static-lunge/v1/thumb.webp",
        poster: "exercises/static-lunge/v1/poster.webp",
        video: "exercises/static-lunge/v1/demo.mp4",
        instructions:
          "Begin in a standing position and step forward with one leg, lowering your hips until both knees form 90-degree angles. Keep your torso upright and push through the front heel.",
        metrics: ["reps", "weight"],
      },
      {
        slug: "bird-dog",
        name: "Bird Dog",
        category: "core",
        muscles: ["Core", "Lower Back", "Glutes"],
        equipment: "Bodyweight",
        thumb: "exercises/bird-dog/v1/thumb.webp",
        poster: "exercises/bird-dog/v1/poster.webp",
        video: "exercises/bird-dog/v1/demo.mp4",
        instructions:
          "Start on hands and knees with neutral spine. Extend opposite arm and leg slowly while keeping hips square, pause, and return with control.",
        metrics: ["reps", "time"],
      },
      {
        slug: "dumbbell-bench-press",
        name: "Dumbbell Bench Press",
        category: "strength",
        muscles: ["Pectorals", "Triceps", "Anterior Deltoids"],
        equipment: "Dumbbells",
        thumb: "exercises/dumbbell-bench-press/v1/thumb.webp",
        poster: "exercises/dumbbell-bench-press/v1/poster.webp",
        video: "exercises/dumbbell-bench-press/v1/demo.mp4",
        instructions:
          "Lie flat on a bench with dumbbells at chest level. Press upward until arms are extended without locking elbows, then lower under control.",
        metrics: ["reps", "weight", "rir"],
      },
    ];

    const exerciseIds: Record<string, string> = {};
    for (const ex of starterExercises) {
      const r = await db.query<{ id: string }>(
        `INSERT INTO exercises (
           trainer_id, slug, name, category, primary_muscles, equipment,
           thumbnail_key, poster_key, demo_video_key, instructions, default_metrics
         ) VALUES (NULL, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (trainer_id, slug) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [
          ex.slug,
          ex.name,
          ex.category,
          ex.muscles,
          ex.equipment,
          ex.thumb,
          ex.poster,
          ex.video,
          ex.instructions,
          ex.metrics,
        ]
      );
      exerciseIds[ex.slug] = r.rows[0].id;
    }

    // 4. Starter Workout Schema ("Foundation Stability Routine") + Assignment to Ivy
    const existingSchema = await db.query<{ id: string }>(
      `SELECT id FROM workout_schemas WHERE trainer_id = $1 AND title = 'Foundation Stability Routine' LIMIT 1`,
      [trainerId]
    );
    if (existingSchema.rowCount === 0) {
      const schemaRes = await db.query<{ id: string }>(
        `INSERT INTO workout_schemas (trainer_id, title, workout_notes, is_template)
         VALUES ($1, 'Foundation Stability Routine',
           'Focus on slow breathing and controlled spine stability before adding load.', true)
         RETURNING id`,
        [trainerId]
      );
      const schemaId = schemaRes.rows[0].id;

      const secRes = await db.query<{ id: string }>(
        `INSERT INTO workout_schema_sections (trainer_id, schema_id, title, section_type, sort_order)
         VALUES ($1, $2, 'Workout', 'regular', 0)
         RETURNING id`,
        [trainerId, schemaId]
      );
      const sectionId = secRes.rows[0].id;

      await db.query(
        `INSERT INTO workout_schema_exercises
           (trainer_id, section_id, exercise_id, sort_order, prescribed_sets, rep_range_label, time_target_label, rest_seconds, tracking_columns, coach_cue)
         VALUES
           ($1, $2, $3, 0, 2, '5 reps', '10sec time', 45, ARRAY['reps','time'], 'Keep ribs down and exhale on each curl.'),
           ($1, $2, $4, 1, 3, '4-5 reps', '8-10sec time', 45, ARRAY['reps','time'], 'Keep hips level; avoid arching lower back.'),
           ($1, $2, $5, 2, 2, '10 reps', NULL, 60, ARRAY['reps','weight'], 'Control the descent and push through front heel.')`,
        [
          trainerId,
          sectionId,
          exerciseIds["crunch-floor"],
          exerciseIds["bird-dog"],
          exerciseIds["static-lunge"],
        ]
      );

      await db.query(
        `INSERT INTO client_workout_assignments (trainer_id, client_id, schema_id, schedule_days)
         VALUES ($1, $2, $3, ARRAY[1, 3, 5])`,
        [trainerId, clientId, schemaId]
      );
    }

    // 5. Starter Habits, Post-Workout Check-In Template, Coach Note & Verified Foods
    const existingHabits = await db.query(
      `SELECT 1 FROM client_habits WHERE trainer_id = $1 AND client_id = $2 LIMIT 1`,
      [trainerId, clientId]
    );
    if (existingHabits.rowCount === 0) {
      await db.query(
        `INSERT INTO client_habits (trainer_id, client_id, title, icon_key, target_value, unit, frequency, coach_note)
         VALUES
           ($1, $2, '15 Minutes Cardio', 'directions_run', 15, 'min', 'daily', 'Zone 2 pace — brisk walk or stationary bike.'),
           ($1, $2, 'Drink Water', 'water_drop', 8, 'cups', 'daily', 'Aim for 2 cups before midday.')`,
        [trainerId, clientId]
      );
    }

    const existingCheckin = await db.query(
      `SELECT 1 FROM checkin_templates WHERE trainer_id = $1 AND title = 'Post Workout Check In' LIMIT 1`,
      [trainerId]
    );
    if (existingCheckin.rowCount === 0) {
      const questions = [
        { id: "difficulty", order: 1, label: "How difficult was the workout today?", type: "slider", required: true },
        { id: "completed_all", order: 2, label: "Did you complete all prescribed sets/reps?", type: "boolean", required: true },
        { id: "pain", order: 3, label: "Any pain/discomfort/unusual sensations?", type: "text", required: true, flagAttentionOn: { nonEmptyText: true } },
        { id: "energy", order: 4, label: "Rate your energy levels for the workout", type: "slider", required: true, flagAttentionOn: { lte: 3 } },
        { id: "pump", order: 5, label: "What was your pump/muscle connection quality?", type: "radio", required: true, options: ["Poor", "Good", "Excellent"] },
        { id: "notes", order: 6, label: "Any additional notes or feedback?", type: "text", required: false },
      ];
      const tpl = await db.query<{ id: string }>(
        `INSERT INTO checkin_templates (trainer_id, title, questions)
         VALUES ($1, 'Post Workout Check In', $2::jsonb)
         RETURNING id`,
        [trainerId, JSON.stringify(questions)]
      );
      await db.query(
        `INSERT INTO client_checkin_assignments (trainer_id, client_id, template_id, cadence, next_due_date)
         VALUES ($1, $2, $3, 'post_workout', CURRENT_DATE)`,
        [trainerId, clientId, tpl.rows[0].id]
      );
    }

    const existingNote = await db.query(
      `SELECT 1 FROM coach_notes WHERE trainer_id = $1 AND client_id = $2 LIMIT 1`,
      [trainerId, clientId]
    );
    if (existingNote.rowCount === 0) {
      await db.query(
        `INSERT INTO coach_notes (trainer_id, client_id, author_id, title, body, is_pinned)
         VALUES ($1, $2, $3, 'Weekly Form Focus',
           'Solid work hitting depth on your lunges Thursday. Keep today''s mobility warm-up unhurried and aim for 2 RIR on your final working set.', true)`,
        [trainerId, clientId, coachId]
      );
    }

    const existingFoods = await db.query(`SELECT 1 FROM foods WHERE trainer_id IS NULL LIMIT 1`);
    if (existingFoods.rowCount === 0) {
      await db.query(
        `INSERT INTO foods (trainer_id, name, serving_desc, calories, protein_g, carbs_g, fat_g, is_verified)
         VALUES
           (NULL, 'Egg', '1 large', 74, 6.3, 0.4, 5.0, true),
           (NULL, 'Oats', '100 g', 384, 16.9, 66.3, 6.9, true),
           (NULL, 'Chicken Breast', '100 g cooked', 165, 31.0, 0.0, 3.6, true),
           (NULL, 'Greek Yogurt', '1 cup', 146, 20.0, 8.0, 4.0, true),
           (NULL, 'Avocado', '1/2 medium', 130, 1.5, 6.5, 11.5, true)`
      );
    }
  });

  console.log("[seed] Demo data seeded successfully.");
  console.log(`  Platform Admin : ${config.SEED_PLATFORM_ADMIN_EMAIL} / ${config.SEED_PLATFORM_ADMIN_PASSWORD}`);
  console.log("  Demo Trainer   : marcus@apextraining.io / CoachPass123! (slug: apex)");
  console.log("  Demo Client    : ivy.chen@gmail.com / ClientPass123!");
  await pool.end();
}

seed().catch((err) => {
  console.error("[seed] FAILED:", err);
  process.exit(1);
});
