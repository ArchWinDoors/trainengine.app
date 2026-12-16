import React, { useId, useState } from "react";
import { Icon } from "../components/Icon";

export type MuscleGroupKey =
  | "core"
  | "back"
  | "glutes"
  | "shoulders"
  | "quads"
  | "hamstrings"
  | "biceps"
  | "calves"
  | "triceps"
  | "chest"
  | "forearms";

export interface MuscleGroupStat {
  key: MuscleGroupKey;
  label: string;
  sets: number;
  volumeKg: number;
  pct: number;
  heatLevel: 0 | 1 | 2 | 3 | 4;
  exerciseCount: number;
}

interface Props {
  groups: MuscleGroupStat[];
  gender: "male" | "female";
  onGenderChange: (g: "male" | "female") => void;
  selectedMuscle: MuscleGroupKey | null;
  onSelectMuscle: (key: MuscleGroupKey | null) => void;
}

interface CalloutDef {
  key: MuscleGroupKey;
  side: "left" | "right";
  labelY: number;
  /** Target point in 280x800 normalized figure space */
  targetX: number;
  targetY: number;
}

const FRONT_CALLOUTS: CalloutDef[] = [
  { key: "chest", side: "left", labelY: 162, targetX: 112, targetY: 205 },
  { key: "core", side: "left", labelY: 248, targetX: 136, targetY: 318 },
  { key: "quads", side: "left", labelY: 356, targetX: 100, targetY: 486 },
  { key: "shoulders", side: "right", labelY: 152, targetX: 218, targetY: 185 },
  { key: "biceps", side: "right", labelY: 236, targetX: 228, targetY: 266 },
  { key: "forearms", side: "right", labelY: 326, targetX: 242, targetY: 344 },
];

const BACK_CALLOUTS: CalloutDef[] = [
  { key: "back", side: "left", labelY: 174, targetX: 118, targetY: 238 },
  { key: "glutes", side: "left", labelY: 274, targetX: 108, targetY: 400 },
  { key: "hamstrings", side: "left", labelY: 374, targetX: 102, targetY: 504 },
  { key: "shoulders", side: "right", labelY: 148, targetX: 218, targetY: 184 },
  { key: "triceps", side: "right", labelY: 238, targetX: 228, targetY: 268 },
  { key: "calves", side: "right", labelY: 422, targetX: 184, targetY: 642 },
];

/**
 * Anatomically aligned SVG regions in the 280x800 normalized figure space.
 * Outer silhouette clipping is handled pixel-accurately by the PNG alpha mask,
 * so regions hug both the Male and Female 3D renders seamlessly with zero bleed.
 */
const FRONT_MUSCLE_PATHS: Partial<Record<MuscleGroupKey, string[]>> = {
  shoulders: [
    // Left deltoid cap
    "M42,158 C56,144 82,148 88,166 C82,194 74,218 58,228 C40,224 34,194 42,158 Z",
    // Right deltoid cap
    "M238,158 C224,144 198,148 192,166 C198,194 206,218 222,228 C240,224 246,194 238,158 Z",
  ],
  chest: [
    // Left pectoral
    "M82,162 C98,152 126,154 139,166 L139,238 C122,248 92,246 78,226 C74,204 75,180 82,162 Z",
    // Right pectoral
    "M198,162 C182,152 154,154 141,166 L141,238 C158,248 188,246 202,226 C206,204 205,180 198,162 Z",
  ],
  core: [
    // Rectus abdominis + obliques
    "M82,244 C102,248 178,248 198,244 C204,282 206,334 196,386 C176,404 156,412 140,414 C124,412 104,404 84,386 C74,334 76,282 82,244 Z",
  ],
  biceps: [
    // Left upper arm
    "M34,224 C48,220 66,222 76,232 C74,264 68,290 60,308 C42,306 28,296 24,274 C24,254 28,236 34,224 Z",
    // Right upper arm
    "M246,224 C232,220 214,222 204,232 C206,264 212,290 220,308 C238,306 252,296 256,274 C256,254 252,236 246,224 Z",
  ],
  forearms: [
    // Left forearm
    "M24,304 C38,302 54,304 62,312 C56,342 48,368 40,392 C24,390 14,382 12,364 C14,340 18,320 24,304 Z",
    // Right forearm
    "M256,304 C242,302 226,304 218,312 C224,342 232,368 240,392 C256,390 266,382 268,364 C266,340 262,320 256,304 Z",
  ],
  quads: [
    // Left thigh / quadriceps
    "M58,404 C82,400 116,408 136,428 C138,476 132,528 122,576 C102,582 82,580 72,566 C60,516 54,458 58,404 Z",
    // Right thigh / quadriceps
    "M222,404 C198,400 164,408 144,428 C142,476 148,528 158,576 C178,582 198,580 208,566 C220,516 226,458 222,404 Z",
  ],
  calves: [
    // Left anterior shin / calf
    "M70,590 C88,584 110,586 122,598 C124,638 118,684 110,722 C96,724 84,722 78,708 C70,668 66,626 70,590 Z",
    // Right anterior shin / calf
    "M210,590 C192,584 170,586 158,598 C156,638 162,684 170,722 C184,724 196,722 202,708 C210,668 214,626 210,590 Z",
  ],
};

const BACK_MUSCLE_PATHS: Partial<Record<MuscleGroupKey, string[]>> = {
  shoulders: [
    // Left posterior deltoid
    "M40,156 C56,144 80,148 88,166 C82,194 74,218 58,226 C40,222 32,192 40,156 Z",
    // Right posterior deltoid
    "M240,156 C224,144 200,148 192,166 C198,194 206,218 222,226 C240,222 248,192 240,156 Z",
  ],
  back: [
    // Traps + lats + mid/lower back V-taper
    "M110,126 C126,120 154,120 170,126 C188,142 202,158 206,184 C208,230 204,284 194,344 C174,356 156,360 140,360 C124,360 106,356 86,344 C76,284 72,230 74,184 C78,158 92,142 110,126 Z",
  ],
  triceps: [
    // Left posterior upper arm
    "M34,222 C48,218 66,220 76,232 C74,264 68,290 60,308 C42,306 28,296 24,274 C24,254 28,236 34,222 Z",
    // Right posterior upper arm
    "M246,222 C232,218 214,220 204,232 C206,264 212,290 220,308 C238,306 252,296 256,274 C256,254 252,236 246,222 Z",
  ],
  forearms: [
    "M24,304 C38,302 54,304 62,312 C56,342 48,368 40,392 C24,390 14,382 12,364 C14,340 18,320 24,304 Z",
    "M256,304 C242,302 226,304 218,312 C224,342 232,368 240,392 C256,390 266,382 268,364 C266,340 262,320 256,304 Z",
  ],
  glutes: [
    // Left glute
    "M62,364 C80,350 122,350 139,368 L139,446 C112,456 76,450 58,426 C54,404 56,380 62,364 Z",
    // Right glute
    "M218,364 C200,350 158,350 141,368 L141,446 C168,456 204,450 222,426 C226,404 224,380 218,364 Z",
  ],
  hamstrings: [
    // Left hamstring
    "M62,448 C84,452 118,452 135,448 C134,492 128,536 120,576 C100,582 82,580 72,566 C64,524 60,484 62,448 Z",
    // Right hamstring
    "M218,448 C196,452 162,452 145,448 C146,492 152,536 160,576 C180,582 198,580 208,566 C216,524 220,484 218,448 Z",
  ],
  calves: [
    // Left gastrocnemius / soleus
    "M68,584 C88,576 112,578 124,592 C126,634 118,682 110,718 C96,722 82,718 76,704 C68,662 64,620 68,584 Z",
    // Right gastrocnemius / soleus
    "M212,584 C192,576 168,578 156,592 C154,634 162,682 170,718 C184,722 198,718 204,704 C212,662 216,620 212,584 Z",
  ],
};

function heatOpacity(level: 0 | 1 | 2 | 3 | 4): number {
  if (level === 0) return 0;
  if (level === 1) return 0.34;
  if (level === 2) return 0.56;
  if (level === 3) return 0.78;
  return 0.96;
}

export function MuscleHeatmap({
  groups,
  gender,
  onGenderChange,
  selectedMuscle,
  onSelectMuscle,
}: Props) {
  const [side, setSide] = useState<"front" | "back">("front");
  const uid = useId().replace(/:/g, "");
  const maskId = `te-body-mask-${uid}`;
  const alphaFilterId = `te-alpha-white-${uid}`;
  const softFilterId = `te-soft-glow-${uid}`;

  const groupMap = new Map(groups.map((g) => [g.key, g]));
  const callouts = side === "front" ? FRONT_CALLOUTS : BACK_CALLOUTS;
  const musclePaths = side === "front" ? FRONT_MUSCLE_PATHS : BACK_MUSCLE_PATHS;
  const imgHref = `/assets/muscles/${gender}-${side}.png`;

  // Figure placement inside 600x540 stage: 280x800 scaled by 0.65 -> 182x520
  const FIG_X = 209;
  const FIG_Y = 10;
  const FIG_SCALE = 0.65;
  const FIG_W = 280 * FIG_SCALE;
  const FIG_H = 800 * FIG_SCALE;

  return (
    <section className="bg-surface-card border border-outline-subtle rounded-[22px] p-4 flex flex-col gap-3">
      {/* Header Row: Title + Male/Female + Front/Back */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-bold">Heat Map</h2>
          <div className="inline-flex bg-surface-card-elevated p-0.5 rounded-full border border-outline-subtle">
            {(["female", "male"] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => onGenderChange(g)}
                aria-label={`Show ${g} body map`}
                title={g === "female" ? "Female figure" : "Male figure"}
                className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                  gender === g
                    ? "bg-primary-tint text-primary border border-primary-border"
                    : "text-on-surface-muted hover:text-on-surface"
                }`}
              >
                <Icon name={g === "female" ? "female" : "male"} size={15} />
              </button>
            ))}
          </div>
        </div>

        <div className="inline-flex bg-surface-card-elevated p-0.5 rounded-full border border-outline-subtle">
          {(["front", "back"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSide(s)}
              className={`px-3.5 h-7 rounded-full text-xs font-semibold capitalize cursor-pointer transition-colors ${
                side === s
                  ? "bg-primary-tint border border-primary-border text-primary"
                  : "text-on-surface-secondary hover:text-on-surface"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive 3D-Masked SVG Heat Map + Leader Lines */}
      <div className="w-full flex items-center justify-center">
        <svg
          viewBox="0 0 600 540"
          className="w-full max-w-[440px] h-auto select-none"
          role="img"
          aria-label={`${gender} ${side} muscle distribution heat map`}
        >
          <defs>
            {/* Convert PNG alpha channel into pure white silhouette for pixel-accurate clipping */}
            <filter id={alphaFilterId} colorInterpolationFilters="sRGB">
              <feColorMatrix
                type="matrix"
                values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"
              />
            </filter>
            {/* Soften internal borders between adjacent muscle overlays while outer silhouette stays sharp */}
            <filter id={softFilterId} x="-10%" y="-10%" width="120%" height="120%">
              <feGaussianBlur stdDeviation="3.5" />
            </filter>
            <mask id={maskId}>
              <image
                href={imgHref}
                x={FIG_X}
                y={FIG_Y}
                width={FIG_W}
                height={FIG_H}
                filter={`url(#${alphaFilterId})`}
              />
            </mask>
          </defs>

          {/* Subtle radial backdrop glow behind figure */}
          <ellipse
            cx="300"
            cy="275"
            rx="125"
            ry="225"
            fill="var(--brand-primary)"
            opacity="0.04"
          />

          {/* Base 3D obsidian mannequin */}
          <image
            href={imgHref}
            x={FIG_X}
            y={FIG_Y}
            width={FIG_W}
            height={FIG_H}
          />

          {/* Dynamic theme-colored muscle glow clipped to exact 3D body silhouette */}
          <g mask={`url(#${maskId})`} style={{ mixBlendMode: "hard-light" }}>
            <g transform={`translate(${FIG_X}, ${FIG_Y}) scale(${FIG_SCALE})`} filter={`url(#${softFilterId})`}>
              {(Object.entries(musclePaths) as Array<[MuscleGroupKey, string[]]>).map(([key, paths]) => {
                const stat = groupMap.get(key);
                const level = stat?.heatLevel ?? 0;
                const isSelected = selectedMuscle === key;
                const opacity = isSelected ? Math.max(0.88, heatOpacity(level)) : heatOpacity(level);
                if (opacity <= 0) return null;
                return (
                  <g
                    key={key}
                    className="cursor-pointer transition-opacity duration-300"
                    onClick={() => onSelectMuscle(isSelected ? null : key)}
                  >
                    {paths.map((d, i) => (
                      <path
                        key={i}
                        d={d}
                        fill="var(--brand-primary)"
                        fillOpacity={opacity}
                      />
                    ))}
                  </g>
                );
              })}
            </g>
          </g>

          {/* Subtle color-boost pass so light/saturated themes stay vivid on dark 3D shading */}
          <g mask={`url(#${maskId})`} style={{ mixBlendMode: "screen" }} pointerEvents="none">
            <g transform={`translate(${FIG_X}, ${FIG_Y}) scale(${FIG_SCALE})`} filter={`url(#${softFilterId})`}>
              {(Object.entries(musclePaths) as Array<[MuscleGroupKey, string[]]>).map(([key, paths]) => {
                const stat = groupMap.get(key);
                const level = stat?.heatLevel ?? 0;
                const isSelected = selectedMuscle === key;
                const base = isSelected ? 0.34 : level === 0 ? 0 : level * 0.085;
                if (base <= 0) return null;
                return paths.map((d, i) => (
                  <path key={`${key}-${i}`} d={d} fill="var(--brand-primary)" fillOpacity={base} />
                ));
              })}
            </g>
          </g>

          {/* Leader lines + clickable percentage callouts */}
          {callouts.map((c) => {
            const stat = groupMap.get(c.key);
            const pct = stat?.pct ?? 0;
            const isSelected = selectedMuscle === c.key;
            const isActive = pct > 0 || isSelected;
            const tx = FIG_X + c.targetX * FIG_SCALE;
            const ty = FIG_Y + c.targetY * FIG_SCALE;
            const isLeft = c.side === "left";
            const lineStartX = isLeft ? 106 : 494;
            const textX = isLeft ? 12 : 588;
            const anchor = isLeft ? "start" : "end";

            return (
              <g
                key={c.key}
                className="cursor-pointer"
                onClick={() => onSelectMuscle(isSelected ? null : c.key)}
              >
                <line
                  x1={lineStartX}
                  y1={c.labelY + 2}
                  x2={tx}
                  y2={ty}
                  stroke={isSelected ? "var(--brand-primary)" : isActive ? "rgba(245,245,247,0.42)" : "rgba(245,245,247,0.18)"}
                  strokeWidth={isSelected ? 1.75 : 1}
                />
                <circle
                  cx={tx}
                  cy={ty}
                  r={isSelected ? 4 : 2.6}
                  fill={isActive ? "var(--brand-primary)" : "rgba(245,245,247,0.45)"}
                />
                <text
                  x={textX}
                  y={c.labelY - 4}
                  textAnchor={anchor}
                  className={isSelected ? "fill-primary text-[14px] font-semibold" : "fill-on-surface-secondary text-[14px] font-medium"}
                >
                  {stat?.label ?? c.key}
                </text>
                <text
                  x={textX}
                  y={c.labelY + 17}
                  textAnchor={anchor}
                  className={`text-[16px] font-bold tabular-nums ${
                    isSelected
                      ? "fill-primary"
                      : pct > 0
                        ? "fill-on-surface"
                        : "fill-on-surface-muted"
                  }`}
                >
                  {pct}%
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* 5-dot Heat Intensity Legend (Less ••••• More) */}
      <div className="flex items-center justify-center gap-2.5 pt-1 text-xs text-on-surface-muted">
        <span>Less</span>
        <div className="flex items-center gap-1.5">
          {[0.14, 0.34, 0.56, 0.78, 1].map((op, i) => (
            <span
              key={i}
              className="w-2.5 h-2.5 rounded-full"
              style={{ backgroundColor: "var(--brand-primary)", opacity: op }}
            />
          ))}
        </div>
        <span>More</span>
      </div>
    </section>
  );
}
