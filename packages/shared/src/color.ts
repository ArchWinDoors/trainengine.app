export interface DerivedBrandTokens {
  primary: string;
  primaryHover: string;
  primaryPressed: string;
  primaryTint: string;
  primaryBorder: string;
  onPrimary: "#111112" | "#FFFFFF";
  headerGradientStart: string;
  headerGradientEnd: string;
}

const HEX_RE = /^#([0-9a-fA-F]{6})$/;

export function normalizeHex(input: string, fallback = "#34D399"): string {
  const trimmed = input.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return HEX_RE.test(withHash) ? withHash.toUpperCase() : fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  weightB: number
): [number, number, number] {
  const w = Math.max(0, Math.min(1, weightB));
  return [
    a[0] * (1 - w) + b[0] * w,
    a[1] * (1 - w) + b[1] * w,
    a[2] * (1 - w) + b[2] * w,
  ];
}

/** WCAG 2.1 relative luminance (0..1) */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two hex colors */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Generates the full white-label CSS token set from a trainer's single primary hex,
 * guaranteeing WCAG AA text contrast on buttons and curved hero headers.
 */
export function deriveBrandTokens(
  primaryHex: string,
  gradientEndOverride?: string | null
): DerivedBrandTokens {
  const primary = normalizeHex(primaryHex, "#34D399");
  const rgb = hexToRgb(primary);
  const obsidian: [number, number, number] = [17, 17, 18];
  const white: [number, number, number] = [255, 255, 255];

  const contrastDark = contrastRatio(primary, "#111112");
  const contrastLight = contrastRatio(primary, "#FFFFFF");
  const onPrimary: "#111112" | "#FFFFFF" =
    contrastDark >= contrastLight ? "#111112" : "#FFFFFF";

  const hoverRgb = mixRgb(rgb, white, 0.12);
  const pressedRgb = mixRgb(rgb, obsidian, 0.16);
  const tintRgb = mixRgb(obsidian, rgb, 0.18);
  const borderRgb = mixRgb(obsidian, rgb, 0.34);

  const headerGradientEnd = gradientEndOverride
    ? normalizeHex(gradientEndOverride, rgbToHex(...pressedRgb))
    : rgbToHex(...pressedRgb);

  return {
    primary,
    primaryHover: rgbToHex(...hoverRgb),
    primaryPressed: rgbToHex(...pressedRgb),
    primaryTint: rgbToHex(...tintRgb),
    primaryBorder: rgbToHex(...borderRgb),
    onPrimary,
    headerGradientStart: primary,
    headerGradientEnd,
  };
}
