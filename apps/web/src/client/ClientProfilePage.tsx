import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { AVATAR_PRESETS, AvatarPresetSvg, UserAvatar, type AvatarCategory } from "../components/UserAvatar";
import { useApp } from "../context/AppContext";
import { ApiError, apiFetch } from "../lib/api";
import { formatDate, formatShortDate } from "../lib/formatDate";
import { isNativeApp, setNativeAuthToken } from "../lib/native";
import {
  connectAndSyncNativeHealth,
  getHealthPlatformName,
  getLastNativeHealthSync,
  isNativeHealthSyncEnabled,
  setNativeHealthSyncEnabled,
  syncNativeHealthData,
  type NativeHealthSyncSummary,
} from "../lib/nativeHealth";

const THEME_SWATCHES = [
  { name: "Emerald", hex: "#34D399" },
  { name: "Sky", hex: "#38BDF8" },
  { name: "Amber", hex: "#F59E0B" },
  { name: "Rose", hex: "#FB7185" },
  { name: "Violet", hex: "#A78BFA" },
  { name: "Cyan", hex: "#22D3EE" },
  { name: "Lime", hex: "#84CC16" },
  { name: "Crimson", hex: "#EF4444" },
];

interface BodyWeightEntry {
  id: string;
  logged_date: string;
  weight_kg: number;
  body_fat_pct: number | null;
  notes: string | null;
  source: string;
}

interface HealthSyncStatus {
  enabled: boolean;
  webhookUrl: string;
  tokenPrefix: string | null;
  label: string | null;
  lastSyncedAt: string | null;
  lastSyncSummary: {
    stepsSynced?: number;
    latestSteps?: number | null;
    weightsSynced?: number;
    latestWeightKg?: number | null;
    activitiesSynced?: number;
  } | null;
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function ClientProfilePage() {
  const { tenant, user, updateUserPreferences, logout } = useApp();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [avatarTab, setAvatarTab] = useState<"all" | AvatarCategory>("all");
  const [customThemeHex, setCustomThemeHex] = useState(
    user?.themeColorHex || tenant?.tokens.primary || "#34D399"
  );
  const [prefSavedMsg, setPrefSavedMsg] = useState<string | null>(null);

  const [stepInput, setStepInput] = useState("");
  const [weightInput, setWeightInput] = useState("");
  const [weightDate, setWeightDate] = useState(todayIso());
  const [weightNote, setWeightNote] = useState("");
  const [showWeightHistory, setShowWeightHistory] = useState(false);

  // Health Sync UI state (1-tap native Apple HealthKit / Health Connect + Web webhook fallback)
  const inNativeApp = isNativeApp();
  const healthPlatformName = getHealthPlatformName();
  const [nativeHealthConnected, setNativeHealthConnected] = useState<boolean>(() => isNativeHealthSyncEnabled());
  const [nativeLastSync, setNativeLastSync] = useState<NativeHealthSyncSummary | null>(() => getLastNativeHealthSync());
  const [nativeSyncBusy, setNativeSyncBusy] = useState(false);
  const [nativeSyncErr, setNativeSyncErr] = useState<string | null>(null);

  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [testSyncMsg, setTestSyncMsg] = useState<string | null>(null);

  // Self-service account deletion state (App Store Guideline 5.1.1(v))
  const [deleteAccountOpen, setDeleteAccountOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleteAccountErr, setDeleteAccountErr] = useState<string | null>(null);

  async function handleConnectNativeHealth() {
    setNativeSyncErr(null);
    setNativeSyncBusy(true);
    try {
      const summary = await connectAndSyncNativeHealth();
      setNativeHealthConnected(true);
      setNativeLastSync(summary);
      qc.invalidateQueries({ queryKey: ["client-steps"] });
      qc.invalidateQueries({ queryKey: ["client-body-weight"] });
      qc.invalidateQueries({ queryKey: ["client-activities"] });
    } catch (err) {
      setNativeSyncErr((err as Error).message || `Could not connect ${healthPlatformName}`);
    } finally {
      setNativeSyncBusy(false);
    }
  }

  async function handleManualNativeHealthSync() {
    setNativeSyncErr(null);
    setNativeSyncBusy(true);
    try {
      const summary = await syncNativeHealthData(14);
      setNativeLastSync(summary);
      qc.invalidateQueries({ queryKey: ["client-steps"] });
      qc.invalidateQueries({ queryKey: ["client-body-weight"] });
      qc.invalidateQueries({ queryKey: ["client-activities"] });
    } catch (err) {
      setNativeSyncErr((err as Error).message || "Sync failed");
    } finally {
      setNativeSyncBusy(false);
    }
  }

  function handleDisconnectNativeHealth() {
    setNativeHealthSyncEnabled(false);
    setNativeHealthConnected(false);
    setNativeSyncErr(null);
  }

  const { data: stepsData } = useQuery({
    queryKey: ["client-steps"],
    queryFn: () => apiFetch<{ steps: Array<{ logged_date: string; steps: number }> }>("/api/client/steps"),
  });

  const { data: weightData } = useQuery({
    queryKey: ["client-body-weight"],
    queryFn: () => apiFetch<{ entries: BodyWeightEntry[] }>("/api/client/body-weight"),
  });

  const [freshPersonalApiToken, setFreshPersonalApiToken] = useState<string | null>(null);

  const { data: syncStatus } = useQuery({
    queryKey: ["client-health-sync-status"],
    queryFn: () => apiFetch<HealthSyncStatus>("/api/client/health-sync/status"),
  });

  const { data: personalApiStatus } = useQuery({
    queryKey: ["client-personal-api-status"],
    queryFn: () =>
      apiFetch<{
        enabled: boolean;
        baseUrl: string;
        tokenPrefix: string | null;
        lastUsedAt: string | null;
      }>("/api/client/personal-api/status"),
  });

  const savePreferences = useMutation({
    mutationFn: (patch: {
      avatarUrl?: string | null;
      themeColorHex?: string | null;
      sex?: "female" | "male" | null;
    }) =>
      apiFetch<{ avatarUrl: string | null; themeColorHex: string | null; sex: "female" | "male" | null }>(
        "/api/client/profile/preferences",
        {
          method: "PATCH",
          body: JSON.stringify(patch),
        }
      ),
    onSuccess: (res) => {
      updateUserPreferences({
        avatarUrl: res.avatarUrl,
        themeColorHex: res.themeColorHex,
        sex: res.sex,
      });
      qc.invalidateQueries({ queryKey: ["client-statistics"] });
      qc.invalidateQueries({ queryKey: ["exercise-detail"] });
      setPrefSavedMsg("Saved!");
      setTimeout(() => setPrefSavedMsg(null), 1600);
    },
  });

  const saveSteps = useMutation({
    mutationFn: (steps: number) =>
      apiFetch("/api/client/steps", { method: "POST", body: JSON.stringify({ steps }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-steps"] });
      setStepInput("");
    },
  });

  const saveWeight = useMutation({
    mutationFn: () =>
      apiFetch("/api/client/body-weight", {
        method: "POST",
        body: JSON.stringify({
          weightKg: Number(weightInput),
          loggedDate: weightDate || undefined,
          notes: weightNote.trim() || null,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["client-body-weight"] });
      setWeightInput("");
      setWeightNote("");
      setWeightDate(todayIso());
    },
  });

  const deleteWeight = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/client/body-weight/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["client-body-weight"] }),
  });

  const generateSyncToken = useMutation({
    mutationFn: () =>
      apiFetch<{ token: string; tokenPrefix: string; webhookUrl: string }>("/api/client/health-sync/token", {
        method: "POST",
      }),
    onSuccess: (res) => {
      setFreshToken(res.token);
      setTestSyncMsg(null);
      qc.invalidateQueries({ queryKey: ["client-health-sync-status"] });
    },
  });

  const revokeSyncToken = useMutation({
    mutationFn: () => apiFetch("/api/client/health-sync/token", { method: "DELETE" }),
    onSuccess: () => {
      setFreshToken(null);
      setTestSyncMsg(null);
      qc.invalidateQueries({ queryKey: ["client-health-sync-status"] });
    },
  });

  const generatePersonalApiToken = useMutation({
    mutationFn: () =>
      apiFetch<{ token: string; tokenPrefix: string; baseUrl: string }>("/api/client/personal-api/token", {
        method: "POST",
      }),
    onSuccess: (res) => {
      setFreshPersonalApiToken(res.token);
      qc.invalidateQueries({ queryKey: ["client-personal-api-status"] });
    },
  });

  const revokePersonalApiToken = useMutation({
    mutationFn: () => apiFetch("/api/client/personal-api/token", { method: "DELETE" }),
    onSuccess: () => {
      setFreshPersonalApiToken(null);
      qc.invalidateQueries({ queryKey: ["client-personal-api-status"] });
    },
  });

  const deleteMyAccount = useMutation({
    mutationFn: () =>
      apiFetch<{ deleted: boolean }>("/api/client/account", {
        method: "DELETE",
        body: JSON.stringify({ confirm: "DELETE" }),
      }),
    onSuccess: async () => {
      setNativeHealthSyncEnabled(false);
      setNativeAuthToken(null);
      setDeleteAccountOpen(false);
      await logout();
      navigate("/login", { replace: true });
    },
    onError: (err) => {
      setDeleteAccountErr(err instanceof ApiError ? err.message : "Could not delete account. Please try again.");
    },
  });

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard best-effort
    }
  }

  async function runTestSync() {
    if (!freshToken) return;
    setTestSyncMsg("Sending test sync…");
    try {
      const res = await fetch("/api/health-sync/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${freshToken}`,
        },
        body: JSON.stringify({
          date: todayIso(),
          steps: todaySteps || 6500,
          ...(latestWeight ? { weightKg: latestWeight.weight_kg } : {}),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(json.error || "Sync failed");
      setTestSyncMsg("Test sync succeeded! Your Profile stats updated immediately.");
      qc.invalidateQueries({ queryKey: ["client-health-sync-status"] });
      qc.invalidateQueries({ queryKey: ["client-steps"] });
      qc.invalidateQueries({ queryKey: ["client-body-weight"] });
    } catch (err) {
      setTestSyncMsg(err instanceof Error ? err.message : "Test sync failed");
    }
  }

  const stepRows = stepsData?.steps ?? [];
  const maxSteps = Math.max(...stepRows.map((s) => s.steps), 10000);
  const todaySteps = stepRows[0]?.steps ?? 0;

  const weightEntries = weightData?.entries ?? [];
  const latestWeight = weightEntries[0] ?? null;
  const oldestWeight = weightEntries.length > 1 ? weightEntries[weightEntries.length - 1] : null;
  const weightDelta =
    latestWeight && oldestWeight
      ? Math.round((latestWeight.weight_kg - oldestWeight.weight_kg) * 10) / 10
      : null;

  const weightChrono = [...weightEntries].reverse().slice(-30);
  const wValues = weightChrono.map((e) => e.weight_kg);
  const wMaxRaw = wValues.length ? Math.max(...wValues) : 100;
  const wMinRaw = wValues.length ? Math.min(...wValues) : 0;
  const wSpan = Math.max(2, wMaxRaw - wMinRaw);
  const wMin = Math.max(0, Math.floor((wMinRaw - wSpan * 0.2) * 10) / 10);
  const wMax = Math.ceil((wMaxRaw + wSpan * 0.2) * 10) / 10;
  const wRange = Math.max(1, wMax - wMin);
  const wTicks = [0, 0.33, 0.66, 1].map((t) => Math.round((wMax - t * wRange) * 10) / 10);

  const sampleShortcutPayload = JSON.stringify(
    {
      date: todayIso(),
      steps: 8500,
      weightKg: latestWeight?.weight_kg ?? 75.5,
      activities: [
        {
          title: "Outdoor Walk",
          durationMinutes: 30,
          distanceKm: 2.8,
        },
      ],
    },
    null,
    2
  );

  return (
    <div className="w-full max-w-xl mx-auto px-4 pt-5 pb-12 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Profile</h1>
        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate("/login", { replace: true });
          }}
          className="h-9 px-4 rounded-full bg-destructive-tint text-destructive border border-destructive/30 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Icon name="logout" size={16} />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Athlete Card with Curated Avatar Picker & Anatomy Figure Preference */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => setAvatarModalOpen(true)}
            aria-label="Choose profile avatar"
            className="relative group cursor-pointer shrink-0"
          >
            <UserAvatar
              avatarUrl={user?.avatarUrl}
              fullName={user?.fullName}
              sizeClass="w-16 h-16"
              textClass="text-lg"
              className="ring-2 ring-primary/40 group-hover:ring-primary transition-all"
            />
            <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-primary text-on-primary border-2 border-surface-card flex items-center justify-center shadow">
              <Icon name="edit" size={12} />
            </span>
          </button>
          <div className="min-w-0">
            <h2 className="text-lg font-bold truncate">{user?.fullName}</h2>
            <p className="text-sm text-on-surface-secondary truncate">{user?.email}</p>
            <button
              type="button"
              onClick={() => setAvatarModalOpen(true)}
              className="text-xs text-primary font-semibold hover:underline mt-0.5 cursor-pointer"
            >
              Choose Avatar
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-outline-subtle flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-on-surface">Demo &amp; Muscle Map Character</div>
            <div className="text-[11px] text-on-surface-muted">
              Used for your Muscle Distribution heat map and exercise demo videos
            </div>
          </div>
          <div className="inline-flex bg-surface-card-elevated p-1 rounded-full border border-outline-subtle">
            {(["female", "male"] as const).map((g) => {
              const active = user?.sex === g;
              return (
                <button
                  key={g}
                  type="button"
                  disabled={savePreferences.isPending}
                  onClick={() => savePreferences.mutate({ sex: g })}
                  className={`h-8 px-3.5 rounded-full text-xs font-semibold capitalize inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    active
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-secondary hover:text-on-surface"
                  }`}
                >
                  <Icon name={g} size={15} />
                  <span>{g}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Personal App Theme Card */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary-tint text-primary flex items-center justify-center shrink-0">
              <Icon name="palette" size={19} />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">App Theme</h2>
              <p className="text-xs text-on-surface-secondary">
                Personalize your accent color or use {tenant?.brandName ?? "Studio"} default
              </p>
            </div>
          </div>
          {prefSavedMsg && (
            <span className="px-2.5 py-0.5 rounded-full bg-success-tint text-success text-[11px] font-semibold">
              {prefSavedMsg}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={savePreferences.isPending}
            onClick={() => {
              if (tenant?.tokens.primary) setCustomThemeHex(tenant.tokens.primary);
              savePreferences.mutate({ themeColorHex: null });
            }}
            className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-2 border cursor-pointer transition-colors ${
              !user?.themeColorHex
                ? "bg-primary-tint border-primary-border text-primary"
                : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary hover:text-on-surface"
            }`}
          >
            <span
              className="w-3 h-3 rounded-full border border-white/20"
              style={{ backgroundColor: tenant?.tokens.primary ?? "#34D399" }}
            />
            <span>Studio Default</span>
          </button>

          {THEME_SWATCHES.map((sw) => {
            const active = user?.themeColorHex?.toUpperCase() === sw.hex.toUpperCase();
            return (
              <button
                key={sw.hex}
                type="button"
                disabled={savePreferences.isPending}
                onClick={() => {
                  setCustomThemeHex(sw.hex);
                  savePreferences.mutate({ themeColorHex: sw.hex });
                }}
                title={sw.name}
                aria-label={`${sw.name} theme`}
                className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-transform hover:scale-105 ${
                  active ? "ring-2 ring-white ring-offset-2 ring-offset-surface-card scale-105" : ""
                }`}
                style={{ backgroundColor: sw.hex }}
              >
                {active && <Icon name="check" size={16} className="text-[#111112]" />}
              </button>
            );
          })}

          <label
            title="Pick custom color"
            className="h-9 px-3 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <input
              type="color"
              value={customThemeHex}
              onChange={(e) => {
                const hex = e.target.value.toUpperCase();
                setCustomThemeHex(hex);
                updateUserPreferences({ themeColorHex: hex });
              }}
              onBlur={(e) => {
                const hex = e.target.value.toUpperCase();
                savePreferences.mutate({ themeColorHex: hex });
              }}
              className="w-4 h-4 rounded bg-transparent border-0 cursor-pointer p-0"
            />
            <span>Custom</span>
          </label>
        </div>
      </section>

      {/* Check-Ins Shortcut */}
      <Link
        to="/app/check-in"
        className="bg-surface-card hover:bg-surface-card-elevated border border-outline-subtle rounded-[20px] p-4 flex items-center justify-between transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary-tint text-primary flex items-center justify-center">
            <Icon name="checklist" size={20} />
          </div>
          <span className="font-semibold">Check-Ins</span>
        </div>
        <Icon name="chevron_right" size={20} className="text-on-surface-muted" />
      </Link>

      {/* Body Weight Tracker + Trend Chart */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 sm:p-5 flex flex-col gap-4 overflow-hidden">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-xs uppercase tracking-wider text-on-surface-secondary font-semibold">
              Body Weight
            </div>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-bold tabular-nums">
                {latestWeight ? `${latestWeight.weight_kg}` : "—"}
              </span>
              <span className="text-sm text-on-surface-secondary">kg</span>
              {weightDelta !== null && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
                    weightDelta <= 0
                      ? "bg-success-tint text-success"
                      : "bg-surface-card-elevated text-on-surface-secondary"
                  }`}
                >
                  {weightDelta > 0 ? `+${weightDelta}` : weightDelta} kg
                </span>
              )}
            </div>
          </div>
          {weightEntries.length > 0 && (
            <button
              type="button"
              onClick={() => setShowWeightHistory((v) => !v)}
              className="h-8 px-3 rounded-full bg-surface-card-elevated border border-outline-subtle text-xs font-semibold text-on-surface-secondary hover:text-on-surface cursor-pointer"
            >
              {showWeightHistory ? "Hide Log" : `History (${weightEntries.length})`}
            </button>
          )}
        </div>

        {/* Weigh-In Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (weightInput && Number(weightInput) > 0) saveWeight.mutate();
          }}
          className="grid grid-cols-2 sm:grid-cols-12 gap-2"
        >
          <input
            type="number"
            step="0.1"
            min="20"
            max="400"
            placeholder="Weight (kg)"
            value={weightInput}
            onChange={(e) => setWeightInput(e.target.value)}
            required
            className="w-full min-w-0 sm:col-span-4 h-9 rounded-xl bg-surface-input border border-outline-subtle px-2.5 text-xs tabular-nums"
          />
          <input
            type="date"
            value={weightDate}
            onChange={(e) => setWeightDate(e.target.value)}
            className="w-full min-w-0 sm:col-span-5 h-9 rounded-xl bg-surface-input border border-outline-subtle px-2.5 text-xs tabular-nums"
          />
          <input
            placeholder="Optional note (e.g. Morning weigh-in)"
            value={weightNote}
            onChange={(e) => setWeightNote(e.target.value)}
            className="w-full min-w-0 col-span-2 sm:col-span-9 sm:order-4 h-9 rounded-xl bg-surface-input border border-outline-subtle px-2.5 text-xs"
          />
          <button
            type="submit"
            disabled={saveWeight.isPending}
            className="w-full col-span-2 sm:col-span-3 sm:order-3 h-9 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            Log Weight
          </button>
        </form>

        {/* Body Weight SVG Trend Graph */}
        {weightChrono.length > 0 ? (
          <svg viewBox="0 0 340 128" className="w-full h-32">
            <defs>
              <linearGradient id="te-bw-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--brand-primary)" stopOpacity="0.32" />
                <stop offset="100%" stopColor="var(--brand-primary)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {wTicks.map((tick, idx) => {
              const y = 12 + (idx / (wTicks.length - 1)) * 96;
              return (
                <g key={idx}>
                  <line
                    x1="6"
                    y1={y}
                    x2="294"
                    y2={y}
                    stroke="currentColor"
                    className="text-outline-subtle"
                    strokeWidth="1"
                  />
                  <text x="336" y={y + 3.5} textAnchor="end" className="fill-on-surface-muted text-[10px] tabular-nums">
                    {tick}
                  </text>
                </g>
              );
            })}
            {(() => {
              const coords = weightChrono.map((entry, idx) => {
                const x = weightChrono.length === 1 ? 150 : 6 + (idx / (weightChrono.length - 1)) * 288;
                const y = 108 - ((entry.weight_kg - wMin) / wRange) * 96;
                return { x, y };
              });
              const pts = coords.map((c) => `${c.x},${c.y}`);
              const area = `${coords[0].x},108 ${pts.join(" ")} ${coords[coords.length - 1].x},108`;
              return (
                <>
                  {coords.length > 1 && <polygon points={area} fill="url(#te-bw-grad)" />}
                  {coords.length > 1 && (
                    <polyline
                      points={pts.join(" ")}
                      fill="none"
                      stroke="var(--brand-primary)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {coords.map((c, idx) => (
                    <circle
                      key={idx}
                      cx={c.x}
                      cy={c.y}
                      r={coords.length === 1 ? 4.5 : 3}
                      fill="var(--brand-primary)"
                    />
                  ))}
                </>
              );
            })()}
          </svg>
        ) : (
          <div className="text-center text-xs text-on-surface-muted py-4">
            Log your weight above (or sync from Apple Health) to track your trend.
          </div>
        )}

        {showWeightHistory && weightEntries.length > 0 && (
          <ul className="divide-y divide-outline-subtle border-t border-outline-subtle pt-2 text-xs">
            {weightEntries.slice(0, 15).map((entry) => (
              <li key={entry.id} className="py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold tabular-nums">{entry.weight_kg} kg</span>
                  <span className="text-on-surface-muted tabular-nums">{formatDate(entry.logged_date)}</span>
                  {entry.source === "health_sync" && (
                    <span className="px-1.5 py-0.5 rounded bg-primary-tint text-primary text-[10px] font-semibold">
                      Synced
                    </span>
                  )}
                  {entry.notes && <span className="text-on-surface-secondary truncate">· {entry.notes}</span>}
                </div>
                <button
                  type="button"
                  onClick={() => deleteWeight.mutate(entry.id)}
                  aria-label="Delete weigh-in"
                  className="text-on-surface-muted hover:text-destructive cursor-pointer shrink-0"
                >
                  <Icon name="delete_outline" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Daily Steps Bar Chart + Quick Log */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <div className="text-xs uppercase tracking-wider text-on-surface-secondary font-semibold">
              Daily Steps
            </div>
            <div className="text-2xl font-bold tabular-nums mt-0.5">
              {todaySteps.toLocaleString()}{" "}
              <span className="text-sm font-normal text-on-surface-secondary">steps</span>
            </div>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (stepInput) saveSteps.mutate(Number(stepInput));
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="number"
              min={0}
              placeholder="Log steps"
              value={stepInput}
              onChange={(e) => setStepInput(e.target.value)}
              className="w-24 sm:w-28 min-w-0 h-9 rounded-xl bg-surface-input border border-outline-subtle px-2.5 text-xs tabular-nums"
            />
            <button
              type="submit"
              className="h-9 px-3 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer shrink-0"
            >
              Save
            </button>
          </form>
        </div>

        <div className="h-28 flex items-end gap-2 pt-2">
          {[...stepRows].reverse().slice(-7).map((s) => (
            <div key={s.logged_date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
              <div
                className="w-full rounded-t-lg bg-primary transition-all"
                style={{ height: `${Math.max(8, Math.round((s.steps / maxSteps) * 100))}%` }}
              />
              <span className="text-[10px] text-on-surface-muted tabular-nums whitespace-nowrap">
                {formatShortDate(s.logged_date)}
              </span>
            </div>
          ))}
          {stepRows.length === 0 && (
            <div className="w-full text-center text-xs text-on-surface-muted self-center">
              Log your daily steps to start your trend chart.
            </div>
          )}
        </div>
      </section>

      {/* Health Sync Card: 1-Tap Native Apple HealthKit / Health Connect in App, Webhook Fallback on Web */}
      {inNativeApp ? (
        <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-primary-tint text-primary flex items-center justify-center shrink-0">
                <Icon name="favorite" size={20} filled />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold truncate">{healthPlatformName}</h2>
                <p className="text-xs text-on-surface-secondary">
                  1-tap automatic sync for Steps, Body Weight &amp; External Workouts
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
                nativeHealthConnected
                  ? "bg-success-tint text-success"
                  : "bg-surface-card-elevated text-on-surface-muted"
              }`}
            >
              {nativeHealthConnected ? "Connected" : "Off"}
            </span>
          </div>

          {nativeSyncErr && (
            <div className="rounded-xl bg-destructive-tint border border-destructive/30 px-3.5 py-2.5 text-xs text-destructive">
              {nativeSyncErr}
            </div>
          )}

          {nativeLastSync && (
            <div className="rounded-xl bg-surface-card-elevated border border-outline-subtle px-3.5 py-2.5 text-xs text-on-surface-secondary flex flex-wrap items-center justify-between gap-2">
              <span>Last synced {new Date(nativeLastSync.syncedAt).toLocaleString()}</span>
              <span className="text-primary font-semibold tabular-nums">
                {[
                  nativeLastSync.latestSteps ? `${nativeLastSync.latestSteps.toLocaleString()} steps` : null,
                  nativeLastSync.latestWeightKg ? `${nativeLastSync.latestWeightKg} kg` : null,
                  nativeLastSync.activitiesSynced > 0 ? `+${nativeLastSync.activitiesSynced} workouts` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Up to date"}
              </span>
            </div>
          )}

          {nativeHealthConnected ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={nativeSyncBusy}
                onClick={() => void handleManualNativeHealthSync()}
                className="flex-1 min-w-[160px] h-11 px-3 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Icon name="sync" size={18} className="shrink-0" />
                <span className="truncate">{nativeSyncBusy ? "Syncing…" : `Sync ${healthPlatformName}`}</span>
              </button>
              <button
                type="button"
                disabled={nativeSyncBusy}
                onClick={handleDisconnectNativeHealth}
                className="h-11 px-3.5 sm:px-4 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-destructive hover:text-destructive text-xs font-semibold cursor-pointer transition-colors shrink-0"
              >
                Disconnect
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={nativeSyncBusy}
              onClick={() => void handleConnectNativeHealth()}
              className="h-11 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Icon name="favorite" size={18} />
              <span>{nativeSyncBusy ? "Connecting…" : `Connect ${healthPlatformName}`}</span>
            </button>
          )}
        </section>
      ) : (
        <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-primary-tint text-primary flex items-center justify-center shrink-0">
                <Icon name="favorite" size={20} />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-bold truncate">Apple Health &amp; Health Sync</h2>
                <p className="text-xs text-on-surface-secondary">
                  1-tap sync is built into the TrainEngine iOS app, or connect via Health Auto Export / webhook below
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
                syncStatus?.enabled
                  ? "bg-success-tint text-success"
                  : "bg-surface-card-elevated text-on-surface-muted"
              }`}
            >
              {syncStatus?.enabled ? "Connected" : "Off"}
            </span>
          </div>

          {syncStatus?.lastSyncedAt && (
            <div className="rounded-xl bg-surface-card-elevated border border-outline-subtle px-3.5 py-2.5 text-xs text-on-surface-secondary flex flex-wrap items-center justify-between gap-2">
              <span>Last synced {new Date(syncStatus.lastSyncedAt).toLocaleString()}</span>
              <span className="text-primary font-semibold tabular-nums">
                {[
                  syncStatus.lastSyncSummary?.latestSteps
                    ? `${syncStatus.lastSyncSummary.latestSteps.toLocaleString()} steps`
                    : null,
                  syncStatus.lastSyncSummary?.latestWeightKg
                    ? `${syncStatus.lastSyncSummary.latestWeightKg} kg`
                    : null,
                  syncStatus.lastSyncSummary?.activitiesSynced
                    ? `+${syncStatus.lastSyncSummary.activitiesSynced} activities`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "Synced"}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setHealthModalOpen(true)}
            className="h-10 rounded-full bg-surface-card-elevated hover:bg-surface-card-header border border-outline-subtle text-sm font-semibold text-on-surface cursor-pointer transition-colors"
          >
            {syncStatus?.enabled ? "Manage Webhook Health Sync" : "Set Up Webhook Health Sync"}
          </button>
        </section>
      )}

      {/* Personal REST API Key Card (for TideCalendar & external family tools) */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 sm:p-5 flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-primary-tint text-primary flex items-center justify-center shrink-0">
              <Icon name="api" size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold truncate">Personal REST API (TideCalendar)</h2>
              <p className="text-xs text-on-surface-secondary">
                Sync your habits, meals, and scheduled workouts with external apps via API key
              </p>
            </div>
          </div>
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 ${
              personalApiStatus?.enabled
                ? "bg-success-tint text-success"
                : "bg-surface-card-elevated text-on-surface-muted"
            }`}
          >
            {personalApiStatus?.enabled ? "Active" : "Off"}
          </span>
        </div>

        <div className="flex flex-col gap-1.5 text-xs">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-card-elevated border border-outline-subtle px-3 py-2">
            <span className="text-on-surface-secondary shrink-0">Base URL</span>
            <code className="font-mono text-on-surface truncate">
              {personalApiStatus?.baseUrl ?? "https://trainengine.app"}
            </code>
          </div>
          <div className="text-[11px] font-mono text-on-surface-muted px-1">
            GET/POST /api/v1/habits · /api/v1/meals · /api/v1/workouts · /api/v1/summary
          </div>
        </div>

        {freshPersonalApiToken && (
          <div className="rounded-xl bg-primary-tint/40 border border-primary-border p-3 flex flex-col gap-2">
            <div className="text-[11px] text-primary font-semibold">
              Copy this API key now — it will only be shown once. Paste it into TideCalendar Settings.
            </div>
            <div className="flex gap-2">
              <input
                readOnly
                value={freshPersonalApiToken}
                className="flex-1 min-w-0 h-9 rounded-lg bg-surface-input border border-outline-subtle px-2.5 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => void copyText("personal-api-key", freshPersonalApiToken)}
                className="h-9 px-3 rounded-lg bg-primary text-on-primary text-xs font-semibold cursor-pointer shrink-0"
              >
                {copiedKey === "personal-api-key" ? "Copied!" : "Copy Key"}
              </button>
            </div>
          </div>
        )}

        {personalApiStatus?.enabled && !freshPersonalApiToken && (
          <div className="text-xs text-on-surface-secondary flex flex-wrap items-center justify-between gap-2 px-1">
            <span>
              Active key: <code className="font-mono text-on-surface">{personalApiStatus.tokenPrefix}…</code>
            </span>
            {personalApiStatus.lastUsedAt && (
              <span className="text-[11px] text-on-surface-muted">
                Last synced {new Date(personalApiStatus.lastUsedAt).toLocaleString()}
              </span>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={generatePersonalApiToken.isPending}
            onClick={() => generatePersonalApiToken.mutate()}
            className="h-9 px-4 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {personalApiStatus?.enabled ? "Rotate API Key" : "Generate API Key"}
          </button>
          {personalApiStatus?.enabled && (
            <button
              type="button"
              disabled={revokePersonalApiToken.isPending}
              onClick={() => revokePersonalApiToken.mutate()}
              className="h-9 px-4 rounded-full bg-destructive-tint/80 text-destructive border border-destructive/30 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Revoke Key
            </button>
          )}
        </div>
      </section>

      {/* Account & Privacy Card (App Store Guideline 5.1.1(v) Account Deletion + Legal Links) */}
      <section className="bg-surface-card border border-outline-subtle rounded-[20px] p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-surface-card-elevated border border-outline-subtle text-on-surface-secondary flex items-center justify-center shrink-0">
            <Icon name="shield" size={18} />
          </div>
          <div>
            <h2 className="text-base font-bold leading-tight">Account &amp; Privacy</h2>
            <p className="text-xs text-on-surface-secondary">
              Manage your legal preferences and account data
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("te:open-client-tour"))}
            className="h-9 px-3.5 rounded-full bg-primary-tint border border-primary-border text-primary hover:bg-primary hover:text-on-primary font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Icon name="explore" size={15} />
            <span>Replay App Tour</span>
          </button>
          <Link
            to="/privacy"
            className="h-9 px-3.5 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-primary text-on-surface-secondary hover:text-on-surface font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Icon name="policy" size={15} />
            <span>Privacy Policy</span>
          </Link>
          <Link
            to="/terms"
            className="h-9 px-3.5 rounded-full bg-surface-card-elevated border border-outline-subtle hover:border-primary text-on-surface-secondary hover:text-on-surface font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Icon name="description" size={15} />
            <span>Terms of Service</span>
          </Link>
        </div>

        <div className="pt-2 border-t border-outline-subtle flex flex-wrap items-center justify-between gap-2">
          {user?.deletionProtected ? (
            <>
              <p className="text-xs text-on-surface-muted leading-relaxed">
                Self-service account deletion is disabled on this shared demo account. Standard client accounts can permanently delete their account and all data here.
              </p>
              <span className="h-9 px-3.5 rounded-full bg-surface-card-elevated border border-outline-subtle text-on-surface-muted text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 select-none">
                <Icon name="lock" size={15} />
                <span>Demo Account Protected</span>
              </span>
            </>
          ) : (
            <>
              <p className="text-xs text-on-surface-muted leading-relaxed">
                Permanently remove your profile, workouts, habits, body weight, and check-ins.
              </p>
              <button
                type="button"
                onClick={() => {
                  setDeleteConfirmText("");
                  setDeleteAccountErr(null);
                  setDeleteAccountOpen(true);
                }}
                className="h-9 px-3.5 rounded-full bg-destructive-tint/80 hover:bg-destructive text-destructive hover:text-on-destructive border border-destructive/30 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
              >
                <Icon name="delete_forever" size={16} />
                <span>Delete My Account</span>
              </button>
            </>
          )}
        </div>
      </section>

      {/* Self-Service Account Deletion Modal */}
      <ModalDialog
        open={deleteAccountOpen}
        onClose={() => {
          if (!deleteMyAccount.isPending) setDeleteAccountOpen(false);
        }}
        title="Permanently Delete Account?"
      >
        <div className="flex flex-col gap-4">
          <p className="text-sm text-on-surface-secondary leading-relaxed">
            This will permanently delete your account (<strong className="text-on-surface">{user?.email}</strong>) and all
            associated workout history, personal records, habits, body weight logs, and check-ins.{" "}
            <strong className="text-destructive">This action cannot be undone.</strong>
          </p>

          {deleteAccountErr && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-destructive-tint border border-destructive/30 text-destructive text-xs"
            >
              {deleteAccountErr}
            </div>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-on-surface-secondary">
              Type <strong className="font-mono text-on-surface">DELETE</strong> to confirm
            </span>
            <input
              type="text"
              autoCapitalize="characters"
              autoCorrect="off"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              className="w-full min-w-0 h-11 rounded-xl bg-surface-input border border-outline-subtle px-3.5 text-base sm:text-sm font-mono text-on-surface focus:outline-none focus:border-destructive"
            />
          </label>

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={deleteMyAccount.isPending}
              onClick={() => setDeleteAccountOpen(false)}
              className="flex-1 h-11 rounded-full bg-surface-card-elevated border border-outline-subtle text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleteConfirmText.trim().toUpperCase() !== "DELETE" || deleteMyAccount.isPending}
              onClick={() => deleteMyAccount.mutate()}
              className="flex-1 h-11 rounded-full bg-destructive disabled:opacity-40 text-on-destructive text-sm font-semibold cursor-pointer transition-opacity"
            >
              {deleteMyAccount.isPending ? "Deleting…" : "Delete Account"}
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* Curated Avatar Picker Modal */}
      <ModalDialog
        open={avatarModalOpen}
        onClose={() => setAvatarModalOpen(false)}
        title="Choose Your Avatar"
        maxWidthClass="max-w-2xl"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: `All (${AVATAR_PRESETS.length})` },
                  { id: "characters", label: "Characters" },
                  { id: "pets", label: "Pets & Animals" },
                  { id: "sports", label: "Sports" },
                  { id: "nature", label: "Flowers & Nature" },
                  { id: "vehicles", label: "Vehicles" },
                  { id: "symbols", label: "Music & Symbols" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAvatarTab(t.id)}
                  className={`h-7 px-3 rounded-full text-xs font-semibold cursor-pointer transition-colors border ${
                    avatarTab === t.id
                      ? "bg-primary border-primary text-on-primary"
                      : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary hover:text-on-surface"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={savePreferences.isPending}
              onClick={() => {
                savePreferences.mutate({ avatarUrl: null });
                setAvatarModalOpen(false);
              }}
              className="text-xs font-semibold text-on-surface-secondary hover:text-on-surface cursor-pointer shrink-0"
            >
              Use Initials
            </button>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5 sm:gap-3 max-h-96 overflow-y-auto p-1">
            {AVATAR_PRESETS.filter((p) => avatarTab === "all" || p.category === avatarTab).map((preset) => {
              const value = `avatar:${preset.id}`;
              const selected = user?.avatarUrl === value;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-label={preset.label}
                  disabled={savePreferences.isPending}
                  onClick={() => {
                    savePreferences.mutate({ avatarUrl: value });
                    setAvatarModalOpen(false);
                  }}
                  className={`flex flex-col items-center justify-center gap-1.5 p-2 sm:p-2.5 rounded-2xl border cursor-pointer transition-all min-w-0 ${
                    selected
                      ? "bg-primary-tint/50 border-primary ring-1 ring-primary"
                      : "bg-surface-card-elevated border-outline-subtle hover:border-primary/60"
                  }`}
                >
                  <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-full overflow-hidden">
                    <AvatarPresetSvg presetId={preset.id} />
                  </span>
                  {!preset.hideLabel && (
                    <span className="text-[11px] font-medium text-on-surface-secondary truncate max-w-full">
                      {preset.label}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </ModalDialog>

      {/* Health Sync Setup Modal */}
      <ModalDialog
        open={healthModalOpen}
        onClose={() => setHealthModalOpen(false)}
        title="Apple Health & Health Sync"
        maxWidthClass="max-w-lg"
      >
        <div className="flex flex-col gap-4">
          <p className="text-xs text-on-surface-secondary leading-relaxed">
            Sync your <strong>Steps</strong>, <strong>Body Weight</strong>, and <strong>Cardio / Walks</strong> automatically using a free <strong>iOS Apple Shortcut</strong> automation, <strong>Health Auto Export</strong> (iOS), or any Android webhook sync app.
          </p>

          {/* Webhook URL */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
              1. Your Personal Sync Endpoint (POST)
            </span>
            <div className="flex gap-2">
              <input
                readOnly
                value={syncStatus?.webhookUrl ?? `${window.location.origin}/api/health-sync/ingest`}
                className="flex-1 min-w-0 w-full h-9 rounded-xl bg-surface-input border border-outline-subtle px-3 text-xs font-mono text-on-surface-secondary"
              />
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    "url",
                    syncStatus?.webhookUrl ?? `${window.location.origin}/api/health-sync/ingest`
                  )
                }
                className="h-9 px-3 rounded-xl bg-surface-card-elevated border border-outline-subtle text-xs font-semibold cursor-pointer shrink-0"
              >
                {copiedKey === "url" ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          {/* Secret Sync Token */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
              2. Personal Sync Token (Authorization: Bearer …)
            </span>
            {freshToken ? (
              <div className="rounded-xl bg-primary-tint/40 border border-primary-border p-3 flex flex-col gap-2">
                <div className="text-[11px] text-primary font-semibold">
                  Copy this secret token now — it won&apos;t be shown in full again.
                </div>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={freshToken}
                    className="flex-1 min-w-0 w-full h-9 rounded-lg bg-surface-input border border-outline-subtle px-2.5 text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => void copyText("token", `Bearer ${freshToken}`)}
                    className="h-9 px-3 rounded-lg bg-primary text-on-primary text-xs font-semibold cursor-pointer shrink-0"
                  >
                    {copiedKey === "token" ? "Copied!" : "Copy Bearer"}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void runTestSync()}
                    className="h-8 px-3 rounded-full bg-surface-card border border-outline-subtle text-xs font-semibold text-on-surface hover:border-primary cursor-pointer"
                  >
                    Test Sync Now
                  </button>
                  {testSyncMsg && <span className="text-[11px] text-primary">{testSyncMsg}</span>}
                </div>
              </div>
            ) : syncStatus?.enabled ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-surface-card-elevated border border-outline-subtle px-3 py-2.5">
                <span className="text-xs font-mono text-on-surface-secondary">
                  {syncStatus.tokenPrefix}••••••••••••
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => generateSyncToken.mutate()}
                    disabled={generateSyncToken.isPending}
                    className="h-8 px-3 rounded-full bg-primary-tint text-primary text-xs font-semibold cursor-pointer"
                  >
                    Rotate Key
                  </button>
                  <button
                    type="button"
                    onClick={() => revokeSyncToken.mutate()}
                    disabled={revokeSyncToken.isPending}
                    className="h-8 px-3 rounded-full bg-destructive-tint text-destructive text-xs font-semibold cursor-pointer"
                  >
                    Revoke
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => generateSyncToken.mutate()}
                disabled={generateSyncToken.isPending}
                className="h-10 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-semibold cursor-pointer"
              >
                {generateSyncToken.isPending ? "Generating…" : "Generate Personal Sync Token"}
              </button>
            )}
          </div>

          {/* 4-Step iOS Shortcuts Guide */}
          <div className="rounded-2xl bg-surface-card-elevated border border-outline-subtle p-3.5 flex flex-col gap-2">
            <div className="text-xs font-semibold text-on-surface">
              Quick Setup: iOS Apple Shortcuts (Daily Automation)
            </div>
            <ol className="list-decimal list-inside text-xs text-on-surface-secondary space-y-1.5 leading-relaxed">
              <li>
                Open the <strong>Shortcuts</strong> app on iPhone → <strong>Automation</strong> → <strong>+</strong> → <strong>Time of Day</strong> (e.g. 9:00 PM, Run Immediately).
              </li>
              <li>
                Add <strong>Find Health Samples</strong> for <em>Steps</em> (Today) and <em>Weight</em> (Latest).
              </li>
              <li>
                Add <strong>Get Contents of URL</strong> → paste the Endpoint above, set Method to <strong>POST</strong>, add Header <code className="text-primary">Authorization</code> = <code className="text-primary">Bearer &lt;token&gt;</code>.
              </li>
              <li>
                Set Request Body to <strong>JSON</strong> with <code className="text-on-surface">steps</code> and <code className="text-on-surface">weightKg</code> — or point the <strong>Health Auto Export</strong> app directly at this same URL &amp; Bearer header!
              </li>
            </ol>
          </div>

          {/* Copyable Sample JSON */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                Example JSON Body
              </span>
              <button
                type="button"
                onClick={() => void copyText("json", sampleShortcutPayload)}
                className="text-xs text-primary font-semibold cursor-pointer"
              >
                {copiedKey === "json" ? "Copied JSON" : "Copy JSON"}
              </button>
            </div>
            <pre className="rounded-xl bg-surface-input border border-outline-subtle p-3 text-[11px] font-mono text-on-surface-secondary overflow-x-auto">
              {sampleShortcutPayload}
            </pre>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
