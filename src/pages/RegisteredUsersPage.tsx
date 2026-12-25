import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Info,
  LayoutGrid,
  List,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import {
  getRegisteredUsers,
  isProtectedSuperAdmin,
  updateUserApprovalStatus,
  type AuthUser,
} from "../services/authApi";
import { formatShortDate } from "../utils/csvParser";
import "./RegisteredUsersPage.scss";

type FilterTab = "all" | "pending" | "approved" | "rejected";
type LayoutMode = "table" | "cards";
type ApprovalState = "pending" | "approved" | "rejected";

function getApprovalState(user: AuthUser): ApprovalState {
  const s = (user.approvalStatus || "approved").toLowerCase();
  if (s === "pending") return "pending";
  if (s === "rejected") return "rejected";
  return "approved";
}

function getInitials(name: string, email: string): string {
  const source = (name || email || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function RegisteredUsersPage() {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [storageMode, setStorageMode] = useState<"api" | "local">("api");
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("table");
  const [search, setSearch] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 4000);
  };

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await getRegisteredUsers();
      setUsers(result.users);
      setStorageMode(result.storageMode);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load registered users."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    users.forEach((u) => {
      const st = getApprovalState(u);
      if (st === "pending") pending += 1;
      else if (st === "rejected") rejected += 1;
      else approved += 1;
    });
    return { total: users.length, pending, approved, rejected };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const st = getApprovalState(u);
      const matchesTab = activeTab === "all" || st === activeTab;
      const matchesSearch =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.companyName.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q);
      return matchesTab && matchesSearch;
    });
  }, [users, activeTab, search]);

  const handleStatusChange = async (
    target: AuthUser,
    nextStatus: ApprovalState
  ) => {
    if (isProtectedSuperAdmin(target)) {
      setError(
        "Super Admin account is protected and cannot be modified, rejected, or deleted."
      );
      return;
    }
    setUpdatingId(target.id);
    setError(null);
    try {
      const res = await updateUserApprovalStatus(target.id, nextStatus, target);
      setStorageMode(res.storageMode);
      setUsers((prev) =>
        prev.map((item) =>
          item.id === target.id || item.email === target.email ? res.user : item
        )
      );
      const label =
        nextStatus === "approved"
          ? "approved"
          : nextStatus === "rejected"
            ? "rejected"
            : "moved back to pending review";
      showToast(`${target.name} has been ${label}.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update account status."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <main className="ru-page">
      {/* Open Ambient Header */}
      <section className="ec-hero">
        <div className="ec-shell">
          <div className="ec-hero__top">
            <div className="ec-hero__copy">
              <div className="ec-hero__pill">
                <span className="ec-hero__dot" />
                Account Access &amp; Approvals
              </div>
              <h1>
                Registered <span>Users</span>
              </h1>
              <p>
                View every account registered on JervixMail, review pending requests, and
                approve or reject workspace access anytime.
              </p>
            </div>

            <div className="ec-hero__actions">
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={() => void loadUsers()}
                disabled={loading}
              >
                <RefreshCw size={14} />
                <span>{loading ? "Refreshing..." : "Refresh"}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {storageMode === "local" && (
        <div className="ru-notice" role="status">
          <Info size={15} />
          <span>
            Showing locally saved accounts until <code>GET /api/v1/auth/users</code> is
            live on the backend.
          </span>
        </div>
      )}

      {toast && (
        <div
          className="ec-banner ec-banner--success"
          role="status"
          style={{
            width: "min(calc(100% - clamp(1.5rem, 4vw, 3.5rem)), 1340px)",
            margin: "1rem auto 0",
          }}
        >
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {error && (
        <div
          className="ec-banner ec-banner--error"
          role="alert"
          style={{
            width: "min(calc(100% - clamp(1.5rem, 4vw, 3.5rem)), 1340px)",
            margin: "1rem auto 0",
          }}
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {/* 4 Clickable Summary KPI Cards */}
      <section className="ru-kpi-grid" aria-label="Registered user metrics">
        <button
          type="button"
          className={`ru-kpi${activeTab === "all" ? " is-selected" : ""}`}
          onClick={() => setActiveTab("all")}
        >
          <div className="ru-kpi__top">
            <span className="ru-kpi__icon">
              <Users size={16} />
            </span>
            <span className="ru-kpi__tag">All</span>
          </div>
          <span className="ru-kpi__label">Total Users</span>
          <strong className="ru-kpi__value">{loading ? "—" : counts.total}</strong>
          <span className="ru-kpi__caption">Registered accounts</span>
        </button>

        <button
          type="button"
          className={`ru-kpi ru-kpi--amber${activeTab === "pending" ? " is-selected" : ""}`}
          onClick={() => setActiveTab("pending")}
        >
          <div className="ru-kpi__top">
            <span className="ru-kpi__icon ru-kpi__icon--amber">
              <Clock size={16} />
            </span>
            {counts.pending > 0 ? (
              <span className="ru-kpi__tag ru-kpi__tag--warn">Needs review</span>
            ) : (
              <span className="ru-kpi__tag">Clear</span>
            )}
          </div>
          <span className="ru-kpi__label">Pending Review</span>
          <strong className="ru-kpi__value">{loading ? "—" : counts.pending}</strong>
          <span className="ru-kpi__caption">Awaiting approval</span>
        </button>

        <button
          type="button"
          className={`ru-kpi ru-kpi--emerald${activeTab === "approved" ? " is-selected" : ""}`}
          onClick={() => setActiveTab("approved")}
        >
          <div className="ru-kpi__top">
            <span className="ru-kpi__icon ru-kpi__icon--emerald">
              <ShieldCheck size={16} />
            </span>
            <span className="ru-kpi__tag">Active</span>
          </div>
          <span className="ru-kpi__label">Approved</span>
          <strong className="ru-kpi__value">{loading ? "—" : counts.approved}</strong>
          <span className="ru-kpi__caption">Can sign in</span>
        </button>

        <button
          type="button"
          className={`ru-kpi ru-kpi--rose${activeTab === "rejected" ? " is-selected" : ""}`}
          onClick={() => setActiveTab("rejected")}
        >
          <div className="ru-kpi__top">
            <span className="ru-kpi__icon ru-kpi__icon--rose">
              <XCircle size={16} />
            </span>
            <span className="ru-kpi__tag">Blocked</span>
          </div>
          <span className="ru-kpi__label">Rejected</span>
          <strong className="ru-kpi__value">{loading ? "—" : counts.rejected}</strong>
          <span className="ru-kpi__caption">Access declined</span>
        </button>
      </section>

      {/* Main Clean Structured Panel */}
      <div className="ru-shell">
        <section className="ru-panel">
          <div className="ru-toolbar">
            <div className="ru-tabs" role="tablist" aria-label="Filter users by status">
              <button
                type="button"
                className={`ru-tab${activeTab === "all" ? " is-active" : ""}`}
                onClick={() => setActiveTab("all")}
              >
                All <span className="ru-tab__count">{counts.total}</span>
              </button>
              <button
                type="button"
                className={`ru-tab${activeTab === "pending" ? " is-active" : ""}`}
                onClick={() => setActiveTab("pending")}
              >
                Pending <span className="ru-tab__count">{counts.pending}</span>
              </button>
              <button
                type="button"
                className={`ru-tab${activeTab === "approved" ? " is-active" : ""}`}
                onClick={() => setActiveTab("approved")}
              >
                Approved <span className="ru-tab__count">{counts.approved}</span>
              </button>
              <button
                type="button"
                className={`ru-tab${activeTab === "rejected" ? " is-active" : ""}`}
                onClick={() => setActiveTab("rejected")}
              >
                Rejected <span className="ru-tab__count">{counts.rejected}</span>
              </button>
            </div>

            <div className="ru-controls">
              <div className="ru-search-wrap">
                <Search size={14} />
                <input
                  type="search"
                  placeholder="Search name, email, company..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label="Search registered users"
                />
              </div>

              <div className="ru-view-toggle" role="tablist" aria-label="Layout mode">
                <button
                  type="button"
                  className={layoutMode === "table" ? "is-active" : ""}
                  onClick={() => setLayoutMode("table")}
                  title="Table view"
                >
                  <List size={14} />
                </button>
                <button
                  type="button"
                  className={layoutMode === "cards" ? "is-active" : ""}
                  onClick={() => setLayoutMode("cards")}
                  title="Cards view"
                >
                  <LayoutGrid size={14} />
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="ru-skel-list" aria-busy="true">
              {Array.from({ length: 5 }).map((_, i) => (
                <div className="ru-skel" key={i} />
              ))}
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="ru-empty">
              <span className="ru-empty__icon">
                <Users size={22} />
              </span>
              <h3>{users.length === 0 ? "No registered users yet" : "No matching users"}</h3>
              <p>
                {users.length === 0
                  ? "New accounts registered through the signup page will appear here."
                  : "Try clearing search or switching the status tab."}
              </p>
            </div>
          ) : layoutMode === "table" ? (
            <div className="ru-table-wrap">
              <table className="ru-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Plan Validity</th>
                    <th>Registered</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const st = getApprovalState(u);
                    const isProtected = isProtectedSuperAdmin(u);
                    const busy = updatingId === u.id;
                    return (
                      <tr key={u.id || u.email}>
                        <td>
                          <div className="ru-user-cell">
                            <span className="ru-avatar">{getInitials(u.name, u.email)}</span>
                            <div className="ru-user-meta">
                              <strong>{u.name}</strong>
                              <span>{u.companyName || "Workspace"}</span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <a className="ru-email-link" href={`mailto:${u.email}`}>
                            {u.email}
                          </a>
                        </td>
                        <td>
                          <span
                            className={`ru-role-chip${isProtected ? " ru-role-chip--superadmin" : ""}`}
                          >
                            {isProtected ? "Super Admin" : u.role || "owner"}
                          </span>
                        </td>
                        <td>
                          <span className={`ru-status ru-status--${st}`}>
                            {st === "pending"
                              ? "Pending"
                              : st === "rejected"
                                ? "Rejected"
                                : "Approved"}
                          </span>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          {isProtected ? (
                            <span style={{ color: "#0f766e", fontSize: "0.78rem", fontWeight: 700 }}>
                              Exempt
                            </span>
                          ) : u.hasActiveSubscription ? (
                            <div style={{ display: "grid", gap: "0.1rem" }}>
                              <span style={{ color: "#047857", fontSize: "0.78rem", fontWeight: 700 }}>
                                {u.plan === "pro_499" ? "Pro Active" : "Active"}
                              </span>
                              {u.planValidTill && (
                                <small style={{ color: "#64748b", fontSize: "0.7rem" }}>
                                  Till {formatShortDate(u.planValidTill)}
                                </small>
                              )}
                            </div>
                          ) : u.planValidTill ? (
                            <div style={{ display: "grid", gap: "0.1rem" }}>
                              <span style={{ color: "#be123c", fontSize: "0.78rem", fontWeight: 700 }}>
                                Expired
                              </span>
                              <small style={{ color: "#64748b", fontSize: "0.7rem" }}>
                                {formatShortDate(u.planValidTill)}
                              </small>
                            </div>
                          ) : (
                            <span style={{ color: "#94a3b8", fontSize: "0.78rem" }}>
                              Unpaid
                            </span>
                          )}
                        </td>
                        <td style={{ color: "#64748b", whiteSpace: "nowrap" }}>
                          {u.createdAt ? formatShortDate(u.createdAt) : "—"}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          {isProtected ? (
                            <span
                              className="ru-protected-badge"
                              title="Super Admin cannot be updated, rejected, or deleted"
                            >
                              <Lock size={12} />
                              <span>Protected</span>
                            </span>
                          ) : (
                            <div className="ru-actions">
                              {st !== "approved" && (
                                <button
                                  type="button"
                                  className="ru-act-btn ru-act-btn--approve"
                                  disabled={busy}
                                  onClick={() => void handleStatusChange(u, "approved")}
                                >
                                  <CheckCircle2 size={13} />
                                  <span>Approve</span>
                                </button>
                              )}
                              {st !== "rejected" && (
                                <button
                                  type="button"
                                  className="ru-act-btn ru-act-btn--reject"
                                  disabled={busy}
                                  onClick={() => void handleStatusChange(u, "rejected")}
                                >
                                  <XCircle size={13} />
                                  <span>Reject</span>
                                </button>
                              )}
                              {st !== "pending" && (
                                <button
                                  type="button"
                                  className="ru-act-btn ru-act-btn--ghost"
                                  disabled={busy}
                                  onClick={() => void handleStatusChange(u, "pending")}
                                  title="Move back to pending review"
                                >
                                  <RotateCcw size={12} />
                                  <span>Pending</span>
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ru-card-grid">
              {filteredUsers.map((u) => {
                const st = getApprovalState(u);
                const isProtected = isProtectedSuperAdmin(u);
                const busy = updatingId === u.id;
                return (
                  <article className="ru-card" key={u.id || u.email}>
                    <div className="ru-card__head">
                      <div className="ru-user-cell">
                        <span className="ru-avatar">{getInitials(u.name, u.email)}</span>
                        <div className="ru-user-meta">
                          <strong>{u.name}</strong>
                          <span>{u.companyName || "Workspace"}</span>
                        </div>
                      </div>
                      <span className={`ru-status ru-status--${st}`}>
                        {st === "pending"
                          ? "Pending"
                          : st === "rejected"
                            ? "Rejected"
                            : "Approved"}
                      </span>
                    </div>

                    <div className="ru-card__meta">
                      <div className="ru-card__meta-row">
                        <span>Email</span>
                        <a className="ru-email-link" href={`mailto:${u.email}`}>
                          {u.email}
                        </a>
                      </div>
                      <div className="ru-card__meta-row">
                        <span>Role</span>
                        <span
                          className={`ru-role-chip${isProtected ? " ru-role-chip--superadmin" : ""}`}
                        >
                          {isProtected ? "Super Admin" : u.role || "owner"}
                        </span>
                      </div>
                      <div className="ru-card__meta-row">
                        <span>Plan</span>
                        <strong>
                          {isProtected
                            ? "Exempt"
                            : u.hasActiveSubscription
                              ? u.planValidTill
                                ? `Active till ${formatShortDate(u.planValidTill)}`
                                : "Active"
                              : u.planValidTill
                                ? `Expired (${formatShortDate(u.planValidTill)})`
                                : "Unpaid"}
                        </strong>
                      </div>
                      <div className="ru-card__meta-row">
                        <span>Registered</span>
                        <strong>{u.createdAt ? formatShortDate(u.createdAt) : "—"}</strong>
                      </div>
                    </div>

                    <div className="ru-card__foot">
                      {isProtected ? (
                        <span
                          className="ru-protected-badge"
                          title="Super Admin cannot be updated, rejected, or deleted"
                        >
                          <Lock size={12} />
                          <span>Protected</span>
                        </span>
                      ) : (
                        <>
                          {st !== "approved" && (
                            <button
                              type="button"
                              className="ru-act-btn ru-act-btn--approve"
                              disabled={busy}
                              onClick={() => void handleStatusChange(u, "approved")}
                            >
                              <CheckCircle2 size={13} />
                              <span>Approve</span>
                            </button>
                          )}
                          {st !== "rejected" && (
                            <button
                              type="button"
                              className="ru-act-btn ru-act-btn--reject"
                              disabled={busy}
                              onClick={() => void handleStatusChange(u, "rejected")}
                            >
                              <XCircle size={13} />
                              <span>Reject</span>
                            </button>
                          )}
                          {st !== "pending" && (
                            <button
                              type="button"
                              className="ru-act-btn ru-act-btn--ghost"
                              disabled={busy}
                              onClick={() => void handleStatusChange(u, "pending")}
                            >
                              <RotateCcw size={12} />
                              <span>Pending</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
