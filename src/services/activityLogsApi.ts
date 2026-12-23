import { apiRequest, USE_MOCK, waitMock } from "./httpClient";

export type ActivityLogStatus = "success" | "failure" | "blocked";

export type ActivityLogCategory =
  | "auth"
  | "admin"
  | "campaign"
  | "lead"
  | "group"
  | "template"
  | "follow_up"
  | "webhook"
  | "system";

export interface ActivityLogEntry {
  id: string;
  _id: string;
  user: string | null;
  organizationId: string | null;
  userEmail: string;
  userName: string;
  userRole: string;
  isSuperAdmin: boolean;
  action: string;
  category: ActivityLogCategory;
  status: ActivityLogStatus;
  resource: string;
  resourceId: string | null;
  description: string;
  method: string;
  path: string;
  statusCode: number | null;
  requestId: string;
  metadata: Record<string, unknown> | null;
  ip: string;
  userAgent: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ActivityLogsSummary {
  total: number;
  success: number;
  failure: number;
  blocked: number;
  loginFailed: number;
  loginSuccess: number;
}

export interface ActivityLogsPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ActivityLogsResponse {
  success: boolean;
  logs: ActivityLogEntry[];
  data: ActivityLogEntry[];
  summary: ActivityLogsSummary;
  pagination: ActivityLogsPagination;
}

export interface ActivityLogFilters {
  page?: number;
  limit?: number;
  status?: "all" | ActivityLogStatus;
  category?: "all" | ActivityLogCategory;
  action?: string;
  email?: string;
  organizationId?: string;
  userId?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
}

export const ACTIVITY_LOG_CATEGORIES: { value: ActivityLogCategory; label: string }[] = [
  { value: "auth", label: "Auth" },
  { value: "admin", label: "Admin" },
  { value: "campaign", label: "Campaign" },
  { value: "lead", label: "Lead / Contact" },
  { value: "group", label: "Group" },
  { value: "template", label: "Template" },
  { value: "follow_up", label: "Follow-Up" },
  { value: "webhook", label: "Webhook" },
  { value: "system", label: "System" },
];

export const ACTIVITY_LOG_STATUSES: { value: "all" | ActivityLogStatus; label: string }[] = [
  { value: "all", label: "All" },
  { value: "success", label: "Success" },
  { value: "failure", label: "Failure" },
  { value: "blocked", label: "Blocked" },
];

export class ActivityLogsApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ActivityLogsApiError";
    this.status = status;
  }
}

const VALID_STATUSES = new Set<ActivityLogStatus>(["success", "failure", "blocked"]);
const VALID_CATEGORIES = new Set<ActivityLogCategory>([
  "auth",
  "admin",
  "campaign",
  "lead",
  "group",
  "template",
  "follow_up",
  "webhook",
  "system",
]);

function pickStr(obj: Record<string, unknown>, key: string, fallback = ""): string {
  const val = obj[key];
  return typeof val === "string" ? val : fallback;
}

function pickNullableStr(obj: Record<string, unknown>, key: string): string | null {
  const val = obj[key];
  if (typeof val === "string" && val.trim().length > 0) return val;
  return null;
}

function pickNum(obj: Record<string, unknown>, key: string, fallback = 0): number {
  const val = obj[key];
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function normalizeEntry(raw: Record<string, unknown>, index: number): ActivityLogEntry {
  const rawId = pickStr(raw, "id") || pickStr(raw, "_id") || `log-${index}`;
  const rawStatus = pickStr(raw, "status", "success").toLowerCase() as ActivityLogStatus;
  const rawCategory = pickStr(raw, "category", "system").toLowerCase() as ActivityLogCategory;
  const rawStatusCode = raw.statusCode;
  const statusCode =
    typeof rawStatusCode === "number" && Number.isFinite(rawStatusCode)
      ? rawStatusCode
      : null;

  const rawMeta = raw.metadata;
  const metadata =
    rawMeta && typeof rawMeta === "object" && !Array.isArray(rawMeta)
      ? (rawMeta as Record<string, unknown>)
      : null;

  return {
    id: rawId,
    _id: pickStr(raw, "_id") || rawId,
    user: pickNullableStr(raw, "user"),
    organizationId: pickNullableStr(raw, "organizationId"),
    userEmail: pickStr(raw, "userEmail"),
    userName: pickStr(raw, "userName"),
    userRole: pickStr(raw, "userRole"),
    isSuperAdmin: raw.isSuperAdmin === true,
    action: pickStr(raw, "action", "UNKNOWN"),
    category: VALID_CATEGORIES.has(rawCategory) ? rawCategory : "system",
    status: VALID_STATUSES.has(rawStatus) ? rawStatus : "success",
    resource: pickStr(raw, "resource"),
    resourceId: pickNullableStr(raw, "resourceId"),
    description: pickStr(raw, "description"),
    method: pickStr(raw, "method").toUpperCase(),
    path: pickStr(raw, "path"),
    statusCode,
    requestId: pickStr(raw, "requestId"),
    metadata,
    ip: pickStr(raw, "ip"),
    userAgent: pickStr(raw, "userAgent"),
    createdAt: pickNullableStr(raw, "createdAt"),
    updatedAt: pickNullableStr(raw, "updatedAt"),
  };
}

function buildQueryString(filters?: ActivityLogFilters): string {
  if (!filters) return "";
  const params = new URLSearchParams();

  const setIfPresent = (key: string, val: string | number | undefined) => {
    if (val === undefined || val === null) return;
    const str = String(val).trim();
    if (!str || str.toLowerCase() === "all") return;
    params.set(key, str);
  };

  setIfPresent("page", filters.page ?? 1);
  setIfPresent("limit", Math.min(200, Math.max(1, filters.limit ?? 50)));
  setIfPresent("status", filters.status);
  setIfPresent("category", filters.category);
  setIfPresent("action", filters.action);
  setIfPresent("email", filters.email);
  setIfPresent("organizationId", filters.organizationId);
  setIfPresent("userId", filters.userId);
  setIfPresent("search", filters.search);
  setIfPresent("startDate", filters.startDate);
  setIfPresent("endDate", filters.endDate);

  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

function parseLogsResponse(payload: Record<string, unknown>, fallbackPage: number, fallbackLimit: number): ActivityLogsResponse {
  const rawLogsCandidate =
    (Array.isArray(payload.logs) && payload.logs) ||
    (Array.isArray(payload.data) && payload.data) ||
    [];
  const logs = rawLogsCandidate
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item))
    .map(normalizeEntry);

  const rawSummary =
    payload.summary && typeof payload.summary === "object" && !Array.isArray(payload.summary)
      ? (payload.summary as Record<string, unknown>)
      : {};

  const rawPagination =
    payload.pagination && typeof payload.pagination === "object" && !Array.isArray(payload.pagination)
      ? (payload.pagination as Record<string, unknown>)
      : {};

  const total = pickNum(rawPagination, "total", logs.length);
  const limit = Math.max(1, pickNum(rawPagination, "limit", fallbackLimit));
  const totalPages = Math.max(1, pickNum(rawPagination, "totalPages", Math.ceil(total / limit) || 1));

  return {
    success: payload.success !== false,
    logs,
    data: logs,
    summary: {
      total: pickNum(rawSummary, "total", total),
      success: pickNum(rawSummary, "success", 0),
      failure: pickNum(rawSummary, "failure", 0),
      blocked: pickNum(rawSummary, "blocked", 0),
      loginFailed: pickNum(rawSummary, "loginFailed", 0),
      loginSuccess: pickNum(rawSummary, "loginSuccess", 0),
    },
    pagination: {
      page: Math.max(1, pickNum(rawPagination, "page", fallbackPage)),
      limit,
      total,
      totalPages,
    },
  };
}

export async function getActivityLogs(
  filters?: ActivityLogFilters
): Promise<ActivityLogsResponse> {
  const page = filters?.page ?? 1;
  const limit = Math.min(200, Math.max(1, filters?.limit ?? 50));

  if (USE_MOCK) {
    await waitMock(220);
    return {
      success: true,
      logs: [],
      data: [],
      summary: {
        total: 0,
        success: 0,
        failure: 0,
        blocked: 0,
        loginFailed: 0,
        loginSuccess: 0,
      },
      pagination: { page, limit, total: 0, totalPages: 1 },
    };
  }

  const qs = buildQueryString({ ...filters, page, limit });
  const endpoints = [`/api/v1/admin/logs${qs}`, `/api/v1/auth/logs${qs}`];

  for (let i = 0; i < endpoints.length; i += 1) {
    const res = await apiRequest(endpoints[i], { method: "GET" });
    if (res.ok) {
      return parseLogsResponse(res.data, page, limit);
    }

    if ((res.status === 404 || res.status === 405) && i < endpoints.length - 1) {
      continue;
    }

    if (res.status === 401) {
      throw new ActivityLogsApiError(
        res.errorMessage || "Your session has expired. Please sign in again.",
        401
      );
    }
    if (res.status === 403) {
      throw new ActivityLogsApiError(
        res.errorMessage || "Access denied. Only the Super Admin can view activity logs.",
        403
      );
    }
    if (res.status === 400) {
      throw new ActivityLogsApiError(
        res.errorMessage || "Invalid filter parameters. Please check your date range or filters.",
        400
      );
    }

    throw new ActivityLogsApiError(
      res.errorMessage || "Unable to load activity logs right now. Please try again.",
      res.status || 0
    );
  }

  throw new ActivityLogsApiError("Unable to reach the activity logs endpoint.", 0);
}
