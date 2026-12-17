import { Health } from "@capgo/capacitor-health";
import { apiFetch } from "./api";
import { getNativePlatform, isNativeApp } from "./native";

const ENABLED_KEY = "te_native_health_enabled";
const LAST_SYNC_KEY = "te_native_health_last_sync";

export interface NativeHealthSyncSummary {
  stepsSynced: number;
  latestSteps: number | null;
  weightsSynced: number;
  latestWeightKg: number | null;
  activitiesSynced: number;
  syncedAt: string;
}

export function getHealthPlatformName(): string {
  const p = getNativePlatform();
  if (p === "ios") return "Apple Health";
  if (p === "android") return "Google Health Connect";
  return "Health Sync";
}

export function isNativeHealthSyncEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(ENABLED_KEY) === "1";
}

export function setNativeHealthSyncEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  if (enabled) window.localStorage.setItem(ENABLED_KEY, "1");
  else window.localStorage.removeItem(ENABLED_KEY);
}

export function getLastNativeHealthSync(): NativeHealthSyncSummary | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_SYNC_KEY);
    return raw ? (JSON.parse(raw) as NativeHealthSyncSummary) : null;
  } catch {
    return null;
  }
}

function saveLastNativeHealthSync(summary: NativeHealthSyncSummary) {
  try {
    window.localStorage.setItem(LAST_SYNC_KEY, JSON.stringify(summary));
  } catch {
    // Ignore storage errors
  }
}

function toIsoDateLocal(rawIso: string): string {
  const d = new Date(rawIso);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatWorkoutTitle(workoutType: string): string {
  const map: Record<string, string> = {
    walking: "Outdoor Walk",
    running: "Run",
    runningTreadmill: "Treadmill Run",
    cycling: "Cycling",
    bikingStationary: "Stationary Bike",
    swimming: "Swimming",
    swimmingPool: "Pool Swim",
    swimmingOpenWater: "Open Water Swim",
    hiking: "Hiking",
    rowing: "Rowing",
    rowingMachine: "Rowing Machine",
    yoga: "Yoga",
    pilates: "Pilates",
    highIntensityIntervalTraining: "HIIT Session",
    functionalStrengthTraining: "Strength Training",
    traditionalStrengthTraining: "Strength Training",
    strengthTraining: "Strength Training",
    coreTraining: "Core Training",
    elliptical: "Elliptical",
    stairClimbing: "Stair Climber",
    stretching: "Mobility & Stretching",
  };
  if (map[workoutType]) return map[workoutType];
  return workoutType
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (c) => c.toUpperCase());
}

export async function checkNativeHealthAvailability(): Promise<{
  available: boolean;
  platform: "ios" | "android" | "web";
  reason?: string;
}> {
  if (!isNativeApp()) {
    return { available: false, platform: "web", reason: "Requires the TrainEngine iOS or Android app" };
  }
  try {
    const res = await Health.isAvailable();
    return {
      available: Boolean(res.available),
      platform: getNativePlatform(),
      reason: res.reason,
    };
  } catch (err) {
    return {
      available: false,
      platform: getNativePlatform(),
      reason: (err as Error).message,
    };
  }
}

/**
 * Prompts the native iOS HealthKit / Android Health Connect permission sheet,
 * marks sync enabled, and runs an initial 14-day backfill sync immediately.
 */
export async function connectAndSyncNativeHealth(): Promise<NativeHealthSyncSummary> {
  if (!isNativeApp()) {
    throw new Error("Native Health Sync is available inside the TrainEngine iOS/Android app.");
  }

  const avail = await Health.isAvailable();
  if (!avail.available) {
    throw new Error(avail.reason || `${getHealthPlatformName()} is not available on this device.`);
  }

  await Health.requestAuthorization({
    read: ["steps", "weight", "bodyFat", "workouts"],
  });

  setNativeHealthSyncEnabled(true);
  return syncNativeHealthData(14);
}

/**
 * Reads daily steps, body weight, body fat %, and external workouts from Apple HealthKit
 * or Google Health Connect and syncs them straight into TrainEngine.
 */
export async function syncNativeHealthData(days = 7): Promise<NativeHealthSyncSummary> {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - Math.max(1, days));
  start.setHours(0, 0, 0, 0);

  const startDate = start.toISOString();
  const endDate = end.toISOString();

  const steps: Array<{ date: string; steps: number }> = [];
  const weightByDate = new Map<string, { weightKg: number; bodyFatPct: number | null }>();
  const activities: Array<{
    date: string;
    title: string;
    durationMinutes: number;
    distanceKm: number | null;
    notes: string;
  }> = [];

  // 1. Daily aggregated steps
  try {
    const stepRes = await Health.queryAggregated({
      dataType: "steps",
      startDate,
      endDate,
      bucket: "day",
      aggregation: "sum",
    });
    for (const s of stepRes.samples ?? []) {
      const count = Math.round(Number(s.value ?? 0));
      if (Number.isFinite(count) && count > 0) {
        steps.push({ date: toIsoDateLocal(s.startDate), steps: count });
      }
    }
  } catch {
    // Steps permission may have been declined; continue syncing other metrics
  }

  // 2. Body weight samples
  try {
    const wRes = await Health.readSamples({
      dataType: "weight",
      startDate,
      endDate,
      limit: 60,
      ascending: true,
    });
    for (const s of wRes.samples ?? []) {
      const val = Number(s.value ?? 0);
      if (Number.isFinite(val) && val > 0 && val < 500) {
        const dt = toIsoDateLocal(s.startDate);
        const prev = weightByDate.get(dt);
        weightByDate.set(dt, { weightKg: Math.round(val * 100) / 100, bodyFatPct: prev?.bodyFatPct ?? null });
      }
    }
  } catch {
    // Weight permission may have been declined
  }

  // 3. Optional body fat % attached to matching weight dates
  try {
    const bfRes = await Health.readSamples({
      dataType: "bodyFat",
      startDate,
      endDate,
      limit: 60,
      ascending: true,
    });
    for (const s of bfRes.samples ?? []) {
      let pct = Number(s.value ?? 0);
      if (pct > 0 && pct <= 1) pct = pct * 100;
      if (Number.isFinite(pct) && pct >= 1 && pct <= 80) {
        const dt = toIsoDateLocal(s.startDate);
        const existing = weightByDate.get(dt);
        if (existing) {
          existing.bodyFatPct = Math.round(pct * 10) / 10;
        }
      }
    }
  } catch {
    // Body fat is optional
  }

  // 4. External workouts (walks, runs, swims, cycling, etc.)
  try {
    const wkRes = await Health.queryWorkouts({
      startDate,
      endDate,
      limit: 60,
      ascending: false,
    });
    for (const w of wkRes.workouts ?? []) {
      const mins = Math.round(Number(w.duration ?? 0) / 60);
      if (!Number.isFinite(mins) || mins < 1 || mins > 1440) continue;
      const distKm =
        w.totalDistance && Number(w.totalDistance) > 0
          ? Math.round((Number(w.totalDistance) / 1000) * 100) / 100
          : null;
      activities.push({
        date: toIsoDateLocal(w.startDate),
        title: formatWorkoutTitle(w.workoutType),
        durationMinutes: mins,
        distanceKm: distKm,
        notes: `Synced from ${getHealthPlatformName()}${w.sourceName ? ` (${w.sourceName})` : ""}`,
      });
    }
  } catch {
    // Workouts permission may have been declined
  }

  const weights = Array.from(weightByDate.entries()).map(([date, v]) => ({
    date,
    weightKg: v.weightKg,
    bodyFatPct: v.bodyFatPct,
  }));

  const res = await apiFetch<{ ok: boolean; synced: NativeHealthSyncSummary }>(
    "/api/client/health-sync/native",
    {
      method: "POST",
      body: JSON.stringify({
        source: getNativePlatform() === "android" ? "health_connect" : "apple_health",
        steps,
        weights,
        activities,
      }),
    }
  );

  saveLastNativeHealthSync(res.synced);
  return res.synced;
}
