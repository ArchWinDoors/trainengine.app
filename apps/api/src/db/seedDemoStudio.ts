import { deriveBrandTokens } from "@trainengine/shared";
import { config } from "../config.js";
import { hashPassword, sha256Hex } from "../lib/crypto.js";
import { ensureDefaultCheckinTemplate } from "../lib/defaultCheckin.js";
import { pool, withRlsTx } from "./pool.js";

function readArg(flag: string, fallback: string): string {
  const prefix = `--${flag}=`;
  const found = process.argv.find((a) => a.startsWith(prefix));
  return found ? found.slice(prefix.length).trim() : fallback;
}

const hasResetFlag = process.argv.includes("--reset");

async function seedDemoStudio() {
  const slug = readArg("slug", "demo").toLowerCase();
  const brandName = readArg("brand", "TrainEngine Demo Studio");
  const trainerEmail = readArg("email", "demo-trainer@trainengine.app").toLowerCase();
  const trainerPassword = readArg("password", "DemoCoach2026!");
  const clientPassword = readArg("client-password", "DemoClient2026!");

  const trainerPasswordHash = await hashPassword(trainerPassword);
  const clientPasswordHash = await hashPassword(clientPassword);

  const hostname = `${slug}.${config.PLATFORM_DOMAIN}`;

  await withRlsTx({ role: "platform_admin" }, async (db) => {
    // 1. Create or update the Demo Trainer studio
    const trainerRes = await db.query<{ id: string }>(
      `INSERT INTO trainers (slug, business_name, owner_email, status, allow_self_signup)
       VALUES ($1, $2, $3, 'active', FALSE)
       ON CONFLICT (slug) DO UPDATE
         SET business_name = EXCLUDED.business_name,
             owner_email = EXCLUDED.owner_email,
             status = 'active',
             allow_self_signup = FALSE
       RETURNING id`,
      [slug, brandName, trainerEmail]
    );
    const trainerId = trainerRes.rows[0].id;

    // 2. Subdomain routing
    await db.query(
      `INSERT INTO trainer_domains (trainer_id, hostname, is_primary, domain_type, verification_status, verified_at)
       VALUES ($1, $2, TRUE, 'subdomain', 'ssl_active', now())
       ON CONFLICT (hostname) DO UPDATE SET verification_status = 'ssl_active'`,
      [trainerId, hostname]
    );

    // 3. Branding + hosted landing page
    const tokens = deriveBrandTokens("#34D399", "#11C28A");
    const landingConfig = {
      tagline: "Interactive Trainer Sandbox",
      headline: "Explore TrainEngine From the Coach's Seat",
      subheadline:
        "Test our workout plan builder, exercise library, client 360° tracking, and check-in review queue in a safe sandbox.",
      aboutEyebrow: "Sandbox Demo",
      aboutTitle: "Try Building a Workout Plan",
      aboutBody:
        "This demo studio is pre-loaded with fictional sample clients, workouts, check-ins, and onboarding forms so you can test the full coaching workflow risk-free.",
      ctaLabel: "Open Demo Portal",
      featureBlocks: [
        "client_onboarding",
        "assisted_workouts",
        "assisted_nutrition",
        "goals_habits",
        "client_trainer_feedback",
        "health_sync",
      ],
      showMobileAppBadges: true,
    };

    await db.query(
      `INSERT INTO trainer_branding (
         trainer_id, brand_name, primary_color_hex, on_primary_hex,
         header_gradient_end_hex, show_powered_by, support_email,
         landing_enabled, landing_config
       ) VALUES ($1, $2, $3, $4, $5, TRUE, $6, TRUE, $7::jsonb)
       ON CONFLICT (trainer_id) DO UPDATE
         SET brand_name = EXCLUDED.brand_name,
             primary_color_hex = EXCLUDED.primary_color_hex,
             on_primary_hex = EXCLUDED.on_primary_hex,
             header_gradient_end_hex = EXCLUDED.header_gradient_end_hex,
             landing_enabled = TRUE,
             landing_config = EXCLUDED.landing_config,
             updated_at = now()`,
      [
        trainerId,
        brandName,
        tokens.primary,
        tokens.onPrimary,
        tokens.headerGradientEnd,
        trainerEmail,
        JSON.stringify(landingConfig),
      ]
    );

    // 4. Demo Trainer account
    const coachRes = await db.query<{ id: string }>(
      `INSERT INTO users (trainer_id, role, email, password_hash, full_name, is_active)
       VALUES ($1, 'trainer', $2, $3, 'Coach Jordan (Demo)', TRUE)
       ON CONFLICT (trainer_id, email) DO UPDATE
         SET password_hash = EXCLUDED.password_hash,
             full_name = EXCLUDED.full_name,
             is_active = TRUE
       RETURNING id`,
      [trainerId, trainerEmail, trainerPasswordHash]
    );
    const coachId = coachRes.rows[0].id;

    // Optional clean reset of user-generated sandbox edits
    if (hasResetFlag) {
      await db.query(`DELETE FROM workout_schemas WHERE trainer_id = $1`, [trainerId]);
      await db.query(`DELETE FROM workout_section_blocks WHERE trainer_id = $1`, [trainerId]);
      await db.query(`DELETE FROM coach_notes WHERE trainer_id = $1`, [trainerId]);
      await db.query(`DELETE FROM checkin_submissions WHERE trainer_id = $1`, [trainerId]);
      await db.query(`DELETE FROM client_onboarding_requests WHERE trainer_id = $1`, [trainerId]);
      await db.query(`DELETE FROM workout_sessions WHERE trainer_id = $1`, [trainerId]);
      await db.query(`DELETE FROM exercises WHERE trainer_id = $1`, [trainerId]);
    }

    // 5. Two fictional demo clients (no real PII)
    const demoClients = [
      {
        email: "alex.demo@trainengine.app",
        fullName: "Alex Rivera",
        sex: "male",
        heightCm: 180,
        dob: "1994-06-14",
        goal: "Build upper-body strength and run a sub-25 min 5 km",
      },
      {
        email: "samira.demo@trainengine.app",
        fullName: "Samira Chen",
        sex: "female",
        heightCm: 166,
        dob: "1997-03-22",
        goal: "Improve strength, core stability, and train consistently 3x/week",
      },
    ];

    const clientIds: Record<string, string> = {};
    for (const c of demoClients) {
      const r = await db.query<{ id: string }>(
        `INSERT INTO users (trainer_id, role, email, password_hash, full_name, is_active)
         VALUES ($1, 'client', $2, $3, $4, TRUE)
         ON CONFLICT (trainer_id, email) DO UPDATE
           SET full_name = EXCLUDED.full_name,
               is_active = TRUE
         RETURNING id`,
        [trainerId, c.email, clientPasswordHash, c.fullName]
      );
      const cid = r.rows[0].id;
      clientIds[c.email] = cid;

      await db.query(
        `INSERT INTO client_profiles (user_id, trainer_id, sex, height_cm, date_of_birth, timezone, goal_summary)
         VALUES ($1, $2, $3, $4, $5, 'Australia/Brisbane', $6)
         ON CONFLICT (user_id) DO UPDATE
           SET sex = EXCLUDED.sex,
               goal_summary = EXCLUDED.goal_summary`,
        [cid, trainerId, c.sex, c.heightCm, c.dob, c.goal]
      );
    }

    const alexId = clientIds["alex.demo@trainengine.app"];
    const samiraId = clientIds["samira.demo@trainengine.app"];

    // 6. Pick real global exercises from DB for starter demo workout plans
    const globalExRes = await db.query<{ id: string; name: string; category: string }>(
      `SELECT id, name, category FROM exercises WHERE trainer_id IS NULL ORDER BY created_at ASC LIMIT 24`
    );
    const poolEx = globalExRes.rows;
    const pickExercises = (start: number, count: number) => {
      if (poolEx.length === 0) return [];
      const out: typeof poolEx = [];
      for (let i = 0; i < count; i++) {
        out.push(poolEx[(start + i) % poolEx.length]);
      }
      return out;
    };

    async function ensureStarterPlan(
      title: string,
      notes: string,
      exSlice: Array<{ id: string; name: string; category: string }>
    ): Promise<string> {
      const existing = await db.query<{ id: string }>(
        `SELECT id FROM workout_schemas WHERE trainer_id = $1 AND title = $2 LIMIT 1`,
        [trainerId, title]
      );
      if (existing.rows[0]) {
        await db.query(`UPDATE workout_schemas SET is_starter = TRUE WHERE id = $1`, [existing.rows[0].id]);
        return existing.rows[0].id;
      }
      const wsRes = await db.query<{ id: string }>(
        `INSERT INTO workout_schemas (trainer_id, title, workout_notes, is_template, is_starter)
         VALUES ($1, $2, $3, TRUE, TRUE)
         RETURNING id`,
        [trainerId, title, notes]
      );
      const schemaId = wsRes.rows[0].id;
      const secRes = await db.query<{ id: string }>(
        `INSERT INTO workout_schema_sections (trainer_id, schema_id, title, section_type, section_notes, sort_order)
         VALUES ($1, $2, 'Main Workout', 'regular', 'Control the eccentric for 2 seconds on every rep.', 0)
         RETURNING id`,
        [trainerId, schemaId]
      );
      const secId = secRes.rows[0].id;
      for (const [idx, ex] of exSlice.entries()) {
        await db.query(
          `INSERT INTO workout_schema_exercises (
             trainer_id, section_id, exercise_id, sort_order, prescribed_sets,
             rep_range_label, rir_target, target_weight_kg, rest_seconds, tracking_columns, coach_cue
           ) VALUES ($1, $2, $3, $4, 3, '8-10 reps', '2 RIR', $5, 75, ARRAY['reps','weight'], 'Focus on full range of motion and steady breathing.')`,
          [trainerId, secId, ex.id, idx, 12 + idx * 4]
        );
      }
      return schemaId;
    }

    const plan1Id = await ensureStarterPlan(
      "Session 1 — Upper Body Strength",
      "Starter demo plan (protected from deletion — duplicate or create new plans to test the builder!).",
      pickExercises(0, 4)
    );
    const plan2Id = await ensureStarterPlan(
      "Session 2 — Lower Body & Core",
      "Balanced lower-body strength and core stability session.",
      pickExercises(4, 4)
    );

    // Assign plans to Alex (Mon/Thu + Tue/Fri) and Samira (Any Day)
    async function ensureAssignment(clientId: string, schemaId: string, days: number[] | null, sortOrder: number) {
      const ex = await db.query(
        `SELECT id FROM client_workout_assignments WHERE client_id = $1 AND schema_id = $2 LIMIT 1`,
        [clientId, schemaId]
      );
      if (ex.rows[0]) return;
      await db.query(
        `INSERT INTO client_workout_assignments (trainer_id, client_id, schema_id, schedule_days, sort_order, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)`,
        [trainerId, clientId, schemaId, days, sortOrder]
      );
    }

    await ensureAssignment(alexId, plan1Id, [1, 4], 0);
    await ensureAssignment(alexId, plan2Id, [2, 5], 1);
    await ensureAssignment(samiraId, plan1Id, null, 0);
    await ensureAssignment(samiraId, plan2Id, null, 1);

    // 7. Sample completed workout session for Alex so stats look alive
    const existingSess = await db.query(
      `SELECT id FROM workout_sessions WHERE trainer_id = $1 AND client_id = $2 LIMIT 1`,
      [trainerId, alexId]
    );
    if (!existingSess.rows[0] && poolEx.length > 0) {
      const sessRes = await db.query<{ id: string }>(
        `INSERT INTO workout_sessions (
           trainer_id, client_id, schema_id, routine_title, status, started_at, completed_at, duration_seconds
         ) VALUES ($1, $2, $3, 'Session 1 — Upper Body Strength', 'completed', now() - interval '2 days', now() - interval '2 days' + interval '42 minutes', 2520)
         RETURNING id`,
        [trainerId, alexId, plan1Id]
      );
      const sessId = sessRes.rows[0].id;
      for (const ex of pickExercises(0, 3)) {
        for (let s = 1; s <= 3; s++) {
          await db.query(
            `INSERT INTO workout_set_logs (
               trainer_id, session_id, client_id, exercise_id, set_number, reps, weight_kg, is_completed, logged_at
             ) VALUES ($1, $2, $3, $4, $5, 10, 20, TRUE, now() - interval '2 days')
             ON CONFLICT (session_id, exercise_id, set_number) DO NOTHING`,
            [trainerId, sessId, alexId, ex.id, s]
          );
        }
      }
    }

    // 8. Sample Daily Habits & Coach Note
    const existingHabits = await db.query(
      `SELECT id FROM client_habits WHERE trainer_id = $1 AND client_id = $2 LIMIT 1`,
      [trainerId, alexId]
    );
    if (!existingHabits.rows[0]) {
      await db.query(
        `INSERT INTO client_habits (trainer_id, client_id, title, icon_key, target_value, unit, frequency, is_active)
         VALUES
           ($1, $2, 'Daily Steps', 'directions_walk', 8000, 'steps', 'daily', TRUE),
           ($1, $2, 'Drink Water', 'water_drop', 3, 'L', 'daily', TRUE),
           ($1, $3, 'Daily Steps', 'directions_walk', 7500, 'steps', 'daily', TRUE)`,
        [trainerId, alexId, samiraId]
      );
    }

    const existingNotes = await db.query(
      `SELECT id FROM coach_notes WHERE trainer_id = $1 LIMIT 1`,
      [trainerId]
    );
    if (!existingNotes.rows[0]) {
      await db.query(
        `INSERT INTO coach_notes (trainer_id, client_id, author_id, title, body, is_pinned)
         VALUES ($1, $2, $3, 'Week 1 Focus', 'Great consistency this week Alex! Bump dumbbell presses up by 1 kg next session if all 3 sets feel smooth.', TRUE)`,
        [trainerId, alexId, coachId]
      );
    }

    // 9. Default Post-Workout Check-In template + sample unreviewed submission in Overview queue
    const templateId = await ensureDefaultCheckinTemplate(db, trainerId);
    const existingSub = await db.query(
      `SELECT id FROM checkin_submissions WHERE trainer_id = $1 LIMIT 1`,
      [trainerId]
    );
    if (!existingSub.rows[0]) {
      await db.query(
        `INSERT INTO checkin_submissions (
           trainer_id, client_id, template_id, submitted_date, answers, needs_attention
         ) VALUES ($1, $2, $3, CURRENT_DATE, $4::jsonb, FALSE)`,
        [
          trainerId,
          alexId,
          templateId,
          JSON.stringify({
            difficulty: 7,
            completed_prescribed: true,
            pain_discomfort: "None — shoulders felt great",
            energy_levels: 8,
            pump_connection: "Excellent",
            too_hard_or_easy: "Last set of presses was tough in a good way",
            session_highlight: "Hit all reps cleanly",
          }),
        ]
      );
    }

    // 10. Sample Completed Onboarding Questionnaire & Signed Waiver for Samira
    const existingOnb = await db.query(
      `SELECT id FROM client_onboarding_requests WHERE trainer_id = $1 LIMIT 1`,
      [trainerId]
    );
    if (!existingOnb.rows[0]) {
      const sampleSigSvg =
        "data:image/svg+xml;base64," +
        Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="80" viewBox="0 0 260 80"><path d="M18 54 C36 18, 52 62, 74 42 C96 22, 108 56, 134 40 C158 26, 184 52, 236 36" fill="none" stroke="#111112" stroke-width="3" stroke-linecap="round"/></svg>`
        ).toString("base64");
      await db.query(
        `INSERT INTO client_onboarding_requests (
           trainer_id, client_id, email, full_name, token_hash, status,
           responses, waiver_accepted, signed_name, signed_date, signature_data,
           expires_at, completed_at
         ) VALUES (
           $1, $2, 'samira.demo@trainengine.app', 'Samira Chen', $3, 'completed',
           $4::jsonb, TRUE, 'Samira Chen', CURRENT_DATE, $5,
           now() + interval '14 days', now()
         )`,
        [
          trainerId,
          samiraId,
          sha256Hex(`demo-onboarding-${trainerId}-${Date.now()}`),
          JSON.stringify({
            fitnessExperience: "I worked out in the past and want to get back into it",
            mainReasons: ["Increase muscle mass", "Tone up/ Reshape Body", "Improve health and longevity"],
            successLooksLike: ["Feel stronger", "Have more energy", "Making fitness a priority"],
            enjoyedActivities: ["Strength training", "Walking", "Pilates"],
            pastChallenges: ["Too busy", "Not knowing what to do"],
            equipmentAccess: "Full Gym",
            daysPerWeek: 3,
            sessionMinutes: 45,
            injuriesOrLimitations: "Mild left knee stiffness on deep squats — prefers controlled tempo.",
          }),
          sampleSigSvg,
        ]
      );
    }

    console.log("");
    console.log(`[seed-demo] Demo Studio ready!`);
    console.log(`  Studio URL:      https://${hostname}`);
    console.log(`  Demo Trainer:    ${trainerEmail} / ${trainerPassword}`);
    console.log(`  Demo Client 1:   alex.demo@trainengine.app / ${clientPassword}`);
    console.log(`  Demo Client 2:   samira.demo@trainengine.app / ${clientPassword}`);
    console.log(`  Sandbox guard:   Make sure DEMO_TRAINER_EMAILS includes "${trainerEmail}" (already default!)`);
    console.log("");
  });
}

seedDemoStudio()
  .catch((err) => {
    console.error("[seed-demo] Failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
