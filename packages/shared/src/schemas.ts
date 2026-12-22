import { z } from "zod";
import type { DerivedBrandTokens } from "./color.js";

export type UserRole = "platform_admin" | "trainer" | "client";
export type HostMode = "platform" | "auth" | "trainer";
export type WebsiteThemeMode = "dark" | "light" | "system";

export const TRAINER_LANDING_FEATURE_BLOCK_IDS = [
  "onboarding",
  "assisted_workouts",
  "assisted_nutrition",
  "goals_habits",
  "client_trainer_feedback",
  "health_sync",
] as const;

export type TrainerLandingFeatureBlockId = (typeof TRAINER_LANDING_FEATURE_BLOCK_IDS)[number];

export interface TrainerLandingFeatureBlockMeta {
  id: TrainerLandingFeatureBlockId;
  badge: string;
  title: string;
  icon: string;
  description: string;
  clientDescription: string;
  statusTag?: string;
}

export const TRAINER_LANDING_FEATURE_BLOCKS: readonly TrainerLandingFeatureBlockMeta[] = [
  {
    id: "onboarding",
    badge: "Onboarding",
    title: "New Client Onboarding",
    icon: "assignment_turned_in",
    description:
      "Send branded intake questionnaires, capture injuries and goals, and collect touch-signed digital liability waivers with downloadable PDF copies.",
    clientDescription:
      "Start smoothly with a 3-minute mobile intake covering your goals, equipment, injuries, and a digital training agreement signed right on your phone.",
  },
  {
    id: "assisted_workouts",
    badge: "Trainer Developed",
    title: "Assisted Workout Plans",
    icon: "fitness_center",
    description:
      "Turn onboarding responses into tailored multi-session programs grounded in your Exercise Library, paired with male & female anatomical demos.",
    clientDescription:
      "Follow structured workouts customized to your schedule, equipment, and injury history — complete with HD anatomical demos, rest timers, and RIR cues.",
  },
  {
    id: "assisted_nutrition",
    badge: "Nutrition",
    title: "Assisted Nutrition Logger",
    icon: "restaurant",
    description:
      "Barcode scanning, AI photo & text meal estimation, 1,000+ curated local & global foods, Open Food Facts lookup, saved meals, and daily macro targets.",
    clientDescription:
      "Log meals in seconds with barcode scanning, AI photo or text meal estimates, curated local menus, saved favorite meals, and clear daily macro rings.",
  },
  {
    id: "goals_habits",
    badge: "Consistency",
    title: "Goals & Habits",
    icon: "track_changes",
    description:
      "Assign starter goal & habit templates in one click and track daily compliance rings, streaks, and non-planned activities.",
    clientDescription:
      "Build lasting momentum with daily habit rings, streak calendars, curated goal templates, and quick logging for walks, swims, cycling, and recovery.",
  },
  {
    id: "client_trainer_feedback",
    badge: "Training Loop",
    title: "Client ↔ Trainer Feedback",
    icon: "forum",
    description:
      "Automated post-workout & weekly check-ins, Needs-Attention triage queue, coach notes, and a unified Client 360° workspace.",
    clientDescription:
      "Stay closely connected with quick post-workout check-ins, personalized coach notes on your Home hub, and direct technique cues on every lift.",
  },
  {
    id: "health_sync",
    badge: "Wearables",
    title: "Health Sync",
    icon: "monitor_heart",
    description:
      "Native Apple Health & Samsung Health / Health Connect integration syncing steps, weigh-ins, and workouts — with reciprocal watch workout sync.",
    clientDescription:
      "Automatically sync daily steps, body weight, and active sessions with Apple Health and Samsung Health / Health Connect, plus upcoming two-way watch sync.",
    statusTag: "iOS & Android",
  },
] as const;

export interface TrainerLandingService {
  title: string;
  description: string;
  badge?: string;
}

export interface TrainerLandingConfig {
  tagline?: string;
  headline?: string;
  subheadline?: string;
  aboutEyebrow?: string;
  aboutTitle?: string;
  aboutBody?: string;
  aboutPhotoUrl?: string;
  aboutSignatureUrl?: string;
  aboutSignatureLightUrl?: string;
  ctaLabel?: string;
  secondaryCtaLabel?: string;
  secondaryCtaHref?: string;
  location?: string;
  contactEmail?: string;
  instagramUrl?: string;
  youtubeUrl?: string;
  services?: TrainerLandingService[];
  featureBlocks?: TrainerLandingFeatureBlockId[];
  showMobileAppBadges?: boolean;
}

export interface TenantBootstrap {
  mode: HostMode;
  hostname: string;
  trainerId: string | null;
  slug: string | null;
  brandName: string;
  logoUrl: string | null;
  logoLightUrl?: string | null;
  iconUrl: string | null;
  iconLightUrl?: string | null;
  faviconUrl: string | null;
  heroBannerUrl: string | null;
  websiteTheme?: WebsiteThemeMode;
  allowThemeToggle?: boolean;
  showPoweredBy: boolean;
  allowSelfSignup: boolean;
  landingEnabled: boolean;
  landing: TrainerLandingConfig;
  tokens: DerivedBrandTokens;
}

export const HexColorSchema = z
  .string()
  .trim()
  .regex(/^#?[0-9a-fA-F]{6}$/, "Must be a 6-digit hex color (e.g. #34D399)");

export const SlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(48)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, "Lowercase letters, numbers, and hyphens only");

export const HostnameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(4)
  .max(253)
  .regex(
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/,
    "Must be a valid domain or subdomain (e.g. app.coachsarah.com)"
  );

export const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
});

export const RegisterSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(1).max(120),
});

export const AcceptInviteSchema = z.object({
  password: z.string().min(8).max(128),
  fullName: z.string().trim().min(1).max(120).optional(),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

export const ResetPasswordSchema = z.object({
  password: z.string().min(8).max(128),
});

export const CreateTrainerSchema = z.object({
  slug: SlugSchema,
  businessName: z.string().trim().min(2).max(120),
  ownerEmail: z.string().trim().email(),
  ownerName: z.string().trim().min(1).max(120),
  ownerPassword: z.string().min(8).max(128),
  customDomain: HostnameSchema.optional(),
  primaryColorHex: HexColorSchema.default("#34D399"),
  allowSelfSignup: z.boolean().default(false),
});

export const UpdateTrainerByPlatformSchema = z.object({
  slug: SlugSchema.optional(),
  businessName: z.string().trim().min(2).max(120).optional(),
  brandName: z.string().trim().min(2).max(120).optional(),
  ownerName: z.string().trim().min(1).max(120).optional(),
  ownerEmail: z.string().trim().email().optional(),
  newOwnerPassword: z.string().min(8).max(128).optional(),
  primaryColorHex: HexColorSchema.optional(),
  status: z.enum(["active", "suspended", "onboarding"]).optional(),
  allowSelfSignup: z.boolean().optional(),
  showPoweredBy: z.boolean().optional(),
});

export const GoalCategoryInputSchema = z.object({
  slug: SlugSchema.optional(),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).nullable().optional(),
  iconKey: z.string().trim().min(1).max(50).default("flag"),
  defaultUnit: z.string().trim().max(32).nullable().optional(),
  defaultTarget: z.number().nonnegative().nullable().optional(),
  sortOrder: z.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

export const HabitTemplateInputSchema = z.object({
  categoryId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2).max(120),
  iconKey: z.string().trim().min(1).max(50).default("check_circle"),
  targetValue: z.number().positive(),
  unit: z.string().trim().min(1).max(32),
  frequency: z.string().trim().min(1).max(40).default("daily"),
  defaultCoachCue: z.string().trim().max(2000).nullable().optional(),
  isActive: z.boolean().default(true),
});

export const TrainerLandingServiceSchema = z.object({
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(400),
  badge: z.string().trim().max(40).optional(),
});

export const TrainerLandingConfigSchema = z.object({
  tagline: z.string().trim().max(120).optional(),
  headline: z.string().trim().max(160).optional(),
  subheadline: z.string().trim().max(500).optional(),
  aboutEyebrow: z.string().trim().max(60).optional(),
  aboutTitle: z.string().trim().max(120).optional(),
  aboutBody: z.string().trim().max(2000).optional(),
  aboutPhotoUrl: z.string().trim().max(500).optional(),
  aboutSignatureUrl: z.string().trim().max(500).optional(),
  aboutSignatureLightUrl: z.string().trim().max(500).optional(),
  ctaLabel: z.string().trim().max(60).optional(),
  secondaryCtaLabel: z.string().trim().max(60).optional(),
  secondaryCtaHref: z.string().trim().max(300).optional(),
  location: z.string().trim().max(120).optional(),
  contactEmail: z.string().trim().max(160).optional(),
  instagramUrl: z.string().trim().max(300).optional(),
  youtubeUrl: z.string().trim().max(300).optional(),
  services: z.array(TrainerLandingServiceSchema).max(6).optional(),
  featureBlocks: z.array(z.enum(TRAINER_LANDING_FEATURE_BLOCK_IDS)).max(6).optional(),
  showMobileAppBadges: z.boolean().optional(),
});

export const UpdateBrandingSchema = z.object({
  brandName: z.string().trim().min(2).max(120).optional(),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  logoLightUrl: z.string().trim().max(500).nullable().optional(),
  iconUrl: z.string().trim().max(500).nullable().optional(),
  iconLightUrl: z.string().trim().max(500).nullable().optional(),
  faviconUrl: z.string().trim().max(500).nullable().optional(),
  heroBannerUrl: z.string().trim().max(500).nullable().optional(),
  websiteTheme: z.enum(["dark", "light", "system"]).optional(),
  allowThemeToggle: z.boolean().optional(),
  primaryColorHex: HexColorSchema.optional(),
  headerGradientEndHex: HexColorSchema.nullable().optional(),
  showPoweredBy: z.boolean().optional(),
  supportEmail: z.string().trim().email().nullable().optional(),
  allowSelfSignup: z.boolean().optional(),
  landingEnabled: z.boolean().optional(),
  landingConfig: TrainerLandingConfigSchema.optional(),
});

export const CreateClientInviteSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(1).max(120).optional(),
});

export const EXERCISE_CATEGORIES = [
  "strength",
  "weights",
  "chest",
  "back",
  "shoulders",
  "arms",
  "legs",
  "glutes",
  "core",
  "cardio",
  "mobility",
  "rehab",
] as const;

export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number];
export const ExerciseCategorySchema = z.enum(EXERCISE_CATEGORIES);

const WEIGHTED_EQUIPMENT_RE =
  /(barbell|dumbbell|kettlebell|ez[- ]?bar|trap bar|hex bar|weight plate|plate|weighted|smith machine|cable|machine|landmine|\bdb\b|\bbb\b|\bkb\b)/i;
const CARDIO_MACHINE_RE = /(rowing machine|stationary bike|treadmill|elliptical|stairmaster|assault bike|air bike)/i;

const BODY_PART_MUSCLE_RE: Partial<Record<ExerciseCategory, RegExp>> = {
  chest: /(chest|pector|\bpec\b|pecs)/i,
  back: /(back|\blat\b|lats|rhomboid|trapez|\btrap\b|traps|erector|spinal|rear delt)/i,
  shoulders: /(shoulder|deltoid|\bdelt\b|delts|rotator)/i,
  arms: /(bicep|tricep|forearm|brachialis|wrist|grip)/i,
  legs: /(quad|hamstring|calf|calves|thigh|adductor|gastroc|soleus|tibialis)/i,
  glutes: /(glute|hip|abductor|piriformis)/i,
  core: /(core|\babs?\b|abdom|oblique|transverse)/i,
};

/**
 * Smart category filter matcher shared across Platform, Trainer, and Client exercise pickers.
 * - "weights" matches category === "weights" PLUS any non-cardio weighted equipment exercise
 *   (Dumbbell, Barbell, Kettlebell, EZ-Bar, Trap Bar, Weight Plate, Smith Machine, Cable, Machine).
 * - Body-part filters ("chest", "back", "shoulders", "arms", "legs", "glutes", "core") also
 *   match legacy "strength" exercises targeting those primary muscles.
 */
export function matchesExerciseCategoryFilter(
  ex: {
    name?: string | null;
    category?: string | null;
    equipment?: string | null;
    primaryMuscles?: string[] | null;
    primary_muscles?: string[] | null;
    defaultMetrics?: string[] | { columns?: string[] } | null;
    default_metrics?: string[] | null;
  },
  filter: string
): boolean {
  const f = filter.toLowerCase();
  if (f === "all") return true;

  const cat = (ex.category ?? "").toLowerCase();
  if (cat === f) return true;

  const equip = (ex.equipment ?? "").trim();
  const name = (ex.name ?? "").trim();

  if (f === "weights") {
    if (cat === "cardio" || CARDIO_MACHINE_RE.test(name) || CARDIO_MACHINE_RE.test(equip)) {
      return false;
    }
    if (WEIGHTED_EQUIPMENT_RE.test(equip) || WEIGHTED_EQUIPMENT_RE.test(name)) {
      return true;
    }
    const rawMetrics = ex.defaultMetrics ?? ex.default_metrics;
    const metrics = Array.isArray(rawMetrics)
      ? rawMetrics
      : Array.isArray(rawMetrics?.columns)
        ? rawMetrics.columns
        : [];
    if (metrics.includes("weight") && !/^bodyweight$/i.test(equip)) {
      return true;
    }
    return false;
  }

  const muscleRe = BODY_PART_MUSCLE_RE[f as ExerciseCategory];
  if (muscleRe) {
    const muscles = ex.primaryMuscles ?? ex.primary_muscles ?? [];
    if (muscles.some((m) => muscleRe.test(m))) {
      return true;
    }
  }

  return false;
}

export const TrackingMetricSchema = z.enum(["reps", "weight", "time", "rir", "distance"]);

export const CreateExerciseSchema = z.object({
  slug: SlugSchema.optional(),
  name: z.string().trim().min(2).max(140),
  category: ExerciseCategorySchema.default("strength"),
  primaryMuscles: z.array(z.string().trim().min(1)).default([]),
  secondaryMuscles: z.array(z.string().trim().min(1)).default([]),
  equipment: z.string().trim().max(80).nullable().optional(),
  thumbnailKey: z.string().trim().max(500).nullable().optional(),
  posterKey: z.string().trim().max(500).nullable().optional(),
  demoVideoKey: z.string().trim().max(500).nullable().optional(),
  demoVideoWebmKey: z.string().trim().max(500).nullable().optional(),
  femaleThumbnailKey: z.string().trim().max(500).nullable().optional(),
  femalePosterKey: z.string().trim().max(500).nullable().optional(),
  femaleDemoVideoKey: z.string().trim().max(500).nullable().optional(),
  femaleDemoVideoWebmKey: z.string().trim().max(500).nullable().optional(),
  techniqueVideoKey: z.string().trim().max(500).nullable().optional(),
  youtubeUrl: z.string().trim().max(500).nullable().optional(),
  instructions: z.string().trim().max(4000).nullable().optional(),
  defaultMetrics: z.array(TrackingMetricSchema).min(1).default(["reps", "weight"]),
  isPublished: z.boolean().default(true),
  submitForGlobal: z.boolean().optional(),
});

export const UpdateExerciseSchema = CreateExerciseSchema.partial();

export const UpsertTrainerExerciseOverrideSchema = z.object({
  youtubeUrl: z.string().trim().max(500).nullable().optional(),
  techniqueVideoKey: z.string().trim().max(500).nullable().optional(),
  defaultCoachCue: z.string().trim().max(2000).nullable().optional(),
});

export const WorkoutSchemaExerciseInputSchema = z.object({
  exerciseId: z.string().uuid(),
  sortOrder: z.number().int().min(0).default(0),
  prescribedSets: z.number().int().min(1).max(30).default(3),
  repRangeLabel: z.string().trim().max(60).nullable().optional(),
  timeTargetLabel: z.string().trim().max(60).nullable().optional(),
  rirTarget: z.string().trim().max(30).nullable().optional(),
  targetWeightKg: z.number().min(0).max(1000).nullable().optional(),
  restSeconds: z.number().int().min(0).max(900).nullable().optional(),
  trackingColumns: z.array(TrackingMetricSchema).min(1).default(["reps", "weight"]),
  coachCue: z.string().trim().max(2000).nullable().optional(),
  techniqueYoutubeUrl: z.string().trim().max(500).nullable().optional(),
  techniqueVideoKey: z.string().trim().max(500).nullable().optional(),
});

export const WorkoutSchemaSectionInputSchema = z.object({
  title: z.string().trim().min(1).max(100),
  sectionType: z.enum(["regular", "superset", "circuit"]).default("regular"),
  sectionNotes: z.string().trim().max(2000).nullable().optional(),
  sortOrder: z.number().int().min(0).default(0),
  exercises: z.array(WorkoutSchemaExerciseInputSchema).default([]),
});

export const UpsertWorkoutSchemaSchema = z.object({
  title: z.string().trim().min(2).max(140),
  heroImageUrl: z.string().trim().max(500).nullable().optional(),
  workoutNotes: z.string().trim().max(4000).nullable().optional(),
  isTemplate: z.boolean().default(true),
  isStarter: z.boolean().optional().default(false),
  updateClientWeights: z.boolean().optional(),
  sections: z.array(WorkoutSchemaSectionInputSchema).default([]),
});

export const WorkoutSectionBlockExerciseSchema = WorkoutSchemaExerciseInputSchema.extend({
  name: z.string().trim().min(1).max(160),
});

export const CreateWorkoutSectionBlockSchema = z.object({
  title: z.string().trim().min(2).max(120),
  blockKind: z.enum(["warmup", "mobility", "workout", "finisher", "cooldown"]).default("warmup"),
  sectionType: z.enum(["regular", "superset", "circuit"]).default("regular"),
  sectionNotes: z.string().trim().max(2000).nullable().optional(),
  exercises: z.array(WorkoutSectionBlockExerciseSchema).min(1).max(40),
});

export const CheckInQuestionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  order: z.number().int().min(1),
  label: z.string().trim().min(2).max(300),
  type: z.enum(["slider", "boolean", "radio", "text"]),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1)).optional(),
  flagAttentionOn: z
    .object({
      equals: z.union([z.boolean(), z.string()]).optional(),
      lte: z.number().optional(),
      nonEmptyText: z.boolean().optional(),
    })
    .optional(),
});

export const CheckInTriggerModeSchema = z.enum(["post_workout", "daily", "weekly"]);
export type CheckInTriggerMode = z.infer<typeof CheckInTriggerModeSchema>;

export const CreateCheckInTemplateSchema = z.object({
  title: z.string().trim().min(2).max(140),
  bannerImageUrl: z.string().trim().max(500).nullable().optional(),
  triggerMode: CheckInTriggerModeSchema.default("post_workout"),
  reminderEnabled: z.boolean().default(false),
  reminderTime: z
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}$/, "Must be HH:MM (24-hour)")
    .nullable()
    .optional(),
  questions: z.array(CheckInQuestionSchema).min(1),
});

export const CreateCoachNoteSchema = z.object({
  title: z.string().trim().max(160).nullable().optional(),
  body: z.string().trim().min(1).max(4000),
  isPinned: z.boolean().default(false),
});

export const CreateHabitSchema = z.object({
  title: z.string().trim().min(2).max(120),
  iconKey: z.string().trim().max(40).default("target"),
  targetValue: z.number().positive(),
  unit: z.string().trim().min(1).max(32),
  frequency: z.string().trim().max(40).default("daily"),
  coachNote: z.string().trim().max(2000).nullable().optional(),
});
