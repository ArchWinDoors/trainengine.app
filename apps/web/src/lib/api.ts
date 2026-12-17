import { getNativeAuthToken, isNativeApp, resolveApiUrl } from "./native";

const DEV_HOST_STORAGE_KEY = "te_dev_host";

export function getDevHost(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(DEV_HOST_STORAGE_KEY);
}

export function setDevHost(host: string | null) {
  if (typeof window === "undefined") return;
  if (host) window.localStorage.setItem(DEV_HOST_STORAGE_KEY, host);
  else window.localStorage.removeItem(DEV_HOST_STORAGE_KEY);
}

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  init: RequestInit & { forcePlatformOrigin?: boolean } = {}
): Promise<T> {
  const { forcePlatformOrigin, ...fetchInit } = init;
  const headers = new Headers(fetchInit.headers);
  if (fetchInit.body && !(fetchInit.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const devHost = getDevHost();
  if (devHost && import.meta.env.DEV) {
    headers.set("X-Dev-Host", devHost);
  }
  if (isNativeApp()) {
    headers.set("X-TrainEngine-Client", "native");
    const token = getNativeAuthToken();
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  const url = resolveApiUrl(path, { forcePlatformOrigin });
  const res = await fetch(url, {
    ...fetchInit,
    headers,
    credentials: isNativeApp() ? "omit" : "include",
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const msg =
      (data as { error?: string } | null)?.error || `Request failed (${res.status})`;
    throw new ApiError(res.status, msg, data);
  }
  return data as T;
}
