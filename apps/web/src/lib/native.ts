import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { Preferences } from "@capacitor/preferences";
import { StatusBar, Style } from "@capacitor/status-bar";

const STUDIO_HOST_KEY = "te_native_studio_host";
const AUTH_TOKEN_KEY = "te_native_auth_token";

export const PLATFORM_API_ORIGIN =
  (import.meta.env.VITE_PLATFORM_ORIGIN as string | undefined)?.replace(/\/$/, "") ||
  "https://trainengine.app";

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getNativePlatform(): "ios" | "android" | "web" {
  try {
    const p = Capacitor.getPlatform();
    if (p === "ios" || p === "android") return p;
  } catch {
    // Web fallback
  }
  return "web";
}

export function getNativeStudioHost(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(STUDIO_HOST_KEY);
}

export function setNativeStudioHost(host: string | null) {
  if (typeof window === "undefined") return;
  const clean = host
    ? host
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/\/.*$/, "")
    : null;
  if (clean) {
    window.localStorage.setItem(STUDIO_HOST_KEY, clean);
    void Preferences.set({ key: STUDIO_HOST_KEY, value: clean }).catch(() => undefined);
  } else {
    window.localStorage.removeItem(STUDIO_HOST_KEY);
    void Preferences.remove({ key: STUDIO_HOST_KEY }).catch(() => undefined);
  }
}

export function getNativeAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(AUTH_TOKEN_KEY);
}

export function setNativeAuthToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    void Preferences.set({ key: AUTH_TOKEN_KEY, value: token }).catch(() => undefined);
  } else {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
    void Preferences.remove({ key: AUTH_TOKEN_KEY }).catch(() => undefined);
  }
}

/**
 * Hydrates studio host & session token from native iOS UserDefaults / Android SharedPreferences
 * into localStorage on cold app start so iOS storage eviction never logs the client out.
 */
export async function hydrateNativeStorage(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const [hostRes, tokenRes] = await Promise.all([
      Preferences.get({ key: STUDIO_HOST_KEY }),
      Preferences.get({ key: AUTH_TOKEN_KEY }),
    ]);
    if (hostRes.value && !window.localStorage.getItem(STUDIO_HOST_KEY)) {
      window.localStorage.setItem(STUDIO_HOST_KEY, hostRes.value);
    }
    if (tokenRes.value && !window.localStorage.getItem(AUTH_TOKEN_KEY)) {
      window.localStorage.setItem(AUTH_TOKEN_KEY, tokenRes.value);
    }
  } catch {
    // Non-fatal fallback to localStorage
  }
}

/**
 * Resolves an API path like `/api/client/workouts` to an absolute HTTPS URL when running
 * inside the bundled native Capacitor shell. Web browsers keep relative paths unchanged.
 */
export function resolveApiUrl(path: string, opts?: { forcePlatformOrigin?: boolean }): string {
  if (/^https?:\/\//i.test(path)) return path;
  if (!isNativeApp()) return path;

  if (opts?.forcePlatformOrigin || path.startsWith("/api/auth/discover-studio")) {
    return `${PLATFORM_API_ORIGIN}${path}`;
  }
  const studioHost = getNativeStudioHost();
  if (studioHost) {
    return `https://${studioHost}${path}`;
  }
  return `${PLATFORM_API_ORIGIN}${path}`;
}

/**
 * Resolves server-hosted studio media (`/media/public/...`) inside the native shell
 * while leaving locally bundled assets (`/assets/...`, `/brand/...`) untouched.
 */
export function resolveNativeMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url) || url.startsWith("data:") || url.startsWith("avatar:")) {
    return url;
  }
  if (!isNativeApp()) return url;
  if (url.startsWith("/media/")) {
    const host = getNativeStudioHost();
    return host ? `https://${host}${url}` : `${PLATFORM_API_ORIGIN}${url}`;
  }
  return url;
}

export async function initNativeShell(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await StatusBar.setStyle({ style: Style.Dark });
    // On iOS, overlay WebView so our CSS safe-area scrim blends seamlessly with Dynamic Island.
    // On Android (SDK 35/36 edge-to-edge), let Capacitor 8's SystemBars manage insets cleanly.
    if (getNativePlatform() === "ios") {
      await StatusBar.setOverlaysWebView({ overlay: true });
    }
  } catch {
    // Ignore on platforms where StatusBar API is unavailable
  }
}

export function triggerHaptic(kind: "light" | "medium" | "success" = "light"): void {
  if (isNativeApp()) {
    if (kind === "success") {
      void Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
    } else if (kind === "medium") {
      void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => undefined);
    } else {
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
    }
    return;
  }

  // Web / Android PWA fallback via Vibration API (must run synchronously inside user gesture)
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      if (kind === "success") {
        navigator.vibrate([22, 45, 36]);
      } else if (kind === "medium") {
        navigator.vibrate(24);
      } else {
        navigator.vibrate(12);
      }
    }
  } catch {
    // Vibration API unavailable or blocked
  }
}
