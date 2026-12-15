import { useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Icon } from "../components/Icon";
import { ModalDialog } from "../components/ModalDialog";
import { YouTubeFacade } from "../components/YouTubeFacade";
import { apiFetch } from "../lib/api";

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
    techniqueVideo: {
      youtubeVideoId: string;
      startSec: number | null;
      thumbnailUrl: string;
      embedUrl: string;
    } | null;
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
      sets: Array<{
        setNumber: number;
        reps: number | null;
        weightKg: number | null;
        timeSeconds: number | null;
        estOneRmKg: number | null;
        volumeKg: number | null;
      }>;
    }>;
  };
}

interface Props {
  exerciseId: string | null;
  routineTechniqueVideo?: ExerciseDetailResponse["howTo"]["techniqueVideo"];
  onClose: () => void;
}

export function ExerciseDetailModal({ exerciseId, routineTechniqueVideo, onClose }: Props) {
  const [tab, setTab] = useState<"how-to" | "history">("how-to");
  const [mediaMode, setMediaMode] = useState<"animation" | "coach">("animation");
  const [genderOverride, setGenderOverride] = useState<"male" | "female" | null>(null);
  const [metric, setMetric] = useState<"volume" | "1rm" | "reps" | "weight">("1rm");

  const { data, isLoading } = useQuery({
    queryKey: ["exercise-detail", exerciseId],
    queryFn: () => apiFetch<ExerciseDetailResponse>(`/api/client/exercises/${exerciseId}/detail`),
    enabled: Boolean(exerciseId),
  });

  const hasFemale = Boolean(data?.howTo.femaleMedia?.demoVideoUrl);
  const activeGender =
    genderOverride && (genderOverride === "male" || hasFemale)
      ? genderOverride
      : (data?.howTo.preferredGender ?? "male");
  const activeVideoUrl =
    activeGender === "female" && data?.howTo.femaleMedia?.demoVideoUrl
      ? data.howTo.femaleMedia.demoVideoUrl
      : (data?.howTo.maleMedia?.demoVideoUrl ?? data?.howTo.demoVideoUrl ?? null);
  const activePosterUrl =
    activeGender === "female" && data?.howTo.femaleMedia?.posterUrl
      ? data.howTo.femaleMedia.posterUrl
      : (data?.howTo.maleMedia?.posterUrl ?? data?.howTo.posterUrl ?? null);

  const techniqueVideo = routineTechniqueVideo ?? data?.howTo.techniqueVideo ?? null;
  const sessions = data?.history.sessions ?? [];
  const chartPoints = [...sessions].reverse().map((s) => {
    if (metric === "volume") return Number(s.session_volume_kg || 0);
    if (metric === "1rm") return Number(s.session_max_one_rm_kg || 0);
    if (metric === "reps") return Number(s.avg_reps || 0);
    return Number(s.avg_weight_kg || 0);
  });
  const maxVal = Math.max(...chartPoints, 1);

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
                      <Icon name="smart_display" size={16} />
                      <span>Coach Technique Video</span>
                    </button>
                  </>
                )}
              </div>

              {mediaMode === "animation" && hasFemale && (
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
            <YouTubeFacade
              youtubeVideoId={techniqueVideo.youtubeVideoId}
              thumbnailUrl={techniqueVideo.thumbnailUrl}
              embedUrl={techniqueVideo.embedUrl}
              title={data.howTo.name}
            />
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
                    Upload animation to CloudFront CDN ({data.howTo.name})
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
          {/* Metric Selector + Area Chart */}
          <div className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-4 flex flex-col gap-3">
            <div className="flex gap-1 bg-surface-card p-1 rounded-full">
              {(["weight", "reps", "1rm", "volume"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMetric(m)}
                  className={`flex-1 py-1 rounded-full text-xs font-semibold uppercase cursor-pointer ${
                    metric === m ? "bg-surface-card-header text-on-surface" : "text-on-surface-muted"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {chartPoints.length === 0 ? (
              <div className="h-36 flex items-center justify-center text-sm text-on-surface-muted">
                No metric to show yet
              </div>
            ) : (
              <svg viewBox="0 0 320 120" className="w-full h-36 overflow-visible">
                <defs>
                  <linearGradient id="te-chart-grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--brand-primary)" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="var(--brand-primary)" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {(() => {
                  const pts = chartPoints.map((v, i) => {
                    const x = chartPoints.length === 1 ? 160 : (i / (chartPoints.length - 1)) * 300 + 10;
                    const y = 105 - (v / maxVal) * 85;
                    return `${x},${y}`;
                  });
                  const area = `10,105 ${pts.join(" ")} ${chartPoints.length === 1 ? 160 : 310},105`;
                  return (
                    <>
                      <polygon points={area} fill="url(#te-chart-grad)" />
                      <polyline
                        points={pts.join(" ")}
                        fill="none"
                        stroke="var(--brand-primary)"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </>
                  );
                })()}
              </svg>
            )}
          </div>

          {/* 2x2 Personal Record Stat Grid */}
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

          {/* Session Log Cards */}
          {sessions.map((s) => (
            <div key={s.session_id} className="bg-surface-card-elevated border border-outline-subtle rounded-2xl p-3.5">
              <div className="flex items-center justify-between text-sm font-semibold mb-2">
                <span>{s.routine_title}</span>
                <span className="text-xs font-normal text-on-surface-muted">
                  {new Date(s.completed_at ?? s.started_at).toLocaleDateString()}
                </span>
              </div>
              <div className="grid grid-cols-5 text-[11px] text-on-surface-muted uppercase pb-1 border-b border-outline-subtle">
                <span>Set</span>
                <span>Weight</span>
                <span>Reps</span>
                <span>1RM</span>
                <span>Vol</span>
              </div>
              {s.sets.map((st) => (
                <div key={st.setNumber} className="grid grid-cols-5 text-xs py-1.5 tabular-nums">
                  <span>{st.setNumber}</span>
                  <span>{st.weightKg ?? 0} kg</span>
                  <span>{st.reps ?? "-"}</span>
                  <span>{st.estOneRmKg ? `${st.estOneRmKg}` : "-"}</span>
                  <span>{st.volumeKg ? `${st.volumeKg}` : "-"}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </ModalDialog>
  );
}
