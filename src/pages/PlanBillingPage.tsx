import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  FileText,
  Mail,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  applyMockSubscriptionActivation,
  formatBillingAddress,
  isBillingAddressComplete,
  isSuperAdminAccount,
} from "../services/authApi";
import {
  createSubscriptionOrder,
  DEFAULT_PRO_PRICING,
  formatPaymentAmount,
  formatPlanName,
  getPaymentHistory,
  isBillingAddressRequiredError,
  reconcileOwnPayment,
  requestInvoiceConfirmation,
  verifySubscriptionPayment,
  type PaymentHistoryRecord,
  type PaymentPricingBreakdown,
} from "../services/paymentsApi";
import { loadRazorpayScript } from "../utils/loadRazorpay";
import { USE_MOCK } from "../services/httpClient";
import GstInvoiceModal from "../components/Billing/GstInvoiceModal";
import {
  isInvoiceEligibleStatus,
  type GstInvoiceData,
} from "../utils/gstInvoice";
import "./PlanBillingPage.scss";

type PaymentFilter = "all" | "paid" | "pending" | "failed";

const PRO_FEATURES = [
  "Bulk email sending & live delivery tracking",
  "Responsive Template Library & HTML Studio",
  "Smart CSV import with MX & duplicate checks",
  "Groups, bounce suppression & opt-out reasons",
  "Real-time open, click & bounce analytics",
  "Client follow-ups & outreach pipeline",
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
  })}, ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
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
  const [checkoutPricing, setCheckoutPricing] = useState<PaymentPricingBreakdown>(
    DEFAULT_PRO_PRICING
  );
  const [verifying, setVerifying] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<PaymentFilter>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<GstInvoiceData | null>(null);
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const superAdmin = isSuperAdminAccount(user);
  const hasActive = superAdmin || Boolean(user?.hasActiveSubscription);
  const billingComplete = isBillingAddressComplete(user?.billingAddress);
  const daysLeft = getDaysRemaining(user?.planValidTill);

  const loadData = useCallback(
    async (isManualRefresh = false) => {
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
    },
    [refreshProfile]
  );

  useEffect(() => {
    void loadData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stats = useMemo(() => {
    const paid = payments.filter((p) => getStatusBucket(p.status) === "paid");
    const failed = payments.filter((p) => getStatusBucket(p.status) === "failed");
    const pending = payments.filter((p) => getStatusBucket(p.status) === "pending");
    const totalPaidPaise = paid.reduce((sum, p) => sum + p.amountPaise, 0);
    return {
      totalCount: payments.length,
      paidCount: paid.length,
      failedCount: failed.length,
      pendingCount: pending.length,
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
    if (!hasActive || !user?.planStartedAt || !user?.planValidTill) {
      return hasActive ? 100 : 0;
    }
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

  const redirectToBillingAddress = (reason?: string) => {
    navigate("/settings?section=billing", {
      state: {
        fromInvoice: true,
        returnTo: "/plan",
        notice:
          reason ||
          "Please complete your Billing Address (line 1, city, state, state code, and pincode) before generating or downloading a GST invoice.",
      },
    });
  };

  const openInvoice = async (pay: PaymentHistoryRecord) => {
    if (!user || confirmingOrderId) return;

    if (!superAdmin && !isBillingAddressComplete(user.billingAddress)) {
      redirectToBillingAddress();
      return;
    }

    setConfirmingOrderId(pay.orderId);
    setError(null);
    setNotice(null);
    try {
      const confirmation = await requestInvoiceConfirmation(pay.orderId, "view");
      if (!confirmation.confirmed) {
        setError(
          confirmation.message ||
            "Invoice could not be confirmed by the server. Please try again."
        );
        return;
      }

      setPayments((prev) =>
        prev.map((row) =>
          row.orderId === pay.orderId
            ? {
                ...row,
                invoiceNumber: confirmation.invoiceNumber || row.invoiceNumber,
                invoiceDownloaded: true,
                invoiceDownloadCount:
                  confirmation.invoiceDownloadCount ?? row.invoiceDownloadCount,
                invoiceLastDownloadedAt:
                  confirmation.invoiceLastDownloadedAt ?? row.invoiceLastDownloadedAt,
              }
            : row
        )
      );

      const resolvedAddress = confirmation.billingAddress || user.billingAddress;
      const resolvedGstin = confirmation.customerGstin || user.customerGstin;

      setActiveInvoice({
        invoiceNumber: confirmation.invoiceNumber || pay.invoiceNumber,
        orderId: pay.orderId,
        paymentId: pay.paymentId,
        plan: pay.plan,
        status: pay.status,
        method: pay.method,
        paidAt: pay.paidAt,
        createdAt: pay.createdAt,
        planStartedAt: pay.planStartedAt,
        planValidTill: pay.planValidTill,
        amountPaise: pay.amountPaise,
        baseAmountPaise: pay.baseAmount,
        gstRatePercent: pay.gstRatePercent,
        gstAmountPaise: pay.gstAmount,
        currency: pay.currency,
        customerName: user.name,
        customerCompany: user.companyName,
        customerEmail: user.email,
        customerAddress: formatBillingAddress(resolvedAddress) || undefined,
        customerGstin: resolvedGstin || undefined,
      });
    } catch (err) {
      if (isBillingAddressRequiredError(err)) {
        redirectToBillingAddress(err.message);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Unable to confirm GST invoice with the server."
      );
    } finally {
      setConfirmingOrderId(null);
    }
  };

  const handleConfirmInvoiceDownload = async (
    orderId: string,
    format: "pdf" | "html"
  ): Promise<boolean> => {
    try {
      const confirmation = await requestInvoiceConfirmation(orderId, format);
      if (!confirmation.confirmed) {
        return false;
      }
      setPayments((prev) =>
        prev.map((row) =>
          row.orderId === orderId
            ? {
                ...row,
                invoiceNumber: confirmation.invoiceNumber || row.invoiceNumber,
                invoiceDownloaded: true,
                invoiceDownloadCount:
                  confirmation.invoiceDownloadCount ?? row.invoiceDownloadCount,
                invoiceLastDownloadedAt:
                  confirmation.invoiceLastDownloadedAt ?? row.invoiceLastDownloadedAt,
              }
            : row
        )
      );
      return true;
    } catch (err) {
      if (isBillingAddressRequiredError(err)) {
        setActiveInvoice(null);
        redirectToBillingAddress(err.message);
        return false;
      }
      throw err;
    }
  };

  const handleExportCsv = () => {
    const header = [
      "Order ID",
      "Payment ID",
      "Plan",
      "Base Amount",
      "GST Rate %",
      "GST Amount",
      "Total Amount",
      "Currency",
      "Status",
      "Method",
      "Date",
      "Valid Till",
      "Failure Reason",
    ];
    const esc = (v: string) => `"${(v || "").replace(/"/g, '""')}"`;
    const rows = filtered.map((p) => {
      const gst = p.gstAmount ?? 0;
      const base = p.baseAmount ?? Math.max(0, p.amountPaise - gst);
      return [
        p.orderId,
        p.paymentId || "",
        formatPlanName(p.plan),
        (base / 100).toFixed(2),
        String(gst > 0 ? p.gstRatePercent ?? 18 : 0),
        (gst / 100).toFixed(2),
        (p.amountPaise / 100).toFixed(2),
        p.currency,
        p.status,
        p.method || "",
        p.paidAt || p.createdAt,
        p.planValidTill || "",
        p.failureReason || "",
      ]
        .map(esc)
        .join(",");
    });
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `jervixmail-payment-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingOrAuthPayment = useMemo(
    () =>
      payments.find((p) => {
        const s = p.status.toLowerCase();
        return s === "created" || s === "pending" || s === "authorized";
      }) || null,
    [payments]
  );

  const handleReconcileOwn = async () => {
    if (reconciling || paying || verifying) return;
    setReconciling(true);
    setError(null);
    setNotice(null);
    try {
      const rec = await reconcileOwnPayment(
        pendingOrAuthPayment?.orderId || user?.razorpayOrderId || undefined
      );
      if (rec.outcome === "captured") {
        await loadData(true);
        setNotice(rec.message || "Payment captured! Your Pro subscription is now active.");
      } else if (rec.outcome === "failed") {
        await loadData(true);
        setError(rec.message || "Payment failed. Please retry checkout.");
      } else {
        await loadData(true);
        setNotice(
          rec.message ||
            `Current payment status: ${rec.outcome}. If deducted, wait a moment and check again.`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to check payment status with Razorpay."
      );
    } finally {
      setReconciling(false);
    }
  };

  const handlePayOrRenew = async () => {
    if (!user || paying || verifying) return;
    setError(null);
    setNotice(null);
    setPaying(true);

    try {
      const order = await createSubscriptionOrder();
      if (order.pricing) {
        setCheckoutPricing(order.pricing);
      } else {
        const base = order.baseAmount ?? Math.max(0, order.amount - (order.gstAmount ?? 0));
        const gst = order.gstAmount ?? 0;
        setCheckoutPricing({
          baseAmount: base,
          baseAmountINR: base / 100,
          gstRatePercent: order.gstRatePercent ?? (gst > 0 ? 18 : 0),
          gstAmount: gst,
          gstAmountINR: gst / 100,
          totalAmount: order.amount,
          totalAmountINR: order.amount / 100,
        });
      }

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
        name: "JervixMail by Jervix Technologies",
        description: "JervixMail Pro — Monthly Membership",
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
        err instanceof Error ? err.message : "Unable to open Razorpay Checkout."
      );
      setPaying(false);
      setVerifying(false);
    }
  };

  return (
    <main className="bp-page">
      {/* Open Clean Page Header */}
      <header className="bp-topbar">
        <div className="bp-topbar__title">
          <h1>Billing &amp; Plan</h1>
          <p>Manage your workspace subscription, validity, and Razorpay receipts.</p>
        </div>

        <div className="bp-topbar__actions">
          {USE_MOCK && <span className="bp-demo-badge">Demo Mode</span>}
          <button
            type="button"
            className="bp-refresh-btn"
            onClick={() => void loadData(true)}
            disabled={refreshing || loading}
          >
            <RefreshCw size={14} className={refreshing ? "bp-spin" : ""} />
            <span>{refreshing ? "Syncing..." : "Refresh"}</span>
          </button>
        </div>
      </header>

      {notice && (
        <div className="bp-alert bp-alert--success" role="status">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="bp-alert bp-alert--error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {/* Hero Flagship Plan Banner */}
      <section className="bp-hero-card" aria-label="Current subscription">
        <div className="bp-hero-card__glow" aria-hidden="true" />

        <div className="bp-hero-card__main">
          <div className="bp-hero-card__badges">
            <span
              className={`bp-live-pill${
                superAdmin ? " is-admin" : hasActive ? " is-active" : " is-inactive"
              }`}
            >
              <span className="bp-live-pill__dot" />
              {superAdmin
                ? "Super Admin · Exempt"
                : hasActive
                  ? "Active Plan"
                  : user?.subscriptionStatus === "expired"
                    ? "Expired"
                    : "Inactive"}
            </span>
            <span className="bp-code-tag">
              {superAdmin ? "super_admin" : user?.plan || "pro_499"}
            </span>
          </div>

          <h2>{superAdmin ? "Unlimited Admin Access" : "JervixMail Pro"}</h2>
          <p className="bp-hero-card__sub">
            {user?.companyName || "Workspace"} &middot; {user?.email || "—"}
          </p>

          <div className="bp-hero-stats">
            <div className="bp-hero-stat">
              <span>Started</span>
              <strong>{superAdmin ? "Always on" : formatDate(user?.planStartedAt)}</strong>
            </div>
            <div className="bp-hero-stat">
              <span>Valid till</span>
              <strong>{superAdmin ? "No expiry" : formatDate(user?.planValidTill)}</strong>
            </div>
            <div className="bp-hero-stat">
              <span>Time left</span>
              <strong>
                {superAdmin
                  ? "Unlimited"
                  : daysLeft !== null
                    ? `${daysLeft} day${daysLeft === 1 ? "" : "s"}`
                    : "—"}
              </strong>
            </div>
          </div>

          {!superAdmin && hasActive && user?.planStartedAt && user?.planValidTill && (
            <div className="bp-progress">
              <div className="bp-progress__track">
                <div className="bp-progress__fill" style={{ width: `${cyclePct}%` }} />
              </div>
              <span>{cyclePct}% of 30-day cycle used</span>
            </div>
          )}
        </div>

        <div className="bp-hero-card__cta">
          <div className="bp-price-stack">
            <span className="bp-price-stack__label">
              {superAdmin ? "Workspace Tier" : "Monthly Billing"}
            </span>
            {superAdmin ? (
              <div className="bp-price-stack__amount">
                <strong>Free</strong>
              </div>
            ) : (
              <>
                <div className="bp-price-stack__amount">
                  <span className="bp-cur">₹</span>
                  <strong>
                    {Number.isInteger(checkoutPricing.baseAmount / 100)
                      ? String(checkoutPricing.baseAmount / 100)
                      : (checkoutPricing.baseAmount / 100).toFixed(2)}
                  </strong>
                  <span className="bp-per">/ month</span>
                </div>
                <div className="bp-price-breakdown">
                  <div>
                    <span>Membership (30 days)</span>
                    <b>{formatPaymentAmount(checkoutPricing.baseAmount)}</b>
                  </div>
                  {checkoutPricing.gstAmount > 0 && (
                    <div>
                      <span>GST ({checkoutPricing.gstRatePercent}%)</span>
                      <b>{formatPaymentAmount(checkoutPricing.gstAmount)}</b>
                    </div>
                  )}
                  <div className="bp-price-breakdown__total">
                    <span>Total Payable</span>
                    <b>{formatPaymentAmount(checkoutPricing.totalAmount)}</b>
                  </div>
                </div>
              </>
            )}
          </div>

          {!superAdmin ? (
            <>
              <button
                type="button"
                className="bp-cta-btn"
                onClick={() => void handlePayOrRenew()}
                disabled={paying || verifying || reconciling}
              >
                <CreditCard size={16} />
                <span>
                  {verifying
                    ? "Verifying..."
                    : paying
                      ? "Opening Checkout..."
                      : hasActive
                        ? `Renew Membership — ${formatPaymentAmount(checkoutPricing.totalAmount)}`
                        : `Activate Workspace — ${formatPaymentAmount(checkoutPricing.totalAmount)}`}
                </span>
              </button>
              {(!hasActive || pendingOrAuthPayment) && (
                <button
                  type="button"
                  className="bp-recover-btn"
                  onClick={() => void handleReconcileOwn()}
                  disabled={reconciling || paying || verifying}
                >
                  <RefreshCw size={13} className={reconciling ? "bp-spin" : ""} />
                  <span>
                    {reconciling ? "Checking Razorpay..." : "Refresh Payment Status"}
                  </span>
                </button>
              )}
              <span className="bp-secure-note">
                <ShieldCheck size={13} />
                Razorpay · UPI, Cards, NetBanking
              </span>
            </>
          ) : (
            <span className="bp-admin-note">
              <ShieldCheck size={14} />
              Exempt from monthly billing
            </span>
          )}
        </div>
      </section>

      {/* Clean 3-Stat Metrics Row */}
      <section className="bp-metrics" aria-label="Payment totals">
        <div className="bp-metric">
          <div className="bp-metric__icon bp-metric__icon--teal">
            <Receipt size={17} />
          </div>
          <div className="bp-metric__copy">
            <span>Total Paid</span>
            <strong>
              {loading ? "—" : formatPaymentAmount(stats.totalPaidPaise, "INR")}
            </strong>
          </div>
        </div>

        <div className="bp-metric">
          <div className="bp-metric__icon bp-metric__icon--green">
            <CheckCircle2 size={17} />
          </div>
          <div className="bp-metric__copy">
            <span>Successful Payments</span>
            <strong>{loading ? "—" : stats.paidCount}</strong>
          </div>
        </div>

        <div className="bp-metric">
          <div className="bp-metric__icon bp-metric__icon--amber">
            <Clock size={17} />
          </div>
          <div className="bp-metric__copy">
            <span>Pending / Failed</span>
            <strong>{loading ? "—" : stats.pendingCount + stats.failedCount}</strong>
          </div>
        </div>
      </section>

      {/* Modern 2-Column Info Grid */}
      <section className="bp-info-grid">
        <article className="bp-panel">
          <div className="bp-panel__head">
            <h3>Included in JervixMail Pro</h3>
            <span className="bp-panel__tag">6 core tools</span>
          </div>
          <ul className="bp-features">
            {PRO_FEATURES.map((feat) => (
              <li key={feat}>
                <span className="bp-features__check">
                  <Check size={12} />
                </span>
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </article>

        <article className="bp-panel">
          <div className="bp-panel__head">
            <h3>Billing Summary</h3>
          </div>
          <dl className="bp-kv">
            <div>
              <dt>Workspace</dt>
              <dd>{user?.companyName || "—"}</dd>
            </div>
            <div>
              <dt>Account Email</dt>
              <dd className="bp-kv__email">
                <Mail size={13} />
                <span>{user?.email || "—"}</span>
              </dd>
            </div>
            <div>
              <dt>Approval Status</dt>
              <dd className="is-ok">
                {user?.approvalStatus
                  ? user.approvalStatus.charAt(0).toUpperCase() +
                    user.approvalStatus.slice(1)
                  : "Approved"}
              </dd>
            </div>
            <div>
              <dt>Billing Cycle</dt>
              <dd>
                <Calendar size={13} />
                <span>{superAdmin ? "Unlimited" : "30 days per renewal"}</span>
              </dd>
            </div>
          </dl>
        </article>
      </section>

      {/* Responsive Payment History (Table on Desktop, Cards on Mobile) */}
      <section className="bp-panel bp-history" aria-label="Payment history">
        <div className="bp-history__head">
          <div className="bp-history__title">
            <h3>Payment History</h3>
            <span className="bp-count-pill">{filtered.length}</span>
          </div>

          <div className="bp-history__controls">
            <label className="bp-search">
              <Search size={14} />
              <input
                type="search"
                placeholder="Search ID, method, status..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>

            <div className="bp-seg" role="tablist" aria-label="Filter payments">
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
                className="bp-export-btn"
                onClick={handleExportCsv}
              >
                <Download size={14} />
                <span>CSV</span>
              </button>
            )}
          </div>
        </div>

        {!superAdmin && !billingComplete && payments.some((p) => isInvoiceEligibleStatus(p.status)) && (
          <div
            className="bp-alert"
            role="status"
            style={{
              background: "#fffbeb",
              borderColor: "#fcd34d",
              color: "#92400e",
              marginBottom: "0.9rem",
            }}
          >
            <AlertCircle size={15} />
            <span>
              Complete your Billing Address in Profile before generating or downloading GST invoices.{" "}
              <Link
                to="/settings?section=billing"
                state={{ fromInvoice: true, returnTo: "/plan" }}
                style={{ color: "#92400e", fontWeight: 800, textDecoration: "underline" }}
              >
                Add Billing Address →
              </Link>
            </span>
          </div>
        )}

        {loading ? (
          <div className="bp-state">
            <RefreshCw size={18} className="bp-spin" />
            <p>Loading payment history...</p>
          </div>
        ) : storageMode === "unavailable" ? (
          <div className="bp-state">
            <span className="bp-state__icon">
              <Receipt size={20} />
            </span>
            <strong>Payment history unavailable</strong>
            <p>
              Transactions will appear here automatically once{" "}
              <code>GET /api/v1/payments/history</code> is live.
            </p>
          </div>
        ) : payments.length === 0 ? (
          <div className="bp-state">
            <span className="bp-state__icon">
              <Receipt size={20} />
            </span>
            <strong>No transactions yet</strong>
            <p>
              {superAdmin
                ? "Super Admin workspaces are exempt from billing."
                : "Your Razorpay payments and receipts will appear here after checkout."}
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bp-state">
            <strong>No matching payments</strong>
            <p>Try clearing your search or switching the status filter.</p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="bp-table-wrap">
              <table className="bp-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Plan</th>
                    <th>Status</th>
                    <th>Method</th>
                    <th>Reference IDs</th>
                    <th>Valid Till</th>
                    <th className="bp-right">Amount</th>
                    <th className="bp-right">Invoice</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((pay) => {
                    const bucket = getStatusBucket(pay.status);
                    return (
                      <tr key={pay.id}>
                        <td className="bp-nowrap">
                          <span className="bp-date">
                            {formatDateTime(pay.paidAt || pay.createdAt)}
                          </span>
                        </td>
                        <td>
                          <strong>{formatPlanName(pay.plan)}</strong>
                          <small>{pay.plan}</small>
                        </td>
                        <td>
                          <span className={`bp-status is-${bucket}`}>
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
                            <small className="bp-err" title={pay.failureReason}>
                              {pay.failureReason}
                            </small>
                          )}
                        </td>
                        <td className="bp-cap">{pay.method || "Razorpay"}</td>
                        <td>
                          <div className="bp-id">
                            <code title={pay.orderId}>{pay.orderId}</code>
                            <button
                              type="button"
                              onClick={() => handleCopy(pay.orderId)}
                              aria-label="Copy Order ID"
                              title="Copy Order ID"
                            >
                              {copiedId === pay.orderId ? (
                                <Check size={12} />
                              ) : (
                                <Copy size={12} />
                              )}
                            </button>
                          </div>
                          {pay.paymentId && (
                            <div className="bp-id bp-id--muted">
                              <code title={pay.paymentId}>{pay.paymentId}</code>
                              <button
                                type="button"
                                onClick={() => handleCopy(pay.paymentId!)}
                                aria-label="Copy Payment ID"
                                title="Copy Payment ID"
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
                        <td className="bp-nowrap">
                          {pay.planValidTill ? formatDate(pay.planValidTill) : "—"}
                        </td>
                        <td className="bp-right bp-nowrap">
                          <strong className="bp-amt">
                            {formatPaymentAmount(pay.amountPaise, pay.currency)}
                          </strong>
                          {(pay.gstAmount ?? 0) > 0 && (
                            <small className="bp-gst-sub">
                              {formatPaymentAmount(
                                pay.baseAmount ?? pay.amountPaise - (pay.gstAmount || 0),
                                pay.currency
                              )}{" "}
                              + {formatPaymentAmount(pay.gstAmount || 0, pay.currency)} GST (
                              {pay.gstRatePercent || 18}%)
                            </small>
                          )}
                        </td>
                        <td className="bp-right bp-nowrap">
                          {isInvoiceEligibleStatus(pay.status) ? (
                            <button
                              type="button"
                              className="bp-export-btn"
                              disabled={confirmingOrderId === pay.orderId}
                              onClick={() => void openInvoice(pay)}
                              title="View & download GST invoice"
                            >
                              <FileText size={13} />
                              <span>
                                {confirmingOrderId === pay.orderId
                                  ? "Checking..."
                                  : "Invoice"}
                              </span>
                            </button>
                          ) : (
                            <span style={{ color: "#94a3b8", fontSize: "0.74rem" }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Responsive Transaction Cards */}
            <div className="bp-mobile-list">
              {filtered.map((pay) => {
                const bucket = getStatusBucket(pay.status);
                return (
                  <article className="bp-mcard" key={pay.id}>
                    <div className="bp-mcard__top">
                      <div>
                        <strong>{formatPlanName(pay.plan)}</strong>
                        <small>{formatDateTime(pay.paidAt || pay.createdAt)}</small>
                      </div>
                      <div className="bp-mcard__right">
                        <strong className="bp-amt">
                          {formatPaymentAmount(pay.amountPaise, pay.currency)}
                        </strong>
                        {(pay.gstAmount ?? 0) > 0 && (
                          <small className="bp-gst-sub">
                            {formatPaymentAmount(
                              pay.baseAmount ?? pay.amountPaise - (pay.gstAmount || 0),
                              pay.currency
                            )}{" "}
                            + {formatPaymentAmount(pay.gstAmount || 0, pay.currency)} GST (
                            {pay.gstRatePercent || 18}%)
                          </small>
                        )}
                        <span className={`bp-status is-${bucket}`}>
                          {pay.status.charAt(0).toUpperCase() + pay.status.slice(1)}
                        </span>
                      </div>
                    </div>

                    <div className="bp-mcard__meta">
                      <div>
                        <span>Method</span>
                        <strong className="bp-cap">{pay.method || "Razorpay"}</strong>
                      </div>
                      <div>
                        <span>Valid Till</span>
                        <strong>
                          {pay.planValidTill ? formatDate(pay.planValidTill) : "—"}
                        </strong>
                      </div>
                    </div>

                    <div className="bp-mcard__ids">
                      <div className="bp-id">
                        <code>{pay.paymentId || pay.orderId}</code>
                        <button
                          type="button"
                          onClick={() => handleCopy(pay.paymentId || pay.orderId)}
                          aria-label="Copy Reference ID"
                        >
                          {copiedId === (pay.paymentId || pay.orderId) ? (
                            <Check size={12} />
                          ) : (
                            <Copy size={12} />
                          )}
                        </button>
                      </div>
                      {pay.failureReason && (
                        <small className="bp-err">{pay.failureReason}</small>
                      )}
                      {isInvoiceEligibleStatus(pay.status) && (
                        <button
                          type="button"
                          className="bp-export-btn"
                          style={{ marginTop: "0.35rem", justifyContent: "center" }}
                          disabled={confirmingOrderId === pay.orderId}
                          onClick={() => void openInvoice(pay)}
                        >
                          <FileText size={13} />
                          <span>
                            {confirmingOrderId === pay.orderId
                              ? "Confirming..."
                              : "Download GST Invoice"}
                          </span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>

      {activeInvoice && (
        <GstInvoiceModal
          invoice={activeInvoice}
          onClose={() => setActiveInvoice(null)}
          onConfirmDownload={(format) =>
            handleConfirmInvoiceDownload(activeInvoice.orderId, format)
          }
        />
      )}
    </main>
  );
}
