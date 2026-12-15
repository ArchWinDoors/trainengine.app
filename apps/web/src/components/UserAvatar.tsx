import React from "react";

export type AvatarCategory = "characters" | "pets" | "sports" | "nature" | "vehicles" | "symbols";

export interface AvatarPreset {
  id: string;
  label: string;
  hideLabel?: boolean;
  category: AvatarCategory;
  bg: [string, string];
  render: () => React.ReactNode;
}

interface CharacterSpec {
  id: string;
  ariaLabel: string;
  bg: [string, string];
  skin: string;
  hair: string;
  browColor?: string;
  shirt: string;
  hairStyle: "bob" | "ponytail" | "fade" | "curly" | "bun" | "spiky" | "long" | "beanie" | "cap" | "wavy";
  glasses?: boolean;
  headband?: string;
  beard?: boolean;
  blush?: boolean;
}

function renderCharacter(c: CharacterSpec): React.ReactNode {
  const brow = c.browColor ?? c.hair;
  return (
    <g>
      {/* Shoulders / Athletic Tee */}
      <path d="M18 96 C22 72, 34 64, 50 64 C66 64, 78 72, 82 96 Z" fill={c.shirt} />
      <path d="M40 65 Q50 73 60 65" fill="none" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="2.2" strokeLinecap="round" />

      {/* Back Hair Layer */}
      {c.hairStyle === "long" && (
        <path d="M24 46 C22 70, 27 83, 34 83 L66 83 C73 83, 78 70, 76 46 C76 26, 65 18, 50 18 C35 18, 24 26, 24 46 Z" fill={c.hair} />
      )}
      {c.hairStyle === "wavy" && (
        <path d="M23 46 C19 63, 25 77, 34 77 L66 77 C75 77, 81 63, 77 46 C77 26, 65 17, 50 17 C35 17, 23 26, 23 46 Z" fill={c.hair} />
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
      <path d="M37 38 Q42 35.5 46 38" fill="none" stroke={brow} strokeWidth="2.1" strokeLinecap="round" />
      <path d="M54 38 Q58 35.5 63 38" fill="none" stroke={brow} strokeWidth="2.1" strokeLinecap="round" />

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

// Unnamed diverse characters (preserving legacy IDs for backwards compatibility + adding blonde female styles)
const CHARACTER_SPECS: CharacterSpec[] = [
  { id: "char-blonde-wavy", ariaLabel: "Blonde wavy hair character", bg: ["#38BDF8", "#0284C7"], skin: "#F8D9C2", hair: "#F3D06B", browColor: "#B5892E", shirt: "#1E293B", hairStyle: "wavy", blush: true },
  { id: "char-blonde-ponytail", ariaLabel: "Blonde ponytail character", bg: ["#F472B6", "#DB2777"], skin: "#F7D4BC", hair: "#F7DC79", browColor: "#BA8E30", shirt: "#18181B", hairStyle: "ponytail", headband: "#34D399", blush: true },
  { id: "char-maya", ariaLabel: "Dark ponytail character", bg: ["#34D399", "#059669"], skin: "#F3C5A2", hair: "#2B1E1A", shirt: "#111827", hairStyle: "ponytail", headband: "#FDE047", blush: true },
  { id: "char-alex", ariaLabel: "Short fade bearded character", bg: ["#38BDF8", "#0284C7"], skin: "#EAC09E", hair: "#3B2820", shirt: "#1E293B", hairStyle: "fade", beard: true },
  { id: "char-chloe", ariaLabel: "Auburn wavy hair character", bg: ["#FB7185", "#E11D48"], skin: "#F7D3B8", hair: "#D97706", shirt: "#18181B", hairStyle: "wavy", blush: true },
  { id: "char-liam", ariaLabel: "Spiky hair glasses character", bg: ["#A78BFA", "#6D28D9"], skin: "#D99B72", hair: "#1F1A18", shirt: "#0F172A", hairStyle: "spiky", glasses: true },
  { id: "char-zoe", ariaLabel: "Curly dark hair character", bg: ["#F59E0B", "#D97706"], skin: "#9E6642", hair: "#181312", shirt: "#111827", hairStyle: "curly", blush: true },
  { id: "char-noah", ariaLabel: "Beanie character", bg: ["#22D3EE", "#0891B2"], skin: "#F1C4A5", hair: "#78350F", shirt: "#0F766E", hairStyle: "beanie" },
  { id: "char-ivy", ariaLabel: "Top bun glasses character", bg: ["#4ADE80", "#16A34A"], skin: "#F5CEB2", hair: "#4A2C2A", shirt: "#1F2937", hairStyle: "bun", glasses: true, blush: true },
  { id: "char-marcus", ariaLabel: "Cap bearded character", bg: ["#F97316", "#C2410C"], skin: "#7C4A2D", hair: "#141110", shirt: "#1E293B", hairStyle: "cap", beard: true },
  { id: "char-sofia", ariaLabel: "Long dark hair character", bg: ["#E879F9", "#A21CAF"], skin: "#E6B28E", hair: "#1E1614", shirt: "#312E81", hairStyle: "long", headband: "#38BDF8", blush: true },
  { id: "char-kai", ariaLabel: "Spiky headband character", bg: ["#2DD4BF", "#0F766E"], skin: "#E8BC96", hair: "#171717", shirt: "#18181B", hairStyle: "spiky", headband: "#34D399" },
  { id: "char-hannah", ariaLabel: "Bob haircut character", bg: ["#60A5FA", "#2563EB"], skin: "#F6D5BE", hair: "#B45309", shirt: "#1E1B4B", hairStyle: "bob", blush: true },
  { id: "char-dev", ariaLabel: "Fade glasses bearded character", bg: ["#FACC15", "#CA8A04"], skin: "#B0764E", hair: "#171413", shirt: "#111827", hairStyle: "fade", glasses: true, beard: true },
];

// ============================================================
// PETS & ANIMALS (Domestic Dogs, Domestic Cats + Mascots)
// ============================================================
const PET_PRESETS: AvatarPreset[] = [
  // Dogs (4 varieties)
  {
    id: "pet-golden-retriever",
    label: "Golden Retriever",
    category: "pets",
    bg: ["#38BDF8", "#0369A1"],
    render: () => (
      <g>
        {/* Floppy Ears */}
        <ellipse cx="24" cy="52" rx="10" ry="18" transform="rotate(14 24 52)" fill="#C98A3A" />
        <ellipse cx="76" cy="52" rx="10" ry="18" transform="rotate(-14 76 52)" fill="#C98A3A" />
        {/* Head */}
        <path d="M27 48 C27 28, 37 22, 50 22 C63 22, 73 28, 73 48 C73 68, 63 78, 50 78 C37 78, 27 68, 27 48 Z" fill="#EBB45F" />
        {/* Soft Snout */}
        <ellipse cx="50" cy="61" rx="14" ry="11" fill="#FCE5B8" />
        {/* Happy Eyes */}
        <circle cx="39" cy="44" r="3.4" fill="#1C1917" />
        <circle cx="61" cy="44" r="3.4" fill="#1C1917" />
        <circle cx="40.2" cy="42.8" r="1.1" fill="#FFFFFF" />
        <circle cx="62.2" cy="42.8" r="1.1" fill="#FFFFFF" />
        {/* Nose & Tongue */}
        <ellipse cx="50" cy="56" rx="5.5" ry="4" fill="#1C1917" />
        <path d="M44 63 Q50 68 56 63" fill="none" stroke="#451A03" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M47 65 C47 72, 53 72, 53 65 Z" fill="#FB7185" />
      </g>
    ),
  },
  {
    id: "pet-corgi",
    label: "Corgi",
    category: "pets",
    bg: ["#34D399", "#059669"],
    render: () => (
      <g>
        {/* Big Upright Corgi Ears */}
        <path d="M24 44 L22 16 Q36 20 42 34 Z" fill="#E98A3C" />
        <path d="M76 44 L78 16 Q64 20 58 34 Z" fill="#E98A3C" />
        <path d="M27 40 L26 22 Q34 25 38 34 Z" fill="#FDE6D2" />
        <path d="M73 40 L74 22 Q66 25 62 34 Z" fill="#FDE6D2" />
        {/* Head */}
        <ellipse cx="50" cy="53" rx="26" ry="23" fill="#F2994A" />
        {/* White Blaze & Cheeks */}
        <path d="M45 31 L55 31 L53 52 C62 52, 71 57, 73 64 C66 74, 58 77, 50 77 C42 77, 34 74, 27 64 C29 57, 38 52, 47 52 Z" fill="#FFFDF9" />
        <circle cx="38" cy="48" r="3.2" fill="#18181B" />
        <circle cx="62" cy="48" r="3.2" fill="#18181B" />
        <circle cx="39" cy="47" r="1" fill="#FFFFFF" />
        <circle cx="63" cy="47" r="1" fill="#FFFFFF" />
        <ellipse cx="50" cy="58" rx="4.8" ry="3.5" fill="#18181B" />
        <path d="M43 65 Q50 70 57 65" fill="none" stroke="#3F2722" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: "pet-husky",
    label: "Husky",
    category: "pets",
    bg: ["#6366F1", "#312E81"],
    render: () => (
      <g>
        <polygon points="26,42 30,17 44,32" fill="#334155" />
        <polygon points="74,42 70,17 56,32" fill="#334155" />
        <polygon points="30,39 32,24 40,33" fill="#FDA4AF" />
        <polygon points="70,39 68,24 60,33" fill="#FDA4AF" />
        <path d="M24 50 C24 31, 36 25, 50 25 C64 25, 76 31, 76 50 C76 68, 64 79, 50 80 C36 79, 24 68, 24 50 Z" fill="#334155" />
        {/* White Husky Face Mask */}
        <path d="M30 50 C30 39, 41 37, 47 45 L50 38 L53 45 C59 37, 70 39, 70 50 C70 67, 61 78, 50 79 C39 78, 30 67, 30 50 Z" fill="#F8FAFC" />
        {/* Bright Ice-Blue Eyes */}
        <circle cx="39" cy="49" r="3.6" fill="#38BDF8" />
        <circle cx="61" cy="49" r="3.6" fill="#38BDF8" />
        <circle cx="39" cy="49" r="1.7" fill="#0F172A" />
        <circle cx="61" cy="49" r="1.7" fill="#0F172A" />
        <polygon points="45,59 55,59 50,65" fill="#0F172A" />
        <path d="M44 68 Q50 72 56 68" fill="none" stroke="#334155" strokeWidth="2" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: "pet-pug",
    label: "Pug",
    category: "pets",
    bg: ["#F59E0B", "#B45309"],
    render: () => (
      <g>
        {/* Velvety Folded Dark Ears */}
        <path d="M28 32 C18 33, 17 47, 25 53 L33 42 Z" fill="#292524" />
        <path d="M72 32 C82 33, 83 47, 75 53 L67 42 Z" fill="#292524" />
        {/* Round Fawn Head */}
        <ellipse cx="50" cy="53" rx="25" ry="23" fill="#E7C9A5" />
        {/* Forehead Wrinkles */}
        <path d="M41 37 Q50 35 59 37" fill="none" stroke="#B7926A" strokeWidth="2" strokeLinecap="round" />
        <path d="M44 41 Q50 39.5 56 41" fill="none" stroke="#B7926A" strokeWidth="1.8" strokeLinecap="round" />
        {/* Dark Muzzle */}
        <ellipse cx="50" cy="60" rx="14" ry="10.5" fill="#292524" />
        {/* Big Soulful Eyes */}
        <circle cx="36" cy="49" r="4.5" fill="#18181B" />
        <circle cx="64" cy="49" r="4.5" fill="#18181B" />
        <circle cx="37.4" cy="47.4" r="1.5" fill="#FFFFFF" />
        <circle cx="65.4" cy="47.4" r="1.5" fill="#FFFFFF" />
        <ellipse cx="50" cy="56" rx="4.2" ry="2.8" fill="#09090B" />
        <path d="M44 63 Q50 67 56 63" fill="none" stroke="#D6D3D1" strokeWidth="1.8" strokeLinecap="round" />
      </g>
    ),
  },
  // Cats (4 varieties)
  {
    id: "pet-ginger-cat",
    label: "Ginger Cat",
    category: "pets",
    bg: ["#2DD4BF", "#0F766E"],
    render: () => (
      <g>
        <polygon points="24,44 26,18 45,31" fill="#F97316" />
        <polygon points="76,44 74,18 55,31" fill="#F97316" />
        <polygon points="28,40 29,24 41,33" fill="#FDBA74" />
        <polygon points="72,40 71,24 59,33" fill="#FDBA74" />
        <ellipse cx="50" cy="54" rx="26" ry="23" fill="#FB923C" />
        {/* Tabby M Stripes */}
        <path d="M44 33 L46 40 M50 31 L50 40 M56 33 L54 40" stroke="#C2410C" strokeWidth="2.6" strokeLinecap="round" />
        <ellipse cx="50" cy="62" rx="13" ry="9" fill="#FFEDD5" />
        <circle cx="38" cy="50" r="3.3" fill="#18181B" />
        <circle cx="62" cy="50" r="3.3" fill="#18181B" />
        <circle cx="39" cy="49" r="1.1" fill="#FFFFFF" />
        <circle cx="63" cy="49" r="1.1" fill="#FFFFFF" />
        <polygon points="46,57 54,57 50,61" fill="#FB7185" />
        <path d="M44 64 Q47 67 50 63 Q53 67 56 64" fill="none" stroke="#7C2D12" strokeWidth="1.8" strokeLinecap="round" />
        {/* Whiskers */}
        <g stroke="#7C2D12" strokeWidth="1.5" strokeLinecap="round" opacity="0.7">
          <line x1="20" y1="56" x2="32" y2="58" />
          <line x1="20" y1="62" x2="32" y2="62" />
          <line x1="80" y1="56" x2="68" y2="58" />
          <line x1="80" y1="62" x2="68" y2="62" />
        </g>
      </g>
    ),
  },
  {
    id: "pet-tuxedo-cat",
    label: "Tuxedo Cat",
    category: "pets",
    bg: ["#FB7185", "#BE123C"],
    render: () => (
      <g>
        <polygon points="24,44 27,18 45,31" fill="#18181B" />
        <polygon points="76,44 73,18 55,31" fill="#18181B" />
        <polygon points="28,40 30,24 41,33" fill="#FDA4AF" />
        <polygon points="72,40 70,24 59,33" fill="#FDA4AF" />
        <ellipse cx="50" cy="54" rx="26" ry="23" fill="#18181B" />
        {/* White Tuxedo Blaze & Chin */}
        <path d="M47 46 L53 46 L57 56 C61 60, 62 72, 50 76 C38 72, 39 60, 43 56 Z" fill="#F8FAFC" />
        {/* Bright Emerald Cat Eyes */}
        <ellipse cx="38" cy="49" rx="4.2" ry="3.8" fill="#4ADE80" />
        <ellipse cx="62" cy="49" rx="4.2" ry="3.8" fill="#4ADE80" />
        <ellipse cx="38" cy="49" rx="1.6" ry="3.1" fill="#09090B" />
        <ellipse cx="62" cy="49" rx="1.6" ry="3.1" fill="#09090B" />
        <polygon points="46,57 54,57 50,61" fill="#FB7185" />
        <g stroke="#E2E8F0" strokeWidth="1.5" strokeLinecap="round" opacity="0.8">
          <line x1="20" y1="57" x2="33" y2="59" />
          <line x1="20" y1="63" x2="33" y2="63" />
          <line x1="80" y1="57" x2="67" y2="59" />
          <line x1="80" y1="63" x2="67" y2="63" />
        </g>
      </g>
    ),
  },
  {
    id: "pet-siamese-cat",
    label: "Siamese Cat",
    category: "pets",
    bg: ["#A78BFA", "#6D28D9"],
    render: () => (
      <g>
        <polygon points="24,44 26,18 45,31" fill="#44403C" />
        <polygon points="76,44 74,18 55,31" fill="#44403C" />
        <ellipse cx="50" cy="54" rx="25" ry="23" fill="#F5EBDD" />
        {/* Chocolate Point Mask */}
        <ellipse cx="50" cy="56" rx="15" ry="12" fill="#57534E" />
        {/* Sapphire Blue Eyes */}
        <circle cx="38" cy="49" r="3.8" fill="#38BDF8" />
        <circle cx="62" cy="49" r="3.8" fill="#38BDF8" />
        <circle cx="38" cy="49" r="1.8" fill="#0F172A" />
        <circle cx="62" cy="49" r="1.8" fill="#0F172A" />
        <polygon points="46,56 54,56 50,60" fill="#1C1917" />
        <path d="M45 63 Q50 66 55 63" fill="none" stroke="#E7E5E4" strokeWidth="1.7" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: "pet-calico-cat",
    label: "Calico Cat",
    category: "pets",
    bg: ["#FBBF24", "#D97706"],
    render: () => (
      <g>
        <polygon points="24,44 26,18 45,31" fill="#EA580C" />
        <polygon points="76,44 74,18 55,31" fill="#292524" />
        <ellipse cx="50" cy="54" rx="26" ry="23" fill="#FFFDF9" />
        {/* Calico Patches */}
        <path d="M25 46 C27 32, 39 30, 46 34 C43 44, 34 49, 25 48 Z" fill="#F97316" />
        <path d="M75 47 C73 32, 60 30, 54 36 C58 45, 66 49, 75 49 Z" fill="#292524" />
        <circle cx="38" cy="51" r="3.2" fill="#18181B" />
        <circle cx="62" cy="51" r="3.2" fill="#18181B" />
        <circle cx="39" cy="50" r="1" fill="#FFFFFF" />
        <circle cx="63" cy="50" r="1" fill="#FFFFFF" />
        <ellipse cx="32" cy="57" rx="3.5" ry="2" fill="#FB7185" opacity="0.4" />
        <ellipse cx="68" cy="57" rx="3.5" ry="2" fill="#FB7185" opacity="0.4" />
        <polygon points="46,57 54,57 50,61" fill="#FB7185" />
        <path d="M44 64 Q47 67 50 63 Q53 67 56 64" fill="none" stroke="#44403C" strokeWidth="1.8" strokeLinecap="round" />
      </g>
    ),
  },
  // Existing Wildlife Mascots (preserved IDs)
  {
    id: "mascot-wolf",
    label: "Wolf",
    category: "pets",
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
    category: "pets",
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
    category: "pets",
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
    category: "pets",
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
    category: "pets",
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
];

// ============================================================
// SPORTS & FITNESS
// ============================================================
const SPORTS_PRESETS: AvatarPreset[] = [
  {
    id: "mascot-kettlebell",
    label: "Kettlebell",
    category: "sports",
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
    id: "sport-dumbbell",
    label: "Dumbbell",
    category: "sports",
    bg: ["#34D399", "#047857"],
    render: () => (
      <g transform="rotate(-24 50 50)">
        <rect x="28" y="45" width="44" height="10" rx="5" fill="#E2E8F0" />
        <rect x="20" y="33" width="11" height="34" rx="4" fill="#18181B" />
        <rect x="13" y="38" width="8" height="24" rx="3" fill="#334155" />
        <rect x="69" y="33" width="11" height="34" rx="4" fill="#18181B" />
        <rect x="79" y="38" width="8" height="24" rx="3" fill="#334155" />
      </g>
    ),
  },
  {
    id: "sport-basketball",
    label: "Basketball",
    category: "sports",
    bg: ["#1E293B", "#0F172A"],
    render: () => (
      <g>
        <circle cx="50" cy="50" r="28" fill="#F97316" stroke="#18181B" strokeWidth="2.5" />
        <line x1="22" y1="50" x2="78" y2="50" stroke="#18181B" strokeWidth="2.5" />
        <line x1="50" y1="22" x2="50" y2="78" stroke="#18181B" strokeWidth="2.5" />
        <path d="M31 29 C41 40, 41 60, 31 71" fill="none" stroke="#18181B" strokeWidth="2.5" />
        <path d="M69 29 C59 40, 59 60, 69 71" fill="none" stroke="#18181B" strokeWidth="2.5" />
      </g>
    ),
  },
  {
    id: "sport-soccer",
    label: "Football",
    category: "sports",
    bg: ["#10B981", "#065F46"],
    render: () => (
      <g>
        <circle cx="50" cy="50" r="28" fill="#F8FAFC" stroke="#18181B" strokeWidth="2.5" />
        <polygon points="50,37 61,45 57,58 43,58 39,45" fill="#18181B" />
        <line x1="50" y1="37" x2="50" y2="23" stroke="#18181B" strokeWidth="2.2" />
        <line x1="61" y1="45" x2="75" y2="40" stroke="#18181B" strokeWidth="2.2" />
        <line x1="39" y1="45" x2="25" y2="40" stroke="#18181B" strokeWidth="2.2" />
        <line x1="57" y1="58" x2="67" y2="71" stroke="#18181B" strokeWidth="2.2" />
        <line x1="43" y1="58" x2="33" y2="71" stroke="#18181B" strokeWidth="2.2" />
      </g>
    ),
  },
  {
    id: "sport-tennis",
    label: "Tennis",
    category: "sports",
    bg: ["#3B82F6", "#1D4ED8"],
    render: () => (
      <g>
        <circle cx="50" cy="50" r="27" fill="#D9F99D" stroke="#65A30D" strokeWidth="2.5" />
        <path d="M29 31 C40 42, 40 58, 29 69" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M71 31 C60 42, 60 58, 71 69" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: "sport-mountain",
    label: "Summit",
    category: "sports",
    bg: ["#0EA5E9", "#1E3A8A"],
    render: () => (
      <g>
        <circle cx="71" cy="28" r="7" fill="#FDE047" />
        <polygon points="14,78 44,30 74,78" fill="#334155" />
        <polygon points="44,30 34,46 42,43 47,48 53,43" fill="#F8FAFC" />
        <polygon points="42,78 65,42 88,78" fill="#1E293B" />
        <polygon points="65,42 58,53 64,51 69,55 72,52" fill="#E2E8F0" />
      </g>
    ),
  },
  {
    id: "sport-boxing",
    label: "Boxing",
    category: "sports",
    bg: ["#F43F5E", "#881337"],
    render: () => (
      <g>
        <path d="M30 48 C28 30, 42 22, 58 24 C70 25, 76 36, 74 52 C73 61, 66 66, 58 66 L36 66 C31 66, 30 57, 30 48 Z" fill="#DC2626" stroke="#18181B" strokeWidth="2.5" />
        <path d="M25 51 C25 43, 35 42, 37 50 C38 56, 34 61, 29 60 C26 59, 25 55, 25 51 Z" fill="#EF4444" stroke="#18181B" strokeWidth="2.5" />
        <rect x="36" y="65" width="26" height="13" rx="4" fill="#F8FAFC" stroke="#18181B" strokeWidth="2.5" />
        <path d="M40 33 Q52 29 63 34" fill="none" stroke="#FCA5A5" strokeWidth="3" strokeLinecap="round" />
      </g>
    ),
  },
];

// ============================================================
// FLOWERS & NATURE
// ============================================================
const NATURE_PRESETS: AvatarPreset[] = [
  {
    id: "nature-sunflower",
    label: "Sunflower",
    category: "nature",
    bg: ["#38BDF8", "#0284C7"],
    render: () => (
      <g>
        {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
          <ellipse
            key={deg}
            cx="50"
            cy="24"
            rx="6.5"
            ry="14"
            fill={deg % 60 === 0 ? "#FACC15" : "#F59E0B"}
            transform={`rotate(${deg} 50 50)`}
          />
        ))}
        <circle cx="50" cy="50" r="15" fill="#451A03" />
        <circle cx="45" cy="46" r="1.6" fill="#92400E" />
        <circle cx="55" cy="46" r="1.6" fill="#92400E" />
        <circle cx="50" cy="54" r="1.6" fill="#92400E" />
        <circle cx="44" cy="53" r="1.4" fill="#92400E" />
        <circle cx="56" cy="53" r="1.4" fill="#92400E" />
      </g>
    ),
  },
  {
    id: "nature-blossom",
    label: "Sakura",
    category: "nature",
    bg: ["#F472B6", "#9D174D"],
    render: () => (
      <g>
        {[0, 72, 144, 216, 288].map((deg) => (
          <path
            key={deg}
            d="M50 48 C38 35, 40 19, 47 21 L50 25 L53 21 C60 19, 62 35, 50 48 Z"
            fill="#FCE7F3"
            transform={`rotate(${deg} 50 50)`}
          />
        ))}
        <circle cx="50" cy="50" r="6.5" fill="#FDE047" />
        {[0, 60, 120, 180, 240, 300].map((deg) => (
          <circle
            key={deg}
            cx="50"
            cy="40"
            r="1.7"
            fill="#F43F5E"
            transform={`rotate(${deg} 50 50)`}
          />
        ))}
      </g>
    ),
  },
  {
    id: "nature-lotus",
    label: "Lotus",
    category: "nature",
    bg: ["#8B5CF6", "#4C1D95"],
    render: () => (
      <g>
        <path d="M50 22 C40 36, 40 58, 50 70 C60 58, 60 36, 50 22 Z" fill="#F9A8D4" />
        <path d="M31 32 C27 48, 35 64, 50 70 C47 54, 42 40, 31 32 Z" fill="#F472B6" />
        <path d="M69 32 C73 48, 65 64, 50 70 C53 54, 58 40, 69 32 Z" fill="#F472B6" />
        <path d="M18 48 C22 62, 34 72, 50 72 C41 62, 31 52, 18 48 Z" fill="#EC4899" />
        <path d="M82 48 C78 62, 66 72, 50 72 C59 62, 69 52, 82 48 Z" fill="#EC4899" />
        <ellipse cx="50" cy="75" rx="22" ry="4" fill="#34D399" opacity="0.85" />
      </g>
    ),
  },
  {
    id: "nature-rose",
    label: "Rose",
    category: "nature",
    bg: ["#1F2937", "#09090B"],
    render: () => (
      <g>
        <path d="M50 56 L50 82" stroke="#16A34A" strokeWidth="4" strokeLinecap="round" />
        <path d="M50 72 C39 68, 35 61, 39 58 C45 58, 49 64, 50 72 Z" fill="#22C55E" />
        <path d="M50 74 C61 70, 65 63, 61 60 C55 60, 51 66, 50 74 Z" fill="#22C55E" />
        <circle cx="50" cy="42" r="20" fill="#E11D48" />
        <path d="M36 42 C36 31, 49 27, 57 34 C63 40, 58 52, 48 52 C41 52, 39 45, 44 41 C48 38, 53 41, 51 45" fill="none" stroke="#FDA4AF" strokeWidth="2.8" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: "nature-leaf",
    label: "Botanical",
    category: "nature",
    bg: ["#10B981", "#064E3B"],
    render: () => (
      <g>
        <path d="M26 74 C24 44, 44 22, 76 22 C76 54, 56 76, 26 74 Z" fill="#D1FAE5" />
        <path d="M26 74 Q50 50 74 24" fill="none" stroke="#059669" strokeWidth="3.2" strokeLinecap="round" />
        <line x1="42" y1="58" x2="38" y2="44" stroke="#059669" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="54" y1="46" x2="50" y2="33" stroke="#059669" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="46" y1="54" x2="60" y2="56" stroke="#059669" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: "nature-wave",
    label: "Ocean Wave",
    category: "nature",
    bg: ["#0284C7", "#1E3A8A"],
    render: () => (
      <g>
        <circle cx="70" cy="28" r="8" fill="#FDE047" />
        <path d="M14 68 C22 44, 44 30, 62 34 C72 36, 74 46, 65 49 C58 51, 55 46, 59 43 C52 40, 42 46, 44 56 C46 66, 64 66, 86 60 L86 84 L14 84 Z" fill="#38BDF8" />
        <path d="M14 75 Q36 66 56 74 T86 73 L86 86 L14 86 Z" fill="#BAE6FD" opacity="0.85" />
      </g>
    ),
  },
];

// ============================================================
// VEHICLES (Cars, Planes, Bike, Rocket)
// ============================================================
const VEHICLE_PRESETS: AvatarPreset[] = [
  {
    id: "veh-sportscar",
    label: "Sports Car",
    category: "vehicles",
    bg: ["#18181B", "#09090B"],
    render: () => (
      <g>
        {/* Sleek Red Coupe */}
        <path d="M14 58 L24 52 L38 40 L63 40 L78 51 L86 54 L86 64 L14 64 Z" fill="#EF4444" />
        <path d="M39 43 L60 43 L71 51 L31 51 Z" fill="#BAE6FD" />
        <rect x="78" y="54" width="6" height="3" rx="1.5" fill="#FEF08A" />
        <rect x="16" y="56" width="5" height="3" rx="1" fill="#FCA5A5" />
        {/* Wheels */}
        <circle cx="30" cy="64" r="8.5" fill="#0F172A" stroke="#E2E8F0" strokeWidth="2.4" />
        <circle cx="30" cy="64" r="3" fill="#94A3B8" />
        <circle cx="70" cy="64" r="8.5" fill="#0F172A" stroke="#E2E8F0" strokeWidth="2.4" />
        <circle cx="70" cy="64" r="3" fill="#94A3B8" />
      </g>
    ),
  },
  {
    id: "veh-classic-car",
    label: "Cruiser",
    category: "vehicles",
    bg: ["#0EA5E9", "#0369A1"],
    render: () => (
      <g>
        <path d="M17 62 L20 48 L33 36 L65 36 L77 48 L83 52 L83 62 Z" fill="#FACC15" />
        <path d="M36 40 L48 40 L48 49 L27 49 Z" fill="#E0F2FE" />
        <path d="M52 40 L63 40 L72 49 L52 49 Z" fill="#E0F2FE" />
        <rect x="16" y="60" width="68" height="4" rx="2" fill="#E2E8F0" />
        <circle cx="31" cy="64" r="8" fill="#18181B" stroke="#FFFFFF" strokeWidth="2.2" />
        <circle cx="69" cy="64" r="8" fill="#18181B" stroke="#FFFFFF" strokeWidth="2.2" />
      </g>
    ),
  },
  {
    id: "veh-jet",
    label: "Jet Plane",
    category: "vehicles",
    bg: ["#3B82F6", "#1E3A8A"],
    render: () => (
      <g transform="rotate(-35 50 50)">
        {/* Fuselage */}
        <path d="M50 15 C55 18, 56 28, 56 42 L55 74 L50 82 L45 74 L44 42 C44 28, 45 18, 50 15 Z" fill="#F8FAFC" />
        {/* Main Wings */}
        <polygon points="44,41 14,56 16,62 45,52" fill="#E2E8F0" />
        <polygon points="56,41 86,56 84,62 55,52" fill="#E2E8F0" />
        {/* Tail Stabilizers */}
        <polygon points="45,70 32,79 34,83 46,77" fill="#CBD5E1" />
        <polygon points="55,70 68,79 66,83 54,77" fill="#CBD5E1" />
        {/* Cockpit Window */}
        <path d="M47 26 Q50 23 53 26 L52 30 Q50 28 48 30 Z" fill="#0EA5E9" />
      </g>
    ),
  },
  {
    id: "veh-prop-plane",
    label: "Aviator",
    category: "vehicles",
    bg: ["#F59E0B", "#B45309"],
    render: () => (
      <g>
        <path d="M22 50 L62 44 L76 48 L76 54 L62 57 L22 54 Z" fill="#F8FAFC" />
        <polygon points="22,50 16,38 24,38 30,50" fill="#DC2626" />
        <rect x="40" y="34" width="22" height="5" rx="2.5" fill="#DC2626" />
        <rect x="42" y="54" width="20" height="5" rx="2.5" fill="#DC2626" />
        <line x1="47" y1="39" x2="47" y2="54" stroke="#18181B" strokeWidth="2.2" />
        <line x1="56" y1="39" x2="56" y2="54" stroke="#18181B" strokeWidth="2.2" />
        <line x1="78" y1="39" x2="78" y2="63" stroke="#18181B" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="77" cy="51" r="3" fill="#FACC15" />
      </g>
    ),
  },
  {
    id: "veh-bike",
    label: "Cycling",
    category: "vehicles",
    bg: ["#10B981", "#047857"],
    render: () => (
      <g>
        <circle cx="28" cy="64" r="13" fill="none" stroke="#F8FAFC" strokeWidth="3.5" />
        <circle cx="72" cy="64" r="13" fill="none" stroke="#F8FAFC" strokeWidth="3.5" />
        <path d="M28 64 L46 42 L65 42 L50 64 Z" fill="none" stroke="#18181B" strokeWidth="3.2" strokeLinejoin="round" />
        <line x1="65" y1="42" x2="72" y2="64" stroke="#18181B" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M62 36 L70 36 Q74 36 74 40" fill="none" stroke="#18181B" strokeWidth="3.2" strokeLinecap="round" />
        <line x1="40" y1="37" x2="50" y2="37" stroke="#18181B" strokeWidth="3.5" strokeLinecap="round" />
      </g>
    ),
  },
  {
    id: "veh-rocket",
    label: "Rocket",
    category: "vehicles",
    bg: ["#4F46E5", "#1E1B4B"],
    render: () => (
      <g transform="rotate(35 50 50)">
        <path d="M50 15 C60 27, 62 45, 59 64 L41 64 C38 45, 40 27, 50 15 Z" fill="#F8FAFC" />
        <path d="M44 25 L56 25 C54 20, 52 17, 50 15 C48 17, 46 20, 44 25 Z" fill="#EF4444" />
        <polygon points="41,52 30,66 41,64" fill="#EF4444" />
        <polygon points="59,52 70,66 59,64" fill="#EF4444" />
        <circle cx="50" cy="40" r="6" fill="#38BDF8" stroke="#1E293B" strokeWidth="2.5" />
        <path d="M44 65 L50 82 L56 65 Z" fill="#F59E0B" />
        <path d="M47 65 L50 75 L53 65 Z" fill="#FEF08A" />
      </g>
    ),
  },
];

// ============================================================
// MUSIC, INSTRUMENTS & SYMBOLS
// ============================================================
const SYMBOL_PRESETS: AvatarPreset[] = [
  {
    id: "music-guitar",
    label: "Guitar",
    category: "symbols",
    bg: ["#D97706", "#78350F"],
    render: () => (
      <g transform="rotate(35 50 50)">
        <rect x="47" y="16" width="6" height="36" rx="2" fill="#451A03" />
        <rect x="45" y="13" width="10" height="8" rx="2" fill="#1C1917" />
        <circle cx="50" cy="58" r="12" fill="#F59E0B" />
        <circle cx="50" cy="71" r="15" fill="#F59E0B" />
        <circle cx="50" cy="60" r="5" fill="#451A03" />
        <rect x="44" y="72" width="12" height="3.2" rx="1.5" fill="#1C1917" />
      </g>
    ),
  },
  {
    id: "music-piano",
    label: "Piano",
    category: "symbols",
    bg: ["#334155", "#0F172A"],
    render: () => (
      <g>
        <rect x="20" y="28" width="60" height="44" rx="8" fill="#F8FAFC" stroke="#18181B" strokeWidth="3" />
        <line x1="35" y1="28" x2="35" y2="72" stroke="#CBD5E1" strokeWidth="2" />
        <line x1="50" y1="28" x2="50" y2="72" stroke="#CBD5E1" strokeWidth="2" />
        <line x1="65" y1="28" x2="65" y2="72" stroke="#CBD5E1" strokeWidth="2" />
        <rect x="30.5" y="28" width="9" height="26" rx="2" fill="#18181B" />
        <rect x="45.5" y="28" width="9" height="26" rx="2" fill="#18181B" />
        <rect x="60.5" y="28" width="9" height="26" rx="2" fill="#18181B" />
      </g>
    ),
  },
  {
    id: "music-headphones",
    label: "Headphones",
    category: "symbols",
    bg: ["#A855F7", "#581C87"],
    render: () => (
      <g>
        <path d="M25 54 C25 31, 36 22, 50 22 C64 22, 75 31, 75 54" fill="none" stroke="#F8FAFC" strokeWidth="6" strokeLinecap="round" />
        <rect x="19" y="48" width="13" height="24" rx="6" fill="#18181B" stroke="#F8FAFC" strokeWidth="2.5" />
        <rect x="68" y="48" width="13" height="24" rx="6" fill="#18181B" stroke="#F8FAFC" strokeWidth="2.5" />
        <rect x="29" y="52" width="4" height="16" rx="2" fill="#38BDF8" />
        <rect x="67" y="52" width="4" height="16" rx="2" fill="#38BDF8" />
      </g>
    ),
  },
  {
    id: "music-note",
    label: "Music",
    category: "symbols",
    bg: ["#EC4899", "#831843"],
    render: () => (
      <g>
        <path d="M40 66 L40 30 L72 24 L72 58" fill="none" stroke="#F8FAFC" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="40" y1="39" x2="72" y2="33" stroke="#F8FAFC" strokeWidth="4.5" />
        <ellipse cx="34" cy="67" rx="9" ry="7" transform="rotate(-18 34 67)" fill="#F8FAFC" />
        <ellipse cx="66" cy="60" rx="9" ry="7" transform="rotate(-18 66 60)" fill="#F8FAFC" />
      </g>
    ),
  },
  // Existing Symbol Mascots (preserved IDs)
  {
    id: "mascot-bolt",
    label: "Lightning",
    category: "symbols",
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
    id: "mascot-crown",
    label: "Crown",
    category: "symbols",
    bg: ["#FBBF24", "#B45309"],
    render: () => (
      <g>
        <polygon points="22,68 26,34 40,50 50,28 60,50 74,34 78,68" fill="#18181B" stroke="#FEF3C7" strokeWidth="2.5" strokeLinejoin="round" />
        <rect x="24" y="68" width="52" height="8" rx="4" fill="#18181B" />
        <circle cx="50" cy="54" r="4" fill="#FBBF24" />
      </g>
    ),
  },
  {
    id: "sym-compass",
    label: "Compass",
    category: "symbols",
    bg: ["#06B6D4", "#0E7490"],
    render: () => (
      <g>
        <circle cx="50" cy="50" r="29" fill="#0F172A" stroke="#E0F2FE" strokeWidth="3" />
        <polygon points="50,23 57,50 50,45 43,50" fill="#EF4444" />
        <polygon points="50,77 57,50 50,55 43,50" fill="#F8FAFC" />
        <circle cx="50" cy="50" r="3.5" fill="#FACC15" />
      </g>
    ),
  },
  {
    id: "sym-star",
    label: "Star",
    category: "symbols",
    bg: ["#6366F1", "#312E81"],
    render: () => (
      <polygon
        points="50,18 59,39 82,41 64,56 70,79 50,67 30,79 36,56 18,41 41,39"
        fill="#FACC15"
        stroke="#FEF9C3"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    ),
  },
];

export const AVATAR_PRESETS: AvatarPreset[] = [
  ...CHARACTER_SPECS.map((c) => ({
    id: c.id,
    label: c.ariaLabel,
    hideLabel: true,
    category: "characters" as const,
    bg: c.bg,
    render: () => renderCharacter(c),
  })),
  ...PET_PRESETS,
  ...SPORTS_PRESETS,
  ...NATURE_PRESETS,
  ...VEHICLE_PRESETS,
  ...SYMBOL_PRESETS,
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
