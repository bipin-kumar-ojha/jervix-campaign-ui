/**
 * Centralized API configuration and authenticated fetch utilities.
 */

export const USE_MOCK = String(import.meta.env.VITE_USE_MOCK || "").toLowerCase() === "true";

function resolveApiOrigin(): string {
  const base = import.meta.env.VITE_API_BASE_URL;
  if (typeof base === "string" && base.trim().length > 0) {
    return base.trim().replace(/\/+$/, "");
  }

  const versioned = import.meta.env.VITE_API_URL;
  if (typeof versioned === "string" && versioned.trim().length > 0) {
    return versioned
      .trim()
      .replace(/\/+$/, "")
      .replace(/\/api(\/v1)?$/i, "");
  }

  return "https://mailapi.jervix.com";
}

export const API_ORIGIN = resolveApiOrigin();
export const API_V1_URL = `${API_ORIGIN}/api/v1`;

export const SESSION_STORAGE_KEY = "jervix_campaign_session_v1";
export const AUTH_CHANGE_EVENT = "jervix-campaign-auth-changed";
export const SUBSCRIPTION_REQUIRED_EVENT = "jervix-subscription-required";

export class SubscriptionRequiredError extends Error {
  status = 402;
  code = "SUBSCRIPTION_REQUIRED";

  constructor(message = "Active JervixMail Pro subscription required to perform this action.") {
    super(message);
    this.name = "SubscriptionRequiredError";
  }
}

export function isSubscriptionRequiredError(err: unknown): err is SubscriptionRequiredError {
  if (err instanceof SubscriptionRequiredError) return true;
  if (!err || typeof err !== "object") return false;
  const rec = err as { status?: unknown; code?: unknown };
  return rec.status === 402 || rec.code === "SUBSCRIPTION_REQUIRED";
}

export function notifySubscriptionRequired(message: string) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<{ message: string }>(SUBSCRIPTION_REQUIRED_EVENT, {
        detail: { message },
      })
    );
  }
}

export function notifyAuthChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  }
}

export function getStoredSessionRaw(): { raw: string; persistent: boolean } | null {
  if (typeof window === "undefined") return null;
  try {
    const localRaw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (localRaw) return { raw: localRaw, persistent: true };
    const sessionRaw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (sessionRaw) return { raw: sessionRaw, persistent: false };
    return null;
  } catch {
    return null;
  }
}

export function getStoredToken(): string | null {
  const stored = getStoredSessionRaw();
  if (!stored) return null;
  try {
    const parsed = JSON.parse(stored.raw) as { token?: string | null };
    return typeof parsed?.token === "string" && parsed.token ? parsed.token : null;
  } catch {
    return null;
  }
}

export function clearStoredSession() {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    notifyAuthChange();
  }
}

export function extractApiError(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }

  const record = payload as Record<string, unknown>;
  if (Array.isArray(record.errors) && record.errors.length > 0) {
    const first = record.errors[0] as Record<string, unknown> | undefined;
    if (first && typeof first.msg === "string" && first.msg.trim()) {
      return first.msg.trim();
    }
    if (first && typeof first.message === "string" && first.message.trim()) {
      return first.message.trim();
    }
  }

  if (typeof record.message === "string" && record.message.trim().length > 0) {
    return record.message.trim();
  }

  if (typeof record.error === "string" && record.error.trim().length > 0) {
    return record.error.trim();
  }

  return fallback;
}

export interface ApiResponse {
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
  errorMessage: string | null;
}

export async function apiRequest(
  path: string,
  init: RequestInit = {},
  options: { auth?: boolean } = {}
): Promise<ApiResponse> {
  const useAuth = options.auth !== false;
  const headers = new Headers(init.headers);

  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (useAuth) {
    const token = getStoredToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}${path}`, {
      ...init,
      credentials: "include",
      headers,
    });
  } catch {
    throw new Error(
      `Unable to reach the API server at ${API_ORIGIN}. Verify the server is running or enable VITE_USE_MOCK=true for offline testing.`
    );
  }

  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;

  if (useAuth && response.status === 401) {
    clearStoredSession();
    throw new Error("Session expired or unauthorized. Please sign in again.");
  }

  if (response.status === 402) {
    const code = typeof data?.code === "string" ? data.code : "";
    const message = extractApiError(
      data,
      "Active JervixMail Pro subscription (₹499/month + 18% GST) is required to continue."
    );
    if (!code || code === "SUBSCRIPTION_REQUIRED") {
      notifySubscriptionRequired(message);
      throw new SubscriptionRequiredError(message);
    }
  }

  return {
    ok: response.ok,
    status: response.status,
    data: data || {},
    errorMessage: response.ok
      ? null
      : extractApiError(data, `Request failed with status ${response.status}.`),
  };
}

export async function waitMock(ms = 240): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}
