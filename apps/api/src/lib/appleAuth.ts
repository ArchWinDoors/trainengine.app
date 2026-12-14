import crypto from "node:crypto";

const APPLE_ISSUER = "https://appleid.apple.com";
const APPLE_JWKS_URL = "https://appleid.apple.com/auth/keys";
const JWKS_TTL_MS = 60 * 60 * 1000;

interface AppleJwk {
  kty: string;
  kid: string;
  use?: string;
  alg?: string;
  n: string;
  e: string;
}

let cachedJwks: { keys: AppleJwk[]; fetchedAt: number } | null = null;

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64url");
}

function base64UrlDecodeJson<T>(segment: string): T {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as T;
}

/**
 * Normalizes an Apple .p8 PKCS#8 private key from .env regardless of whether it was saved:
 * - with literal `\n` escapes,
 * - with real newlines,
 * - wrapped in quotes, or
 * - flattened onto a single line without newlines.
 */
export function normalizeApplePrivateKey(raw: string): string {
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  cleaned = cleaned.replace(/\\n/g, "\n").replace(/\r\n/g, "\n");

  const header = "-----BEGIN PRIVATE KEY-----";
  const footer = "-----END PRIVATE KEY-----";

  // Strip headers/footers and all whitespace, then re-wrap valid 64-char PEM lines
  const body = cleaned
    .replace(/-----BEGIN [A-Z ]+-----/g, "")
    .replace(/-----END [A-Z ]+-----/g, "")
    .replace(/\s+/g, "");

  if (!body) {
    throw new Error("APPLE_PRIVATE_KEY is empty or invalid");
  }

  const lines = body.match(/.{1,64}/g) ?? [];
  return `${header}\n${lines.join("\n")}\n${footer}\n`;
}

/**
 * Generates an Apple Sign-In ES256 client_secret JWT (valid for 5 minutes).
 */
export function createAppleClientSecret(params: {
  teamId: string;
  clientId: string;
  keyId: string;
  privateKeyPem: string;
  ttlSeconds?: number;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + (params.ttlSeconds ?? 300);

  const header = base64UrlEncode(
    JSON.stringify({
      alg: "ES256",
      kid: params.keyId,
      typ: "JWT",
    })
  );
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: params.teamId,
      iat: now,
      exp,
      aud: APPLE_ISSUER,
      sub: params.clientId,
    })
  );

  const signingInput = `${header}.${payload}`;
  const pem = normalizeApplePrivateKey(params.privateKeyPem);
  const key = crypto.createPrivateKey(pem);

  // JWT ES256 requires raw IEEE P1363 (R || S, 64 bytes), NOT ASN.1 DER
  const signature = crypto.sign("sha256", Buffer.from(signingInput, "utf8"), {
    key,
    dsaEncoding: "ieee-p1363",
  });

  return `${signingInput}.${base64UrlEncode(signature)}`;
}

async function fetchAppleJwks(forceRefresh = false): Promise<AppleJwk[]> {
  if (!forceRefresh && cachedJwks && Date.now() - cachedJwks.fetchedAt < JWKS_TTL_MS) {
    return cachedJwks.keys;
  }
  const res = await fetch(APPLE_JWKS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Apple JWKS (${res.status})`);
  }
  const data = (await res.json()) as { keys?: AppleJwk[] };
  const keys = data.keys ?? [];
  cachedJwks = { keys, fetchedAt: Date.now() };
  return keys;
}

export interface VerifiedAppleIdentity {
  sub: string;
  email: string | null;
  emailVerified: boolean;
}

/**
 * Cryptographically verifies Apple's RS256 id_token against Apple's public JWKS.
 */
export async function verifyAppleIdToken(
  idToken: string,
  expectedClientId: string
): Promise<VerifiedAppleIdentity> {
  const parts = idToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed Apple id_token");
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = base64UrlDecodeJson<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== "RS256" || !header.kid) {
    throw new Error("Unsupported Apple id_token algorithm");
  }

  let keys = await fetchAppleJwks(false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await fetchAppleJwks(true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) {
    throw new Error("Unable to find matching Apple signing key");
  }

  const publicKey = crypto.createPublicKey({
    key: jwk as unknown as crypto.JsonWebKey,
    format: "jwk",
  });
  const sigBuf = Buffer.from(sigB64, "base64url");
  const valid = crypto.verify("RSA-SHA256", Buffer.from(`${headerB64}.${payloadB64}`, "utf8"), publicKey, sigBuf);
  if (!valid) {
    throw new Error("Invalid Apple id_token signature");
  }

  const claims = base64UrlDecodeJson<{
    iss?: string;
    aud?: string;
    exp?: number;
    sub?: string;
    email?: string;
    email_verified?: boolean | string;
  }>(payloadB64);

  if (claims.iss !== APPLE_ISSUER) {
    throw new Error("Invalid Apple id_token issuer");
  }
  if (claims.aud !== expectedClientId) {
    throw new Error("Invalid Apple id_token audience");
  }
  if (!claims.exp || claims.exp * 1000 < Date.now() - 60_000) {
    throw new Error("Expired Apple id_token");
  }
  if (!claims.sub) {
    throw new Error("Missing sub in Apple id_token");
  }

  return {
    sub: claims.sub,
    email: claims.email ? claims.email.toLowerCase() : null,
    emailVerified: claims.email_verified === true || claims.email_verified === "true",
  };
}

/**
 * Apple only sends the `user` JSON payload on the user's VERY FIRST authorization.
 */
export function parseAppleUserField(rawUser?: string): { fullName: string | null; email: string | null } {
  if (!rawUser) return { fullName: null, email: null };
  try {
    const parsed = JSON.parse(rawUser) as {
      email?: string;
      name?: { firstName?: string; lastName?: string };
    };
    const parts = [parsed.name?.firstName?.trim(), parsed.name?.lastName?.trim()].filter(Boolean);
    return {
      fullName: parts.length > 0 ? parts.join(" ") : null,
      email: parsed.email ? parsed.email.toLowerCase() : null,
    };
  } catch {
    return { fullName: null, email: null };
  }
}
