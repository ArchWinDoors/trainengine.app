import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load monorepo root .env first, then local apps/api/.env if present
for (const envPath of [
  path.resolve(__dirname, "../../../.env"),
  path.resolve(__dirname, "../.env"),
]) {
  const res = dotenv.config({ path: envPath });
  if (res.error && (res.error as NodeJS.ErrnoException).code === "EACCES") {
    console.error(`[config] Permission denied reading ${envPath} — run as the file owner (e.g. sudo -u trainengine ...) or check chmod/chown.`);
  }
}

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),

  PLATFORM_DOMAIN: z.string().default("trainengine.app"),
  AUTH_DOMAIN: z.string().default("auth.trainengine.app"),
  DEV_DEFAULT_HOST_MODE: z.string().default("apex.trainengine.app"),

  DATABASE_URL: z
    .string()
    .default("postgres://trainengine_app:dev_app_password@127.0.0.1:5432/trainengine"),
  DATABASE_MIGRATOR_URL: z
    .string()
    .default("postgres://trainengine_migrator:dev_migrator_password@127.0.0.1:5432/trainengine"),

  SESSION_SECRET: z.string().min(16).default("dev_session_secret_change_in_production_32chars"),
  OAUTH_STATE_SECRET: z
    .string()
    .min(16)
    .default("dev_oauth_state_secret_change_in_production_32chars"),
  INTERNAL_API_TOKEN: z.string().default("dev_internal_token_change_me"),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(180).default(30),

  WEB_DIST_DIR: z.string().default(path.resolve(__dirname, "../../web/dist")),
  UPLOAD_ROOT_DIR: z.string().default(path.resolve(__dirname, "../../../uploads")),
  USE_NGINX_ACCEL_REDIRECT: z
    .string()
    .transform((v) => v === "true" || v === "1")
    .default("false"),

  MEDIA_CDN_BASE_URL: z.string().default("https://cdn.trainengine.app"),
  AWS_REGION: z.string().default("auto"),
  S3_ENDPOINT: z.string().optional().default(""),
  S3_MEDIA_BUCKET: z.string().default("trainengine-media"),
  AWS_ACCESS_KEY_ID: z.string().optional().default(""),
  AWS_SECRET_ACCESS_KEY: z.string().optional().default(""),

  GOOGLE_CLIENT_ID: z.string().optional().default(""),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(""),
  // Dedicated Family Google OAuth client for TideCalendar (Calendar/Gmail/Tasks/Drive scopes)
  // Kept separate from TrainEngine's public GOOGLE_CLIENT_ID so public sign-in stays unaffected
  TIDE_GOOGLE_CLIENT_ID: z.string().optional().default(""),
  TIDE_GOOGLE_CLIENT_SECRET: z.string().optional().default(""),
  TIDE_OAUTH_CALLBACK_URL: z.string().optional().default(""),
  APPLE_CLIENT_ID: z.string().optional().default(""),
  APPLE_TEAM_ID: z.string().optional().default(""),
  APPLE_KEY_ID: z.string().optional().default(""),
  APPLE_PRIVATE_KEY: z.string().optional().default(""),

  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_VIDEO_KEY: z.string().optional().default(""),
  GEMINI_TEXT_MODEL: z.string().default("gemini-flash-latest"),
  GEMINI_VIDEO_MODEL: z.string().optional().default(""),
  GEMINI_VEO_MODEL: z.string().default("gemini-omni-1.2-flash"),

  RESEND_API_KEY: z.string().optional().default(""),
  EMAIL_FROM: z.string().default("TrainEngine <noreply@trainengine.app>"),

  SEED_PLATFORM_ADMIN_EMAIL: z.string().email().default("admin@trainengine.app"),
  SEED_PLATFORM_ADMIN_PASSWORD: z.string().min(8).default("ChangeMe123!"),

  // Comma-separated emails of shared demo/review client accounts that cannot self-delete
  PROTECTED_DEMO_EMAILS: z
    .string()
    .default("janedoe5002@gmail.com,alex.demo@trainengine.app,samira.demo@trainengine.app"),
  // Comma-separated emails of public Demo Trainer accounts locked to sandbox mode
  DEMO_TRAINER_EMAILS: z.string().default("demo-trainer@trainengine.app"),
});

export const config = EnvSchema.parse(process.env);
export type AppConfig = typeof config;

const protectedDemoEmailSet = new Set(
  config.PROTECTED_DEMO_EMAILS.split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

const demoTrainerEmailSet = new Set(
  config.DEMO_TRAINER_EMAILS.split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

export function isProtectedDemoEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return protectedDemoEmailSet.has(email.trim().toLowerCase());
}

export function isDemoTrainerEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return demoTrainerEmailSet.has(email.trim().toLowerCase());
}
