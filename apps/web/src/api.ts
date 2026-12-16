export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, body: unknown) {
    super(`API ${status}`);
    this.status = status;
    this.body = body;
  }
}

export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("content-type", "application/json");
  const res = await fetch(path, { ...init, headers, credentials: "same-origin" });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    // Login 401 = wrong password; the /me probe 401 = not logged in (App redirects). Neither may reload.
    if (res.status === 401 && path !== "/api/auth/login" && path !== "/api/auth/me") {
      window.location.assign("/login");
    }
    throw new ApiError(res.status, body);
  }
  return body as T;
}

export function errorDetail(e: unknown): string {
  if (e instanceof ApiError && e.body && typeof e.body === "object") {
    const b = e.body as { message?: string; detail?: string; error?: string };
    return b.message ?? b.detail ?? b.error ?? "";
  }
  return e instanceof Error ? e.message : "";
}
