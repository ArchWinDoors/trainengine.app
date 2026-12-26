import type { UserRole } from "@trainengine/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import { config, isDemoTrainerEmail, isProtectedDemoEmail } from "../config.js";
import { withRlsTx } from "../db/pool.js";
import { sha256Hex } from "../lib/crypto.js";

export const SESSION_COOKIE_NAME = "te_session";

export interface AuthUser {
  id: string;
  trainerId: string | null;
  role: UserRole;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  themeColorHex: string | null;
  sex: "female" | "male" | null;
  deletionProtected?: boolean;
  isDemoTrainer?: boolean;
}

function normalizeSex(raw: string | null | undefined): "female" | "male" | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (s === "female" || s === "f" || s === "woman") return "female";
  if (s === "male" || s === "m" || s === "man") return "male";
  return null;
}

export function extractSessionToken(req: FastifyRequest): string | null {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (cookieToken && cookieToken.trim().length > 0) return cookieToken.trim();
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length >= 16) return bearer;
  }
  return null;
}

export async function loadSessionUser(req: FastifyRequest): Promise<AuthUser | null> {
  const rawToken = extractSessionToken(req);
  if (!rawToken) return null;

  const tokenHash = sha256Hex(rawToken);
  const row = await withRlsTx({ role: "auth_system" }, async (db) => {
    const res = await db.query<{
      id: string;
      trainer_id: string | null;
      role: UserRole;
      email: string;
      full_name: string;
      avatar_url: string | null;
      theme_color_hex: string | null;
      sex: string | null;
    }>(
      `SELECT u.id, u.trainer_id, u.role, u.email, u.full_name, u.avatar_url, u.theme_color_hex, cp.sex
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN client_profiles cp ON cp.user_id = u.id
       WHERE s.token_hash = $1
         AND s.expires_at > now()
         AND u.is_active = TRUE
       LIMIT 1`,
      [tokenHash]
    );
    return res.rows[0] ?? null;
  });

  if (!row) return null;

  // Enforce domain-to-tenant boundary: a trainer/client session from Tenant A
  // is rejected if presented on Tenant B's domain.
  if (
    row.role !== "platform_admin" &&
    req.tenant?.mode === "trainer" &&
    row.trainer_id !== req.tenant.trainerId
  ) {
    return null;
  }

  return {
    id: row.id,
    trainerId: row.trainer_id,
    role: row.role,
    email: row.email,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    themeColorHex: row.theme_color_hex,
    sex: normalizeSex(row.sex),
    deletionProtected: isProtectedDemoEmail(row.email),
    isDemoTrainer: row.role === "trainer" && isDemoTrainerEmail(row.email),
  };
}

export function setSessionCookie(reply: FastifyReply, rawToken: string) {
  reply.setCookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: config.SESSION_TTL_DAYS * 24 * 60 * 60,
  });
}

export function clearSessionCookie(reply: FastifyReply) {
  reply.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

export async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
  if (!req.authUser) {
    return reply.code(401).send({ error: "Authentication required" });
  }
}

export function requireRole(...roles: UserRole[]) {
  return async function roleGuard(req: FastifyRequest, reply: FastifyReply) {
    if (!req.authUser) {
      return reply.code(401).send({ error: "Authentication required" });
    }
    if (!roles.includes(req.authUser.role)) {
      return reply.code(403).send({ error: "Insufficient permissions" });
    }
    if (
      req.authUser.role !== "platform_admin" &&
      req.tenant?.mode === "trainer" &&
      req.authUser.trainerId !== req.tenant.trainerId
    ) {
      return reply.code(403).send({ error: "Tenant mismatch" });
    }
  };
}
