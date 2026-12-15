import React from "react";

export type AvatarCategory = "characters" | "mascots";

export interface AvatarPreset {
  id: string;
  label: string;
  category: AvatarCategory;
  bg: [string, string];
  render: () => React.ReactNode;
}

interface CharacterSpec {
  id: string;
  label: string;
  bg: [string, string];
  skin: string;
  hair: string;
  shirt: string;
  hairStyle: "bob" | "ponytail" | "fade" | "curly" | "bun" | "spiky" | "long" | "beanie" | "cap" | "wavy";
  glasses?: boolean;
  headband?: string;
  beard?: boolean;
  blush?: boolean;
}

function renderCharacter(c: CharacterSpec): React.ReactNode {
  return (
    <g>
      {/* Shoulders / Athletic Tee */}
      <path d="M18 96 C22 72, 34 64, 50 64 C66 64, 78 72, 82 96 Z" fill={c.shirt} />
      <path d="M40 65 Q50 73 60 65" fill="none" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="2.2" strokeLinecap="round" />

      {/* Back Hair Layer */}
      {c.hairStyle === "long" && (
        <path d="M25 46 C23 68, 28 80, 34 80 L66 80 C72 80, 77 68, 75 46 C75 26, 65 18, 50 18 C35 18, 25 26, 25 46 Z" fill={c.hair} />
      )}
      {c.hairStyle === "wavy" && (
        <path d="M24 46 C20 62, 26 75, 34 75 L66 75 C74 75, 80 62, 76 46 C76 26, 65 17, 50 17 C35 17, 24 26, 24 46 Z" fill={c.hair} />
      )}
      {c.hairStyle === "bob" && (
        <path d="M26 44 C25 58, 29 66, 36 66 L64 66 C71 66, 75 58, 74 44 C74 26, 64 18, 50 18 C36 18, 26 26, 26 44 Z" fill={c.hair} />
      )}
      {c.hairStyle === "ponytail" && (
        <>
          <ellipse cx="76" cy="40" rx="9" ry="15" transform="rotate(14 76 40)" fill={c.hair} />
          <circle cx="71" cy="30" r="3.5" fill={c.shirt} />
        </>
      )}
      {c.hairStyle === "bun" && <circle cx="50" cy="17" r="11" fill={c.hair} />}
      {c.hairStyle === "curly" && (
        <g fill={c.hair}>
          <circle cx="32" cy="32" r="10" />
          <circle cx="44" cy="23" r="11" />
          <circle cx="57" cy="23" r="11" />
          <circle cx="68" cy="32" r="10" />
          <circle cx="29" cy="44" r="8" />
          <circle cx="71" cy="44" r="8" />
        </g>
      )}

      {/* Neck & Ears */}
      <rect x="43" y="56" width="14" height="12" rx="5" fill={c.skin} />
      <circle cx="30" cy="46" r="5" fill={c.skin} />
      <circle cx="70" cy="46" r="5" fill={c.skin} />

      {/* Face */}
      <ellipse cx="50" cy="45" rx="20" ry="22" fill={c.skin} />

      {/* Soft Cheeks */}
      {c.blush && (
        <>
          <ellipse cx="38" cy="51" rx="4" ry="2.2" fill="#FB7185" opacity="0.35" />
          <ellipse cx="62" cy="51" rx="4" ry="2.2" fill="#FB7185" opacity="0.35" />
        </>
      )}

      {/* Beard */}
      {c.beard && (
        <path
          d="M32 50 C33 63, 41 68, 50 68 C59 68, 67 63, 68 50 C64 56, 57 59, 50 59 C43 59, 36 56, 32 50 Z"
          fill={c.hair}
          opacity="0.88"
        />
      )}

      {/* Eyes & Brows */}
      <circle cx="42" cy="44" r="2.6" fill="#18181B" />
      <circle cx="58" cy="44" r="2.6" fill="#18181B" />
      <circle cx="43" cy="43" r="0.9" fill="#FFFFFF" />
      <circle cx="59" cy="43" r="0.9" fill="#FFFFFF" />
      <path d="M37 38 Q42 35.5 46 38" fill="none" stroke={c.hair} strokeWidth="2.1" strokeLinecap="round" />
      <path d="M54 38 Q58 35.5 63 38" fill="none" stroke={c.hair} strokeWidth="2.1" strokeLinecap="round" />

      {/* Smile */}
      <path
        d="M43 54 Q50 60 57 54"
        fill="none"
        stroke={c.beard ? "#FFFFFF" : "#3F2722"}
        strokeWidth="2.4"
        strokeLinecap="round"
      />

      {/* Glasses */}
      {c.glasses && (
        <g stroke="#18181B" strokeWidth="2.2" fill="#FFFFFF" fillOpacity="0.18">
          <rect x="34" y="39" width="13.5" height="10" rx="4" />
          <rect x="52.5" y="39" width="13.5" height="10" rx="4" />
          <line x1="47.5" y1="43.5" x2="52.5" y2="43.5" />
        </g>
      )}

      {/* Front Hair / Headgear */}
      {(c.hairStyle === "bob" || c.hairStyle === "long" || c.hairStyle === "wavy" || c.hairStyle === "ponytail" || c.hairStyle === "bun") && (
        <path d="M30 40 C30 24, 42 20, 50 20 C58 20, 70 24, 70 40 C64 31, 56 29, 50 30 C42 30, 35 32, 30 40 Z" fill={c.hair} />
      )}
      {c.hairStyle === "fade" && (
        <path d="M31 38 C31 24, 40 20, 50 20 C60 20, 69 24, 69 38 C64 31, 58 29, 50 29 C42 29, 36 31, 31 38 Z" fill={c.hair} />
      )}
      {c.hairStyle === "spiky" && (
        <path d="M30 39 L33 24 L42 29 L48 18 L55 28 L64 21 L69 39 C63 31, 57 29, 50 29 C43 29, 36 31, 30 39 Z" fill={c.hair} />
      )}
      {c.hairStyle === "beanie" && (
        <g>
          <path d="M29 36 C29 19, 39 14, 50 14 C61 14, 71 19, 71 36 Z" fill={c.shirt} />
          <rect x="27" y="31" width="46" height="8" rx="4" fill="#18181B" opacity="0.28" />
          <circle cx="50" cy="13" r="4" fill={c.shirt} />
        </g>
      )}
      {c.hairStyle === "cap" && (
        <g>
          <path d="M29 35 C29 20, 39 15, 50 15 C61 15, 71 20, 71 35 Z" fill={c.shirt} />
          <path d="M28 33 L78 33 C76 38, 66 39, 50 37 C36 36, 29 36, 28 33 Z" fill="#18181B" opacity="0.35" />
        </g>
      )}

      {/* Sporty Headband */}
      {c.headband && (
        <path d="M30 34 Q50 29 70 34 L70 38 Q50 33 30 38 Z" fill={c.headband} />
      )}
    </g>
  );
}

const CHARACTER_SPECS: CharacterSpec[] = [
  { id: "char-maya", label: "Maya", bg: ["#34D399", "#059669"], skin: "#F3C5A2", hair: "#2B1E1A", shirt: "#111827", hairStyle: "ponytail", headband: "#FDE047", blush: true },
  { id: "char-alex", label: "Alex", bg: ["#38BDF8", "#0284C7"], skin: "#EAC09E", hair: "#3B2820", shirt: "#1E293B", hairStyle: "fade", beard: true },
  { id: "char-chloe", label: "Chloe", bg: ["#FB7185", "#E11D48"], skin: "#F7D3B8", hair: "#D97706", shirt: "#18181B", hairStyle: "wavy", blush: true },
  { id: "char-liam", label: "Liam", bg: ["#A78BFA", "#6D28D9"], skin: "#D99B72", hair: "#1F1A18", shirt: "#0F172A", hairStyle: "spiky", glasses: true },
  { id: "char-zoe", label: "Zoe", bg: ["#F59E0B", "#D97706"], skin: "#9E6642", hair: "#181312", shirt: "#111827", hairStyle: "curly", blush: true },
  { id: "char-noah", label: "Noah", bg: ["#22D3EE", "#0891B2"], skin: "#F1C4A5", hair: "#78350F", shirt: "#0F766E", hairStyle: "beanie" },
  { id: "char-ivy", label: "Ivy", bg: ["#4ADE80", "#16A34A"], skin: "#F5CEB2", hair: "#4A2C2A", shirt: "#1F2937", hairStyle: "bun", glasses: true, blush: true },
  { id: "char-marcus", label: "Marcus", bg: ["#F97316", "#C2410C"], skin: "#7C4A2D", hair: "#141110", shirt: "#1E293B", hairStyle: "cap", beard: true },
  { id: "char-sofia", label: "Sofia", bg: ["#E879F9", "#A21CAF"], skin: "#E6B28E", hair: "#1E1614", shirt: "#312E81", hairStyle: "long", headband: "#38BDF8", blush: true },
  { id: "char-kai", label: "Kai", bg: ["#2DD4BF", "#0F766E"], skin: "#E8BC96", hair: "#171717", shirt: "#18181B", hairStyle: "spiky", headband: "#34D399" },
  { id: "char-hannah", label: "Hannah", bg: ["#60A5FA", "#2563EB"], skin: "#F6D5BE", hair: "#B45309", shirt: "#1E1B4B", hairStyle: "bob", blush: true },
  { id: "char-dev", label: "Dev", bg: ["#FACC15", "#CA8A04"], skin: "#B0764E", hair: "#171413", shirt: "#111827", hairStyle: "fade", glasses: true, beard: true },
];

const MASCOT_PRESETS: AvatarPreset[] = [
  {
    id: "mascot-wolf",
    label: "Wolf",
    category: "mascots",
    bg: ["#334155", "#0F172A"],
    render: () => (
      <g>
        <polygon points="24,42 30,18 44,32" fill="#94A3B8" />
        <polygon points="76,42 70,18 56,32" fill="#94A3B8" />
        <polygon points="28,39 32,24 41,33" fill="#CBD5E1" />
        <polygon points="72,39 68,24 59,33" fill="#CBD5E1" />
        <path d="M24 46 C24 30, 36 26, 50 26 C64 26, 76 30, 76 46 C76 66, 64 78, 50 80 C36 78, 24 66, 24 46 Z" fill="#64748B" />
        <path d="M32 54 C36 46, 44 48, 50 48 C56 48, 64 46, 68 54 C66 68, 58 76, 50 78 C42 76, 34 68, 32 54 Z" fill="#E2E8F0" />
        <circle cx="39" cy="46" r="3.5" fill="#38BDF8" />
        <circle cx="61" cy="46" r="3.5" fill="#38BDF8" />
        <polygon points="44,58 56,58 50,65" fill="#0F172A" />
      </g>
    ),
  },
  {
    id: "mascot-fox",
    label: "Fox",
    category: "mascots",
    bg: ["#FB923C", "#C2410C"],
    render: () => (
      <g>
        <polygon points="22,42 28,16 45,32" fill="#EA580C" />
        <polygon points="78,42 72,16 55,32" fill="#EA580C" />
        <polygon points="27,39 30,23 41,33" fill="#FED7AA" />
        <polygon points="73,39 70,23 59,33" fill="#FED7AA" />
        <path d="M22 48 C22 32, 35 26, 50 26 C65 26, 78 32, 78 48 C75 64, 62 76, 50 80 C38 76, 25 64, 22 48 Z" fill="#F97316" />
        <path d="M24 52 C32 52, 42 58, 50 80 C58 58, 68 52, 76 52 C72 68, 60 77, 50 80 C40 77, 28 68, 24 52 Z" fill="#FFF7ED" />
        <circle cx="38" cy="48" r="3.4" fill="#1C1917" />
        <circle cx="62" cy="48" r="3.4" fill="#1C1917" />
        <circle cx="50" cy="64" r="4.5" fill="#1C1917" />
      </g>
    ),
  },
  {
    id: "mascot-bear",
    label: "Bear",
    category: "mascots",
    bg: ["#A16207", "#713F12"],
    render: () => (
      <g>
        <circle cx="30" cy="30" r="11" fill="#78350F" />
        <circle cx="70" cy="30" r="11" fill="#78350F" />
        <circle cx="30" cy="30" r="5.5" fill="#D97706" />
        <circle cx="70" cy="30" r="5.5" fill="#D97706" />
        <circle cx="50" cy="52" r="27" fill="#92400E" />
        <ellipse cx="50" cy="61" rx="13" ry="10" fill="#FDE68A" />
        <circle cx="39" cy="47" r="3.2" fill="#1C1917" />
        <circle cx="61" cy="47" r="3.2" fill="#1C1917" />
        <ellipse cx="50" cy="57" rx="5" ry="3.5" fill="#1C1917" />
        <path d="M44 64 Q50 68 56 64" fill="none" stroke="#451A03" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: "mascot-tiger",
    label: "Tiger",
    category: "mascots",
    bg: ["#F59E0B", "#B45309"],
    render: () => (
      <g>
        <circle cx="30" cy="30" r="9.5" fill="#EA580C" />
        <circle cx="70" cy="30" r="9.5" fill="#EA580C" />
        <circle cx="50" cy="52" r="26" fill="#F97316" />
        <path d="M43 27 L47 36 L50 26 L53 36 L57 27" fill="none" stroke="#18181B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <ellipse cx="50" cy="62" rx="14" ry="10" fill="#FFFBEB" />
        <circle cx="39" cy="48" r="3.3" fill="#18181B" />
        <circle cx="61" cy="48" r="3.3" fill="#18181B" />
        <polygon points="45,57 55,57 50,62" fill="#FB7185" />
        <path d="M44 65 Q50 69 56 65" fill="none" stroke="#18181B" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: "mascot-owl",
    label: "Owl",
    category: "mascots",
    bg: ["#818CF8", "#4338CA"],
    render: () => (
      <g>
        <path d="M26 56 C26 32, 36 22, 50 22 C64 22, 74 32, 74 56 C74 74, 64 82, 50 82 C36 82, 26 74, 26 56 Z" fill="#475569" />
        <circle cx="39" cy="46" r="10.5" fill="#F8FAFC" />
        <circle cx="61" cy="46" r="10.5" fill="#F8FAFC" />
        <circle cx="39" cy="46" r="4.5" fill="#0F172A" />
        <circle cx="61" cy="46" r="4.5" fill="#0F172A" />
        <circle cx="40.5" cy="44.5" r="1.4" fill="#FFFFFF" />
        <circle cx="62.5" cy="44.5" r="1.4" fill="#FFFFFF" />
        <polygon points="45,55 55,55 50,64" fill="#F59E0B" />
      </g>
    ),
  },
  {
    id: "mascot-bolt",
    label: "Lightning",
    category: "mascots",
    bg: ["#34D399", "#047857"],
    render: () => (
      <polygon
        points="55,16 28,54 47,54 43,84 72,44 52,44"
        fill="#111112"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    ),
  },
  {
    id: "mascot-kettlebell",
    label: "Iron",
    category: "mascots",
    bg: ["#EC4899", "#9D174D"],
    render: () => (
      <g>
        <path d="M36 42 C36 24, 64 24, 64 42" fill="none" stroke="#18181B" strokeWidth="8" strokeLinecap="round" />
        <circle cx="50" cy="60" r="22" fill="#18181B" />
        <path d="M41 56 L50 48 L59 56 L50 68 Z" fill="#F472B6" />
      </g>
    ),
  },
  {
    id: "mascot-crown",
    label: "Champion",
    category: "mascots",
    bg: ["#FBBF24", "#B45309"],
    render: () => (
      <g>
        <polygon points="22,68 26,34 40,50 50,28 60,50 74,34 78,68" fill="#18181B" stroke="#FEF3C7" strokeWidth="2.5" strokeLinejoin="round" />
        <rect x="24" y="68" width="52" height="8" rx="4" fill="#18181B" />
        <circle cx="50" cy="54" r="4" fill="#FBBF24" />
      </g>
    ),
  },
];

export const AVATAR_PRESETS: AvatarPreset[] = [
  ...CHARACTER_SPECS.map((c) => ({
    id: c.id,
    label: c.label,
    category: "characters" as const,
    bg: c.bg,
    render: () => renderCharacter(c),
  })),
  ...MASCOT_PRESETS,
];

const AVATAR_MAP = new Map(AVATAR_PRESETS.map((p) => [p.id, p]));

export function AvatarPresetSvg({ presetId, className = "w-full h-full" }: { presetId: string; className?: string }) {
  const preset = AVATAR_MAP.get(presetId);
  if (!preset) return null;
  const gradId = `av-grad-${preset.id}`;
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={preset.bg[0]} />
          <stop offset="100%" stopColor={preset.bg[1]} />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#${gradId})`} />
      {preset.render()}
    </svg>
  );
}

interface UserAvatarProps {
  avatarUrl?: string | null;
  fullName?: string | null;
  sizeClass?: string;
  textClass?: string;
  className?: string;
}

export function UserAvatar({
  avatarUrl,
  fullName,
  sizeClass = "w-10 h-10",
  textClass = "text-xs",
  className = "",
}: UserAvatarProps) {
  const initials = (fullName || "U")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  if (avatarUrl?.startsWith("avatar:")) {
    const presetId = avatarUrl.slice("avatar:".length);
    if (AVATAR_MAP.has(presetId)) {
      return (
        <span
          className={`${sizeClass} rounded-full overflow-hidden inline-flex items-center justify-center shrink-0 ${className}`}
        >
          <AvatarPresetSvg presetId={presetId} />
        </span>
      );
    }
  }

  if (avatarUrl && (avatarUrl.startsWith("https://") || avatarUrl.startsWith("http://") || avatarUrl.startsWith("/"))) {
    return (
      <span
        className={`${sizeClass} rounded-full overflow-hidden inline-flex items-center justify-center shrink-0 bg-surface-card-elevated ${className}`}
      >
        <img src={avatarUrl} alt={fullName || "Avatar"} className="w-full h-full object-cover" />
      </span>
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-full bg-primary-tint border border-primary-border text-primary inline-flex items-center justify-center font-bold shrink-0 ${textClass} ${className}`}
    >
      {initials}
    </span>
  );
}
