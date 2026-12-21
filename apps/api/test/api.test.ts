import { contrastRatio, deriveBrandTokens, parseYouTubeInput } from "@trainengine/shared";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, describe, it } from "node:test";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { pool, withRlsTx } from "../src/db/pool.js";
import {
  createAppleClientSecret,
  normalizeApplePrivateKey,
  parseAppleUserField,
} from "../src/lib/appleAuth.js";

describe("Shared white-label & YouTube utilities", () => {
  it("computes WCAG AA onPrimary, onPrimaryTint, and primaryText contrast automatically", () => {
    const emerald = deriveBrandTokens("#34D399");
    assert.equal(emerald.onPrimary, "#111112");
    assert.equal(emerald.onPrimaryTint, "#34D399");

    const royalBlue = deriveBrandTokens("#1D4ED8");
    assert.equal(royalBlue.onPrimary, "#FFFFFF");
    assert.equal(royalBlue.onPrimaryTint, "#FFFFFF");

    const crimsonRed = deriveBrandTokens("#B91C1C");
    assert.equal(crimsonRed.onPrimary, "#FFFFFF");
    assert.equal(crimsonRed.onPrimaryTint, "#FFFFFF");
    assert.ok(contrastRatio(crimsonRed.primaryText, "#222225") >= 4.8);
  });

  it("parses watch, youtu.be, shorts, embed URLs and rejects unsafe URLs", () => {
    assert.deepEqual(parseYouTubeInput("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s"), {
      videoId: "dQw4w9WgXcQ",
      startSec: 90,
      isShort: false,
    });
    assert.deepEqual(parseYouTubeInput("https://youtu.be/dQw4w9WgXcQ?t=45"), {
      videoId: "dQw4w9WgXcQ",
      startSec: 45,
      isShort: false,
    });
    assert.deepEqual(parseYouTubeInput("https://youtube.com/shorts/dQw4w9WgXcQ"), {
      videoId: "dQw4w9WgXcQ",
      startSec: null,
      isShort: true,
    });
    assert.equal(parseYouTubeInput("https://evil.example.com/watch?v=dQw4w9WgXcQ"), null);
    assert.equal(parseYouTubeInput("javascript:alert(1)"), null);
  });

  it("normalizes single-line Apple .p8 keys and signs verifiable ES256 client_secret JWTs", () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });

    // Simulate single-line .env value without quotes or newlines
    const singleLine = privateKey.replace(/\n/g, "");
    const normalized = normalizeApplePrivateKey(singleLine);
    assert.match(normalized, /^-----BEGIN PRIVATE KEY-----\n/);
    assert.match(normalized, /\n-----END PRIVATE KEY-----\n$/);

    const jwt = createAppleClientSecret({
      teamId: "TEAM123456",
      clientId: "app.trainengine.auth",
      keyId: "KEY1234567",
      privateKeyPem: singleLine,
    });
    const parts = jwt.split(".");
    assert.equal(parts.length, 3);

    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    assert.equal(header.alg, "ES256");
    assert.equal(header.kid, "KEY1234567");
    assert.equal(payload.iss, "TEAM123456");
    assert.equal(payload.sub, "app.trainengine.auth");
    assert.equal(payload.aud, "https://appleid.apple.com");

    const ok = crypto.verify(
      "sha256",
      Buffer.from(`${parts[0]}.${parts[1]}`, "utf8"),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(parts[2], "base64url")
    );
    assert.equal(ok, true);

    assert.deepEqual(
      parseAppleUserField(JSON.stringify({ name: { firstName: "Alex", lastName: "Reed" }, email: "alex@example.com" })),
      { fullName: "Alex Reed", email: "alex@example.com" }
    );
  });
});

describe("TrainEngine Multi-Tenant API & PostgreSQL RLS Isolation", () => {
  let app: FastifyInstance;

  before(async () => {
    await withRlsTx({ role: "platform_admin" }, async (db) => {
      await db.query(
        `UPDATE trainer_branding tb SET brand_name = 'Apex Training'
         FROM trainers t WHERE t.id = tb.trainer_id AND t.slug = 'apex'`
      );
      await db.query(
        `UPDATE trainers SET business_name = 'Apex Training' WHERE slug = 'apex'`
      );
      // If both marcus@apextraining.io and marcus@apexcoaching.io exist under apex,
      // merge coach_notes onto the canonical row and remove the extra test row cleanly.
      await db.query(
        `UPDATE coach_notes cn
         SET author_id = keep.id
         FROM users dup
         JOIN trainers t ON t.id = dup.trainer_id AND t.slug = 'apex'
         JOIN users keep ON keep.trainer_id = t.id AND keep.email = 'marcus@apextraining.io'
         WHERE cn.author_id = dup.id AND dup.email = 'marcus@apexcoaching.io'`
      );
      await db.query(
        `DELETE FROM users u
         USING trainers t
         WHERE t.id = u.trainer_id AND t.slug = 'apex' AND u.role = 'trainer'
           AND u.email = 'marcus@apexcoaching.io'
           AND EXISTS (
             SELECT 1 FROM users u2
             WHERE u2.trainer_id = t.id AND u2.email = 'marcus@apextraining.io'
           )`
      );
      await db.query(
        `UPDATE users u SET email = 'marcus@apextraining.io'
         FROM trainers t WHERE t.id = u.trainer_id AND t.slug = 'apex' AND u.role = 'trainer'
           AND u.email = 'marcus@apexcoaching.io'`
      );
    });
    app = await buildApp({ logger: false });
    await app.ready();
  });

  after(async () => {
    // Clean up test trainer if created
    await withRlsTx({ role: "platform_admin" }, async (db) => {
      await db.query(`DELETE FROM trainers WHERE slug = 'ironpeak-test'`);
    });
    await app.close();
    await pool.end();
  });

  it("resolves platform domain, trainer subdomain, and rejects unknown domains", async () => {
    const health = await app.inject({ method: "GET", url: "/api/health" });
    assert.equal(health.statusCode, 200);
    assert.equal(health.json().db, "connected");

    const platformRes = await app.inject({
      method: "GET",
      url: "/api/public/brand",
      headers: { "x-dev-host": "trainengine.app" },
    });
    assert.equal(platformRes.statusCode, 200);
    assert.equal(platformRes.json().tenant.mode, "platform");

    const apexRes = await app.inject({
      method: "GET",
      url: "/api/public/brand",
      headers: { "x-dev-host": "apex.trainengine.app" },
    });
    assert.equal(apexRes.statusCode, 200);
    assert.equal(apexRes.json().tenant.mode, "trainer");
    assert.equal(apexRes.json().tenant.brandName, "Apex Training");
    assert.equal(apexRes.json().tenant.tokens.primary, "#34D399");

    // Zero-flash HTML injection check
    const htmlRes = await app.inject({
      method: "GET",
      url: "/",
      headers: { "x-dev-host": "apex.trainengine.app" },
    });
    assert.equal(htmlRes.statusCode, 200);
    assert.match(htmlRes.body, /--brand-primary:\s*#34D399/);
    assert.match(htmlRes.body, /window\.__TENANT__/);

    const unknownRes = await app.inject({
      method: "GET",
      url: "/api/public/brand",
      headers: { "x-dev-host": "unknown-studio.example.com" },
    });
    assert.equal(unknownRes.statusCode, 404);
  });

  it("enforces strict RLS tenant isolation between Trainer A (Apex) and Trainer B (IronPeak)", async () => {
    // 1. Platform Admin logs in on trainengine.app and registers Trainer B
    const adminLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "trainengine.app" },
      payload: { email: "admin@trainengine.app", password: "ChangeMe123!" },
    });
    assert.equal(adminLogin.statusCode, 200);
    const adminCookie = adminLogin.headers["set-cookie"] as string;

    const createTrainer = await app.inject({
      method: "POST",
      url: "/api/platform/trainers",
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
      payload: {
        slug: "ironpeak-test",
        businessName: "Iron Peak Athletics",
        ownerEmail: "coach@ironpeak.test",
        ownerName: "Coach Sam",
        ownerPassword: "IronPeak123!",
        primaryColorHex: "#F97316",
      },
    });
    assert.equal(createTrainer.statusCode, 201);

    // 2. Trainer A (Apex) logs in and sees Ivy Chen + attaches a YouTube technique video override
    const apexLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "marcus@apextraining.io", password: "CoachPass123!" },
    });
    assert.equal(apexLogin.statusCode, 200);
    const apexCookie = apexLogin.headers["set-cookie"] as string;

    const apexClients = await app.inject({
      method: "GET",
      url: "/api/trainer/clients",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: apexCookie },
    });
    assert.equal(apexClients.statusCode, 200);
    assert.equal(apexClients.json().clients.length, 1);
    assert.equal(apexClients.json().clients[0].email, "ivy.chen@gmail.com");

    // Attach a YouTube Short technique override to global "Crunch Floor"
    const apexExercises = await app.inject({
      method: "GET",
      url: "/api/trainer/exercises",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: apexCookie },
    });
    const crunch = apexExercises.json().exercises.find((e: { slug: string }) => e.slug === "crunch-floor");
    assert.ok(crunch);
    assert.match(crunch.demoVideoUrl, /https:\/\/cdn\.trainengine\.app\/exercises\/crunch-floor\/v1\/demo\.mp4/);

    const overrideRes = await app.inject({
      method: "PUT",
      url: `/api/trainer/exercises/${crunch.id}/override`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: apexCookie },
      payload: {
        youtubeUrl: "https://youtube.com/shorts/dQw4w9WgXcQ?t=12",
        defaultCoachCue: "Exhale hard at the top of every crunch.",
      },
    });
    assert.equal(overrideRes.statusCode, 200);

    // 3. Trainer B (IronPeak) logs in — RLS MUST hide Apex's clients, schemas, and YouTube override
    const ironLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "ironpeak-test.trainengine.app" },
      payload: { email: "coach@ironpeak.test", password: "IronPeak123!" },
    });
    assert.equal(ironLogin.statusCode, 200);
    const ironCookie = ironLogin.headers["set-cookie"] as string;

    const ironClients = await app.inject({
      method: "GET",
      url: "/api/trainer/clients",
      headers: { "x-dev-host": "ironpeak-test.trainengine.app", cookie: ironCookie },
    });
    assert.equal(ironClients.statusCode, 200);
    assert.equal(ironClients.json().clients.length, 0);

    const ironSchemas = await app.inject({
      method: "GET",
      url: "/api/trainer/schemas",
      headers: { "x-dev-host": "ironpeak-test.trainengine.app", cookie: ironCookie },
    });
    assert.equal(ironSchemas.json().schemas.length, 0);

    // Trainer B still sees global exercises, but NOT Trainer A's YouTube override!
    const ironExercises = await app.inject({
      method: "GET",
      url: "/api/trainer/exercises",
      headers: { "x-dev-host": "ironpeak-test.trainengine.app", cookie: ironCookie },
    });
    const ironCrunch = ironExercises.json().exercises.find((e: { slug: string }) => e.slug === "crunch-floor");
    assert.ok(ironCrunch);
    assert.equal(ironCrunch.techniqueVideo, null);

    // 4. Cross-domain session cookie rejection
    const crossDomain = await app.inject({
      method: "GET",
      url: "/api/trainer/clients",
      headers: { "x-dev-host": "ironpeak-test.trainengine.app", cookie: apexCookie },
    });
    assert.equal(crossDomain.statusCode, 401);
  });

  it("logs client workout sets (computing 1RM & volume) and resolves CloudFront + YouTube media", async () => {
    const clientLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "ivy.chen@gmail.com", password: "ClientPass123!" },
    });
    assert.equal(clientLogin.statusCode, 200);
    const clientCookie = clientLogin.headers["set-cookie"] as string;

    // Fetch assigned workouts
    const workoutsRes = await app.inject({
      method: "GET",
      url: "/api/client/workouts",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(workoutsRes.statusCode, 200);
    const schemaId = workoutsRes.json().workouts[0].schema_id;

    // Fetch full routine detail & verify Crunch Floor has both CloudFront video + Trainer YouTube override
    const detailRes = await app.inject({
      method: "GET",
      url: `/api/client/workouts/${schemaId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(detailRes.statusCode, 200);
    const crunchEx = detailRes.json().routine.sections[0].exercises[0];
    assert.equal(crunchEx.name, "Crunch Floor");
    assert.match(crunchEx.demoVideoUrl, /cdn\.trainengine\.app/);
    assert.equal(crunchEx.techniqueVideo.youtubeVideoId, "dQw4w9WgXcQ");
    assert.equal(crunchEx.techniqueVideo.startSec, 12);

    // Start session & log weighted set
    const startRes = await app.inject({
      method: "POST",
      url: "/api/client/workouts/sessions",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { schemaId, routineTitle: "Foundation Stability Routine" },
    });
    assert.equal(startRes.statusCode, 201);
    const sessionId = startRes.json().session.id;

    const setRes = await app.inject({
      method: "PUT",
      url: `/api/client/workouts/sessions/${sessionId}/sets`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: {
        exerciseId: crunchEx.exerciseId,
        setNumber: 1,
        reps: 10,
        weightKg: 15,
        rir: 2,
        isCompleted: true,
      },
    });
    assert.equal(setRes.statusCode, 200);
    assert.equal(Number(setRes.json().setLog.volume_kg), 150);
    assert.equal(Number(setRes.json().setLog.est_one_rm_kg), 20);

    const finishRes = await app.inject({
      method: "POST",
      url: `/api/client/workouts/sessions/${sessionId}/finish`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { durationSeconds: 1200 },
    });
    assert.equal(finishRes.statusCode, 200);
    assert.equal(finishRes.json().session.status, "completed");
    const postTplId = finishRes.json().postWorkoutTemplateId;
    assert.ok(postTplId, "Finishing a workout should return postWorkoutTemplateId");

    // Submit Post-Workout Check-In linked to the completed session & verify attention flag triggers
    const checkinSubmit = await app.inject({
      method: "POST",
      url: `/api/client/checkins/${postTplId}/submit`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: {
        sessionId,
        answers: {
          difficulty: 7,
          completed_all: true,
          pain: "Mild tightness in left shoulder",
          energy: 3,
          pump: "Good",
        },
      },
    });
    assert.equal(checkinSubmit.statusCode, 201);
    assert.equal(checkinSubmit.json().submission.session_id, sessionId);
    assert.equal(checkinSubmit.json().submission.needs_attention, true);
  });

  it("toggles Maintenance Mode Light Switch (503 for public/clients, bypass for Platform Admin) and renders branded 404", async () => {
    const adminLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "trainengine.app" },
      payload: { email: "admin@trainengine.app", password: "ChangeMe123!" },
    });
    const adminCookie = adminLogin.headers["set-cookie"] as string;

    // 1. Flip Maintenance Light Switch ON
    const enableRes = await app.inject({
      method: "PUT",
      url: "/api/platform/maintenance",
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
      payload: { enabled: true, message: "Upgrading Postgres indexes — back in 5 minutes." },
    });
    assert.equal(enableRes.statusCode, 200);
    assert.equal(enableRes.json().maintenance.enabled, true);

    // 2. Public visitor on Apex domain receives HTTP 503 with branded maintenance HTML & admin dialog
    const maintHtml = await app.inject({
      method: "GET",
      url: "/",
      headers: { "x-dev-host": "apex.trainengine.app" },
    });
    assert.equal(maintHtml.statusCode, 503);
    assert.match(maintHtml.body, /Upgrading Postgres indexes/);
    assert.match(maintHtml.body, /id="maint-admin-dialog"/);

    // 3. Non-admin API call gets 503 JSON
    const blockedApi = await app.inject({
      method: "GET",
      url: "/api/client/home",
      headers: { "x-dev-host": "apex.trainengine.app" },
    });
    assert.equal(blockedApi.statusCode, 503);
    assert.equal(blockedApi.json().maintenance, true);

    // 4. Platform Admin still bypasses maintenance mode to manage the platform
    const adminCheck = await app.inject({
      method: "GET",
      url: "/api/platform/trainers",
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
    });
    assert.equal(adminCheck.statusCode, 200);

    // 5. Flip Maintenance Light Switch OFF — traffic resumes immediately
    const disableRes = await app.inject({
      method: "PUT",
      url: "/api/platform/maintenance",
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
      payload: { enabled: false },
    });
    assert.equal(disableRes.statusCode, 200);
    assert.equal(disableRes.json().maintenance.enabled, false);

    const liveRes = await app.inject({
      method: "GET",
      url: "/",
      headers: { "x-dev-host": "apex.trainengine.app" },
    });
    assert.equal(liveRes.statusCode, 200);

    // 6. Unknown domain serves branded HTTP 404 page
    const notFoundHtml = await app.inject({
      method: "GET",
      url: "/nonexistent",
      headers: { "x-dev-host": "unlinked-domain.example.com" },
    });
    assert.equal(notFoundHtml.statusCode, 404);
    assert.match(notFoundHtml.body, /ERR 404/);
  });

  it("allows Platform Admin to edit trainer email/name/slug/domains, global exercises, and goal categories", async () => {
    const adminLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "trainengine.app" },
      payload: { email: "admin@trainengine.app", password: "ChangeMe123!" },
    });
    assert.equal(adminLogin.statusCode, 200);
    const adminCookie = adminLogin.headers["set-cookie"] as string;

    // 1. Register a fresh test trainer, then edit their email, name, slug, brand color, and custom domains
    const suffix = Date.now().toString(36);
    const initialSlug = `edit-test-${suffix}`;
    const renamedSlug = `edit-renamed-${suffix}`;
    const createRes = await app.inject({
      method: "POST",
      url: "/api/platform/trainers",
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
      payload: {
        slug: initialSlug,
        businessName: "Initial Studio",
        ownerName: "Initial Owner",
        ownerEmail: `initial-${suffix}@example.com`,
        ownerPassword: "InitialPassword123!",
        primaryColorHex: "#34D399",
      },
    });
    assert.equal(createRes.statusCode, 201);
    const { trainerId } = createRes.json();

    const updatedEmail = `updated-${suffix}@example.com`;
    const patchRes = await app.inject({
      method: "PATCH",
      url: `/api/platform/trainers/${trainerId}`,
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
      payload: {
        slug: renamedSlug,
        businessName: "Renamed Studio",
        brandName: "Renamed Brand",
        ownerName: "Updated Owner",
        ownerEmail: updatedEmail,
        newOwnerPassword: "NewPassword123!",
        primaryColorHex: "#38BDF8",
      },
    });
    assert.equal(patchRes.statusCode, 200);
    assert.equal(patchRes.json().trainer.slug, renamedSlug);
    assert.equal(patchRes.json().trainer.owner_email, updatedEmail);

    // Verify trainer can log in with the NEW email & password on the RENAMED subdomain
    const trainerLoginRes = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": `${renamedSlug}.trainengine.app` },
      payload: { email: updatedEmail, password: "NewPassword123!" },
    });
    assert.equal(trainerLoginRes.statusCode, 200);
    assert.equal(trainerLoginRes.json().user.fullName, "Updated Owner");

    // Add, promote, and remove a custom domain
    const customHost = `app.${renamedSlug}.example.org`;
    const addDomRes = await app.inject({
      method: "POST",
      url: `/api/platform/trainers/${trainerId}/domains`,
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
      payload: { hostname: customHost },
    });
    assert.equal(addDomRes.statusCode, 201);
    const domainId = addDomRes.json().domain.id;

    const patchDomRes = await app.inject({
      method: "PATCH",
      url: `/api/platform/trainers/${trainerId}/domains/${domainId}`,
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
      payload: { isPrimary: true, verificationStatus: "ssl_active" },
    });
    assert.equal(patchDomRes.statusCode, 200);
    assert.equal(patchDomRes.json().domain.verificationStatus, "ssl_active");

    const delDomRes = await app.inject({
      method: "DELETE",
      url: `/api/platform/trainers/${trainerId}/domains/${domainId}`,
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
    });
    assert.equal(delDomRes.statusCode, 200);

    // 2. Global Exercise Library CRUD
    const exCreate = await app.inject({
      method: "POST",
      url: "/api/platform/library/exercises",
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
      payload: {
        name: `Kettlebell Swing ${suffix}`,
        category: "strength",
        primaryMuscles: ["Glutes", "Hamstrings"],
        equipment: "Kettlebell",
        youtubeUrl: "https://youtu.be/dQw4w9WgXcQ?t=15",
      },
    });
    assert.equal(exCreate.statusCode, 201);
    const exId = exCreate.json().exercise.id;

    const exUpdate = await app.inject({
      method: "PUT",
      url: `/api/platform/library/exercises/${exId}`,
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
      payload: { equipment: "Competition Kettlebell", isPublished: false },
    });
    assert.equal(exUpdate.statusCode, 200);
    assert.equal(exUpdate.json().exercise.equipment, "Competition Kettlebell");
    assert.equal(exUpdate.json().exercise.is_published, false);

    const exDelete = await app.inject({
      method: "DELETE",
      url: `/api/platform/library/exercises/${exId}`,
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
    });
    assert.equal(exDelete.statusCode, 200);

    // 3. Goal Categories & Starter Habit Templates CRUD
    const listGoals = await app.inject({
      method: "GET",
      url: "/api/platform/goal-categories",
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
    });
    assert.equal(listGoals.statusCode, 200);
    assert.ok(listGoals.json().categories.length >= 6);

    const catCreate = await app.inject({
      method: "POST",
      url: "/api/platform/goal-categories",
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
      payload: {
        name: `Mindfulness ${suffix}`,
        iconKey: "self_improvement",
        defaultUnit: "mins",
        defaultTarget: 10,
      },
    });
    assert.equal(catCreate.statusCode, 201);
    const catId = catCreate.json().category.id;

    const catUpdate = await app.inject({
      method: "PUT",
      url: `/api/platform/goal-categories/${catId}`,
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
      payload: { defaultTarget: 15 },
    });
    assert.equal(catUpdate.statusCode, 200);
    assert.equal(Number(catUpdate.json().category.default_target), 15);

    const catDelete = await app.inject({
      method: "DELETE",
      url: `/api/platform/goal-categories/${catId}`,
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
    });
    assert.equal(catDelete.statusCode, 200);
  });

  it("supports client non-planned activities, personal habits with calendar/streak analytics, and trainer 360 visibility", async () => {
    const clientLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "ivy.chen@gmail.com", password: "ClientPass123!" },
    });
    assert.equal(clientLogin.statusCode, 200);
    const clientCookie = clientLogin.headers["set-cookie"] as string;
    const clientId = clientLogin.json().user.id;

    // 1. Log a non-planned activity (Yardwork)
    const createAct = await app.inject({
      method: "POST",
      url: "/api/client/activities",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: {
        activityType: "yardwork",
        title: "Mowing & Gardening",
        iconKey: "yard",
        durationMinutes: 45,
        intensity: "moderate",
        notes: "Backyard cleanup",
      },
    });
    assert.equal(createAct.statusCode, 201);
    const actId = createAct.json().activity.id;

    const listAct = await app.inject({
      method: "GET",
      url: "/api/client/activities",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(listAct.statusCode, 200);
    assert.ok(listAct.json().activities.some((a: { id: string }) => a.id === actId));

    // Verify trainer sees the logged non-planned activity in Client 360°
    const trainerLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "marcus@apextraining.io", password: "CoachPass123!" },
    });
    assert.equal(trainerLogin.statusCode, 200);
    const trainerCookie = trainerLogin.headers["set-cookie"] as string;

    const client360 = await app.inject({
      method: "GET",
      url: `/api/trainer/clients/${clientId}/360`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(client360.statusCode, 200);
    assert.ok(
      client360.json().activities.some((a: { id: string; title: string }) => a.id === actId && a.title === "Mowing & Gardening"),
      "Trainer Client 360 should include client's non-planned activities"
    );

    // 2. Client creates a personal habit, logs 2 consecutive days, and fetches Habit Detail analytics
    const createHabit = await app.inject({
      method: "POST",
      url: "/api/client/habits",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: {
        title: "15 Minutes Cardio",
        iconKey: "directions_run",
        targetValue: 15,
        unit: "min",
        frequency: "daily",
      },
    });
    assert.equal(createHabit.statusCode, 201);
    const habitId = createHabit.json().habit.id;

    const today = new Date();
    const yesterday = new Date(today.getTime() - 86_400_000);
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    const logYesterday = await app.inject({
      method: "POST",
      url: `/api/client/habits/${habitId}/log`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { loggedDate: fmt(yesterday), value: 20 },
    });
    assert.equal(logYesterday.statusCode, 200);

    const logToday = await app.inject({
      method: "POST",
      url: `/api/client/habits/${habitId}/log`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { loggedDate: fmt(today), value: 15 },
    });
    assert.equal(logToday.statusCode, 200);

    const detailRes = await app.inject({
      method: "GET",
      url: `/api/client/habits/${habitId}/detail`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(detailRes.statusCode, 200);
    const detail = detailRes.json();
    assert.equal(detail.stats.totalCompletedDays, 2);
    assert.equal(detail.stats.currentStreakDays, 2);
    assert.equal(detail.stats.bestStreakDays, 2);
    assert.equal(detail.stats.volumeTotal, 35);
    assert.equal(detail.stats.averageValue, 17.5);

    // 3. Read-only client exercise catalog works for live ad-hoc section editing
    const exCat = await app.inject({
      method: "GET",
      url: "/api/client/exercises",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(exCat.statusCode, 200);
    assert.ok(exCat.json().exercises.length > 0);

    // Clean up personal habit & activity
    const delAct = await app.inject({
      method: "DELETE",
      url: `/api/client/activities/${actId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(delAct.statusCode, 200);

    const delHabit = await app.inject({
      method: "DELETE",
      url: `/api/client/habits/${habitId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(delHabit.statusCode, 200);
  });

  it("supports body weight tracking, last-set workout prefill, and Option 2 Apple Health / Shortcut webhook sync", async () => {
    const clientLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "ivy.chen@gmail.com", password: "ClientPass123!" },
    });
    assert.equal(clientLogin.statusCode, 200);
    const clientCookie = clientLogin.headers["set-cookie"] as string;
    const clientId = clientLogin.json().user.id;

    // 1. Verify routine detail returns lastSets from earlier completed workout
    const workoutsRes = await app.inject({
      method: "GET",
      url: "/api/client/workouts",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    const schemaId = workoutsRes.json().workouts[0].schema_id;
    const detailRes = await app.inject({
      method: "GET",
      url: `/api/client/workouts/${schemaId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(detailRes.statusCode, 200);
    const crunchEx = detailRes.json().routine.sections[0].exercises[0];
    assert.ok(Array.isArray(crunchEx.lastSets) && crunchEx.lastSets.length >= 1);
    assert.equal(crunchEx.lastSets[0].weightKg, 15);

    // 2. Manual Body Weight weigh-in + Trainer 360 visibility
    const bwCreate = await app.inject({
      method: "POST",
      url: "/api/client/body-weight",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { loggedDate: "2026-12-10", weightKg: 64.5, notes: "Morning weigh-in" },
    });
    assert.equal(bwCreate.statusCode, 201);
    const bwId = bwCreate.json().entry.id;

    const trainerLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "marcus@apextraining.io", password: "CoachPass123!" },
    });
    const trainerCookie = trainerLogin.headers["set-cookie"] as string;
    const c360 = await app.inject({
      method: "GET",
      url: `/api/trainer/clients/${clientId}/360`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(c360.statusCode, 200);
    assert.ok(c360.json().bodyWeights.some((w: { id: string; weight_kg: number }) => w.id === bwId && w.weight_kg === 64.5));

    // 3. Option 2 Health Sync: generate personal token, reject bad token, ingest Apple Shortcut + Health Auto Export payloads, then revoke
    const genToken = await app.inject({
      method: "POST",
      url: "/api/client/health-sync/token",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(genToken.statusCode, 201);
    const syncToken = genToken.json().token as string;
    assert.match(syncToken, /^te_hs_/);

    const badIngest = await app.inject({
      method: "POST",
      url: "/api/health-sync/ingest",
      headers: { "x-dev-host": "apex.trainengine.app", authorization: "Bearer te_hs_invalidtoken" },
      payload: { steps: 5000 },
    });
    assert.equal(badIngest.statusCode, 401);

    const walkTitle = `Apple Watch Walk ${Date.now().toString(36)}`;
    const shortcutIngest = await app.inject({
      method: "POST",
      url: "/api/health-sync/ingest",
      headers: { "x-dev-host": "apex.trainengine.app", authorization: `Bearer ${syncToken}` },
      payload: {
        date: "2026-12-11",
        steps: 9420,
        weightKg: 64.1,
        activities: [{ title: walkTitle, durationMinutes: 35, distanceKm: 3.1 }],
      },
    });
    assert.equal(shortcutIngest.statusCode, 200);
    assert.equal(shortcutIngest.json().synced.stepsSynced, 1);
    assert.equal(shortcutIngest.json().synced.weightsSynced, 1);
    assert.equal(shortcutIngest.json().synced.activitiesSynced, 1);

    // Repeat same-day activity sync should deduplicate
    const repeatIngest = await app.inject({
      method: "POST",
      url: "/api/health-sync/ingest",
      headers: { "x-dev-host": "apex.trainengine.app", authorization: `Bearer ${syncToken}` },
      payload: {
        date: "2026-12-11",
        activities: [{ title: walkTitle, durationMinutes: 35, distanceKm: 3.1 }],
      },
    });
    assert.equal(repeatIngest.statusCode, 200);
    assert.equal(repeatIngest.json().synced.activitiesSynced, 0);

    // Health Auto Export JSON format
    const haeIngest = await app.inject({
      method: "POST",
      url: "/api/health-sync/ingest",
      headers: { "x-dev-host": "apex.trainengine.app", authorization: `Bearer ${syncToken}` },
      payload: {
        data: {
          metrics: [
            { name: "step_count", units: "count", data: [{ date: "2026-12-12 20:00:00 +1000", qty: 10200 }] },
            { name: "weight_body_mass", units: "kg", data: [{ date: "2026-12-12 07:30:00 +1000", qty: 63.9 }] },
          ],
        },
      },
    });
    assert.equal(haeIngest.statusCode, 200);
    assert.equal(haeIngest.json().synced.latestSteps, 10200);
    assert.equal(haeIngest.json().synced.latestWeightKg, 63.9);

    const statusRes = await app.inject({
      method: "GET",
      url: "/api/client/health-sync/status",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(statusRes.statusCode, 200);
    assert.equal(statusRes.json().enabled, true);
    assert.ok(statusRes.json().lastSyncedAt);

    // Revoke token and confirm ingest is blocked
    const revokeRes = await app.inject({
      method: "DELETE",
      url: "/api/client/health-sync/token",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(revokeRes.statusCode, 200);

    const revokedIngest = await app.inject({
      method: "POST",
      url: "/api/health-sync/ingest",
      headers: { "x-dev-host": "apex.trainengine.app", authorization: `Bearer ${syncToken}` },
      payload: { steps: 1000 },
    });
    assert.equal(revokedIngest.statusCode, 401);

    // Clean up test body weight entry
    const delBw = await app.inject({
      method: "DELETE",
      url: `/api/client/body-weight/${bwId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(delBw.statusCode, 200);

    // 4. Trainer can fetch, edit in-place, and delete a saved workout plan
    const exList = await app.inject({
      method: "GET",
      url: "/api/trainer/exercises",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    const firstExId = exList.json().exercises[0].id as string;

    const createPlan = await app.inject({
      method: "POST",
      url: "/api/trainer/schemas",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: {
        title: "Temp Editable Plan",
        workoutNotes: "Initial notes",
        sections: [
          {
            title: "Warmup",
            sectionType: "regular",
            exercises: [{ exerciseId: firstExId, prescribedSets: 2, repRangeLabel: "10 reps", rirTarget: "3" }],
          },
        ],
      },
    });
    assert.equal(createPlan.statusCode, 201);
    const planId = createPlan.json().id as string;

    const getPlan = await app.inject({
      method: "GET",
      url: `/api/trainer/schemas/${planId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(getPlan.statusCode, 200);
    assert.equal(getPlan.json().schema.sections[0].title, "Warmup");

    const updatePlan = await app.inject({
      method: "PUT",
      url: `/api/trainer/schemas/${planId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: {
        title: "Renamed Editable Plan",
        workoutNotes: "Updated notes",
        sections: [
          {
            title: "Main Lift",
            sectionType: "superset",
            exercises: [{ exerciseId: firstExId, prescribedSets: 4, repRangeLabel: "8-10 reps", rirTarget: "2", targetWeightKg: 12.5 }],
          },
        ],
      },
    });
    assert.equal(updatePlan.statusCode, 200);

    const getUpdated = await app.inject({
      method: "GET",
      url: `/api/trainer/schemas/${planId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(getUpdated.json().schema.title, "Renamed Editable Plan");
    assert.equal(getUpdated.json().schema.sections[0].exercises[0].prescribedSets, 4);
    assert.equal(getUpdated.json().schema.sections[0].exercises[0].targetWeightKg, 12.5);

    // Duplicate the plan with a new title and verify deep clone + A-Z sort + assigned_client_list
    const dupRes = await app.inject({
      method: "POST",
      url: `/api/trainer/schemas/${planId}/duplicate`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: { title: "AA Duplicated Plan Copy" },
    });
    assert.equal(dupRes.statusCode, 201);
    const dupPlanId = dupRes.json().id as string;
    assert.equal(dupRes.json().title, "AA Duplicated Plan Copy");

    const getDup = await app.inject({
      method: "GET",
      url: `/api/trainer/schemas/${dupPlanId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(getDup.statusCode, 200);
    assert.equal(getDup.json().schema.sections.length, 1);
    assert.equal(getDup.json().schema.sections[0].sectionType, "superset");
    assert.equal(getDup.json().schema.sections[0].exercises[0].prescribedSets, 4);
    assert.equal(getDup.json().schema.sections[0].exercises[0].targetWeightKg, 12.5);

    const listSchemas = await app.inject({
      method: "GET",
      url: "/api/trainer/schemas",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(listSchemas.statusCode, 200);
    const schemaItems = listSchemas.json().schemas as Array<{
      id: string;
      title: string;
      assigned_client_list: Array<{ id: string; fullName: string }>;
    }>;
    assert.ok(schemaItems.length >= 2);
    assert.ok(Array.isArray(schemaItems[0].assigned_client_list));
    assert.equal(schemaItems[0].title, "AA Duplicated Plan Copy");

    // Assign plan directly from Plan Editor with Mon/Wed/Fri schedule, verify, then unassign cleanly
    const getAssignBefore = await app.inject({
      method: "GET",
      url: `/api/trainer/schemas/${dupPlanId}/assignments`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(getAssignBefore.statusCode, 200);
    const firstClientId = getAssignBefore.json().clients[0].id as string;

    const putAssign = await app.inject({
      method: "PUT",
      url: `/api/trainer/schemas/${dupPlanId}/assignments`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: {
        assignments: [{ clientId: firstClientId, scheduleDays: [1, 3, 5], scheduleWeeks: [1, 2] }],
      },
    });
    assert.equal(putAssign.statusCode, 200);
    assert.equal(putAssign.json().assignedCount, 1);

    const getAssignAfter = await app.inject({
      method: "GET",
      url: `/api/trainer/schemas/${dupPlanId}/assignments`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(getAssignAfter.statusCode, 200);
    const assignedRow = getAssignAfter.json().clients.find((c: { id: string }) => c.id === firstClientId);
    assert.equal(assignedRow.assigned, true);
    assert.deepEqual(assignedRow.scheduleDays, [1, 3, 5]);
    assert.deepEqual(assignedRow.scheduleWeeks, [1, 2]);

    // Update client's multi-week program schedule (totalWeeks: 6, currentWeek: 2) and verify via Client API
    const patchProgSched = await app.inject({
      method: "PATCH",
      url: `/api/trainer/clients/${firstClientId}/program-schedule`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: { currentWeek: 2, totalWeeks: 6 },
    });
    assert.equal(patchProgSched.statusCode, 200);
    assert.equal(patchProgSched.json().programSchedule.currentWeek, 2);
    assert.equal(patchProgSched.json().programSchedule.totalWeeks, 6);

    const clientWorkoutsRes = await app.inject({
      method: "GET",
      url: "/api/client/workouts",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(clientWorkoutsRes.statusCode, 200);
    assert.ok(clientWorkoutsRes.json().programSchedule);
    const assignedDupForClient = clientWorkoutsRes.json().workouts.find(
      (w: { schema_id: string }) => w.schema_id === dupPlanId
    );
    if (assignedDupForClient) {
      assert.deepEqual(assignedDupForClient.schedule_weeks, [1, 2]);
    }

    // Reset client's program schedule back to Week 1 / 4 weeks
    await app.inject({
      method: "PATCH",
      url: `/api/trainer/clients/${firstClientId}/program-schedule`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: { currentWeek: 1, totalWeeks: 4 },
    });

    // Save, list, and delete a Reusable Section Block (Warmup)
    const createBlock = await app.inject({
      method: "POST",
      url: "/api/trainer/section-blocks",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: {
        title: "Lower Body Mobility Warmup",
        blockKind: "warmup",
        sectionType: "regular",
        sectionNotes: "Move slowly through full range of motion",
        exercises: [
          {
            exerciseId: firstExId,
            name: "Warmup Drill",
            prescribedSets: 2,
            repRangeLabel: "10 reps",
            rirTarget: "3",
            restSeconds: 30,
          },
        ],
      },
    });
    assert.equal(createBlock.statusCode, 201);
    const blockId = createBlock.json().block.id as string;

    const listBlocks = await app.inject({
      method: "GET",
      url: "/api/trainer/section-blocks",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(listBlocks.statusCode, 200);
    assert.ok(listBlocks.json().blocks.some((b: { id: string }) => b.id === blockId));

    const deleteBlock = await app.inject({
      method: "DELETE",
      url: `/api/trainer/section-blocks/${blockId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(deleteBlock.statusCode, 200);

    const deleteDup = await app.inject({
      method: "DELETE",
      url: `/api/trainer/schemas/${dupPlanId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(deleteDup.statusCode, 200);

    const deletePlan = await app.inject({
      method: "DELETE",
      url: `/api/trainer/schemas/${planId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(deletePlan.statusCode, 200);

    // 5. Trainer submits custom exercise -> Platform Admin approves to Global DB + AI animation config
    const customName = `Landmine Press ${Date.now().toString(36)}`;
    const submitCustom = await app.inject({
      method: "POST",
      url: "/api/trainer/exercises",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: {
        name: customName,
        category: "strength",
        equipment: "Barbell, Landmine",
        primaryMuscles: ["Shoulders", "Chest"],
        instructions: "1. Brace core.\n2. Press barbell diagonally upward.",
        submitForGlobal: true,
      },
    });
    assert.equal(submitCustom.statusCode, 201);
    const customId = submitCustom.json().exercise.id as string;

    const adminLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "trainengine.app" },
      payload: { email: "admin@trainengine.app", password: "ChangeMe123!" },
    });
    assert.equal(adminLogin.statusCode, 200);
    const adminCookie = adminLogin.headers["set-cookie"] as string;

    const subsRes = await app.inject({
      method: "GET",
      url: "/api/platform/library/submissions",
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
    });
    assert.equal(subsRes.statusCode, 200);
    assert.ok(subsRes.json().submissions.some((s: { id: string }) => s.id === customId));

    const approveRes = await app.inject({
      method: "POST",
      url: `/api/platform/library/submissions/${customId}/approve`,
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
    });
    assert.equal(approveRes.statusCode, 200);
    assert.equal(approveRes.json().exercise.trainer_id, null);

    // Clean up promoted global exercise
    const cleanupGlobal = await app.inject({
      method: "DELETE",
      url: `/api/platform/library/exercises/${customId}`,
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
    });
    assert.equal(cleanupGlobal.statusCode, 200);

    // AI Character Styles & Prompt config GET/PUT
    const aiCfgGet = await app.inject({
      method: "GET",
      url: "/api/platform/ai/animation-config",
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
    });
    assert.equal(aiCfgGet.statusCode, 200);
    assert.ok(typeof aiCfgGet.json().config.promptTemplate === "string");

    const aiCfgPut = await app.inject({
      method: "PUT",
      url: "/api/platform/ai/animation-config",
      headers: { "x-dev-host": "trainengine.app", cookie: adminCookie },
      payload: { aspectRatio: "16:9", durationSeconds: 6 },
    });
    assert.equal(aiCfgPut.statusCode, 200);

    // 6. Trainer Direct Technique Video CDN Upload (40 MB limit + tenant-scoped key + client playback)
    const tooBigRes = await app.inject({
      method: "POST",
      url: "/api/trainer/media/technique-upload-url",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: {
        exerciseSlug: "bench-press",
        contentType: "video/mp4",
        fileSizeBytes: 41 * 1024 * 1024,
      },
    });
    assert.equal(tooBigRes.statusCode, 413);

    const badMimeRes = await app.inject({
      method: "POST",
      url: "/api/trainer/media/technique-upload-url",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: {
        exerciseSlug: "bench-press",
        contentType: "video/x-msvideo",
        fileSizeBytes: 5 * 1024 * 1024,
      },
    });
    assert.equal(badMimeRes.statusCode, 400);

    const foreignKeyRes = await app.inject({
      method: "PUT",
      url: `/api/trainer/exercises/${firstExId}/override`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: {
        techniqueVideoKey: "trainers/00000000-0000-0000-0000-000000000000/technique/hack/v1.mp4",
      },
    });
    assert.equal(foreignKeyRes.statusCode, 400);

    const trainerMe = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    const apexTrainerId = trainerMe.json().user.trainerId as string;
    const validTechKey = `trainers/${apexTrainerId}/technique/bench-press/vtest.mp4`;

    const setTechRes = await app.inject({
      method: "PUT",
      url: `/api/trainer/exercises/${firstExId}/override`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: {
        techniqueVideoKey: validTechKey,
        defaultCoachCue: "Drive feet into floor",
      },
    });
    assert.equal(setTechRes.statusCode, 200);
    assert.equal(setTechRes.json().override.technique_video_key, validTechKey);

    const clientDetailTech = await app.inject({
      method: "GET",
      url: `/api/client/exercises/${firstExId}/detail`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(clientDetailTech.statusCode, 200);
    assert.equal(clientDetailTech.json().howTo.techniqueVideo.source, "upload");
    assert.ok(String(clientDetailTech.json().howTo.techniqueVideo.videoUrl).includes(validTechKey));

    // Clean up override video key so seeded state stays tidy
    const clearTechRes = await app.inject({
      method: "PUT",
      url: `/api/trainer/exercises/${firstExId}/override`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: {
        techniqueVideoKey: null,
        youtubeUrl: null,
        defaultCoachCue: null,
      },
    });
    assert.equal(clearTechRes.statusCode, 200);

    // 7. Client Personal Theme & Curated Avatar preferences
    const badAvatar = await app.inject({
      method: "PATCH",
      url: "/api/client/profile/preferences",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { avatarUrl: "https://example.com/untrusted.png" },
    });
    assert.equal(badAvatar.statusCode, 400);

    const setPrefs = await app.inject({
      method: "PATCH",
      url: "/api/client/profile/preferences",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { themeColorHex: "#38BDF8", avatarUrl: "avatar:char-ivy" },
    });
    assert.equal(setPrefs.statusCode, 200);
    assert.equal(setPrefs.json().themeColorHex, "#38BDF8");
    assert.equal(setPrefs.json().avatarUrl, "avatar:char-ivy");
    assert.ok(setPrefs.json().tokens.onPrimary);

    const meRes = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(meRes.statusCode, 200);
    assert.equal(meRes.json().user.themeColorHex, "#38BDF8");
    assert.equal(meRes.json().user.avatarUrl, "avatar:char-ivy");

    // Verify PWA manifest reflects the client's personal theme color
    const manifestRes = await app.inject({
      method: "GET",
      url: "/api/public/manifest.webmanifest",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(manifestRes.statusCode, 200);
    assert.equal(manifestRes.json().theme_color, "#38BDF8");

    // Reset back to Studio Default + Initials
    const resetPrefs = await app.inject({
      method: "PATCH",
      url: "/api/client/profile/preferences",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { themeColorHex: null, avatarUrl: null },
    });
    assert.equal(resetPrefs.statusCode, 200);
    assert.equal(resetPrefs.json().themeColorHex, null);
    assert.equal(resetPrefs.json().avatarUrl, null);
  });

  it("returns client post-workout history and weekly progress report with weight gains and active minutes", async () => {
    const clientLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "ivy.chen@gmail.com", password: "ClientPass123!" },
    });
    assert.equal(clientLogin.statusCode, 200);
    const clientCookie = clientLogin.headers["set-cookie"] as string;

    const workoutsRes = await app.inject({
      method: "GET",
      url: "/api/client/workouts",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(workoutsRes.statusCode, 200);
    const firstWorkout = workoutsRes.json().workouts[0];
    assert.ok(firstWorkout?.schema_id, "Client should have at least one assigned workout");

    const detailRes = await app.inject({
      method: "GET",
      url: `/api/client/workouts/${firstWorkout.schema_id}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(detailRes.statusCode, 200);
    const routine = detailRes.json().routine;
    const exerciseId = routine.sections[0].exercises[0].exerciseId as string;

    // Complete Session 1 with 40 kg
    const s1Res = await app.inject({
      method: "POST",
      url: "/api/client/workouts/sessions",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { schemaId: routine.id, routineTitle: routine.title },
    });
    assert.equal(s1Res.statusCode, 201);
    const s1Id = s1Res.json().session.id as string;

    for (const setNumber of [1, 2]) {
      const logRes = await app.inject({
        method: "PUT",
        url: `/api/client/workouts/sessions/${s1Id}/sets`,
        headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
        payload: { exerciseId, setNumber, reps: 10, weightKg: 40, isCompleted: true },
      });
      assert.equal(logRes.statusCode, 200);
    }

    const done1 = await app.inject({
      method: "POST",
      url: `/api/client/workouts/sessions/${s1Id}/finish`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { durationSeconds: 1800, notes: "Baseline session" },
    });
    assert.equal(done1.statusCode, 200);

    // Complete Session 2 with 45 kg (+5 kg gain)
    const s2Res = await app.inject({
      method: "POST",
      url: "/api/client/workouts/sessions",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { schemaId: routine.id, routineTitle: routine.title },
    });
    assert.equal(s2Res.statusCode, 201);
    const s2Id = s2Res.json().session.id as string;

    for (const setNumber of [1, 2]) {
      const logRes = await app.inject({
        method: "PUT",
        url: `/api/client/workouts/sessions/${s2Id}/sets`,
        headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
        payload: { exerciseId, setNumber, reps: 10, weightKg: 45, isCompleted: true },
      });
      assert.equal(logRes.statusCode, 200);
    }

    const done2 = await app.inject({
      method: "POST",
      url: `/api/client/workouts/sessions/${s2Id}/finish`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { durationSeconds: 2100, notes: "Progressed +5kg" },
    });
    assert.equal(done2.statusCode, 200);

    // Fetch Post-Workout History & Progress Report
    const histRes = await app.inject({
      method: "GET",
      url: "/api/client/workouts/history",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(histRes.statusCode, 200);
    const body = histRes.json();

    assert.ok(Array.isArray(body.sessions) && body.sessions.length >= 2, "Should return completed sessions");
    const latestSession = body.sessions.find((s: { id: string }) => s.id === s2Id);
    assert.ok(latestSession, "Latest completed session should appear in history");
    assert.equal(latestSession.totalSets, 2);
    assert.equal(latestSession.totalVolumeKg, 900);
    assert.equal(latestSession.exercises.length, 1);

    const report = body.progressReport;
    assert.ok(report.workoutsThis7d >= 2, "Should count workouts completed in last 7 days");
    assert.ok(report.activeMinutesThis7d >= 65, "Should sum active minutes from workouts + activities");
    assert.ok(report.volumeThis7d >= 1700, "Should sum 7-day volume");

    const gain = report.weightGains.find((g: { exerciseId: string }) => g.exerciseId === exerciseId);
    assert.ok(gain, "Should detect weight gain on progressed exercise");
    assert.equal(gain.prevMaxKg, 40);
    assert.equal(gain.latestMaxKg, 45);
    assert.equal(gain.deltaKg, 5);

    assert.ok(
      Array.isArray(report.highlights) &&
      report.highlights.some((h: { kind: string; message: string }) => h.kind === "weight" && h.message.includes("5 kg")),
      "Should include motivating weight gain highlight"
    );

    // Fetch Full Training Statistics & Muscle Distribution
    const statsRes = await app.inject({
      method: "GET",
      url: "/api/client/statistics?range=30d",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(statsRes.statusCode, 200);
    const stats = statsRes.json();

    assert.ok(stats.streakWeeks >= 1, "Should compute at least a 1-week streak after completed workouts");
    assert.ok(stats.totalCompletedWorkouts >= 2, "Should report total completed workouts");
    assert.ok(Array.isArray(stats.calendar.activeDates) && stats.calendar.activeDates.length >= 1, "Calendar should mark active workout dates");
    assert.equal(stats.muscleDistribution.groups.length, 11, "Should return all 11 canonical muscle groups");
    assert.ok(stats.muscleDistribution.totalSets >= 4, "Should count completed sets in 30d window");
    assert.ok(stats.muscleDistribution.mostTrained && stats.muscleDistribution.mostTrained.sets > 0, "Should identify most trained muscle group");
    assert.ok(typeof stats.muscleDistribution.pushPullRatio === "string", "Should include push/pull ratio");
    assert.ok(Array.isArray(stats.muscleDistribution.weeklySets) && stats.muscleDistribution.weeklySets.length >= 4, "Should return weekly sets series");
    assert.ok(stats.exerciseHistory.some((e: { exerciseId: string }) => e.exerciseId === exerciseId), "Exercise history directory should include logged exercise");
    assert.ok(
      Array.isArray(stats.personalRecordsByMonth) && stats.personalRecordsByMonth.length >= 1,
      "Should record month-by-month personal records"
    );

    // Verify female client preference updates /api/auth/me and muscle heatmap preferredGender
    const setFemale = await app.inject({
      method: "PATCH",
      url: "/api/client/profile/preferences",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { sex: "female" },
    });
    assert.equal(setFemale.statusCode, 200);
    assert.equal(setFemale.json().sex, "female");

    const meAfterSex = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(meAfterSex.json().user.sex, "female");

    const statsFemale = await app.inject({
      method: "GET",
      url: "/api/client/statistics?range=30d",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(statsFemale.statusCode, 200);
    assert.equal(statsFemale.json().preferredGender, "female");

    // Verify trainer dual logos + websiteTheme + client deactivate/delete lifecycle
    const trainerLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "marcus@apextraining.io", password: "CoachPass123!" },
    });
    assert.equal(trainerLogin.statusCode, 200);
    const trainerCookie = trainerLogin.headers["set-cookie"] as string;

    const brandPut = await app.inject({
      method: "PUT",
      url: "/api/trainer/branding",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: {
        websiteTheme: "light",
        allowThemeToggle: true,
        logoLightUrl: "/brand/trainengine-light.svg",
      },
    });
    assert.equal(brandPut.statusCode, 200);

    const publicBrand = await app.inject({
      method: "GET",
      url: "/api/public/brand",
      headers: { "x-dev-host": "apex.trainengine.app" },
    });
    assert.equal(publicBrand.statusCode, 200);
    assert.equal(publicBrand.json().tenant.websiteTheme, "light");
    assert.equal(publicBrand.json().tenant.logoLightUrl, "/brand/trainengine-light.svg");

    // Reset branding back to dark default
    await app.inject({
      method: "PUT",
      url: "/api/trainer/branding",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: { websiteTheme: "dark", logoLightUrl: null },
    });

    // Invite -> accept -> deactivate (revokes session) -> reactivate -> permanently delete temp client
    const tempEmail = `temp-remove-${Date.now()}@example.com`;
    const invRes = await app.inject({
      method: "POST",
      url: "/api/trainer/clients/invite",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: { email: tempEmail, fullName: "Temp Client" },
    });
    assert.equal(invRes.statusCode, 201);
    const invToken = String(invRes.json().inviteUrl).split("/invite/")[1];

    const acceptRes = await app.inject({
      method: "POST",
      url: `/api/auth/invite/${invToken}/accept`,
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { password: "TempPassword123!", fullName: "Temp Client" },
    });
    assert.equal(acceptRes.statusCode, 201);
    const tempClientId = acceptRes.json().user.id as string;
    const tempCookie = acceptRes.headers["set-cookie"] as string;

    const deactRes = await app.inject({
      method: "PATCH",
      url: `/api/trainer/clients/${tempClientId}/status`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: { isActive: false },
    });
    assert.equal(deactRes.statusCode, 200);
    assert.equal(deactRes.json().client.is_active, false);

    // Deactivated client's existing session cookie must be invalidated immediately
    const revokedMe = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: tempCookie },
    });
    assert.equal(revokedMe.json().user, null);

    const delRes = await app.inject({
      method: "DELETE",
      url: `/api/trainer/clients/${tempClientId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(delRes.statusCode, 200);
    assert.equal(delRes.json().deleted, true);
  });

  it("supports native Capacitor iOS Studio Discovery, Bearer auth, and 1-tap Native Health Sync", async () => {
    // 1. Discover studio by client email from root platform domain
    const discoverRes = await app.inject({
      method: "POST",
      url: "/api/auth/discover-studio",
      headers: { "x-dev-host": "trainengine.app" },
      payload: { email: "ivy.chen@gmail.com" },
    });
    assert.equal(discoverRes.statusCode, 200);
    const studios = discoverRes.json().studios as Array<{ slug: string; hostname: string }>;
    assert.ok(studios.some((s) => s.slug === "apex"), "Should discover Apex studio for ivy.chen@gmail.com");

    // 2. Native login returns a Bearer sessionToken when X-TrainEngine-Client: native is set
    const nativeLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: {
        "x-dev-host": "apex.trainengine.app",
        "x-trainengine-client": "native",
      },
      payload: { email: "ivy.chen@gmail.com", password: "ClientPass123!" },
    });
    assert.equal(nativeLogin.statusCode, 200);
    const bearer = nativeLogin.json().sessionToken as string;
    assert.ok(bearer && bearer.length >= 32, "Native login should issue opaque Bearer sessionToken");

    // 3. Authenticate using Authorization: Bearer header (no cookie)
    const meBearer = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: {
        "x-dev-host": "apex.trainengine.app",
        authorization: `Bearer ${bearer}`,
      },
    });
    assert.equal(meBearer.statusCode, 200);
    assert.equal(meBearer.json().user.email, "ivy.chen@gmail.com");

    // 4. Sync Apple Health steps, weight, and workout via native 1-tap endpoint
    const syncRes = await app.inject({
      method: "POST",
      url: "/api/client/health-sync/native",
      headers: {
        "x-dev-host": "apex.trainengine.app",
        authorization: `Bearer ${bearer}`,
      },
      payload: {
        source: "apple_health",
        steps: [{ date: "2026-12-17", steps: 11240 }],
        weights: [{ date: "2026-12-17", weightKg: 62.4, bodyFatPct: 21.5 }],
        activities: [
          {
            date: "2026-12-17",
            title: `Outdoor Walk ${Date.now()}`,
            durationMinutes: 35,
            distanceKm: 3.2,
          },
        ],
      },
    });
    assert.equal(syncRes.statusCode, 200);
    assert.equal(syncRes.json().synced.stepsSynced, 1);
    assert.equal(syncRes.json().synced.latestSteps, 11240);
    assert.equal(syncRes.json().synced.weightsSynced, 1);
    assert.equal(syncRes.json().synced.latestWeightKg, 62.4);
    assert.equal(syncRes.json().synced.activitiesSynced, 1);

    // 5. Logout revokes Bearer token cleanly
    const logoutRes = await app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: {
        "x-dev-host": "apex.trainengine.app",
        authorization: `Bearer ${bearer}`,
      },
    });
    assert.equal(logoutRes.statusCode, 200);

    const meAfterLogout = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: {
        "x-dev-host": "apex.trainengine.app",
        authorization: `Bearer ${bearer}`,
      },
    });
    assert.equal(meAfterLogout.json().user, null);
  });

  it("supports trainer/self-service password reset flow and native OAuth deep-link callback", async () => {
    // 1. Self-service forgot-password always returns generic 200 (no email enumeration)
    const forgotRes = await app.inject({
      method: "POST",
      url: "/api/auth/forgot-password",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "ivy.chen@gmail.com" },
    });
    assert.equal(forgotRes.statusCode, 200);
    assert.equal(forgotRes.json().ok, true);

    // 2. Trainer generates a 1-click password reset link for Ivy
    const trainerLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "marcus@apextraining.io", password: "CoachPass123!" },
    });
    assert.equal(trainerLogin.statusCode, 200);
    const rawSetCookie = trainerLogin.headers["set-cookie"];
    const trainerCookie = (Array.isArray(rawSetCookie) ? rawSetCookie[0] : String(rawSetCookie ?? "")).split(";")[0];

    const clientsRes = await app.inject({
      method: "GET",
      url: "/api/trainer/clients",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    const ivy = clientsRes.json().clients.find((c: { email: string }) => c.email === "ivy.chen@gmail.com");
    assert.ok(ivy?.id);

    const resetLinkRes = await app.inject({
      method: "POST",
      url: `/api/trainer/clients/${ivy.id}/password-reset-link`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(resetLinkRes.statusCode, 200);
    const resetUrl: string = resetLinkRes.json().resetUrl;
    const token = resetUrl.split("/reset-password/")[1];
    assert.ok(token && token.length >= 32);

    // 3. Validate token -> reset password -> verify login -> restore original password
    const checkTok = await app.inject({
      method: "GET",
      url: `/api/auth/reset-password/${token}`,
      headers: { "x-dev-host": "apex.trainengine.app" },
    });
    assert.equal(checkTok.statusCode, 200);
    assert.equal(checkTok.json().email, "ivy.chen@gmail.com");

    const doReset = await app.inject({
      method: "POST",
      url: `/api/auth/reset-password/${token}`,
      headers: {
        "x-dev-host": "apex.trainengine.app",
        "x-trainengine-client": "native",
      },
      payload: { password: "NewClientPass456!" },
    });
    assert.equal(doReset.statusCode, 200);
    assert.ok(typeof doReset.json().sessionToken === "string");

    // Token cannot be reused
    const reuseTok = await app.inject({
      method: "GET",
      url: `/api/auth/reset-password/${token}`,
      headers: { "x-dev-host": "apex.trainengine.app" },
    });
    assert.equal(reuseTok.statusCode, 404);

    // Login works with new password
    const loginNew = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "ivy.chen@gmail.com", password: "NewClientPass456!" },
    });
    assert.equal(loginNew.statusCode, 200);

    // Restore original seeded password for idempotent repeated test runs
    const restoreLink = await app.inject({
      method: "POST",
      url: `/api/trainer/clients/${ivy.id}/password-reset-link`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    const restoreToken = String(restoreLink.json().resetUrl).split("/reset-password/")[1];
    const restoreRes = await app.inject({
      method: "POST",
      url: `/api/auth/reset-password/${restoreToken}`,
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { password: "ClientPass123!" },
    });
    assert.equal(restoreRes.statusCode, 200);

    // 4. Native OAuth exchange (?native=1) redirects to trainengine://auth/callback?error=... on expired code
    const nativeExpired = await app.inject({
      method: "GET",
      url: "/api/auth/exchange?code=nonexistent&native=1",
      headers: { "x-dev-host": "apex.trainengine.app" },
    });
    assert.equal(nativeExpired.statusCode, 302);
    assert.ok(String(nativeExpired.headers.location).startsWith("trainengine://auth/callback?error="));

    // 5. Web/PWA OAuth exchange redirects cleanly to /login?error=... when unauthenticated,
    // and seamlessly to / when already signed in (Android PWA WebAPK double-hit)
    const webExpired = await app.inject({
      method: "GET",
      url: "/api/auth/exchange?code=nonexistent",
      headers: { "x-dev-host": "apex.trainengine.app" },
    });
    assert.equal(webExpired.statusCode, 302);
    assert.ok(String(webExpired.headers.location).startsWith("/login?error="));

    const pwaReplay = await app.inject({
      method: "GET",
      url: "/api/auth/exchange?code=already-consumed",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    assert.equal(pwaReplay.statusCode, 302);
    assert.equal(pwaReplay.headers.location, "/");
  });

  it("allows a client to permanently delete their own account (App Store Guideline 5.1.1(v))", async () => {
    const trainerLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "marcus@apextraining.io", password: "CoachPass123!" },
    });
    const rawSetCookie = trainerLogin.headers["set-cookie"];
    const trainerCookie = (Array.isArray(rawSetCookie) ? rawSetCookie[0] : String(rawSetCookie ?? "")).split(";")[0];

    const tempEmail = `self-delete-${Date.now()}@example.com`;
    const inviteRes = await app.inject({
      method: "POST",
      url: "/api/trainer/clients/invite",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: { email: tempEmail, fullName: "Self Delete Athlete" },
    });
    assert.equal(inviteRes.statusCode, 201);
    const inviteToken = String(inviteRes.json().inviteUrl).split("/invite/")[1];

    const acceptRes = await app.inject({
      method: "POST",
      url: `/api/auth/invite/${inviteToken}/accept`,
      headers: {
        "x-dev-host": "apex.trainengine.app",
        "x-trainengine-client": "native",
      },
      payload: { password: "DeleteMe123!", fullName: "Self Delete Athlete" },
    });
    assert.equal(acceptRes.statusCode, 201);
    const clientBearer = acceptRes.json().sessionToken as string;

    // Missing confirmation must be rejected
    const badDel = await app.inject({
      method: "DELETE",
      url: "/api/client/account",
      headers: { "x-dev-host": "apex.trainengine.app", authorization: `Bearer ${clientBearer}` },
      payload: { confirm: "NOPE" },
    });
    assert.equal(badDel.statusCode, 400);

    // Valid confirmation deletes account and invalidates session
    const okDel = await app.inject({
      method: "DELETE",
      url: "/api/client/account",
      headers: { "x-dev-host": "apex.trainengine.app", authorization: `Bearer ${clientBearer}` },
      payload: { confirm: "DELETE" },
    });
    assert.equal(okDel.statusCode, 200);
    assert.equal(okDel.json().deleted, true);

    const meAfter = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { "x-dev-host": "apex.trainengine.app", authorization: `Bearer ${clientBearer}` },
    });
    assert.equal(meAfter.json().user, null);
  });

  it("delivers trainer coach notes to client Home dashboard despite users RLS", async () => {
    const trainerLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "marcus@apextraining.io", password: "CoachPass123!" },
    });
    const rawT = trainerLogin.headers["set-cookie"];
    const trainerCookie = (Array.isArray(rawT) ? rawT[0] : String(rawT ?? "")).split(";")[0];

    const clientsRes = await app.inject({
      method: "GET",
      url: "/api/trainer/clients",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    const ivy = clientsRes.json().clients.find((c: { email: string }) => c.email === "ivy.chen@gmail.com");
    assert.ok(ivy?.id);

    const uniqueMsg = `Great progress this week! (${Date.now()})`;
    const postNote = await app.inject({
      method: "POST",
      url: `/api/trainer/clients/${ivy.id}/notes`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: { title: "Weekly Focus", body: uniqueMsg, isPinned: true },
    });
    assert.equal(postNote.statusCode, 201);

    const clientLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "ivy.chen@gmail.com", password: "ClientPass123!" },
    });
    const rawC = clientLogin.headers["set-cookie"];
    const clientCookie = (Array.isArray(rawC) ? rawC[0] : String(rawC ?? "")).split(";")[0];

    const homeRes = await app.inject({
      method: "GET",
      url: "/api/client/home",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(homeRes.statusCode, 200);
    const notes = homeRes.json().notes as Array<{ body: string; coach_name: string }>;
    const matched = notes.find((n) => n.body === uniqueMsg);
    assert.ok(matched, "Coach note should appear on client /api/client/home");
    assert.equal(matched.coach_name, "Coach Marcus");
  });

  it("auto-assigns Starter Workout Plans to newly self-registered clients", async () => {
    const trainerLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "marcus@apextraining.io", password: "CoachPass123!" },
    });
    const rawT = trainerLogin.headers["set-cookie"];
    const trainerCookie = (Array.isArray(rawT) ? rawT[0] : String(rawT ?? "")).split(";")[0];

    // Ensure self-signup is enabled on Apex for this test
    await app.inject({
      method: "PUT",
      url: "/api/trainer/branding",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: { allowSelfSignup: true },
    });

    const exRes = await app.inject({
      method: "GET",
      url: "/api/trainer/exercises",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    const firstExId = exRes.json().exercises[0].id as string;

    // Create a Starter workout plan
    const starterTitle = `Starter Push Session ${Date.now()}`;
    const createRes = await app.inject({
      method: "POST",
      url: "/api/trainer/schemas",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      payload: {
        title: starterTitle,
        isTemplate: true,
        isStarter: true,
        sections: [
          {
            title: "Main",
            sectionType: "regular",
            exercises: [{ exerciseId: firstExId, prescribedSets: 3, repRangeLabel: "8-10" }],
          },
        ],
      },
    });
    assert.equal(createRes.statusCode, 201);
    const starterSchemaId = createRes.json().id as string;
    let bearer: string | null = null;
    try {
      // Register a brand-new client via public self-signup
      const regEmail = `starter-test-${Date.now()}@example.com`;
      const regRes = await app.inject({
        method: "POST",
        url: "/api/auth/register",
        headers: { "x-dev-host": "apex.trainengine.app", "x-trainengine-client": "native" },
        payload: { fullName: "Starter Tester", email: regEmail, password: "StarterPass123!" },
      });
      assert.equal(regRes.statusCode, 201);
      bearer = regRes.json().sessionToken as string;

      // New client immediately has the starter plan assigned
      const wkRes = await app.inject({
        method: "GET",
        url: "/api/client/workouts",
        headers: { "x-dev-host": "apex.trainengine.app", authorization: `Bearer ${bearer}` },
      });
      assert.equal(wkRes.statusCode, 200);
      const assigned = (wkRes.json().workouts as Array<{ schema_id: string; title: string }>).find(
        (w) => w.schema_id === starterSchemaId
      );
      assert.ok(assigned, "Newly registered client should automatically receive Starter Plan");
      assert.equal(assigned.title, starterTitle);
    } finally {
      if (bearer) {
        await app.inject({
          method: "DELETE",
          url: "/api/client/account",
          headers: { "x-dev-host": "apex.trainengine.app", authorization: `Bearer ${bearer}` },
          payload: { confirm: "DELETE" },
        });
      }
      await app.inject({
        method: "DELETE",
        url: `/api/trainer/schemas/${starterSchemaId}`,
        headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      });
    }
  });

  it("supports nutrition food search, barcode lookup, daily targets, saved meals, and log edit/delete", async () => {
    const clientLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "ivy.chen@gmail.com", password: "ClientPass123!" },
    });
    const rawC = clientLogin.headers["set-cookie"];
    const clientCookie = (Array.isArray(rawC) ? rawC[0] : String(rawC ?? "")).split(";")[0];

    // 1. Search seeded curated food database
    const searchRes = await app.inject({
      method: "GET",
      url: "/api/client/nutrition/foods/search?q=chicken&external=0",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(searchRes.statusCode, 200);
    assert.ok(searchRes.json().local.length > 0, "Should match seeded Chicken Breast foods");

    // 2. Barcode lookup (hits local Postgres curated YoPRO barcode instantaneously)
    const barcodeRes = await app.inject({
      method: "GET",
      url: "/api/client/nutrition/barcode/9344962001707",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(barcodeRes.statusCode, 200);
    assert.equal(barcodeRes.json().cached, true);
    assert.ok(barcodeRes.json().food.name.toLowerCase().includes("yopro"));

    // 3. Set daily nutrition targets
    const targetRes = await app.inject({
      method: "PUT",
      url: "/api/client/nutrition/targets",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { calories: 2100, proteinG: 160, carbsG: 210, fatG: 65 },
    });
    assert.equal(targetRes.statusCode, 200);
    assert.equal(targetRes.json().target.calories, 2100);

    // 4. Log food, edit it, and delete it
    const testDate = "2026-12-10";
    const logRes = await app.inject({
      method: "POST",
      url: "/api/client/nutrition/log",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: {
        loggedDate: testDate,
        mealSlot: "breakfast",
        itemName: "Rolled Oats",
        calories: 192,
        proteinG: 6.5,
        carbsG: 31.2,
        fatG: 4.1,
        servings: 1,
        servingDesc: "50g",
      },
    });
    assert.equal(logRes.statusCode, 201);
    const entryId = logRes.json().entry.id as string;

    const patchRes = await app.inject({
      method: "PATCH",
      url: `/api/client/nutrition/log/${entryId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { calories: 288, servings: 1.5, servingDesc: "75g" },
    });
    assert.equal(patchRes.statusCode, 200);
    assert.equal(patchRes.json().entry.calories, 288);

    const delRes = await app.inject({
      method: "DELETE",
      url: `/api/client/nutrition/log/${entryId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
    assert.equal(delRes.statusCode, 200);

    // 5. Create saved meal, 1-tap log it, then clean up
    const mealRes = await app.inject({
      method: "POST",
      url: "/api/client/nutrition/meals",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: {
        name: "Post-Workout Combo",
        items: [
          { itemName: "Whey Protein Isolate", calories: 115, proteinG: 26, carbsG: 1.2, fatG: 0.5 },
          { itemName: "Banana", calories: 105, proteinG: 1.3, carbsG: 26.9, fatG: 0.4 },
        ],
      },
    });
    assert.equal(mealRes.statusCode, 201);
    const mealId = mealRes.json().meal.id as string;
    assert.equal(mealRes.json().meal.calories, 220);

    const logMealRes = await app.inject({
      method: "POST",
      url: `/api/client/nutrition/meals/${mealId}/log`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      payload: { mealSlot: "snacks", loggedDate: testDate },
    });
    assert.equal(logMealRes.statusCode, 201);
    assert.equal(logMealRes.json().entries.length, 2);

    // Clean up logged entries and saved meal
    for (const e of logMealRes.json().entries as Array<{ id: string }>) {
      await app.inject({
        method: "DELETE",
        url: `/api/client/nutrition/log/${e.id}`,
        headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
      });
    }
    await app.inject({
      method: "DELETE",
      url: `/api/client/nutrition/meals/${mealId}`,
      headers: { "x-dev-host": "apex.trainengine.app", cookie: clientCookie },
    });
  });

  it("supports client onboarding questionnaire, liability waiver signature, and AI Plan apply flow", async () => {
    const trainerLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { "x-dev-host": "apex.trainengine.app" },
      payload: { email: "marcus@apextraining.io", password: "CoachPass123!" },
    });
    assert.equal(trainerLogin.statusCode, 200);
    const trainerCookie = trainerLogin.headers["set-cookie"] as string;

    // Look up an existing client & exercise from the catalog
    const clientsRes = await app.inject({
      method: "GET",
      url: "/api/trainer/clients",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    const client = clientsRes.json().clients[0] as { id: string; email: string; full_name: string };
    assert.ok(client?.id);

    const exRes = await app.inject({
      method: "GET",
      url: "/api/trainer/exercises",
      headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
    });
    const ex1 = exRes.json().exercises[0] as { id: string; name: string };
    assert.ok(ex1?.id);

    let onboardingId: string | null = null;
    const createdSchemaIds: string[] = [];

    try {
      // 1. Trainer creates onboarding request for client
      const createRes = await app.inject({
        method: "POST",
        url: "/api/trainer/onboarding",
        headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
        payload: { email: client.email, fullName: client.full_name, clientId: client.id },
      });
      assert.equal(createRes.statusCode, 201);
      onboardingId = createRes.json().request.id as string;
      const onboardingUrl = createRes.json().onboardingUrl as string;
      const token = onboardingUrl.split("/onboarding/")[1];
      assert.ok(token && token.length > 10);

      // 2. Public GET without authentication loads pending onboarding form
      const pubGet = await app.inject({
        method: "GET",
        url: `/api/public/onboarding/${token}`,
        headers: { "x-dev-host": "apex.trainengine.app" },
      });
      assert.equal(pubGet.statusCode, 200);
      assert.equal(pubGet.json().request.status, "pending");

      // 3. Public POST rejects missing waiver/signature
      const badSubmit = await app.inject({
        method: "POST",
        url: `/api/public/onboarding/${token}`,
        headers: { "x-dev-host": "apex.trainengine.app" },
        payload: {
          fullName: client.full_name,
          experienceLevel: "I currently workout weekly",
          mainReasons: ["Increase muscle mass"],
          equipmentAccess: "Full Gym",
          daysPerWeek: 3,
          sessionMinutes: 45,
          waiverAccepted: false,
          signedName: client.full_name,
          signedDate: "2026-12-20",
          signatureData: "",
        },
      });
      assert.equal(badSubmit.statusCode, 400);

      // 4. Valid submission with all sections, injuries, waiver, signature, name, and date
      const fakePngSig = "data:image/png;base64," + "A".repeat(300);
      const okSubmit = await app.inject({
        method: "POST",
        url: `/api/public/onboarding/${token}`,
        headers: { "x-dev-host": "apex.trainengine.app" },
        payload: {
          fullName: client.full_name,
          experienceLevel: "I worked out in the past and want to get back into it",
          mainReasons: ["Increase muscle mass", "Tone up / Reshape Body"],
          successLooksLike: ["Feel stronger", "Have more energy"],
          targetFocusAreas: ["Glutes", "Back", "Core"],
          enjoyedActivities: ["Strength training", "Walking"],
          pastChallenges: ["Lack of accountability", "Injuries"],
          equipmentAccess: "Full Gym",
          daysPerWeek: 3,
          sessionMinutes: 45,
          injuriesAreas: ["Lower Back"],
          injuriesDetails: "Mild lower back tightness with heavy deadlifts",
          medicalConditions: "None",
          exercisesToAvoid: "Heavy conventional deadlifts",
          age: 32,
          sex: "female",
          heightCm: 168,
          currentWeightKg: 65,
          goalWeightKg: 62,
          waiverAccepted: true,
          signedName: client.full_name,
          signedDate: "2026-12-20",
          signatureData: fakePngSig,
        },
      });
      assert.equal(okSubmit.statusCode, 200);
      assert.equal(okSubmit.json().ok, true);

      // Duplicate submission rejected
      const dupSubmit = await app.inject({
        method: "POST",
        url: `/api/public/onboarding/${token}`,
        headers: { "x-dev-host": "apex.trainengine.app" },
        payload: {
          fullName: client.full_name,
          experienceLevel: "Full",
          mainReasons: ["Lose weight"],
          equipmentAccess: "Full Gym",
          daysPerWeek: 3,
          sessionMinutes: 45,
          waiverAccepted: true,
          signedName: client.full_name,
          signedDate: "2026-12-20",
          signatureData: fakePngSig,
        },
      });
      assert.equal(dupSubmit.statusCode, 409);

      // 5. Trainer detail & Client 360 show completed onboarding + signature + injuries
      const detailRes = await app.inject({
        method: "GET",
        url: `/api/trainer/onboarding/${onboardingId}`,
        headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      });
      assert.equal(detailRes.statusCode, 200);
      assert.equal(detailRes.json().request.status, "completed");
      assert.equal(detailRes.json().request.waiver_accepted, true);
      assert.equal(detailRes.json().request.signed_name, client.full_name);
      assert.equal(detailRes.json().request.signed_date, "2026-12-20");
      assert.equal(detailRes.json().request.signature_data, fakePngSig);

      const c360 = await app.inject({
        method: "GET",
        url: `/api/trainer/clients/${client.id}/360`,
        headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
      });
      assert.equal(c360.statusCode, 200);
      assert.equal(c360.json().latestOnboarding.id, onboardingId);
      assert.equal(c360.json().latestOnboarding.status, "completed");

      // 6. Apply AI Plan sessions grounded in DB exercises & nutrition targets
      const applyRes = await app.inject({
        method: "POST",
        url: `/api/trainer/onboarding/${onboardingId}/ai-plan/apply`,
        headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
        payload: {
          assignToClient: true,
          applyNutritionTargets: true,
          recommendedNutrition: { calories: 2050, proteinG: 145, carbsG: 210, fatG: 65 },
          sessions: [
            {
              title: "AI Onboarding Test — Full Body A",
              suggestedDays: [1, 4],
              workoutNotes: "Back-friendly session",
              sections: [
                {
                  title: "Warmup / Mobility",
                  sectionType: "warmup",
                  exercises: [
                    {
                      exerciseId: ex1.id,
                      exerciseName: ex1.name,
                      prescribedSets: 3,
                      repRangeLabel: "8-10",
                      rirTarget: "2",
                      restSeconds: 90,
                      coachCue: "Brace core softly",
                    },
                  ],
                },
              ],
            },
          ],
        },
      });
      assert.equal(applyRes.statusCode, 201);
      const applyJson = applyRes.json();
      assert.equal(applyJson.createdSchemas.length, 1);
      assert.equal(applyJson.assignedCount, 1);
      assert.equal(applyJson.nutritionApplied, true);
      for (const sc of applyJson.createdSchemas as Array<{ id: string }>) {
        createdSchemaIds.push(sc.id);
      }
    } finally {
      for (const sid of createdSchemaIds) {
        await app.inject({
          method: "DELETE",
          url: `/api/trainer/schemas/${sid}`,
          headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
        });
      }
      if (onboardingId) {
        await app.inject({
          method: "DELETE",
          url: `/api/trainer/onboarding/${onboardingId}`,
          headers: { "x-dev-host": "apex.trainengine.app", cookie: trainerCookie },
        });
      }
    }
  });
});
