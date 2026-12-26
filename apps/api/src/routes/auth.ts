import {
  AcceptInviteSchema,
  ForgotPasswordSchema,
  LoginSchema,
  RegisterSchema,
  ResetPasswordSchema,
} from "@trainengine/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { config, isDemoTrainerEmail, isProtectedDemoEmail } from "../config.js";
import { withRlsTx } from "../db/pool.js";
import {
  createAppleClientSecret,
  parseAppleUserField,
  verifyAppleIdToken,
} from "../lib/appleAuth.js";
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  signStatePayload,
  verifyPassword,
  verifyStatePayload,
} from "../lib/crypto.js";
import { sendPasswordResetEmail } from "../lib/email.js";
import { assignStarterWorkoutsToClient, linkOnboardingToClient } from "../lib/starterWorkouts.js";
import {
  clearSessionCookie,
  extractSessionToken,
  setSessionCookie,
} from "../middleware/auth.js";

function isNativeClientRequest(req: FastifyRequest): boolean {
  const hdr = req.headers["x-trainengine-client"];
  return typeof hdr === "string" && hdr.toLowerCase() === "native";
}

async function createSessionForUser(
  req: FastifyRequest,
  reply: FastifyReply,
  user: { id: string; trainerId: string | null }
): Promise<string> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + config.SESSION_TTL_DAYS * 86_400_000);

  await withRlsTx({ role: "auth_system" }, async (db) => {
    await db.query(
      `INSERT INTO sessions (user_id, trainer_id, token_hash, user_agent, ip_address, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        user.id,
        user.trainerId,
        tokenHash,
        req.headers["user-agent"] ?? null,
        req.ip ?? null,
        expiresAt,
      ]
    );
    await db.query(`UPDATE users SET last_login_at = now() WHERE id = $1`, [user.id]);
  });

  setSessionCookie(reply, rawToken);
  return rawToken;
}

interface OAuthStatePayload {
  trainerId: string;
  returnHost: string;
  inviteToken?: string;
  native?: boolean;
  exp: number;
  [key: string]: unknown;
}

function getPublicProtocol(req: { headers: Record<string, string | string[] | undefined> }): "https" | "http" {
  if (config.NODE_ENV === "production") return "https";
  const fwd = req.headers["x-forwarded-proto"];
  const proto = Array.isArray(fwd) ? fwd[0] : fwd;
  if (proto && proto.split(",")[0].trim().toLowerCase() === "https") return "https";
  return "http";
}

export async function registerAuthRoutes(app: FastifyInstance) {
  // Current session user
  app.get("/api/auth/me", async (req, reply) => {
    return reply.send({
      user: req.authUser ?? null,
      tenant: req.tenant ?? null,
    });
  });

  // Email + Password Login (tenant-scoped on trainer domains; platform_admin on root domain)
  app.post("/api/auth/login", async (req, reply) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid credentials payload", details: parsed.error.flatten() });
    }
    if (!req.tenant) {
      return reply.code(404).send({ error: "Unknown domain" });
    }

    const email = parsed.data.email.toLowerCase();
    const userRow = await withRlsTx({ role: "auth_system" }, async (db) => {
      if (req.tenant!.mode === "platform") {
        const res = await db.query<{
          id: string;
          trainer_id: string | null;
          role: "platform_admin" | "trainer" | "client";
          email: string;
          full_name: string;
          avatar_url: string | null;
          theme_color_hex: string | null;
          password_hash: string | null;
        }>(
          `SELECT id, trainer_id, role, email, full_name, avatar_url, theme_color_hex, password_hash
           FROM users
           WHERE trainer_id IS NULL AND role = 'platform_admin' AND LOWER(email) = $1 AND is_active = TRUE
           LIMIT 1`,
          [email]
        );
        return res.rows[0] ?? null;
      }

      const res = await db.query<{
        id: string;
        trainer_id: string | null;
        role: "platform_admin" | "trainer" | "client";
        email: string;
        full_name: string;
        avatar_url: string | null;
        theme_color_hex: string | null;
        password_hash: string | null;
      }>(
        `SELECT id, trainer_id, role, email, full_name, avatar_url, theme_color_hex, password_hash
         FROM users
         WHERE trainer_id = $1 AND LOWER(email) = $2 AND is_active = TRUE
         LIMIT 1`,
        [req.tenant!.trainerId, email]
      );
      return res.rows[0] ?? null;
    });

    if (!userRow || !(await verifyPassword(parsed.data.password, userRow.password_hash))) {
      // 1. Platform root domain (trainengine.app/login): seamlessly authenticate & cross-domain
      //    route valid Trainer (or Client) accounts straight into their studio via one-time exchange code.
      if (req.tenant.mode === "platform") {
        const candidates = await withRlsTx({ role: "auth_system" }, async (db) => {
          const res = await db.query<{
            id: string;
            trainer_id: string;
            role: "trainer" | "client";
            slug: string;
            brand_name: string;
            password_hash: string | null;
            hostname: string | null;
          }>(
            `SELECT u.id,
                    u.trainer_id,
                    u.role,
                    t.slug,
                    b.brand_name,
                    u.password_hash,
                    (
                      SELECT d.hostname
                      FROM trainer_domains d
                      WHERE d.trainer_id = t.id
                      ORDER BY (d.verification_status = 'ssl_active') DESC,
                               d.is_primary DESC,
                               (d.domain_type = 'subdomain') DESC,
                               d.created_at ASC
                      LIMIT 1
                    ) AS hostname
             FROM users u
             JOIN trainers t ON t.id = u.trainer_id
             JOIN trainer_branding b ON b.trainer_id = t.id
             WHERE u.trainer_id IS NOT NULL
               AND LOWER(u.email) = $1
               AND u.is_active = TRUE
               AND t.status = 'active'
             ORDER BY (u.role = 'trainer') DESC, u.created_at DESC
             LIMIT 5`,
            [email]
          );
          return res.rows;
        });

        for (const cand of candidates) {
          if (await verifyPassword(parsed.data.password, cand.password_hash)) {
            const targetHost = cand.hostname || `${cand.slug}.${config.PLATFORM_DOMAIN}`;
            const exchangeCode = generateOpaqueToken(24);
            await withRlsTx({ role: "auth_system" }, async (db) => {
              await db.query(
                `INSERT INTO oauth_exchange_codes (code, user_id, trainer_id, return_host, expires_at)
                 VALUES ($1, $2, $3, $4, now() + interval '120 seconds')`,
                [exchangeCode, cand.id, cand.trainer_id, targetHost]
              );
            });
            const proto = getPublicProtocol(req);
            return reply.send({
              redirectUrl: `${proto}://${targetHost}/api/auth/exchange?code=${exchangeCode}`,
              studio: {
                hostname: targetHost,
                brandName: cand.brand_name,
              },
            });
          }
        }
      }

      // 2. Trainer domain zero-leak wrong-studio helper: if the user entered a valid email + matching
      //    password for a *different* active studio, tell them which studio their account belongs to
      //    (only triggers when password verifies, so no email enumeration is possible).
      if (req.tenant.mode === "trainer" && req.tenant.trainerId) {
        const otherAccounts = await withRlsTx({ role: "auth_system" }, async (db) => {
          const res = await db.query<{
            trainer_id: string;
            slug: string;
            brand_name: string;
            password_hash: string | null;
            hostname: string | null;
          }>(
            `SELECT u.trainer_id,
                    t.slug,
                    b.brand_name,
                    u.password_hash,
                    (
                      SELECT d.hostname
                      FROM trainer_domains d
                      WHERE d.trainer_id = t.id
                      ORDER BY d.is_primary DESC, (d.domain_type = 'subdomain') DESC, d.created_at ASC
                      LIMIT 1
                    ) AS hostname
             FROM users u
             JOIN trainers t ON t.id = u.trainer_id
             JOIN trainer_branding b ON b.trainer_id = t.id
             WHERE u.trainer_id IS NOT NULL
               AND u.trainer_id <> $1
               AND LOWER(u.email) = $2
               AND u.is_active = TRUE
               AND t.status = 'active'
             ORDER BY u.created_at DESC
             LIMIT 5`,
            [req.tenant!.trainerId, email]
          );
          return res.rows;
        });

        for (const cand of otherAccounts) {
          if (await verifyPassword(parsed.data.password, cand.password_hash)) {
            const targetHost = cand.hostname || `${cand.slug}.${config.PLATFORM_DOMAIN}`;
            return reply.code(409).send({
              error: `This account belongs to ${cand.brand_name}, not ${req.tenant.brandName}. Tap "Switch Studio" above to switch to ${cand.brand_name}.`,
              wrongStudio: {
                hostname: targetHost,
                brandName: cand.brand_name,
              },
            });
          }
        }
      }
      return reply.code(401).send({ error: "Invalid email or password" });
    }

    const sessionToken = await createSessionForUser(req, reply, { id: userRow.id, trainerId: userRow.trainer_id });
    return reply.send({
      user: {
        id: userRow.id,
        trainerId: userRow.trainer_id,
        role: userRow.role,
        email: userRow.email,
        fullName: userRow.full_name,
        avatarUrl: userRow.avatar_url,
        themeColorHex: userRow.theme_color_hex,
        deletionProtected: isProtectedDemoEmail(userRow.email),
        isDemoTrainer: userRow.role === "trainer" && isDemoTrainerEmail(userRow.email),
      },
      ...(isNativeClientRequest(req) ? { sessionToken } : {}),
    });
  });

  // Self-signup on trainer domain (only when trainer enables allow_self_signup)
  app.post("/api/auth/register", async (req, reply) => {
    if (!req.tenant || req.tenant.mode !== "trainer" || !req.tenant.trainerId) {
      return reply.code(400).send({ error: "Client registration requires a trainer domain" });
    }
    if (!req.tenant.allowSelfSignup) {
      return reply.code(403).send({ error: "This studio is invite-only. Please use your invite link." });
    }
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid signup payload", details: parsed.error.flatten() });
    }

    const email = parsed.data.email.toLowerCase();
    const passwordHash = await hashPassword(parsed.data.password);

    try {
      const created = await withRlsTx({ role: "auth_system" }, async (db) => {
        const res = await db.query<{ id: string; email: string; full_name: string }>(
          `INSERT INTO users (trainer_id, role, email, password_hash, full_name)
           VALUES ($1, 'client', $2, $3, $4)
           RETURNING id, email, full_name`,
          [req.tenant!.trainerId, email, passwordHash, parsed.data.fullName]
        );
        const user = res.rows[0];
        await db.query(
          `INSERT INTO client_profiles (user_id, trainer_id) VALUES ($1, $2)`,
          [user.id, req.tenant!.trainerId]
        );
        return user;
      });

      await assignStarterWorkoutsToClient(req.tenant.trainerId, created.id);
      await linkOnboardingToClient(req.tenant.trainerId, created.id, created.email);
      const sessionToken = await createSessionForUser(req, reply, { id: created.id, trainerId: req.tenant.trainerId });
      return reply.code(201).send({
        user: {
          id: created.id,
          trainerId: req.tenant.trainerId,
          role: "client",
          email: created.email,
          fullName: created.full_name,
          avatarUrl: null,
        },
        ...(isNativeClientRequest(req) ? { sessionToken } : {}),
      });
    } catch (err: unknown) {
      if ((err as { code?: string }).code === "23505") {
        return reply.code(409).send({ error: "An account with this email already exists" });
      }
      throw err;
    }
  });

  // Lookup client invite metadata
  app.get<{ Params: { token: string } }>("/api/auth/invite/:token", async (req, reply) => {
    if (!req.tenant || req.tenant.mode !== "trainer") {
      return reply.code(400).send({ error: "Invalid tenant domain" });
    }
    const tokenHash = sha256Hex(req.params.token);
    const invite = await withRlsTx({ role: "auth_system" }, async (db) => {
      const res = await db.query<{ email: string; full_name: string | null; expires_at: string }>(
        `SELECT email, full_name, expires_at
         FROM client_invites
         WHERE token_hash = $1 AND trainer_id = $2 AND accepted_at IS NULL AND expires_at > now()
         LIMIT 1`,
        [tokenHash, req.tenant!.trainerId]
      );
      return res.rows[0] ?? null;
    });
    if (!invite) {
      return reply.code(404).send({ error: "Invite not found or expired" });
    }
    return reply.send({ invite });
  });

  // Accept client invite with email/password
  app.post<{ Params: { token: string } }>("/api/auth/invite/:token/accept", async (req, reply) => {
    if (!req.tenant || req.tenant.mode !== "trainer" || !req.tenant.trainerId) {
      return reply.code(400).send({ error: "Invalid tenant domain" });
    }
    const parsed = AcceptInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid payload", details: parsed.error.flatten() });
    }

    const tokenHash = sha256Hex(req.params.token);
    const passwordHash = await hashPassword(parsed.data.password);

    const created = await withRlsTx({ role: "auth_system" }, async (db) => {
      const invRes = await db.query<{ id: string; email: string; full_name: string | null }>(
        `SELECT id, email, full_name
         FROM client_invites
         WHERE token_hash = $1 AND trainer_id = $2 AND accepted_at IS NULL AND expires_at > now()
         FOR UPDATE`,
        [tokenHash, req.tenant!.trainerId]
      );
      const inv = invRes.rows[0];
      if (!inv) return null;

      const userRes = await db.query<{ id: string; email: string; full_name: string }>(
        `INSERT INTO users (trainer_id, role, email, password_hash, full_name)
         VALUES ($1, 'client', $2, $3, $4)
         ON CONFLICT (trainer_id, email) DO UPDATE SET password_hash = EXCLUDED.password_hash
         RETURNING id, email, full_name`,
        [
          req.tenant!.trainerId,
          inv.email.toLowerCase(),
          passwordHash,
          parsed.data.fullName || inv.full_name || inv.email.split("@")[0],
        ]
      );
      const user = userRes.rows[0];
      await db.query(
        `INSERT INTO client_profiles (user_id, trainer_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [user.id, req.tenant!.trainerId]
      );
      await db.query(`UPDATE client_invites SET accepted_at = now() WHERE id = $1`, [inv.id]);
      return user;
    });

    if (!created) {
      return reply.code(404).send({ error: "Invite not found or expired" });
    }

    await assignStarterWorkoutsToClient(req.tenant.trainerId, created.id);
    await linkOnboardingToClient(req.tenant.trainerId, created.id, created.email);
    const sessionToken = await createSessionForUser(req, reply, { id: created.id, trainerId: req.tenant.trainerId });
    return reply.code(201).send({
      user: {
        id: created.id,
        trainerId: req.tenant.trainerId,
        role: "client",
        email: created.email,
        fullName: created.full_name,
        avatarUrl: null,
      },
      ...(isNativeClientRequest(req) ? { sessionToken } : {}),
    });
  });

  // Discover white-label studio(s) by email or studio slug/domain (powers the native TrainEngine iOS/Android app)
  app.post("/api/auth/discover-studio", async (req, reply) => {
    const body = (req.body ?? {}) as { email?: unknown; query?: unknown };
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const query = typeof body.query === "string" ? body.query.trim().toLowerCase() : "";

    if (!email && !query) {
      return reply.code(400).send({ error: "Enter your email address or studio name" });
    }

    const studios = await withRlsTx({ role: "auth_system" }, async (db) => {
      type StudioRow = {
        trainer_id: string;
        slug: string;
        brand_name: string;
        hostname: string | null;
        logo_url: string | null;
        logo_light_url: string | null;
        icon_url: string | null;
        primary_color_hex: string;
      };

      const rows: StudioRow[] = [];
      if (email && email.includes("@")) {
        const res = await db.query<StudioRow & { has_active_user: boolean }>(
          `SELECT DISTINCT ON (t.id)
                  t.id AS trainer_id,
                  t.slug,
                  b.brand_name,
                  (
                    SELECT d.hostname
                    FROM trainer_domains d
                    WHERE d.trainer_id = t.id
                    ORDER BY d.is_primary DESC, (d.domain_type = 'subdomain') DESC, d.created_at ASC
                    LIMIT 1
                  ) AS hostname,
                  b.logo_url,
                  b.logo_light_url,
                  b.icon_url,
                  b.primary_color_hex,
                  EXISTS (
                    SELECT 1 FROM users u
                    WHERE u.trainer_id = t.id AND LOWER(u.email) = $1 AND u.is_active = TRUE
                  ) AS has_active_user
           FROM trainers t
           JOIN trainer_branding b ON b.trainer_id = t.id
           WHERE t.status = 'active'
             AND (
               EXISTS (
                 SELECT 1 FROM users u
                 WHERE u.trainer_id = t.id AND LOWER(u.email) = $1 AND u.is_active = TRUE
               )
               OR EXISTS (
                 SELECT 1 FROM client_invites ci
                 WHERE ci.trainer_id = t.id AND LOWER(ci.email) = $1
                   AND ci.accepted_at IS NULL AND ci.expires_at > now()
               )
             )
           ORDER BY t.id`,
          [email]
        );
        // Prioritize studios where the user already has an active account over pending invites
        res.rows.sort((a, b) => Number(b.has_active_user) - Number(a.has_active_user));
        rows.push(...res.rows);
      } else {
        const cleanHost = query.replace(/^https?:\/\//, "").replace(/\/.*$/, "").trim();
        const slugLike = cleanHost.split(".")[0] || cleanHost;
        // Require at least 3 chars for substring brand matching so 1-2 letter queries
        // only match exact studio slugs (e.g. "jb") instead of random partial letters.
        const allowBrandSubstring = query.length >= 3;
        const res = await db.query<StudioRow>(
          `SELECT DISTINCT ON (t.id)
                  t.id AS trainer_id,
                  t.slug,
                  b.brand_name,
                  (
                    SELECT d.hostname
                    FROM trainer_domains d
                    WHERE d.trainer_id = t.id
                    ORDER BY d.is_primary DESC, (d.domain_type = 'subdomain') DESC, d.created_at ASC
                    LIMIT 1
                  ) AS hostname,
                  b.logo_url,
                  b.logo_light_url,
                  b.icon_url,
                  b.primary_color_hex
           FROM trainers t
           JOIN trainer_branding b ON b.trainer_id = t.id
           LEFT JOIN trainer_domains td ON td.trainer_id = t.id
           WHERE t.status = 'active'
             AND (
               LOWER(t.slug) = $1
               OR LOWER(td.hostname) = $2
               OR ($4::boolean AND LOWER(b.brand_name) LIKE $3)
             )
           ORDER BY t.id
           LIMIT 10`,
          [slugLike, cleanHost, `%${query}%`, allowBrandSubstring]
        );
        rows.push(...res.rows);
      }

      return rows.map((r) => ({
        trainerId: r.trainer_id,
        slug: r.slug,
        brandName: r.brand_name,
        hostname: r.hostname || `${r.slug}.${config.PLATFORM_DOMAIN}`,
        logoUrl: r.logo_url,
        logoLightUrl: r.logo_light_url,
        iconUrl: r.icon_url,
        primaryColorHex: r.primary_color_hex,
      }));
    });

    return reply.send({ studios });
  });

  // Request Password Reset (also lets Google/Apple-only users set a password)
  app.post("/api/auth/forgot-password", async (req, reply) => {
    if (!req.tenant) {
      return reply.code(404).send({ error: "Unknown domain" });
    }
    const parsed = ForgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Please enter a valid email address" });
    }

    const email = parsed.data.email.toLowerCase();
    const genericOk = {
      ok: true,
      message: "If an active account exists for that email, a password reset link has been sent.",
    };

    const userRow = await withRlsTx({ role: "auth_system" }, async (db) => {
      if (req.tenant!.mode === "platform") {
        const res = await db.query<{ id: string; trainer_id: string | null; email: string; full_name: string }>(
          `SELECT id, trainer_id, email, full_name
           FROM users
           WHERE trainer_id IS NULL AND role = 'platform_admin' AND LOWER(email) = $1 AND is_active = TRUE
           LIMIT 1`,
          [email]
        );
        return res.rows[0] ?? null;
      }
      const res = await db.query<{ id: string; trainer_id: string | null; email: string; full_name: string }>(
        `SELECT id, trainer_id, email, full_name
         FROM users
         WHERE trainer_id = $1 AND LOWER(email) = $2 AND is_active = TRUE
         LIMIT 1`,
        [req.tenant!.trainerId, email]
      );
      return res.rows[0] ?? null;
    });

    if (!userRow) {
      return reply.send(genericOk);
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);

    await withRlsTx({ role: "auth_system" }, async (db) => {
      await db.query(
        `UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`,
        [userRow.id]
      );
      await db.query(
        `INSERT INTO password_reset_tokens (user_id, trainer_id, token_hash, expires_at)
         VALUES ($1, $2, $3, now() + interval '60 minutes')`,
        [userRow.id, userRow.trainer_id, tokenHash]
      );
    });

    const proto = getPublicProtocol(req);
    const resetUrl = `${proto}://${req.tenant.hostname}/reset-password/${rawToken}`;
    const mailRes = await sendPasswordResetEmail({
      to: userRow.email,
      recipientName: userRow.full_name,
      brandName: req.tenant.brandName,
      primaryColorHex: req.tenant.tokens.primary,
      resetUrl,
    });

    if (!mailRes.sent) {
      req.log.warn(
        { email: userRow.email, resetUrl, reason: mailRes.error },
        "Password reset email not dispatched (configure RESEND_API_KEY to send emails automatically)"
      );
    }

    return reply.send(genericOk);
  });

  // Validate a password reset token before showing the new-password form
  app.get<{ Params: { token: string } }>("/api/auth/reset-password/:token", async (req, reply) => {
    if (!req.tenant) {
      return reply.code(404).send({ error: "Unknown domain" });
    }
    const tokenHash = sha256Hex(req.params.token);
    const row = await withRlsTx({ role: "auth_system" }, async (db) => {
      const res = await db.query<{ email: string; full_name: string }>(
        `SELECT u.email, u.full_name
         FROM password_reset_tokens prt
         JOIN users u ON u.id = prt.user_id
         WHERE prt.token_hash = $1
           AND prt.used_at IS NULL
           AND prt.expires_at > now()
           AND u.is_active = TRUE
           AND (
             ($2::uuid IS NULL AND prt.trainer_id IS NULL)
             OR prt.trainer_id = $2::uuid
           )
         LIMIT 1`,
        [tokenHash, req.tenant!.mode === "trainer" ? req.tenant!.trainerId : null]
      );
      return res.rows[0] ?? null;
    });

    if (!row) {
      return reply.code(404).send({ error: "This password reset link is invalid or has expired." });
    }
    return reply.send({ valid: true, email: row.email, fullName: row.full_name });
  });

  // Consume password reset token, update password, revoke old sessions, and sign the user in
  app.post<{ Params: { token: string } }>("/api/auth/reset-password/:token", async (req, reply) => {
    if (!req.tenant) {
      return reply.code(404).send({ error: "Unknown domain" });
    }
    const parsed = ResetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Password must be at least 8 characters." });
    }

    const tokenHash = sha256Hex(req.params.token);
    const passwordHash = await hashPassword(parsed.data.password);

    const updatedUser = await withRlsTx({ role: "auth_system" }, async (db) => {
      const tokRes = await db.query<{ id: string; user_id: string; trainer_id: string | null }>(
        `SELECT prt.id, prt.user_id, prt.trainer_id
         FROM password_reset_tokens prt
         JOIN users u ON u.id = prt.user_id
         WHERE prt.token_hash = $1
           AND prt.used_at IS NULL
           AND prt.expires_at > now()
           AND u.is_active = TRUE
           AND (
             ($2::uuid IS NULL AND prt.trainer_id IS NULL)
             OR prt.trainer_id = $2::uuid
           )
         FOR UPDATE OF prt`,
        [tokenHash, req.tenant!.mode === "trainer" ? req.tenant!.trainerId : null]
      );
      const tok = tokRes.rows[0];
      if (!tok) return null;

      await db.query(`UPDATE password_reset_tokens SET used_at = now() WHERE id = $1`, [tok.id]);
      const userRes = await db.query<{
        id: string;
        trainer_id: string | null;
        role: "platform_admin" | "trainer" | "client";
        email: string;
        full_name: string;
        avatar_url: string | null;
        theme_color_hex: string | null;
      }>(
        `UPDATE users
         SET password_hash = $2, updated_at = now()
         WHERE id = $1
         RETURNING id, trainer_id, role, email, full_name, avatar_url, theme_color_hex`,
        [tok.user_id, passwordHash]
      );
      await db.query(`DELETE FROM sessions WHERE user_id = $1`, [tok.user_id]);
      return userRes.rows[0] ?? null;
    });

    if (!updatedUser) {
      return reply.code(404).send({ error: "This password reset link is invalid or has expired." });
    }

    const sessionToken = await createSessionForUser(req, reply, {
      id: updatedUser.id,
      trainerId: updatedUser.trainer_id,
    });
    return reply.send({
      user: {
        id: updatedUser.id,
        trainerId: updatedUser.trainer_id,
        role: updatedUser.role,
        email: updatedUser.email,
        fullName: updatedUser.full_name,
        avatarUrl: updatedUser.avatar_url,
        themeColorHex: updatedUser.theme_color_hex,
      },
      ...(isNativeClientRequest(req) ? { sessionToken } : {}),
    });
  });

  // Logout
  app.post("/api/auth/logout", async (req, reply) => {
    const rawToken = extractSessionToken(req);
    if (rawToken) {
      await withRlsTx({ role: "auth_system" }, async (db) => {
        await db.query(`DELETE FROM sessions WHERE token_hash = $1`, [sha256Hex(rawToken)]);
      });
    }
    clearSessionCookie(reply);
    return reply.send({ ok: true });
  });

  // ============================================================
  // CENTRAL OAUTH BROKER (auth.trainengine.app)
  // Step 1: Trainer custom domain starts OAuth -> redirects to Google/Apple
  //         with redirect_uri pinned to https://auth.trainengine.app/api/auth/oauth/:provider/callback
  // ============================================================
  app.get<{ Params: { provider: string }; Querystring: { invite?: string; native?: string } }>(
    "/api/auth/oauth/:provider/start",
    async (req, reply) => {
      const { provider } = req.params;
      if (provider !== "google" && provider !== "apple") {
        return reply.code(400).send({ error: "Unsupported OAuth provider" });
      }
      if (!req.tenant || req.tenant.mode !== "trainer" || !req.tenant.trainerId) {
        return reply.code(400).send({ error: "OAuth sign-in must originate from a trainer domain" });
      }

      const state = signStatePayload(
        {
          trainerId: req.tenant.trainerId,
          returnHost: req.tenant.hostname,
          inviteToken: req.query.invite,
          native: req.query.native === "1",
          exp: Date.now() + 10 * 60_000,
        },
        config.OAUTH_STATE_SECRET
      );

      const proto = getPublicProtocol(req);
      const callbackUrl = `${proto}://${config.AUTH_DOMAIN}/api/auth/oauth/${provider}/callback`;

      if (provider === "google") {
        if (!config.GOOGLE_CLIENT_ID) {
          return reply.code(501).send({ error: "Google OAuth is not configured on this server yet" });
        }
        const params = new URLSearchParams({
          client_id: config.GOOGLE_CLIENT_ID,
          redirect_uri: callbackUrl,
          response_type: "code",
          scope: "openid email profile",
          state,
          prompt: "select_account",
        });
        return reply.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
      }

      if (!config.APPLE_CLIENT_ID || !config.APPLE_TEAM_ID || !config.APPLE_KEY_ID || !config.APPLE_PRIVATE_KEY) {
        return reply.code(501).send({ error: "Apple OAuth is not fully configured on this server yet" });
      }
      const params = new URLSearchParams({
        client_id: config.APPLE_CLIENT_ID,
        redirect_uri: callbackUrl,
        response_type: "code",
        response_mode: "form_post",
        scope: "name email",
        state,
      });
      return reply.redirect(`https://appleid.apple.com/auth/authorize?${params.toString()}`);
    }
  );

  // Step 2: Central auth.trainengine.app callback validates provider code and issues 60s exchange code
  // Supports GET (Google) and POST form_post (Apple Sign-In)
  async function handleOAuthCallback(
    req: FastifyRequest,
    reply: FastifyReply,
    input: { provider: string; code?: string; state?: string; error?: string; rawAppleUser?: string }
  ) {
    const { provider, code, state, error, rawAppleUser } = input;
    const payload = state ? verifyStatePayload<OAuthStatePayload>(state, config.OAUTH_STATE_SECRET) : null;
    if (error || !code || !state) {
      if (payload?.native) {
        const msg = encodeURIComponent(error === "access_denied" ? "Sign-in was cancelled." : error || "Sign-in could not be completed.");
        return reply.redirect(`trainengine://auth/callback?error=${msg}&host=${encodeURIComponent(payload.returnHost)}`);
      }
      return reply.code(400).send({ error: error || "Missing OAuth callback parameters" });
    }
    if (!payload || payload.exp < Date.now()) {
      return reply.code(400).send({ error: "Invalid or expired OAuth state" });
    }

    let providerUserId: string;
    let email: string | null = null;
    let fullName: string | null = null;
    let avatarUrl: string | null = null;

    if (provider === "google") {
      const proto = getPublicProtocol(req);
      const callbackUrl = `${proto}://${config.AUTH_DOMAIN}/api/auth/oauth/google/callback`;
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: config.GOOGLE_CLIENT_ID,
          client_secret: config.GOOGLE_CLIENT_SECRET,
          redirect_uri: callbackUrl,
          grant_type: "authorization_code",
        }),
      });
      if (!tokenRes.ok) {
        return reply.code(502).send({ error: "Failed to exchange Google OAuth code" });
      }
      const tokens = (await tokenRes.json()) as { access_token?: string };
      const profileRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      if (!profileRes.ok) {
        return reply.code(502).send({ error: "Failed to fetch Google user profile" });
      }
      const profile = (await profileRes.json()) as {
        sub: string;
        email: string;
        name?: string;
        picture?: string;
      };
      providerUserId = profile.sub;
      email = profile.email.toLowerCase();
      fullName = profile.name || email.split("@")[0];
      avatarUrl = profile.picture ?? null;
    } else if (provider === "apple") {
      if (!config.APPLE_CLIENT_ID || !config.APPLE_TEAM_ID || !config.APPLE_KEY_ID || !config.APPLE_PRIVATE_KEY) {
        return reply.code(501).send({ error: "Apple OAuth is not configured on this server" });
      }
      const proto = getPublicProtocol(req);
      const callbackUrl = `${proto}://${config.AUTH_DOMAIN}/api/auth/oauth/apple/callback`;

      let clientSecret: string;
      try {
        clientSecret = createAppleClientSecret({
          teamId: config.APPLE_TEAM_ID,
          clientId: config.APPLE_CLIENT_ID,
          keyId: config.APPLE_KEY_ID,
          privateKeyPem: config.APPLE_PRIVATE_KEY,
        });
      } catch (err) {
        req.log.error({ err }, "Failed to sign Apple client_secret JWT");
        return reply.code(500).send({ error: "Server Apple OAuth key configuration error" });
      }

      const tokenRes = await fetch("https://appleid.apple.com/auth/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: config.APPLE_CLIENT_ID,
          client_secret: clientSecret,
          code,
          grant_type: "authorization_code",
          redirect_uri: callbackUrl,
        }),
      });
      if (!tokenRes.ok) {
        const errBody = await tokenRes.text().catch(() => "");
        req.log.error({ status: tokenRes.status, errBody }, "Apple OAuth token exchange failed");
        return reply.code(502).send({ error: "Failed to exchange Apple OAuth code" });
      }
      const tokens = (await tokenRes.json()) as { id_token?: string };
      if (!tokens.id_token) {
        return reply.code(502).send({ error: "Apple OAuth did not return an id_token" });
      }

      try {
        const verified = await verifyAppleIdToken(tokens.id_token, config.APPLE_CLIENT_ID);
        const firstLoginUser = parseAppleUserField(rawAppleUser);
        providerUserId = verified.sub;
        email = verified.email ?? firstLoginUser.email;
        fullName = firstLoginUser.fullName ?? (email ? email.split("@")[0] : "Apple User");
      } catch (err) {
        req.log.error({ err }, "Apple id_token verification failed");
        return reply.code(502).send({ error: "Failed to verify Apple identity token" });
      }
    } else {
      return reply.code(400).send({ error: "Unsupported OAuth provider" });
    }

    const exchangeCode = generateOpaqueToken(24);
    const resolvedUser = await withRlsTx({ role: "auth_system" }, async (db) => {
      // Confirm returnHost belongs to trainerId (prevents open-redirect attacks)
      const domCheck = await db.query(
        `SELECT t.allow_self_signup
         FROM trainer_domains d
         JOIN trainers t ON t.id = d.trainer_id
         WHERE d.hostname = $1 AND d.trainer_id = $2 AND t.status = 'active'
         LIMIT 1`,
        [payload.returnHost, payload.trainerId]
      );
      if (domCheck.rowCount === 0) return null;
      const allowSelfSignup = Boolean(domCheck.rows[0].allow_self_signup);

      // 1. Existing linked OAuth account for this trainer?
      const linked = await db.query<{ user_id: string }>(
        `SELECT oa.user_id
         FROM oauth_accounts oa
         JOIN users u ON u.id = oa.user_id
         WHERE oa.trainer_id = $1 AND oa.provider = $2 AND oa.provider_user_id = $3 AND u.is_active = TRUE
         LIMIT 1`,
        [payload.trainerId, provider, providerUserId]
      );
      let userId = linked.rows[0]?.user_id;
      let isNewClient = false;

      // 2. Otherwise match existing user by email
      if (!userId && email) {
        const existing = await db.query<{ id: string }>(
          `SELECT id FROM users WHERE trainer_id = $1 AND LOWER(email) = $2 AND is_active = TRUE LIMIT 1`,
          [payload.trainerId, email]
        );
        userId = existing.rows[0]?.id;
      }

      if (!userId) {
        if (!email) {
          return "EMAIL_REQUIRED" as const;
        }
        let inviteId: string | null = null;
        if (payload.inviteToken) {
          const inv = await db.query<{ id: string }>(
            `SELECT id FROM client_invites
             WHERE token_hash = $1 AND trainer_id = $2 AND accepted_at IS NULL AND expires_at > now()
             LIMIT 1`,
            [sha256Hex(payload.inviteToken), payload.trainerId]
          );
          inviteId = inv.rows[0]?.id ?? null;
        }
        if (!allowSelfSignup && !inviteId) {
          return "INVITE_REQUIRED" as const;
        }
        const inserted = await db.query<{ id: string }>(
          `INSERT INTO users (trainer_id, role, email, full_name, avatar_url)
           VALUES ($1, 'client', $2, $3, $4)
           RETURNING id`,
          [payload.trainerId, email, fullName || email.split("@")[0], avatarUrl]
        );
        userId = inserted.rows[0].id;
        await db.query(
          `INSERT INTO client_profiles (user_id, trainer_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [userId, payload.trainerId]
        );
        if (inviteId) {
          await db.query(`UPDATE client_invites SET accepted_at = now() WHERE id = $1`, [inviteId]);
        }
        isNewClient = true;
      }

      await db.query(
        `INSERT INTO oauth_accounts (user_id, trainer_id, provider, provider_user_id, email)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (trainer_id, provider, provider_user_id) DO NOTHING`,
        [userId, payload.trainerId, provider, providerUserId, email ?? ""]
      );

      await db.query(
        `INSERT INTO oauth_exchange_codes (code, user_id, trainer_id, return_host, expires_at)
         VALUES ($1, $2, $3, $4, now() + interval '120 seconds')`,
        [exchangeCode, userId, payload.trainerId, payload.returnHost]
      );
      return { userId, isNewClient, email };
    });

    if (typeof resolvedUser === "object" && resolvedUser?.isNewClient && payload.trainerId) {
      await assignStarterWorkoutsToClient(payload.trainerId, resolvedUser.userId);
      if (resolvedUser.email) {
        await linkOnboardingToClient(payload.trainerId, resolvedUser.userId, resolvedUser.email);
      }
    }

    const proto = getPublicProtocol(req);
    if (resolvedUser === "INVITE_REQUIRED") {
      const msg = encodeURIComponent(
        "This studio is invite-only. Ask your coach for an invite link, or sign in with the email address already registered on your account."
      );
      if (payload.native) {
        return reply.redirect(`trainengine://auth/callback?error=${msg}&host=${encodeURIComponent(payload.returnHost)}`);
      }
      return reply.redirect(`${proto}://${payload.returnHost}/login?error=${msg}`);
    }
    if (resolvedUser === "EMAIL_REQUIRED") {
      const msg = encodeURIComponent(
        "Your Apple account did not share an email address for initial sign-up."
      );
      if (payload.native) {
        return reply.redirect(`trainengine://auth/callback?error=${msg}&host=${encodeURIComponent(payload.returnHost)}`);
      }
      return reply.redirect(`${proto}://${payload.returnHost}/login?error=${msg}`);
    }
    if (!resolvedUser) {
      return reply.code(400).send({ error: "Invalid trainer return domain" });
    }

    const nativeFlag = payload.native ? "&native=1" : "";
    return reply.redirect(`${proto}://${payload.returnHost}/api/auth/exchange?code=${exchangeCode}${nativeFlag}`);
  }

  app.get<{
    Params: { provider: string };
    Querystring: { code?: string; state?: string; error?: string };
  }>("/api/auth/oauth/:provider/callback", async (req, reply) => {
    return handleOAuthCallback(req, reply, {
      provider: req.params.provider,
      code: req.query.code,
      state: req.query.state,
      error: req.query.error,
    });
  });

  app.post<{
    Params: { provider: string };
    Body: { code?: string; state?: string; error?: string; user?: string };
  }>("/api/auth/oauth/:provider/callback", async (req, reply) => {
    const body = (req.body ?? {}) as { code?: string; state?: string; error?: string; user?: string };
    return handleOAuthCallback(req, reply, {
      provider: req.params.provider,
      code: body.code,
      state: body.state,
      error: body.error,
      rawAppleUser: body.user,
    });
  });

  // Step 3: Trainer custom domain exchanges one-time code for HttpOnly session cookie (or native Bearer deep link)
  app.get<{ Querystring: { code?: string; native?: string } }>("/api/auth/exchange", async (req, reply) => {
    reply.header("Cache-Control", "no-store, no-cache, must-revalidate");
    const code = req.query.code;
    if (!req.tenant) {
      return reply.code(400).send({ error: "Unknown tenant domain" });
    }
    if (!code) {
      if (req.authUser) return reply.redirect("/");
      const msg = encodeURIComponent("Missing sign-in code. Please try signing in again.");
      return reply.redirect(`/login?error=${msg}`);
    }

    const consumed = await withRlsTx({ role: "auth_system" }, async (db) => {
      const res = await db.query<{ user_id: string; trainer_id: string | null }>(
        `DELETE FROM oauth_exchange_codes
         WHERE code = $1 AND return_host = $2 AND expires_at > now()
         RETURNING user_id, trainer_id`,
        [code, req.tenant!.hostname]
      );
      return res.rows[0] ?? null;
    });

    if (!consumed) {
      if (req.query.native === "1") {
        const msg = encodeURIComponent("Sign-in link expired. Please try again.");
        return reply.redirect(`trainengine://auth/callback?error=${msg}&host=${encodeURIComponent(req.tenant.hostname)}`);
      }
      // Android PWA / WebAPK handoff often hits /api/auth/exchange twice while sharing cookies:
      // the first request already created the session cookie, so redirect seamlessly into the app.
      if (
        req.authUser &&
        (req.authUser.role === "platform_admin" || req.authUser.trainerId === req.tenant.trainerId)
      ) {
        return reply.redirect("/");
      }
      const msg = encodeURIComponent("Your sign-in link expired or was already used. Please sign in again.");
      return reply.redirect(`/login?error=${msg}`);
    }

    const sessionToken = await createSessionForUser(req, reply, {
      id: consumed.user_id,
      trainerId: consumed.trainer_id,
    });
    if (req.query.native === "1") {
      return reply.redirect(
        `trainengine://auth/callback?token=${encodeURIComponent(sessionToken)}&host=${encodeURIComponent(req.tenant.hostname)}`
      );
    }
    return reply.redirect("/");
  });
}
