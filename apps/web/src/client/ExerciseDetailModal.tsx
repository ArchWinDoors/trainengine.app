import { useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { YouTubeFacade } from "../components/YouTubeFacade";
import { apiFetch } from "../lib/api";
import type { TechniqueVideoInfo } from "../lib/uploadTechniqueVideo";

interface MediaVariant {
  thumbnailUrl: string | null;
  posterUrl: string | null;
  demoVideoUrl: string | null;
  demoVideoWebmUrl: string | null;
}

interface ExerciseDetailResponse {
  howTo: {
    id: string;
    name: string;
    instructions: string | null;
    coachCue: string | null;
    preferredGender?: "male" | "female";
    thumbnailUrl: string | null;
    posterUrl: string | null;
    demoVideoUrl: string | null;
    maleMedia?: MediaVariant;
    femaleMedia?: MediaVariant | null;
    techniqueVideo: TechniqueVideoInfo | null;
  };
  history: {
    personalRecords: {
      max_weight_kg: number;
      max_one_rm_kg: number;
      best_set_volume_kg: number;
      sessions_count: number;
    };
    sessions: Array<{
      session_id: string;
      routine_title: string;
      completed_at: string | null;
      started_at: string;
      session_volume_kg: number;
      session_max_one_rm_kg: number;
      avg_reps: number | null;
      avg_weight_kg: number | null;
      avg_time_seconds?: number | null;
      sets: Array<{
        setNumber: number;
        reps: number | null;
        weightKg: number | null;
        timeSeconds: number | null;
        rir?: number | null;
        estOneRmKg: number | null;
        volumeKg: number | null;
      }>;
    }>;
  };
}

interface Props {
  exerciseId: string | null;
  initialTab?: "how-to" | "history";
  routineTechniqueVideo?: ExerciseDetailResponse["howTo"]["techniqueVideo"];
  onClose: () => void;
}

export function ExerciseDetailModal({ exerciseId, initialTab = "how-to", routineTechniqueVideo, onClose }: Props) {
  const [tab, setTab] = useState<"how-to" | "history">(initialTab);
  const [mediaMode, setMediaMode] = useState<"animation" | "coach">("animation");
  const [genderOverride, setGenderOverride] = useState<"male" | "female" | null>(null);
  const [metric, setMetric] = useState<"weight" | "reps" | "time" | "1rm" | "volume">("volume");

  React.useEffect(() => {
    if (exerciseId) {
      setTab(initialTab);
      setMediaMode("animation");
      setGenderOverride(null);
    }
  }, [exerciseId, initialTab]);

  const { data, isLoading } = useQuery({
    queryKey: ["exercise-detail", exerciseId],
    queryFn: () => apiFetch<ExerciseDetailResponse>(`/api/client/exercises/${exerciseId}/detail`),
    enabled: Boolean(exerciseId),
  });

  const sessions = data?.history.sessions ?? [];

  // Auto-select "time" if sessions only contain timed sets (e.g. Stationary Bike Run)
  const hasAnyWeight = sessions.some((s) => Number(s.avg_weight_kg || 0) > 0);
  const hasAnyReps = sessions.some((s) => Number(s.avg_reps || 0) > 0);
  const hasAnyTime = sessions.some((s) => Number(s.avg_time_seconds || 0) > 0);
  const isTimeOnly = hasAnyTime && !hasAnyWeight && !hasAnyReps;

  React.useEffect(() => {
    if (!data) return;
    if (isTimeOnly) {
      setMetric("time");
    } else if (!hasAnyWeight && hasAnyReps) {
      setMetric("reps");
    } else {
      setMetric("volume");
    }
  }, [data?.howTo.id, isTimeOnly, hasAnyWeight, hasAnyReps]);

  const hasMale = Boolean(data?.howTo.maleMedia?.demoVideoUrl);
  const hasFemale = Boolean(data?.howTo.femaleMedia?.demoVideoUrl);
  const hasBothGenders = hasMale && hasFemale;
  const activeGender: "male" | "female" =
    genderOverride === "female" && hasFemale
      ? "female"
      : genderOverride === "male" && hasMale
        ? "male"
        : data?.howTo.preferredGender === "female" && hasFemale
          ? "female"
          : hasMale
            ? "male"
            : hasFemale
              ? "female"
              : "male";
  const activeVideoUrl =
    activeGender === "female"
      ? (data?.howTo.femaleMedia?.demoVideoUrl ?? data?.howTo.maleMedia?.demoVideoUrl ?? data?.howTo.demoVideoUrl ?? null)
      : (data?.howTo.maleMedia?.demoVideoUrl ?? data?.howTo.femaleMedia?.demoVideoUrl ?? data?.howTo.demoVideoUrl ?? null);
  const activePosterUrl =
    activeGender === "female"
      ? (data?.howTo.femaleMedia?.posterUrl ?? data?.howTo.maleMedia?.posterUrl ?? data?.howTo.posterUrl ?? null)
      : (data?.howTo.maleMedia?.posterUrl ?? data?.howTo.femaleMedia?.posterUrl ?? data?.howTo.posterUrl ?? null);

  const techniqueVideo = routineTechniqueVideo ?? data?.howTo.techniqueVideo ?? null;

  // If there is no anatomical animation yet, jump straight to Coach Technique Video when available
  React.useEffect(() => {
    if (!data) return;
    if (!activeVideoUrl && techniqueVideo) {
      setMediaMode("coach");
    }
  }, [data?.howTo.id, activeVideoUrl, techniqueVideo]);
  const chronological = [...sessions].reverse();
  const chartPoints = chronological.map((s) => {
    if (metric === "volume") return Number(s.session_volume_kg || 0);
    if (metric === "1rm") return Number(s.session_max_one_rm_kg || 0);
    if (metric === "reps") return Number(s.avg_reps || 0);
    if (metric === "time") return Number(s.avg_time_seconds || 0);
    return Number(s.avg_weight_kg || 0);
  });
  const avgVal =
    chartPoints.length > 0
      ? Math.round((chartPoints.reduce((a, b) => a + b, 0) / chartPoints.length) * 10) / 10
      : 0;
  const rawMax = Math.max(...chartPoints, 1);
  const rawMin = chartPoints.length > 1 ? Math.min(...chartPoints) : 0;
  const span = rawMax - rawMin;
  const yMin = span > 0 ? Math.max(0, Math.floor(rawMin - span * 0.1)) : 0;
  const yMax = span > 0 ? Math.ceil(rawMax + span * 0.08) : Math.max(1, Math.ceil(rawMax));
  const yRange = Math.max(1, yMax - yMin);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round((yMax - t * yRange) * 10) / 10);
  const metricUnit =
    metric === "weight" || metric === "1rm" || metric === "volume"
      ? "kg"
      : metric === "time"
        ? "sec"
        : "reps";

  return (
    <ModalDialog
      open={Boolean(exerciseId)}
      onClose={onClose}
      title={data?.howTo.name ?? "Exercise Detail"}
      maxWidthClass="max-w-xl"
    >
      {/* Segmented Control: How To | History */}
      <div className="flex bg-surface-card-elevated p-1 rounded-full border border-outline-subtle mb-4">
        <button
          type="button"
          onClick={() => setTab("how-to")}
          className={`flex-1 h-9 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
            tab === "how-to" ? "bg-surface-card-header text-on-surface" : "text-on-surface-secondary"
          }`}
        >
          How To
        </button>
        <button
          type="button"
          onClick={() => setTab("history")}
          className={`flex-1 h-9 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
            tab === "history" ? "bg-surface-card-header text-on-surface" : "text-on-surface-secondary"
          }`}
        >
          History
        </button>
      </div>

      {isLoading || !data ? (
        <div className="py-10 text-center text-sm text-on-surface-muted">Loading exercise…</div>
      ) : tab === "how-to" ? (
        <div className="flex flex-col gap-4">
          {/* Switcher if Trainer attached a YouTube technique video or both Male/Female demos exist */}
          {(techniqueVideo || hasFemale) && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                {techniqueVideo && (
                  <>
                    <button
                      type="button"
                      onClick={() => setMediaMode("animation")}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                        mediaMode === "animation"
                          ? "bg-primary-tint border-primary-border text-primary"
                          : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary"
                      }`}
                    >
                      Anatomical Animation
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaMode("coach")}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                        mediaMode === "coach"
                          ? "bg-primary-tint border-primary-border text-primary"
                          : "bg-surface-card-elevated border-outline-subtle text-on-surface-secondary"
                      }`}
                    >
                      <Icon name={techniqueVideo.videoUrl ? "videocam" : "smart_display"} size={16} />
                      <span>Coach Technique Video</span>
                    </button>
                  </>
                )}
              </div>

              {mediaMode === "animation" && hasBothGenders && (
                <div className="inline-flex bg-surface-card-elevated p-0.5 rounded-full border border-outline-subtle">
                  {(["male", "female"] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGenderOverride(g)}
                      className={`px-2.5 h-7 rounded-full text-[11px] font-semibold capitalize cursor-pointer ${
                        activeGender === g
                          ? "bg-primary text-on-primary"
                          : "text-on-surface-secondary hover:text-on-surface"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {mediaMode === "coach" && techniqueVideo ? (
            techniqueVideo.videoUrl ? (
              <div className="w-full aspect-[16/10] rounded-2xl bg-black overflow-hidden flex items-center justify-center border border-outline-subtle">
                <video
                  key={techniqueVideo.videoUrl}
                  src={techniqueVideo.videoUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-contain"
                />
              </div>
            ) : techniqueVideo.youtubeVideoId &&
              techniqueVideo.thumbnailUrl &&
              techniqueVideo.embedUrl ? (
              <YouTubeFacade
                youtubeVideoId={techniqueVideo.youtubeVideoId}
                thumbnailUrl={techniqueVideo.thumbnailUrl}
                embedUrl={techniqueVideo.embedUrl}
                title={data.howTo.name}
              />
            ) : null
          ) : (
            <div className="w-full aspect-[16/10] rounded-2xl bg-surface-media-stage overflow-hidden flex items-center justify-center">
              {activeVideoUrl ? (
                <video
                  key={activeVideoUrl}
                  src={activeVideoUrl}
                  poster={activePosterUrl ?? undefined}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="text-center text-surface p-6">
                  <Icon name="fitness_center" size={44} className="text-on-surface-muted mb-2" />
                  <p className="text-xs text-on-surface-muted">
                    Demo animation coming soon ({data.howTo.name})
                  </p>
                </div>
              )}
            </div>
          )}

          {data.howTo.coachCue && (
            <div className="bg-primary-tint/50 border border-primary-border rounded-2xl p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-primary mb-1">
                COACH CUE
              </div>
              <p className="text-sm text-on-surface leading-relaxed">{data.howTo.coachCue}</p>
            </div>
          )}

          <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-secondary mb-1.5">
              INSTRUCTIONS
            </div>
            <p className="text-sm text-on-surface-secondary leading-relaxed">
              {data.howTo.instructions || "Follow controlled tempo and full range of motion."}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {/* Metric Selector + AVERAGE Callout + Gridlined Area Chart */}
          <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-4 flex flex-col gap-3">
            {!isTimeOnly && (
              <div className="flex gap-1 bg-surface-card p-1 rounded-full">
                {(
                  [
                    { id: "weight", label: "Weight" },
                    { id: "reps", label: "Reps" },
                    { id: "time", label: "Time" },
                    { id: "1rm", label: "1RM" },
                    { id: "volume", label: "Volume" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMetric(m.id)}
                    className={`flex-1 min-w-0 py-1.5 px-1 rounded-full text-[11px] sm:text-xs font-semibold cursor-pointer transition-colors truncate ${
                      metric === m.id ? "bg-surface-card-header text-on-surface" : "text-on-surface-muted hover:text-on-surface"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            )}

            {chartPoints.length > 0 && (
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-muted">
                  AVERAGE
                </div>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-2xl font-bold tabular-nums">{avgVal}</span>
                  <span className="text-sm text-on-surface-muted">{metricUnit}</span>
                </div>
              </div>
            )}

            {chartPoints.length === 0 ? (
              <div className="h-40 flex items-center justify-center text-sm text-on-surface-muted">
                No metric to show yet
              </div>
            ) : (
              <svg viewBox="0 0 340 144" className="w-full h-40">
                <defs>
                  <linearGradient id="te-chart-grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--brand-primary)" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="var(--brand-primary)" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {/* Horizontal gridlines + right-side Y-axis ticks */}
                {yTicks.map((tick, idx) => {
                  const y = 12 + (idx / (yTicks.length - 1)) * 116;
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
                      <text
                        x="336"
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-on-surface-muted text-[10px] tabular-nums"
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}
                {(() => {
                  const coords = chartPoints.map((v, i) => {
                    const x = chartPoints.length === 1 ? 150 : 6 + (i / (chartPoints.length - 1)) * 288;
                    const y = 128 - ((v - yMin) / yRange) * 116;
                    return { x, y, v };
                  });
                  const pts = coords.map((c) => `${c.x},${c.y}`);
                  const firstX = coords[0].x;
                  const lastX = coords[coords.length - 1].x;
                  const area = `${firstX},128 ${pts.join(" ")} ${lastX},128`;
                  return (
                    <>
                      {coords.length > 1 && <polygon points={area} fill="url(#te-chart-grad)" />}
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
                          r={coords.length === 1 ? 5 : 3}
                          fill="var(--brand-primary)"
                        />
                      ))}
                    </>
                  );
                })()}
              </svg>
            )}
          </div>

          {/* 2x2 Personal Record Stat Grid (shown when weight/strength records exist) */}
          {!isTimeOnly && (
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { icon: "fitness_center", label: "Max Weight", value: `${data.history.personalRecords.max_weight_kg} kg` },
                { icon: "emoji_events", label: "Max 1RM", value: `${data.history.personalRecords.max_one_rm_kg} kg` },
                { icon: "trending_up", label: "Best Volume", value: `${data.history.personalRecords.best_set_volume_kg} kg` },
                { icon: "timer", label: "Sessions", value: String(data.history.personalRecords.sessions_count) },
              ].map((s) => (
                <div
                  key={s.label}
                  className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-3.5 flex items-center gap-3"
                >
                  <div className="w-9 h-9 rounded-xl bg-primary-tint text-primary flex items-center justify-center shrink-0">
                    <Icon name={s.icon} size={18} />
                  </div>
                  <div>
                    <div className="text-[11px] text-on-surface-secondary">{s.label}</div>
                    <div className="text-base font-bold tabular-nums">{s.value}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Session Log Cards */}
          {sessions.map((s) => {
            const hasReps = s.sets.some((st) => st.reps !== null && Number(st.reps) > 0);
            const hasWeight = s.sets.some((st) => st.weightKg !== null);
            const hasTime = s.sets.some((st) => st.timeSeconds !== null && Number(st.timeSeconds) > 0);
            const sessionIsTimeOnly = hasTime && !hasReps && !s.sets.some((st) => Number(st.weightKg ?? 0) > 0);

            const cols: Array<{
              key: string;
              label: string;
              tone?: "muted" | "primary";
              render: (st: (typeof s.sets)[number]) => string;
            }> = [{ key: "set", label: "Set", tone: "muted", render: (st) => String(st.setNumber) }];

            if (sessionIsTimeOnly) {
              cols.push({ key: "time", label: "Time", tone: "primary", render: (st) => `${st.timeSeconds ?? "-"}s` });
            } else {
              cols.push({
                key: "weight",
                label: "Weight",
                tone: "primary",
                render: (st) => `${hasWeight || st.weightKg !== null ? Number(st.weightKg ?? 0) : 0} kg`,
              });
              cols.push({
                key: "reps",
                label: "Reps",
                tone: "primary",
                render: (st) => (st.reps !== null ? String(st.reps) : "-"),
              });
              if (hasTime) {
                cols.push({
                  key: "time",
                  label: "Time",
                  tone: "primary",
                  render: (st) => (st.timeSeconds ? `${st.timeSeconds}s` : "-"),
                });
              }
              cols.push({
                key: "1rm",
                label: "1RM",
                tone: "muted",
                render: (st) => (st.estOneRmKg && Number(st.estOneRmKg) > 0 ? `${st.estOneRmKg} kg` : "-"),
              });
              cols.push({
                key: "vol",
                label: "Vol",
                tone: "muted",
                render: (st) => (st.volumeKg && Number(st.volumeKg) > 0 ? `${st.volumeKg} kg` : "-"),
              });
            }

            return (
              <div key={s.session_id} className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-4">
                <div className="flex items-center justify-between gap-2 text-sm font-semibold mb-3">
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="w-4 h-4 rounded-md bg-primary shrink-0" />
                    <span className="truncate">{s.routine_title}</span>
                  </span>
                  <span className="text-xs font-normal text-on-surface-muted shrink-0 tabular-nums">
                    {new Date(s.completed_at ?? s.started_at).toLocaleDateString("en-US", {
                      month: "short",
                      day: "2-digit",
                    })}
                  </span>
                </div>
                <div
                  className="grid gap-1 text-[10px] sm:text-[11px] font-medium text-on-surface-muted pb-2 border-b border-outline-subtle"
                  style={{
                    gridTemplateColumns: sessionIsTimeOnly
                      ? "minmax(40px, 0.6fr) 1fr"
                      : `minmax(24px, 0.45fr) repeat(${cols.length - 1}, minmax(0, 1fr))`,
                  }}
                >
                  {cols.map((c) => (
                    <span key={c.key} className="truncate">{c.label}</span>
                  ))}
                </div>
                {s.sets.map((st) => (
                  <div
                    key={st.setNumber}
                    className="grid gap-1 text-[11px] sm:text-xs py-2.5 border-b border-outline-subtle/50 last:border-b-0 tabular-nums"
                    style={{
                      gridTemplateColumns: sessionIsTimeOnly
                        ? "minmax(40px, 0.6fr) 1fr"
                        : `minmax(24px, 0.45fr) repeat(${cols.length - 1}, minmax(0, 1fr))`,
                    }}
                  >
                    {cols.map((c) => (
                      <span
                        key={c.key}
                        className={`truncate ${c.tone === "primary" ? "text-on-surface font-medium" : "text-on-surface-secondary"}`}
                      >
                        {c.render(st)}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </ModalDialog>
  );
}
