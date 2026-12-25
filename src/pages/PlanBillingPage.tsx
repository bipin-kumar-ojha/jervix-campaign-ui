import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  applyMockSubscriptionActivation,
  isSuperAdminAccount,
} from "../services/authApi";
import {
  createSubscriptionOrder,
  formatPaymentAmount,
  formatPlanName,
  getPaymentHistory,
  verifySubscriptionPayment,
  type PaymentHistoryRecord,
} from "../services/paymentsApi";
import { loadRazorpayScript } from "../utils/loadRazorpay";
import { USE_MOCK } from "../services/httpClient";
import "./PlanBillingPage.scss";

type PaymentFilter = "all" | "paid" | "pending" | "failed";

const PRO_FEATURES = [
  "Bulk email campaigns with real Brevo delivery sync",
  "Full responsive Template Library & HTML Studio",
  "Smart CSV import with free MX & duplicate checks",
  "Contact groups, bounce suppression & unsubscribe reasons",
  "Real-time open, click, bounce & delivery analytics",
  "Client follow-ups & outreach pipeline tracking",
] as const;

function formatDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })} · ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
}

function getStatusBucket(status: string): "paid" | "pending" | "failed" {
  const s = status.toLowerCase();
  if (s === "paid" || s === "captured" || s === "success" || s === "completed") {
    return "paid";
  }
  if (s === "failed" || s === "error" || s === "cancelled" || s === "expired") {
    return "failed";
  }
  return "pending";
}

function getDaysRemaining(validTill?: string): number | null {
  if (!validTill) return null;
  const end = new Date(validTill).getTime();
  if (Number.isNaN(end)) return null;
  return Math.max(0, Math.ceil((end - Date.now()) / (24 * 60 * 60 * 1000)));
}

export default function PlanBillingPage() {
  const { user, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [payments, setPayments] = useState<PaymentHistoryRecord[]>([]);
  const [storageMode, setStorageMode] = useState<"api" | "local" | "unavailable">("api");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<PaymentFilter>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const superAdmin = isSuperAdminAccount(user);
  const hasActive = superAdmin || Boolean(user?.hasActiveSubscription);
  const daysLeft = getDaysRemaining(user?.planValidTill);

  const loadData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const [historyRes] = await Promise.all([
        getPaymentHistory(),
        refreshProfile(),
      ]);
      setPayments(historyRes.payments);
      setStorageMode(historyRes.storageMode);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load billing details."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [refreshProfile]);

  useEffect(() => {
    void loadData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stats = useMemo(() => {
    const paid = payments.filter((p) => getStatusBucket(p.status) === "paid");
    const failed = payments.filter((p) => getStatusBucket(p.status) === "failed");
    const totalPaidPaise = paid.reduce((sum, p) => sum + p.amountPaise, 0);
    return {
      totalCount: payments.length,
      paidCount: paid.length,
      failedCount: failed.length,
      totalPaidPaise,
    };
  }, [payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((item) => {
      if (statusFilter !== "all" && getStatusBucket(item.status) !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.orderId.toLowerCase().includes(q) ||
        (item.paymentId || "").toLowerCase().includes(q) ||
        item.plan.toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q) ||
        (item.method || "").toLowerCase().includes(q) ||
        (item.failureReason || "").toLowerCase().includes(q)
      );
    });
  }, [payments, search, statusFilter]);

  const cyclePct = useMemo(() => {
    if (superAdmin) return 100;
    if (!hasActive || !user?.planStartedAt || !user?.planValidTill) return hasActive ? 100 : 0;
    const start = new Date(user.planStartedAt).getTime();
    const end = new Date(user.planValidTill).getTime();
    if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 100;
    const elapsed = Date.now() - start;
    return Math.min(100, Math.max(0, Math.round((elapsed / (end - start)) * 100)));
  }, [hasActive, superAdmin, user?.planStartedAt, user?.planValidTill]);

  const handleCopy = (value: string) => {
    navigator.clipboard?.writeText(value).catch(() => null);
    setCopiedId(value);
    window.setTimeout(() => {
      setCopiedId((cur) => (cur === value ? null : cur));
    }, 1500);
  };

  const handleExportCsv = () => {
    const header = [
      "Order ID",
      "Payment ID",
      "Plan",
      "Amount",
      "Currency",
      "Status",
      "Method",
      "Date",
      "Valid Till",
      "Failure Reason",
    ];
    const esc = (v: string) => `"${(v || "").replace(/"/g, '""')}"`;
    const rows = filtered.map((p) =>
      [
        p.orderId,
        p.paymentId || "",
        formatPlanName(p.plan),
        (p.amountPaise / 100).toFixed(2),
        p.currency,
        p.status,
        p.method || "",
        p.paidAt || p.createdAt,
        p.planValidTill || "",
        p.failureReason || "",
      ]
        .map(esc)
        .join(",")
    );
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `jervixmail-payment-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRenew = async () => {
    if (!user || paying || verifying) return;
    setError(null);
    setNotice(null);
    setPaying(true);

    try {
      const order = await createSubscriptionOrder();

      if (USE_MOCK) {
        setVerifying(true);
        const verified = await verifySubscriptionPayment({
          razorpay_order_id: order.orderId,
          razorpay_payment_id: `pay_mock_${Date.now()}`,
          razorpay_signature: "mock_signature",
        });
        applyMockSubscriptionActivation(verified);
        await loadData(true);
        setNotice(verified.message);
        return;
      }

      const RazorpayCtor = await loadRazorpayScript();

      const rzp = new RazorpayCtor({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.orderId,
        name: "JervixMail",
        description: "JervixMail Pro Plan (₹499/month)",
        image: `${window.location.origin}/assets/jervixMail-logo.png`,
        prefill: {
          name: user.name,
          email: user.email,
        },
        theme: { color: "#0d8a78" },
        modal: {
          ondismiss: () => setPaying(false),
        },
        handler: async (response) => {
          setVerifying(true);
          try {
            const verified = await verifySubscriptionPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            await loadData(true);
            setNotice(verified.message || "Payment verified! Plan updated.");
          } catch (verifyErr) {
            setError(
              verifyErr instanceof Error
                ? verifyErr.message
                : "Verification failed. Click Refresh to check status."
            );
          } finally {
            setVerifying(false);
            setPaying(false);
          }
        },
      });

      rzp.on("payment.failed", (failure) => {
        setError(
          failure?.error?.description ||
            failure?.error?.reason ||
            "Payment failed or was cancelled."
        );
        setPaying(false);
        setVerifying(false);
      });

      rzp.open();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to open Razorpay Checkout."
      );
      setPaying(false);
      setVerifying(false);
    }
  };

  return (
    <main className="pb-page">
      {/* Header */}
      <header className="pb-hero">
        <div>
          <span className="pb-eyebrow">
            <span className="pb-eyebrow__dot" />
            <span>Subscription &amp; Billing</span>
            {USE_MOCK && <span className="pb-mock-tag">Demo Mode</span>}
          </span>
          <h1>
            Plan Details &amp; <span>Payment History</span>
          </h1>
          <p>
            View your active JervixMail subscription, validity dates, included
            features, and every Razorpay transaction in one place.
          </p>
        </div>

        <div className="pb-hero__actions">
          <button
            type="button"
            className="pb-btn pb-btn--ghost"
            onClick={() => void loadData(true)}
            disabled={refreshing || loading}
          >
            <RefreshCw size={14} className={refreshing ? "pb-spin" : ""} />
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </button>

          {!superAdmin && (
            <button
              type="button"
              className="pb-btn pb-btn--primary"
              onClick={() => void handleRenew()}
              disabled={paying || verifying}
            >
              <CreditCard size={15} />
              <span>
                {verifying
                  ? "Verifying..."
                  : paying
                    ? "Opening Razorpay..."
                    : hasActive
                      ? "Renew Plan — ₹499/mo"
                      : "Activate Pro — ₹499/mo"}
              </span>
            </button>
          )}
        </div>
      </header>

      {notice && (
        <div className="ec-banner ec-banner--success" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {error && (
        <div className="ec-banner ec-banner--error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <section className="pb-kpi-grid" aria-label="Billing summary">
        <article className="pb-kpi">
          <span className="pb-kpi__icon pb-kpi__icon--teal">
            <ShieldCheck size={17} />
          </span>
          <div>
            <span>Current Plan</span>
            <strong>{superAdmin ? "Super Admin" : formatPlanName(user?.plan)}</strong>
            <small>{superAdmin ? "Unlimited workspace access" : "₹499 / month · pro_499"}</small>
          </div>
        </article>

        <article className="pb-kpi">
          <span className="pb-kpi__icon pb-kpi__icon--blue">
            <CalendarClock size={17} />
          </span>
          <div>
            <span>Plan Status</span>
            <strong className={hasActive ? "is-ok" : "is-warn"}>
              {superAdmin
                ? "Exempt (Active)"
                : hasActive
                  ? "Active"
                  : user?.subscriptionStatus
                    ? user.subscriptionStatus.charAt(0).toUpperCase() +
                      user.subscriptionStatus.slice(1)
                    : "Inactive"}
            </strong>
            <small>
              {superAdmin
                ? "Always active"
                : daysLeft !== null
                  ? `${daysLeft} day${daysLeft === 1 ? "" : "s"} remaining`
                  : "Activate to unlock sending"}
            </small>
          </div>
        </article>

        <article className="pb-kpi">
          <span className="pb-kpi__icon pb-kpi__icon--violet">
            <Receipt size={17} />
          </span>
          <div>
            <span>Total Paid</span>
            <strong>
              {loading ? "—" : formatPaymentAmount(stats.totalPaidPaise, "INR")}
            </strong>
            <small>
              {loading
                ? "Loading transactions..."
                : `${stats.paidCount} successful payment${stats.paidCount === 1 ? "" : "s"}`}
            </small>
          </div>
        </article>

        <article className="pb-kpi">
          <span className="pb-kpi__icon pb-kpi__icon--slate">
            <CreditCard size={17} />
          </span>
          <div>
            <span>Transactions</span>
            <strong>{loading ? "—" : stats.totalCount}</strong>
            <small>
              {loading
                ? "Checking..."
                : stats.failedCount > 0
                  ? `${stats.failedCount} failed / cancelled`
                  : "All payments healthy"}
            </small>
          </div>
        </article>
      </section>

      {/* Current Plan Details + Included Features */}
      <section className="pb-details-grid">
        <article className="pb-card">
          <div className="pb-card__head">
            <div>
              <span className="pb-kicker">Plan Details</span>
              <h2>{superAdmin ? "Super Admin Access" : "JervixMail Pro (₹499/month)"}</h2>
            </div>
            <span className={`pb-status-pill${hasActive ? " is-paid" : " is-failed"}`}>
              {superAdmin ? "Unlimited" : hasActive ? "Active" : "Inactive"}
            </span>
          </div>

          <div className="pb-meta-grid">
            <div>
              <span>Workspace</span>
              <strong>{user?.companyName || "—"}</strong>
            </div>
            <div>
              <span>Account Email</span>
              <strong>{user?.email || "—"}</strong>
            </div>
            <div>
              <span>Approval Status</span>
              <strong className="is-ok">
                {user?.approvalStatus
                  ? user.approvalStatus.charAt(0).toUpperCase() +
                    user.approvalStatus.slice(1)
                  : "Approved"}
              </strong>
            </div>
            <div>
              <span>Plan Code</span>
              <code>{superAdmin ? "super_admin" : user?.plan || "pro_499"}</code>
            </div>
            <div>
              <span>Started On</span>
              <strong>{superAdmin ? "Always active" : formatDate(user?.planStartedAt)}</strong>
            </div>
            <div>
              <span>Valid Till</span>
              <strong>{superAdmin ? "No expiry" : formatDate(user?.planValidTill)}</strong>
            </div>
          </div>

          {!superAdmin && hasActive && user?.planStartedAt && user?.planValidTill && (
            <div className="pb-cycle-wrap">
              <div className="pb-cycle-wrap__top">
                <span>Current 30-day billing cycle</span>
                <strong>
                  {daysLeft !== null ? `${daysLeft} days left` : `${cyclePct}% elapsed`}
                </strong>
              </div>
              <div className="pb-cycle-bar">
                <div style={{ width: `${cyclePct}%` }} />
              </div>
            </div>
          )}

          {!superAdmin && (
            <div className="pb-card__foot">
              <span className="pb-card__hint">
                Need the standalone checkout screen?{" "}
                <Link to="/billing">Open Payment Gate</Link>
              </span>
              <button
                type="button"
                className="pb-btn pb-btn--primary pb-btn--sm"
                onClick={() => navigate("/billing")}
              >
                {hasActive ? "Manage / Renew" : "Pay ₹499 / Month"}
              </button>
            </div>
          )}
        </article>

        <article className="pb-card">
          <div className="pb-card__head">
            <div>
              <span className="pb-kicker">
                <Sparkles size={12} /> Included Features
              </span>
              <h2>What&rsquo;s in your plan</h2>
            </div>
          </div>

          <ul className="pb-feature-list">
            {PRO_FEATURES.map((feat) => (
              <li key={feat}>
                <CheckCircle2 size={15} />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </article>
      </section>

      {/* Payment History Table */}
      <section className="pb-card" aria-label="Payment history">
        <div className="pb-card__head pb-card__head--wrap">
          <div>
            <span className="pb-kicker">Transactions</span>
            <h2>Payment History</h2>
          </div>

          <div className="pb-history-tools">
            <label className="pb-search">
              <Search size={14} />
              <input
                type="search"
                placeholder="Search order ID, payment ID, status..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>

            <div className="pb-filter-pills" role="tablist" aria-label="Filter payments">
              {(["all", "paid", "pending", "failed"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === tab}
                  className={statusFilter === tab ? "is-active" : ""}
                  onClick={() => setStatusFilter(tab)}
                >
                  {tab.charAt(0).toUpperCase() + tab.slice(1)}
                </button>
              ))}
            </div>

            {filtered.length > 0 && (
              <button
                type="button"
                className="pb-btn pb-btn--ghost pb-btn--sm"
                onClick={handleExportCsv}
              >
                <Download size={14} />
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="pb-empty">
            <RefreshCw size={18} className="pb-spin" />
            <p>Loading payment history...</p>
          </div>
        ) : storageMode === "unavailable" ? (
          <div className="pb-empty">
            <span className="pb-empty__icon">
              <Receipt size={22} />
            </span>
            <strong>Payment history API not connected yet</strong>
            <p>
              This page checks <code>GET /api/v1/payments/history</code>. Once your
              backend exposes that endpoint, every Razorpay order and receipt will
              appear here automatically.
            </p>
          </div>
        ) : payments.length === 0 ? (
          <div className="pb-empty">
            <span className="pb-empty__icon">
              <Receipt size={22} />
            </span>
            <strong>No payments recorded yet</strong>
            <p>
              {superAdmin
                ? "Super Admin workspaces are exempt from billing, so no charges are recorded."
                : "Your Razorpay payments, order IDs, and validity dates will show up here after checkout."}
            </p>
          </div>
        ) : (
          <div className="pb-table-wrap">
            <table className="pb-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Plan</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Method</th>
                  <th>Order / Payment ID</th>
                  <th>Valid Till</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="pb-table__empty">
                      No transactions match your search or status filter.
                    </td>
                  </tr>
                ) : (
                  filtered.map((pay) => {
                    const bucket = getStatusBucket(pay.status);
                    return (
                      <tr key={pay.id}>
                        <td className="pb-nowrap">
                          <span>{formatDateTime(pay.paidAt || pay.createdAt)}</span>
                        </td>
                        <td>
                          <strong>{formatPlanName(pay.plan)}</strong>
                          <small>{pay.plan}</small>
                        </td>
                        <td className="pb-nowrap">
                          <strong>{formatPaymentAmount(pay.amountPaise, pay.currency)}</strong>
                        </td>
                        <td>
                          <span className={`pb-status-pill is-${bucket}`}>
                            {bucket === "paid" ? (
                              <CheckCircle2 size={12} />
                            ) : bucket === "failed" ? (
                              <XCircle size={12} />
                            ) : (
                              <Clock size={12} />
                            )}
                            <span>
                              {pay.status.charAt(0).toUpperCase() + pay.status.slice(1)}
                            </span>
                          </span>
                          {pay.failureReason && (
                            <small className="pb-fail-note" title={pay.failureReason}>
                              <AlertCircle size={11} />
                              {pay.failureReason}
                            </small>
                          )}
                        </td>
                        <td>{pay.method || "Razorpay"}</td>
                        <td>
                          <div className="pb-id-row">
                            <code title={pay.orderId}>{pay.orderId}</code>
                            <button
                              type="button"
                              className="pb-copy-btn"
                              onClick={() => handleCopy(pay.orderId)}
                              title="Copy Order ID"
                              aria-label="Copy Order ID"
                            >
                              {copiedId === pay.orderId ? (
                                <Check size={12} />
                              ) : (
                                <Copy size={12} />
                              )}
                            </button>
                          </div>
                          {pay.paymentId && (
                            <div className="pb-id-row pb-id-row--sub">
                              <code title={pay.paymentId}>{pay.paymentId}</code>
                              <button
                                type="button"
                                className="pb-copy-btn"
                                onClick={() => handleCopy(pay.paymentId!)}
                                title="Copy Payment ID"
                                aria-label="Copy Payment ID"
                              >
                                {copiedId === pay.paymentId ? (
                                  <Check size={12} />
                                ) : (
                                  <Copy size={12} />
                                )}
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="pb-nowrap">
                          {pay.planValidTill ? formatDate(pay.planValidTill) : "—"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
