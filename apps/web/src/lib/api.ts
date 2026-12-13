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
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const devHost = getDevHost();
  if (devHost && import.meta.env.DEV) {
    headers.set("X-Dev-Host", devHost);
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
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
