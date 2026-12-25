import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Eye,
  FileText,
  Flame,
  IndianRupee,
  Info,
  LayoutGrid,
  List,
  Lock,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  getRegisteredUsers,
  isProtectedSuperAdmin,
  updateUserApprovalStatus,
  type AdminUsersSummary,
  type AuthUser,
} from "../services/authApi";
import { formatShortDate } from "../utils/csvParser";
import GstInvoiceModal from "../components/Billing/GstInvoiceModal";
import {
  isInvoiceEligibleStatus,
  type GstInvoiceData,
} from "../utils/gstInvoice";
import "./RegisteredUsersPage.scss";

type FilterTab = "all" | "pending" | "approved" | "rejected" | "active_sub" | "expired_sub";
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

function formatINR(value: number): string {
  const num = Number(value || 0);
  const hasDecimals = Math.abs(num - Math.round(num)) > 0.001;
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatPaiseExact(paise: number): string {
  return `₹${((Number.isFinite(paise) ? paise : 0) / 100).toFixed(2)}`;
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })}, ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function isExpiredSub(u: AuthUser): boolean {
  if (isProtectedSuperAdmin(u) || u.hasActiveSubscription) return false;
  return Boolean(u.planValidTill || u.subscriptionStatus === "expired");
}

function getPayStatusBucket(status?: string): "paid" | "failed" | "pending" {
  const s = (status || "").toLowerCase();
  if (s === "paid" || s === "captured" || s === "success" || s === "completed") return "paid";
  if (s === "failed" || s === "cancelled" || s === "error") return "failed";
  return "pending";
}

function CopyableCode({
  value,
  copiedKey,
  onCopy,
}: {
  value?: string | null;
  copiedKey: string | null;
  onCopy: (v: string) => void;
}) {
  if (!value) return <span className="ru-muted">—</span>;
  return (
    <span className="ru-copy-code">
      <code title={value}>{value}</code>
      <button
        type="button"
        onClick={() => onCopy(value)}
        title="Copy"
        aria-label={`Copy ${value}`}
      >
        {copiedKey === value ? <Check size={12} /> : <Copy size={12} />}
      </button>
    </span>
  );
}

function UserDetailsDrawer({
  user,
  onClose,
  onOpenInvoice,
}: {
  user: AuthUser;
  onClose: () => void;
  onOpenInvoice: (invoice: GstInvoiceData) => void;
}) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const isProtected = isProtectedSuperAdmin(user);
  const payments = user.payments || [];
  const ps = user.paymentSummary;

  const handleCopy = (val: string) => {
    navigator.clipboard?.writeText(val).catch(() => null);
    setCopiedKey(val);
    window.setTimeout(() => setCopiedKey((c) => (c === val ? null : c)), 1400);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="ru-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ru-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ru-drawer-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ru-drawer__head">
          <div className="ru-drawer__head-left">
            <span className="ru-avatar ru-avatar--lg">
              {getInitials(user.name, user.email)}
            </span>
            <div>
              <div className="ru-drawer__title-row">
                <h2 id="ru-drawer-title">{user.name}</h2>
                <span
                  className={`ru-role-chip${isProtected ? " ru-role-chip--superadmin" : ""}`}
                >
                  {isProtected ? "Super Admin" : user.role || "owner"}
                </span>
              </div>
              <p className="ru-drawer__sub">
                {user.companyName || "Workspace"} · {user.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="ru-drawer__close"
            onClick={onClose}
            aria-label="Close user details"
          >
            <X size={16} />
          </button>
        </div>

        <div className="ru-drawer__body">
          {/* Section 1: Account Details */}
          <section className="ru-dsec">
            <h3>Account Details</h3>
            <dl className="ru-dgrid">
              <div>
                <dt>User ID</dt>
                <dd>
                  <CopyableCode value={user.id} copiedKey={copiedKey} onCopy={handleCopy} />
                </dd>
              </div>
              <div>
                <dt>Organization ID</dt>
                <dd>
                  <CopyableCode
                    value={user.organizationId}
                    copiedKey={copiedKey}
                    onCopy={handleCopy}
                  />
                </dd>
              </div>
              <div>
                <dt>Active Status</dt>
                <dd>
                  <span
                    className={`ru-mini-pill${
                      user.isActive === false ? " is-danger" : " is-ok"
                    }`}
                  >
                    {user.isActive === false ? "Disabled" : "Active"}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Approval Status</dt>
                <dd>
                  <span className={`ru-status ru-status--${getApprovalState(user)}`}>
                    {getApprovalState(user).charAt(0).toUpperCase() +
                      getApprovalState(user).slice(1)}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Default Sender Name</dt>
                <dd>{user.defaultSenderName || "—"}</dd>
              </div>
              <div>
                <dt>Default Sender Email</dt>
                <dd>{user.defaultSenderEmail || "—"}</dd>
              </div>
              <div>
                <dt>Signed Up</dt>
                <dd>{formatDateTime(user.createdAt)}</dd>
              </div>
              <div>
                <dt>Last Login</dt>
                <dd>{formatDateTime(user.lastLoginAt)}</dd>
              </div>
              <div>
                <dt>Approved At</dt>
                <dd>{formatDateTime(user.approvedAt)}</dd>
              </div>
              <div>
                <dt>Approved By</dt>
                <dd>{user.approvedBy || "—"}</dd>
              </div>
              <div>
                <dt>Updated At</dt>
                <dd>{formatDateTime(user.updatedAt)}</dd>
              </div>
            </dl>
          </section>

          {/* Section 2: Subscription, Warm-up & Razorpay Details */}
          <section className="ru-dsec">
            <h3>Subscription &amp; Razorpay Details</h3>
            <dl className="ru-dgrid">
              <div>
                <dt>Plan</dt>
                <dd>
                  {isProtected
                    ? "Platform Owner · Always Active"
                    : user.plan || "pro_499"}
                </dd>
              </div>
              <div>
                <dt>Subscription Status</dt>
                <dd>
                  {isProtected ? (
                    <span className="ru-mini-pill is-ok">Always Active</span>
                  ) : user.hasActiveSubscription ? (
                    <span className="ru-mini-pill is-ok">
                      {user.subscriptionStatus || "Active"}
                    </span>
                  ) : isExpiredSub(user) ? (
                    <span className="ru-mini-pill is-danger">
                      {user.subscriptionStatus || "Expired"}
                    </span>
                  ) : (
                    <span className="ru-mini-pill">
                      {user.subscriptionStatus || "Unpaid"}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Plan Started</dt>
                <dd>{isProtected ? "—" : formatDateTime(user.planStartedAt)}</dd>
              </div>
              <div>
                <dt>Plan Valid Till</dt>
                <dd>{isProtected ? "No expiry" : formatDateTime(user.planValidTill)}</dd>
              </div>
              <div>
                <dt>Warm-up Limit</dt>
                <dd>
                  {isProtected ? (
                    "None (Global access)"
                  ) : user.isWarmup ? (
                    <span className="ru-warmup-badge">
                      <Flame size={11} />
                      Warm-up {user.warmupDailyLimit || 20}/day
                      {user.warmupDays ? ` (${user.warmupDays}d)` : ""}
                    </span>
                  ) : (
                    "Completed / Standard"
                  )}
                </dd>
              </div>
              <div>
                <dt>Warm-up Ends At</dt>
                <dd>{isProtected ? "—" : formatDateTime(user.warmupEndsAt)}</dd>
              </div>
              <div>
                <dt>Razorpay Customer ID</dt>
                <dd>
                  <CopyableCode
                    value={user.razorpayCustomerId}
                    copiedKey={copiedKey}
                    onCopy={handleCopy}
                  />
                </dd>
              </div>
              <div>
                <dt>Razorpay Order ID</dt>
                <dd>
                  <CopyableCode
                    value={user.razorpayOrderId}
                    copiedKey={copiedKey}
                    onCopy={handleCopy}
                  />
                </dd>
              </div>
              <div>
                <dt>Razorpay Payment ID</dt>
                <dd>
                  <CopyableCode
                    value={user.razorpayPaymentId}
                    copiedKey={copiedKey}
                    onCopy={handleCopy}
                  />
                </dd>
              </div>
            </dl>
          </section>

          {/* Section 3: Payment History Table */}
          <section className="ru-dsec">
            <div className="ru-dsec__head">
              <h3>Payment History</h3>
              {ps && (
                <span className="ru-dsec__meta">
                  {formatINR(ps.totalAmountPaidINR)} total · {ps.paidCount} paid ·{" "}
                  {ps.failedCount} failed ({ps.totalPayments} total)
                </span>
              )}
            </div>

            {payments.length === 0 ? (
              <div className="ru-dempty">
                <Receipt size={18} />
                <span>No Razorpay transactions recorded for this account yet.</span>
              </div>
            ) : (
              <div className="ru-dtable-wrap">
                <table className="ru-dtable">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Order / Payment ID</th>
                      <th>Amount</th>
                      <th>Method</th>
                      <th>Status</th>
                      <th>Validity Window</th>
                      <th style={{ textAlign: "right" }}>Invoice</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => {
                      const bucket = getPayStatusBucket(p.status);
                      return (
                        <tr key={p.id}>
                          <td className="ru-nowrap">
                            {formatDateTime(p.paidAt || p.createdAt)}
                          </td>
                          <td>
                            <div className="ru-id-stack">
                              <CopyableCode
                                value={p.orderId}
                                copiedKey={copiedKey}
                                onCopy={handleCopy}
                              />
                              {p.paymentId && (
                                <CopyableCode
                                  value={p.paymentId}
                                  copiedKey={copiedKey}
                                  onCopy={handleCopy}
                                />
                              )}
                            </div>
                          </td>
                          <td className="ru-nowrap">
                            <strong>{formatPaiseExact(p.amount || 0)}</strong>
                            {(p.gstAmount ?? 0) > 0 && (
                              <small className="ru-subline ru-subline--muted">
                                {formatPaiseExact(
                                  p.baseAmount ?? Math.max(0, (p.amount || 0) - (p.gstAmount || 0))
                                )}{" "}
                                + {formatPaiseExact(p.gstAmount || 0)} GST (
                                {p.gstRatePercent || 18}%)
                              </small>
                            )}
                          </td>
                          <td style={{ textTransform: "capitalize" }}>
                            {p.method || "—"}
                          </td>
                          <td>
                            <span
                              className={`ru-mini-pill${
                                bucket === "paid"
                                  ? " is-ok"
                                  : bucket === "failed"
                                    ? " is-danger"
                                    : " is-warn"
                              }`}
                            >
                              {p.status}
                            </span>
                            {p.failureReason && (
                              <small className="ru-fail-note">{p.failureReason}</small>
                            )}
                          </td>
                          <td className="ru-nowrap">
                            {p.planStartedAt || p.planValidTill
                              ? `${p.planStartedAt ? formatShortDate(p.planStartedAt) : "—"} → ${
                                  p.planValidTill ? formatShortDate(p.planValidTill) : "—"
                                }`
                              : "—"}
                          </td>
                          <td style={{ textAlign: "right" }}>
                            {isInvoiceEligibleStatus(p.status) ? (
                              <button
                                type="button"
                                className="ru-act-btn ru-act-btn--view"
                                onClick={() =>
                                  onOpenInvoice({
                                    orderId: p.orderId,
                                    paymentId: p.paymentId,
                                    plan: p.plan,
                                    status: p.status,
                                    method: p.method,
                                    paidAt: p.paidAt,
                                    createdAt: p.createdAt,
                                    planStartedAt: p.planStartedAt,
                                    planValidTill: p.planValidTill,
                                    amountPaise: p.amount || 0,
                                    baseAmountPaise: p.baseAmount,
                                    gstRatePercent: p.gstRatePercent,
                                    gstAmountPaise: p.gstAmount,
                                    currency: p.currency,
                                    customerName: user.name,
                                    customerCompany: user.companyName,
                                    customerEmail: user.email,
                                  })
                                }
                              >
                                <FileText size={12} />
                                <span>Invoice</span>
                              </button>
                            ) : (
                              <span className="ru-muted">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

const EMPTY_SUMMARY: AdminUsersSummary = {
  totalUsers: 0,
  pendingApproval: 0,
  approvedUsers: 0,
  rejectedUsers: 0,
  activeSubscriptions: 0,
  expiredSubscriptions: 0,
  totalRevenuePaise: 0,
  totalRevenueINR: 0,
};

export default function RegisteredUsersPage() {
  const { user: currentUser } = useAuth();
  const isSuperAdmin = currentUser?.isSuperAdmin === true;

  const [users, setUsers] = useState<AuthUser[]>([]);
  const [summary, setSummary] = useState<AdminUsersSummary>(EMPTY_SUMMARY);
  const [storageMode, setStorageMode] = useState<"api" | "local">("api");
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [layoutMode, setLayoutMode] = useState<LayoutMode>("table");
  const [search, setSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState<AuthUser | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<GstInvoiceData | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 4000);
  };

  const loadUsers = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const result = await getRegisteredUsers();
      setUsers(result.users);
      setSummary(result.summary);
      setStorageMode(result.storageMode);
      setSelectedUser((cur) =>
        cur
          ? result.users.find((u) => u.id === cur.id || u.email === cur.email) || cur
          : null
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load registered users."
      );
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    void loadUsers();
  }, [isSuperAdmin, loadUsers]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let activeSub = 0;
    let expiredSub = 0;
    users.forEach((u) => {
      const st = getApprovalState(u);
      if (st === "pending") pending += 1;
      else if (st === "rejected") rejected += 1;
      else approved += 1;

      if (!isProtectedSuperAdmin(u)) {
        if (u.hasActiveSubscription) activeSub += 1;
        else if (isExpiredSub(u)) expiredSub += 1;
      }
    });
    return { total: users.length, pending, approved, rejected, activeSub, expiredSub };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const st = getApprovalState(u);
      const matchesTab =
        activeTab === "all"
          ? true
          : activeTab === "active_sub"
            ? !isProtectedSuperAdmin(u) && Boolean(u.hasActiveSubscription)
            : activeTab === "expired_sub"
              ? isExpiredSub(u)
              : st === activeTab;
      const matchesSearch =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.companyName.toLowerCase().includes(q) ||
        (u.organizationId || "").toLowerCase().includes(q) ||
        (u.defaultSenderEmail || "").toLowerCase().includes(q) ||
        (u.razorpayPaymentId || "").toLowerCase().includes(q) ||
        (u.razorpayOrderId || "").toLowerCase().includes(q) ||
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
          item.id === target.id || item.email === target.email
            ? { ...item, ...res.user, approvalStatus: nextStatus }
            : item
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

  if (!isSuperAdmin) {
    return (
      <main className="ru-page">
        <div
          className="ru-empty"
          style={{
            margin: "2.5rem auto",
            maxWidth: 460,
            background: "#f8fafc",
            border: "1px dashed #cbd5e1",
            borderRadius: 16,
            padding: "2.5rem 1.5rem",
          }}
        >
          <span
            className="ru-empty__icon"
            style={{ background: "#fff1f2", color: "#be123c" }}
          >
            <Lock size={22} />
          </span>
          <h3>Super Admin Access Required</h3>
          <p>
            The Registered Users dashboard is restricted strictly to the platform Super
            Admin account.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="ru-page">
      {/* Open Ambient Header */}
      <section className="ec-hero">
        <div className="ec-shell">
          <div className="ec-hero__top">
            <div className="ec-hero__copy">
              <div className="ec-hero__pill">
                <span className="ec-hero__dot" />
                Super Admin Console
              </div>
              <h1>
                Registered <span>Users &amp; Subscriptions</span>
              </h1>
              <p>
                Review account approvals, monitor Pro subscriptions &amp; 2-day warm-up
                limits, inspect Razorpay IDs, and view each workspace&rsquo;s full payment history.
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
            Showing locally saved accounts until <code>GET /api/v1/admin/users</code> is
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

      {/* 5 Clickable Summary KPI Cards from API summary */}
      <section className="ru-kpi-grid" aria-label="Registered user and revenue metrics">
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
          <strong className="ru-kpi__value">{loading ? "—" : summary.totalUsers}</strong>
          <span className="ru-kpi__caption">
            {summary.approvedUsers} approved · {summary.rejectedUsers} rejected
          </span>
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
            {summary.pendingApproval > 0 ? (
              <span className="ru-kpi__tag ru-kpi__tag--warn">Needs review</span>
            ) : (
              <span className="ru-kpi__tag">Clear</span>
            )}
          </div>
          <span className="ru-kpi__label">Pending Approval</span>
          <strong className="ru-kpi__value">
            {loading ? "—" : summary.pendingApproval}
          </strong>
          <span className="ru-kpi__caption">Awaiting review</span>
        </button>

        <button
          type="button"
          className={`ru-kpi ru-kpi--emerald${activeTab === "active_sub" ? " is-selected" : ""}`}
          onClick={() => setActiveTab("active_sub")}
        >
          <div className="ru-kpi__top">
            <span className="ru-kpi__icon ru-kpi__icon--emerald">
              <ShieldCheck size={16} />
            </span>
            <span className="ru-kpi__tag">Pro</span>
          </div>
          <span className="ru-kpi__label">Active Subscriptions</span>
          <strong className="ru-kpi__value">
            {loading ? "—" : summary.activeSubscriptions}
          </strong>
          <span className="ru-kpi__caption">Paid &amp; active</span>
        </button>

        <button
          type="button"
          className={`ru-kpi ru-kpi--rose${activeTab === "expired_sub" ? " is-selected" : ""}`}
          onClick={() => setActiveTab("expired_sub")}
        >
          <div className="ru-kpi__top">
            <span className="ru-kpi__icon ru-kpi__icon--rose">
              <XCircle size={16} />
            </span>
            <span className="ru-kpi__tag">Renewal</span>
          </div>
          <span className="ru-kpi__label">Expired</span>
          <strong className="ru-kpi__value">
            {loading ? "—" : summary.expiredSubscriptions}
          </strong>
          <span className="ru-kpi__caption">Plan lapsed</span>
        </button>

        <div className="ru-kpi ru-kpi--revenue" aria-label="Total Revenue">
          <div className="ru-kpi__top">
            <span className="ru-kpi__icon ru-kpi__icon--teal">
              <IndianRupee size={16} />
            </span>
            <span className="ru-kpi__tag ru-kpi__tag--teal">Revenue</span>
          </div>
          <span className="ru-kpi__label">Total Revenue</span>
          <strong className="ru-kpi__value">
            {loading ? "—" : formatINR(summary.totalRevenueINR)}
          </strong>
          <span className="ru-kpi__caption">Collected via Razorpay</span>
        </div>
      </section>

      {/* Main Clean Structured Panel */}
      <div className="ru-shell">
        <section className="ru-panel">
          <div className="ru-toolbar">
            <div className="ru-tabs" role="tablist" aria-label="Filter users">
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
              <button
                type="button"
                className={`ru-tab${activeTab === "active_sub" ? " is-active" : ""}`}
                onClick={() => setActiveTab("active_sub")}
              >
                Active Subs <span className="ru-tab__count">{counts.activeSub}</span>
              </button>
              <button
                type="button"
                className={`ru-tab${activeTab === "expired_sub" ? " is-active" : ""}`}
                onClick={() => setActiveTab("expired_sub")}
              >
                Expired <span className="ru-tab__count">{counts.expiredSub}</span>
              </button>
            </div>

            <div className="ru-controls">
              <div className="ru-search-wrap">
                <Search size={14} />
                <input
                  type="search"
                  placeholder="Search user, email, org, payment ID..."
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
                    <th>Account &amp; Sender</th>
                    <th>Approval</th>
                    <th>Plan &amp; Validity</th>
                    <th>Payments</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const st = getApprovalState(u);
                    const isProtected = isProtectedSuperAdmin(u);
                    const busy = updatingId === u.id;
                    const ps = u.paymentSummary;
                    const lastPay = ps?.lastPayment || u.payments?.[0] || null;
                    return (
                      <tr key={u.id || u.email}>
                        <td>
                          <div className="ru-user-cell">
                            <span className="ru-avatar">{getInitials(u.name, u.email)}</span>
                            <div className="ru-user-meta">
                              <div className="ru-user-title">
                                <strong>{u.name}</strong>
                                <span
                                  className={`ru-role-chip${
                                    isProtected ? " ru-role-chip--superadmin" : ""
                                  }`}
                                >
                                  {isProtected ? "Super Admin" : u.role || "owner"}
                                </span>
                              </div>
                              <a className="ru-email-link" href={`mailto:${u.email}`}>
                                {u.email}
                              </a>
                              <small className="ru-subline">
                                {u.companyName || "Workspace"}
                                {u.organizationId ? ` · Org ${u.organizationId.slice(-6)}` : ""}
                                {u.defaultSenderEmail
                                  ? ` · Sender: ${u.defaultSenderEmail}`
                                  : ""}
                              </small>
                              <small className="ru-subline ru-subline--muted">
                                Joined {u.createdAt ? formatShortDate(u.createdAt) : "—"} ·
                                Last login {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "—"}
                              </small>
                            </div>
                          </div>
                        </td>

                        <td>
                          <span className={`ru-status ru-status--${st}`}>
                            {st === "pending"
                              ? "Pending"
                              : st === "rejected"
                                ? "Rejected"
                                : "Approved"}
                          </span>
                          {u.approvedAt && (
                            <small className="ru-subline ru-subline--muted">
                              {formatShortDate(u.approvedAt)}
                            </small>
                          )}
                        </td>

                        <td>
                          {isProtected ? (
                            <div className="ru-plan-cell">
                              <span className="ru-mini-pill is-ok">
                                Platform Owner · Always Active
                              </span>
                            </div>
                          ) : (
                            <div className="ru-plan-cell">
                              <div className="ru-plan-cell__top">
                                <strong>{u.plan || "pro_499"}</strong>
                                <span
                                  className={`ru-mini-pill${
                                    u.hasActiveSubscription
                                      ? " is-ok"
                                      : isExpiredSub(u)
                                        ? " is-danger"
                                        : ""
                                  }`}
                                >
                                  {u.hasActiveSubscription
                                    ? u.subscriptionStatus || "Active"
                                    : isExpiredSub(u)
                                      ? "Expired"
                                      : u.subscriptionStatus || "Unpaid"}
                                </span>
                              </div>
                              {(u.planStartedAt || u.planValidTill) && (
                                <small className="ru-subline ru-subline--muted">
                                  {u.planStartedAt ? formatShortDate(u.planStartedAt) : "—"} →{" "}
                                  {u.planValidTill ? formatShortDate(u.planValidTill) : "—"}
                                </small>
                              )}
                              {u.isWarmup && (
                                <span className="ru-warmup-badge">
                                  <Flame size={11} />
                                  Warm-up {u.warmupDailyLimit || 20}/day
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td>
                          {isProtected ? (
                            <span className="ru-muted">Exempt</span>
                          ) : ps && ps.totalPayments > 0 ? (
                            <div className="ru-pay-cell">
                              <strong>
                                {formatINR(ps.totalAmountPaidINR)} · {ps.paidCount} paid
                              </strong>
                              {lastPay && (
                                <small className="ru-subline ru-subline--muted">
                                  Last: {lastPay.status}
                                  {lastPay.method ? ` · ${lastPay.method}` : ""}
                                </small>
                              )}
                            </div>
                          ) : (
                            <span className="ru-muted">₹0 · 0 paid</span>
                          )}
                        </td>

                        <td style={{ textAlign: "right" }}>
                          <div className="ru-actions">
                            <button
                              type="button"
                              className="ru-act-btn ru-act-btn--view"
                              onClick={() => setSelectedUser(u)}
                            >
                              <Eye size={13} />
                              <span>View Details</span>
                            </button>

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
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ru-cards-grid">
              {filteredUsers.map((u) => {
                const st = getApprovalState(u);
                const isProtected = isProtectedSuperAdmin(u);
                const busy = updatingId === u.id;
                const ps = u.paymentSummary;
                const lastPay = ps?.lastPayment || u.payments?.[0] || null;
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
                        <span>Sender</span>
                        <strong>{u.defaultSenderEmail || "—"}</strong>
                      </div>
                      <div className="ru-card__meta-row">
                        <span>Plan</span>
                        <strong>
                          {isProtected
                            ? "Platform Owner · Always Active"
                            : u.hasActiveSubscription
                              ? `${u.plan || "pro_499"} · till ${
                                  u.planValidTill ? formatShortDate(u.planValidTill) : "—"
                                }`
                              : isExpiredSub(u)
                                ? `Expired (${formatShortDate(u.planValidTill || "")})`
                                : "Unpaid"}
                        </strong>
                      </div>
                      {!isProtected && u.isWarmup && (
                        <div className="ru-card__meta-row">
                          <span>Limit</span>
                          <span className="ru-warmup-badge">
                            <Flame size={11} />
                            Warm-up {u.warmupDailyLimit || 20}/day
                          </span>
                        </div>
                      )}
                      <div className="ru-card__meta-row">
                        <span>Payments</span>
                        <strong>
                          {isProtected ? (
                            "Exempt"
                          ) : (
                            <>
                              <CreditCard
                                size={12}
                                style={{
                                  display: "inline",
                                  marginRight: 4,
                                  verticalAlign: "-2px",
                                }}
                              />
                              {formatINR(ps?.totalAmountPaidINR || 0)} · {ps?.paidCount || 0}{" "}
                              paid
                              {lastPay?.method ? ` (${lastPay.method})` : ""}
                            </>
                          )}
                        </strong>
                      </div>
                      <div className="ru-card__meta-row">
                        <span>Last Login</span>
                        <strong>
                          {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "—"}
                        </strong>
                      </div>
                    </div>

                    <div className="ru-card__foot">
                      <button
                        type="button"
                        className="ru-act-btn ru-act-btn--view"
                        onClick={() => setSelectedUser(u)}
                      >
                        <Eye size={13} />
                        <span>View Details</span>
                      </button>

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

      {selectedUser && (
        <UserDetailsDrawer
          user={selectedUser}
          onClose={() => setSelectedUser(null)}
          onOpenInvoice={(inv) => setActiveInvoice(inv)}
        />
      )}

      {activeInvoice && (
        <GstInvoiceModal
          invoice={activeInvoice}
          onClose={() => setActiveInvoice(null)}
        />
      )}
    </main>
  );
}
