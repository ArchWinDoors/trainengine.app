import { z } from "zod";
import type { DerivedBrandTokens } from "./color.js";

export type UserRole = "platform_admin" | "trainer" | "client";
export type HostMode = "platform" | "auth" | "trainer";

export interface TrainerLandingService {
  title: string;
  description: string;
  badge?: string;
}

export interface TrainerLandingConfig {
  tagline?: string;
  headline?: string;
  subheadline?: string;
  aboutTitle?: string;
  aboutBody?: string;
  ctaLabel?: string;
  secondaryCtaLabel?: string;
  secondaryCtaHref?: string;
  location?: string;
  contactEmail?: string;
  instagramUrl?: string;
  youtubeUrl?: string;
  services?: TrainerLandingService[];
}

export interface TenantBootstrap {
  mode: HostMode;
  hostname: string;
  trainerId: string | null;
  slug: string | null;
  brandName: string;
  logoUrl: string | null;
  iconUrl: string | null;
  faviconUrl: string | null;
  heroBannerUrl: string | null;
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
  aboutTitle: z.string().trim().max(120).optional(),
  aboutBody: z.string().trim().max(2000).optional(),
  ctaLabel: z.string().trim().max(60).optional(),
  secondaryCtaLabel: z.string().trim().max(60).optional(),
  secondaryCtaHref: z.string().trim().max(300).optional(),
  location: z.string().trim().max(120).optional(),
  contactEmail: z.string().trim().max(160).optional(),
  instagramUrl: z.string().trim().max(300).optional(),
  youtubeUrl: z.string().trim().max(300).optional(),
  services: z.array(TrainerLandingServiceSchema).max(6).optional(),
});

export const UpdateBrandingSchema = z.object({
  brandName: z.string().trim().min(2).max(120).optional(),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  iconUrl: z.string().trim().max(500).nullable().optional(),
  faviconUrl: z.string().trim().max(500).nullable().optional(),
  heroBannerUrl: z.string().trim().max(500).nullable().optional(),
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

export const CreateCheckInTemplateSchema = z.object({
  title: z.string().trim().min(2).max(140),
  bannerImageUrl: z.string().trim().max(500).nullable().optional(),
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
