import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Lock,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  ACTIVITY_LOG_CATEGORIES,
  ACTIVITY_LOG_STATUSES,
  ActivityLogsApiError,
  getActivityLogs,
  type ActivityLogCategory,
  type ActivityLogEntry,
  type ActivityLogStatus,
  type ActivityLogsPagination,
  type ActivityLogsSummary,
} from "../services/activityLogsApi";
import "./ActivityLogsPage.scss";

const EMPTY_SUMMARY: ActivityLogsSummary = {
  total: 0,
  success: 0,
  failure: 0,
  blocked: 0,
  loginFailed: 0,
  loginSuccess: 0,
};

const EMPTY_PAGINATION: ActivityLogsPagination = {
  page: 1,
  limit: 50,
  total: 0,
  totalPages: 1,
};

function formatDateTimeParts(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: "—", time: "" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: iso, time: "" };
  return {
    date: d.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    time: d.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
  };
}

function getReqTone(statusCode: number | null): string {
  if (statusCode === null) return "";
  if (statusCode >= 500) return "al-req--err";
  if (statusCode === 401 || statusCode === 403 || statusCode === 429) return "al-req--warn";
  if (statusCode >= 400) return "al-req--err";
  return "al-req--ok";
}

function LogDetailDrawer({
  entry,
  onClose,
}: {
  entry: ActivityLogEntry;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const dt = formatDateTimeParts(entry.createdAt);
  const metadataJson = entry.metadata ? JSON.stringify(entry.metadata, null, 2) : null;

  const handleCopyJson = async () => {
    if (!metadataJson) return;
    try {
      await navigator.clipboard.writeText(metadataJson);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <>
      <div className="al-drawer-backdrop" role="presentation" onClick={onClose} />
      <aside
        className="al-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="al-drawer-title"
      >
        <div className="al-drawer__head">
          <div>
            <span className={`al-status al-status--${entry.status}`}>
              {entry.status}
            </span>
            <h2 id="al-drawer-title">{entry.action}</h2>
            <span style={{ fontSize: "0.74rem", color: "#64748b" }}>
              {dt.date} {dt.time && `· ${dt.time}`}
            </span>
          </div>
          <button
            type="button"
            className="al-drawer__close"
            onClick={onClose}
            aria-label="Close detail drawer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="al-drawer__body">
          {entry.description && <p className="al-drawer__desc">{entry.description}</p>}

          <dl className="al-detail-grid">
            <div className="al-detail-full">
              <dt>Request Path</dt>
              <dd className="al-mono">
                {entry.method || "—"} {entry.path || "—"}
                {entry.statusCode !== null ? ` (${entry.statusCode})` : ""}
              </dd>
            </div>

            <div>
              <dt>Category</dt>
              <dd>{entry.category.replace("_", " ")}</dd>
            </div>

            <div>
              <dt>IP Address</dt>
              <dd className="al-mono">{entry.ip || "—"}</dd>
            </div>

            <div>
              <dt>User</dt>
              <dd>
                {entry.userName || "—"}
                {entry.userEmail ? ` (${entry.userEmail})` : ""}
              </dd>
            </div>

            <div>
              <dt>Role</dt>
              <dd>
                {entry.isSuperAdmin ? "Super Admin" : entry.userRole || "—"}
              </dd>
            </div>

            <div>
              <dt>User ID</dt>
              <dd className="al-mono">{entry.user || "—"}</dd>
            </div>

            <div>
              <dt>Organization ID</dt>
              <dd className="al-mono">{entry.organizationId || "—"}</dd>
            </div>

            <div>
              <dt>Resource</dt>
              <dd>{entry.resource || "—"}</dd>
            </div>

            <div>
              <dt>Resource ID</dt>
              <dd className="al-mono">{entry.resourceId || "—"}</dd>
            </div>

            <div className="al-detail-full">
              <dt>Request ID</dt>
              <dd className="al-mono">{entry.requestId || "—"}</dd>
            </div>

            <div className="al-detail-full">
              <dt>User Agent</dt>
              <dd className="al-mono" style={{ color: "#475569" }}>
                {entry.userAgent || "—"}
              </dd>
            </div>
          </dl>

          {metadataJson && (
            <div className="al-meta-box">
              <div className="al-meta-box__head">
                <span>Metadata (Redacted)</span>
                <button
                  type="button"
                  className="al-tool-btn"
                  onClick={() => void handleCopyJson()}
                >
                  {copied ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copied ? "Copied" : "Copy JSON"}</span>
                </button>
              </div>
              <pre className="al-json">{metadataJson}</pre>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

export default function ActivityLogsPage() {
  const { user } = useAuth();
  const isAuthorized = user?.isSuperAdmin === true;

  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [summary, setSummary] = useState<ActivityLogsSummary>(EMPTY_SUMMARY);
  const [pagination, setPagination] = useState<ActivityLogsPagination>(EMPTY_PAGINATION);

  const [statusFilter, setStatusFilter] = useState<"all" | ActivityLogStatus>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | ActivityLogCategory>("all");
  const [actionFilter, setActionFilter] = useState<string>("");
  const [searchInput, setSearchInput] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [page, setPage] = useState<number>(1);
  const limit = 50;

  const [loading, setLoading] = useState<boolean>(isAuthorized);
  const [error, setError] = useState<{ message: string; status: number } | null>(null);
  const [selectedLog, setSelectedLog] = useState<ActivityLogEntry | null>(null);

  // Debounce search input & reset to page 1 when search changes
  useEffect(() => {
    const next = searchInput.trim();
    if (next === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(next);
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput, debouncedSearch]);

  const fetchLogs = useCallback(async () => {
    if (!isAuthorized) return;
    setLoading(true);
    setError(null);
    try {
      const result = await getActivityLogs({
        page,
        limit,
        status: statusFilter,
        category: categoryFilter,
        action: actionFilter || undefined,
        search: debouncedSearch || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
      });
      setLogs(result.logs);
      setSummary(result.summary);
      setPagination(result.pagination);
    } catch (err) {
      if (err instanceof ActivityLogsApiError) {
        setError({ message: err.message, status: err.status });
      } else {
        setError({
          message: err instanceof Error ? err.message : "Unable to load activity logs.",
          status: 0,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [
    isAuthorized,
    page,
    limit,
    statusFilter,
    categoryFilter,
    actionFilter,
    debouncedSearch,
    startDate,
    endDate,
  ]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const handleStatusChange = (next: "all" | ActivityLogStatus) => {
    setStatusFilter(next);
    setActionFilter("");
    setPage(1);
  };

  const handleActionFilter = (nextAction: string) => {
    setActionFilter(nextAction);
    setStatusFilter("all");
    setPage(1);
  };

  const handleCategoryChange = (next: "all" | ActivityLogCategory) => {
    setCategoryFilter(next);
    setPage(1);
  };

  const handleStartDateChange = (val: string) => {
    setStartDate(val);
    setPage(1);
  };

  const handleEndDateChange = (val: string) => {
    setEndDate(val);
    setPage(1);
  };

  const handleResetFilters = () => {
    setStatusFilter("all");
    setCategoryFilter("all");
    setActionFilter("");
    setSearchInput("");
    setDebouncedSearch("");
    setStartDate("");
    setEndDate("");
    setPage(1);
  };

  const hasActiveFilters =
    statusFilter !== "all" ||
    categoryFilter !== "all" ||
    Boolean(actionFilter) ||
    Boolean(searchInput.trim()) ||
    Boolean(startDate) ||
    Boolean(endDate);

  // Strict guard: never render logs UI or call API for non-superadmin users
  if (!isAuthorized) {
    return (
      <main className="al-page">
        <div className="al-shell" style={{ paddingTop: "2.5rem" }}>
          <section className="al-panel">
            <div className="al-state">
              <span className="al-state__icon al-state__icon--lock">
                <Lock size={22} />
              </span>
              <h3>Super Admin Access Only</h3>
              <p>
                Activity logs contain security and workspace audit events and are
                restricted strictly to the Super Admin account.
              </p>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="al-page">
      {/* Open Ambient Header */}
      <section className="ec-hero">
        <div className="ec-shell">
          <div className="ec-hero__top">
            <div className="ec-hero__copy">
              <div className="ec-hero__pill">
                <span className="ec-hero__dot" />
                Super Admin Security &amp; Audit
              </div>
              <h1>
                Activity <span>Logs</span>
              </h1>
              <p>
                Track logins, failed attempts, blocked requests, approvals, campaigns, and
                system events across every workspace in real time.
              </p>
            </div>

            <div className="ec-hero__actions">
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={() => void fetchLogs()}
                disabled={loading}
              >
                <RefreshCw size={14} className={loading ? "al-spin" : ""} />
                <span>{loading ? "Refreshing..." : "Refresh"}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 5 Clickable KPI Summary Cards (summary ignores active status/action filter) */}
      <section className="al-kpi-grid" aria-label="Activity log summary metrics">
        <button
          type="button"
          className={`al-kpi${statusFilter === "all" && !actionFilter ? " is-selected" : ""}`}
          onClick={() => {
            setStatusFilter("all");
            setActionFilter("");
            setPage(1);
          }}
        >
          <div className="al-kpi__top">
            <span className="al-kpi__icon">
              <Activity size={15} />
            </span>
          </div>
          <span className="al-kpi__label">Total Events</span>
          <strong className="al-kpi__value">{summary.total.toLocaleString()}</strong>
          <span className="al-kpi__caption">All tracked activity</span>
        </button>

        <button
          type="button"
          className={`al-kpi al-kpi--emerald${actionFilter === "LOGIN_SUCCESS" ? " is-selected" : ""}`}
          onClick={() => handleActionFilter("LOGIN_SUCCESS")}
        >
          <div className="al-kpi__top">
            <span className="al-kpi__icon al-kpi__icon--emerald">
              <ShieldCheck size={15} />
            </span>
          </div>
          <span className="al-kpi__label">Login Success</span>
          <strong className="al-kpi__value">{summary.loginSuccess.toLocaleString()}</strong>
          <span className="al-kpi__caption">Filter LOGIN_SUCCESS</span>
        </button>

        <button
          type="button"
          className={`al-kpi al-kpi--rose${actionFilter === "LOGIN_FAILED" ? " is-selected" : ""}`}
          onClick={() => handleActionFilter("LOGIN_FAILED")}
        >
          <div className="al-kpi__top">
            <span className="al-kpi__icon al-kpi__icon--rose">
              <ShieldAlert size={15} />
            </span>
          </div>
          <span className="al-kpi__label">Login Failed</span>
          <strong className="al-kpi__value">{summary.loginFailed.toLocaleString()}</strong>
          <span className="al-kpi__caption">Filter LOGIN_FAILED</span>
        </button>

        <button
          type="button"
          className={`al-kpi al-kpi--amber${statusFilter === "blocked" ? " is-selected" : ""}`}
          onClick={() => handleStatusChange("blocked")}
        >
          <div className="al-kpi__top">
            <span className="al-kpi__icon al-kpi__icon--amber">
              <AlertTriangle size={15} />
            </span>
          </div>
          <span className="al-kpi__label">Blocked</span>
          <strong className="al-kpi__value">{summary.blocked.toLocaleString()}</strong>
          <span className="al-kpi__caption">Rate-limited or denied</span>
        </button>

        <button
          type="button"
          className={`al-kpi al-kpi--rose${statusFilter === "failure" ? " is-selected" : ""}`}
          onClick={() => handleStatusChange("failure")}
        >
          <div className="al-kpi__top">
            <span className="al-kpi__icon al-kpi__icon--red">
              <XCircle size={15} />
            </span>
          </div>
          <span className="al-kpi__label">Failures</span>
          <strong className="al-kpi__value">{summary.failure.toLocaleString()}</strong>
          <span className="al-kpi__caption">All failed requests</span>
        </button>
      </section>

      {/* Main Panel */}
      <div className="al-shell">
        <section className="al-panel">
          <div className="al-toolbar">
            <div className="al-toolbar__row">
              <div className="al-pills" role="tablist" aria-label="Filter by status">
                {ACTIVITY_LOG_STATUSES.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    className={`al-pill al-pill--${s.value}${
                      statusFilter === s.value && !actionFilter ? " is-active" : ""
                    }`}
                    onClick={() => handleStatusChange(s.value)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="al-controls">
                <div className="al-search-wrap">
                  <Search size={14} />
                  <input
                    type="search"
                    placeholder="Search action, email, IP, path..."
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    aria-label="Search activity logs"
                  />
                </div>

                <select
                  className="al-select"
                  value={categoryFilter}
                  onChange={(e) =>
                    handleCategoryChange(e.target.value as "all" | ActivityLogCategory)
                  }
                  aria-label="Filter by category"
                >
                  <option value="all">All Categories</option>
                  {ACTIVITY_LOG_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="al-toolbar__row">
              <div className="al-controls">
                <label className="al-date-group">
                  <span>From</span>
                  <input
                    type="date"
                    className="al-date"
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                  />
                </label>
                <label className="al-date-group">
                  <span>To</span>
                  <input
                    type="date"
                    className="al-date"
                    value={endDate}
                    onChange={(e) => handleEndDateChange(e.target.value)}
                  />
                </label>

                {actionFilter && (
                  <span className="al-action-chip">
                    <span>Action: {actionFilter}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setActionFilter("");
                        setPage(1);
                      }}
                      aria-label="Clear action filter"
                    >
                      <X size={12} />
                    </button>
                  </span>
                )}
              </div>

              <div className="al-controls">
                {hasActiveFilters && (
                  <button
                    type="button"
                    className="al-tool-btn"
                    onClick={handleResetFilters}
                  >
                    <RotateCcw size={13} />
                    <span>Reset filters</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {error ? (
            <div className="al-state" role="alert">
              <span className="al-state__icon al-state__icon--err">
                <AlertTriangle size={22} />
              </span>
              <h3>
                {error.status === 403
                  ? "Access Denied (403)"
                  : error.status === 401
                    ? "Authentication Required (401)"
                    : error.status === 400
                      ? "Invalid Filters (400)"
                      : "Could Not Load Logs"}
              </h3>
              <p>{error.message}</p>
              <button
                type="button"
                className="al-tool-btn"
                style={{ marginTop: "0.45rem" }}
                onClick={() => void fetchLogs()}
              >
                <RefreshCw size={13} />
                <span>Retry</span>
              </button>
            </div>
          ) : loading ? (
            <div className="al-skel-list" aria-busy="true">
              {Array.from({ length: 8 }).map((_, i) => (
                <div className="al-skel" key={i} />
              ))}
            </div>
          ) : logs.length === 0 ? (
            <div className="al-state">
              <span className="al-state__icon">
                <ScrollText size={22} />
              </span>
              <h3>No activity logs found</h3>
              <p>
                {hasActiveFilters
                  ? "Try clearing your search or widening the date range to see matching events."
                  : "Audit events will appear here automatically as users interact with the platform."}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  className="al-tool-btn"
                  style={{ marginTop: "0.4rem" }}
                  onClick={handleResetFilters}
                >
                  <RotateCcw size={13} />
                  <span>Reset filters</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="al-table-wrap">
                <table className="al-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Status</th>
                      <th>Action &amp; Description</th>
                      <th>User</th>
                      <th>Category</th>
                      <th>Request</th>
                      <th>IP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((entry) => {
                      const dt = formatDateTimeParts(entry.createdAt);
                      return (
                        <tr
                          key={entry.id}
                          onClick={() => setSelectedLog(entry)}
                          title="Click to view full log details"
                        >
                          <td className="al-time">
                            {dt.date}
                            {dt.time && <span>{dt.time}</span>}
                          </td>
                          <td>
                            <span className={`al-status al-status--${entry.status}`}>
                              {entry.status === "success" && <CheckCircle2 size={11} />}
                              {entry.status}
                            </span>
                          </td>
                          <td>
                            <div className="al-action-cell">
                              <code>{entry.action}</code>
                              {entry.description && <span>{entry.description}</span>}
                            </div>
                          </td>
                          <td>
                            <div className="al-user-cell">
                              <strong>{entry.userName || entry.userEmail || "System"}</strong>
                              {entry.userEmail && entry.userName && (
                                <span>{entry.userEmail}</span>
                              )}
                              {(entry.userRole || entry.isSuperAdmin) && (
                                <div className="al-user-role-row">
                                  <span
                                    className={`al-role-pill${
                                      entry.isSuperAdmin ? " al-role-pill--super" : ""
                                    }`}
                                  >
                                    {entry.isSuperAdmin ? "Super Admin" : entry.userRole}
                                  </span>
                                </div>
                              )}
                            </div>
                          </td>
                          <td>
                            <span className="al-cat-pill">
                              {entry.category.replace("_", " ")}
                            </span>
                          </td>
                          <td>
                            <span className={`al-req ${getReqTone(entry.statusCode)}`}>
                              <span>{entry.method || "—"}</span>
                              {entry.statusCode !== null && <span>{entry.statusCode}</span>}
                            </span>
                          </td>
                          <td className="al-ip">{entry.ip || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="al-pagination">
                <span className="al-pagination__info">
                  Page <strong>{pagination.page}</strong> of{" "}
                  <strong>{pagination.totalPages}</strong> ({pagination.total.toLocaleString()}{" "}
                  {pagination.total === 1 ? "log" : "logs"})
                </span>

                <div className="al-pagination__btns">
                  <button
                    type="button"
                    className="al-tool-btn"
                    disabled={pagination.page <= 1 || loading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} />
                    <span>Prev</span>
                  </button>
                  <button
                    type="button"
                    className="al-tool-btn"
                    disabled={pagination.page >= pagination.totalPages || loading}
                    onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
                  >
                    <span>Next</span>
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>

      {selectedLog && (
        <LogDetailDrawer
          entry={selectedLog}
          onClose={() => setSelectedLog(null)}
        />
      )}
    </main>
  );
}
