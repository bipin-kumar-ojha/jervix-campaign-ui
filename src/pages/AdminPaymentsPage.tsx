import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  FileText,
  History,
  IndianRupee,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  formatPaymentAmount,
  getAdminPaymentEvents,
  getAdminPayments,
  reconcileAdminPayment,
  type AdminPaymentRow,
  type AdminPaymentStatusFilter,
  type AdminPaymentsSummary,
  type PaymentAuditEvent,
} from "../services/paymentsApi";
import { formatShortDate } from "../utils/csvParser";
import GstInvoiceModal from "../components/Billing/GstInvoiceModal";
import {
  isInvoiceEligibleStatus,
  type GstInvoiceData,
} from "../utils/gstInvoice";
import "./AdminPaymentsPage.scss";

const STATUS_OPTIONS: Array<{ value: AdminPaymentStatusFilter; label: string }> = [
  { value: "all", label: "All Statuses" },
  { value: "created", label: "Created" },
  { value: "pending", label: "Pending" },
  { value: "authorized", label: "Authorized / Held" },
  { value: "paid", label: "Paid" },
  { value: "captured", label: "Captured" },
  { value: "failed", label: "Failed" },
  { value: "refunded", label: "Refunded" },
  { value: "disputed", label: "Disputed" },
];

const EMPTY_SUMMARY: AdminPaymentsSummary = {
  totalOrders: 0,
  paid: 0,
  authorized: 0,
  failed: 0,
  refunded: 0,
  disputed: 0,
  flagged: 0,
  revenuePaise: 0,
  revenueINR: 0,
  baseRevenuePaise: 0,
  baseRevenueINR: 0,
  gstCollectedPaise: 0,
  gstCollectedINR: 0,
  refundedPaise: 0,
  refundedINR: 0,
};

function formatINR(value: number): string {
  const num = Number(value || 0);
  const hasDecimals = Math.abs(num - Math.round(num)) > 0.001;
  return `₹${num.toLocaleString("en-IN", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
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

function getStatusTone(status: string): string {
  const s = status.toLowerCase();
  if (s === "paid" || s === "captured" || s === "success") return "ok";
  if (s === "authorized" || s === "pending" || s === "created") return "warn";
  if (s === "failed" || s === "disputed") return "danger";
  if (s === "refunded") return "violet";
  return "slate";
}

function formatMethodDetails(row: AdminPaymentRow): { primary: string; detail?: string } {
  const primary = row.method ? row.method.toUpperCase() : "RAZORPAY";
  const parts: string[] = [];
  if (row.vpa) parts.push(row.vpa);
  if (row.bank) parts.push(row.bank);
  if (row.wallet) parts.push(row.wallet);
  if (row.cardNetwork || row.cardLast4) {
    parts.push(
      `${row.cardNetwork || "Card"}${row.cardLast4 ? ` •••• ${row.cardLast4}` : ""}`
    );
  }
  return {
    primary,
    detail: parts.length > 0 ? parts.join(" · ") : undefined,
  };
}

function TimelineDrawer({
  row,
  events,
  loading,
  error,
  reconciling,
  onReconcile,
  onClose,
}: {
  row: AdminPaymentRow;
  events: PaymentAuditEvent[];
  loading: boolean;
  error: string | null;
  reconciling: boolean;
  onReconcile: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="ap-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ap-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ap-timeline-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ap-drawer__head">
          <div>
            <span className="ap-kicker">Forensic Audit Trail</span>
            <h2 id="ap-timeline-title">Order {row.orderId}</h2>
            <p className="ap-drawer__sub">
              {row.user?.name || "Customer"} · {row.user?.email || row.userId || "—"} ·{" "}
              {formatPaymentAmount(row.amount, row.currency)}
            </p>
          </div>
          <div className="ap-drawer__head-actions">
            <button
              type="button"
              className="ap-btn ap-btn--primary ap-btn--sm"
              onClick={onReconcile}
              disabled={reconciling}
            >
              <RefreshCw size={13} className={reconciling ? "ap-spin" : ""} />
              <span>{reconciling ? "Reconciling..." : "Reconcile with Razorpay"}</span>
            </button>
            <button
              type="button"
              className="ap-close-btn"
              onClick={onClose}
              aria-label="Close timeline"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="ap-drawer__body">
          {row.isFlagged && (
            <div className="ap-alert ap-alert--danger">
              <ShieldAlert size={16} />
              <div>
                <strong>Security flags triggered</strong>
                <div className="ap-flag-row" style={{ marginTop: "0.3rem" }}>
                  {row.securityFlags.map((flag) => (
                    <span key={flag} className="ap-flag-pill">
                      {flag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}

          {loading ? (
            <div className="ap-state">
              <RefreshCw size={18} className="ap-spin" />
              <p>Loading event timeline...</p>
            </div>
          ) : error ? (
            <div className="ap-alert ap-alert--danger">
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
          ) : events.length === 0 ? (
            <div className="ap-state">
              <History size={20} />
              <strong>No audit events recorded yet</strong>
              <p>Webhook, checkout, and reconcile events will appear chronologically here.</p>
            </div>
          ) : (
            <ol className="ap-timeline">
              {events.map((evt) => (
                <li className={`ap-evt ap-evt--${evt.severity}`} key={evt.id}>
                  <div className="ap-evt__dot" aria-hidden="true" />
                  <div className="ap-evt__card">
                    <div className="ap-evt__top">
                      <div className="ap-evt__badges">
                        <span className={`ap-sev-pill is-${evt.severity}`}>
                          {evt.severity}
                        </span>
                        <span className="ap-src-pill">{evt.source}</span>
                        <code className="ap-evt-type">{evt.eventType}</code>
                      </div>
                      <time>{formatDateTime(evt.createdAt)}</time>
                    </div>

                    {evt.message && <p className="ap-evt__msg">{evt.message}</p>}

                    {(evt.ip || evt.userAgent || evt.webhookEventId) && (
                      <div className="ap-evt__meta">
                        {evt.ip && (
                          <span>
                            <b>IP:</b> {evt.ip}
                          </span>
                        )}
                        {evt.webhookEventId && (
                          <span>
                            <b>Webhook ID:</b> <code>{evt.webhookEventId}</code>
                          </span>
                        )}
                        {evt.userAgent && (
                          <span title={evt.userAgent}>
                            <b>UA:</b> {evt.userAgent.slice(0, 72)}
                            {evt.userAgent.length > 72 ? "…" : ""}
                          </span>
                        )}
                      </div>
                    )}

                    {evt.payload && Object.keys(evt.payload).length > 0 && (
                      <pre className="ap-evt__json">
                        {JSON.stringify(evt.payload, null, 2)}
                      </pre>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminPaymentsPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.isSuperAdmin === true;

  const [payments, setPayments] = useState<AdminPaymentRow[]>([]);
  const [summary, setSummary] = useState<AdminPaymentsSummary>(EMPTY_SUMMARY);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  const [statusFilter, setStatusFilter] = useState<AdminPaymentStatusFilter>("all");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reconcilingOrderId, setReconcilingOrderId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Timeline Drawer state
  const [activeRow, setActiveRow] = useState<AdminPaymentRow | null>(null);
  const [activeInvoice, setActiveInvoice] = useState<GstInvoiceData | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<PaymentAuditEvent[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 320);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadLedger = useCallback(async () => {
    if (!isSuperAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminPayments({
        status: statusFilter,
        flagged: flaggedOnly || undefined,
        search: debouncedSearch || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        page,
        limit: 25,
      });
      setPayments(res.payments);
      setSummary(res.summary);
      setTotalPages(res.pagination.totalPages);
      setTotalCount(res.pagination.total);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load payment ledger."
      );
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, statusFilter, flaggedOnly, debouncedSearch, startDate, endDate, page]);

  useEffect(() => {
    void loadLedger();
  }, [loadLedger]);

  const openTimeline = async (row: AdminPaymentRow) => {
    setActiveRow(row);
    setTimelineEvents([]);
    setTimelineError(null);
    setTimelineLoading(true);
    try {
      const list = await getAdminPaymentEvents(row.orderId);
      setTimelineEvents(list);
    } catch (err) {
      setTimelineError(
        err instanceof Error ? err.message : "Unable to load payment events."
      );
    } finally {
      setTimelineLoading(false);
    }
  };

  const handleReconcile = async (row: AdminPaymentRow) => {
    setReconcilingOrderId(row.orderId);
    setError(null);
    setNotice(null);
    try {
      const res = await reconcileAdminPayment(row.orderId);
      setNotice(
        `Order ${row.orderId}: outcome "${res.outcome}" — ${res.message}`
      );
      await loadLedger();
      if (activeRow?.orderId === row.orderId) {
        const list = await getAdminPaymentEvents(row.orderId);
        setTimelineEvents(list);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to reconcile with Razorpay."
      );
    } finally {
      setReconcilingOrderId(null);
    }
  };

  const handleCopy = (val: string) => {
    navigator.clipboard?.writeText(val).catch(() => null);
    setCopiedId(val);
    window.setTimeout(() => setCopiedId((c) => (c === val ? null : c)), 1400);
  };

  const handleResetFilters = () => {
    setStatusFilter("all");
    setFlaggedOnly(false);
    setSearchInput("");
    setDebouncedSearch("");
    setStartDate("");
    setEndDate("");
    setPage(1);
  };

  if (!isSuperAdmin) {
    return (
      <main className="ap-page">
        <div className="ap-guard">
          <span className="ap-guard__icon">
            <Lock size={24} />
          </span>
          <h1>Super Admin Access Required</h1>
          <p>
            The Payment Ledger &amp; Security Forensics console is restricted to the
            platform Super Admin account.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="ap-page">
      <header className="ap-header">
        <div>
          <span className="ap-kicker">
            <ShieldCheck size={13} /> Super Admin Forensics
          </span>
          <h1>
            Payment Ledger <span>&amp; Security</span>
          </h1>
          <p>
            Full Razorpay transaction audit trail, GST breakdown, security flags, and
            live order reconciliation.
          </p>
        </div>

        <div className="ap-header__actions">
          <button
            type="button"
            className={`ap-btn${flaggedOnly ? " ap-btn--danger" : " ap-btn--ghost"}`}
            onClick={() => {
              setFlaggedOnly((v) => !v);
              setPage(1);
            }}
          >
            <ShieldAlert size={14} />
            <span>{flaggedOnly ? "Showing Flagged" : `Flagged (${summary.flagged})`}</span>
          </button>
          <button
            type="button"
            className="ap-btn ap-btn--ghost"
            onClick={() => void loadLedger()}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? "ap-spin" : ""} />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {notice && (
        <div className="ap-alert ap-alert--success" role="status">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="ap-alert ap-alert--danger" role="alert">
          <AlertTriangle size={16} />
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {/* Revenue Summary Strip */}
      <section className="ap-rev-grid" aria-label="Revenue breakdown">
        <article className="ap-rev-card ap-rev-card--primary">
          <span className="ap-rev-card__icon">
            <IndianRupee size={18} />
          </span>
          <div>
            <span>Total Revenue</span>
            <strong>{formatINR(summary.revenueINR)}</strong>
          </div>
        </article>
        <article className="ap-rev-card">
          <div>
            <span>Base Revenue</span>
            <strong>{formatINR(summary.baseRevenueINR)}</strong>
          </div>
        </article>
        <article className="ap-rev-card">
          <div>
            <span>GST Collected (18%)</span>
            <strong>{formatINR(summary.gstCollectedINR)}</strong>
          </div>
        </article>
        <article className="ap-rev-card">
          <div>
            <span>Refunded</span>
            <strong className="is-danger">{formatINR(summary.refundedINR)}</strong>
          </div>
        </article>
      </section>

      {/* Clickable Order Status KPI Strip */}
      <section className="ap-kpi-grid" aria-label="Order status metrics">
        <button
          type="button"
          className={`ap-kpi${statusFilter === "all" && !flaggedOnly ? " is-active" : ""}`}
          onClick={() => {
            setStatusFilter("all");
            setFlaggedOnly(false);
            setPage(1);
          }}
        >
          <span>Total Orders</span>
          <strong>{summary.totalOrders}</strong>
        </button>
        <button
          type="button"
          className={`ap-kpi is-ok${statusFilter === "paid" ? " is-active" : ""}`}
          onClick={() => {
            setStatusFilter("paid");
            setPage(1);
          }}
        >
          <span>Paid</span>
          <strong>{summary.paid}</strong>
        </button>
        <button
          type="button"
          className={`ap-kpi is-warn${statusFilter === "authorized" ? " is-active" : ""}`}
          onClick={() => {
            setStatusFilter("authorized");
            setPage(1);
          }}
        >
          <span>Authorized / Held</span>
          <strong>{summary.authorized}</strong>
        </button>
        <button
          type="button"
          className={`ap-kpi is-danger${statusFilter === "failed" ? " is-active" : ""}`}
          onClick={() => {
            setStatusFilter("failed");
            setPage(1);
          }}
        >
          <span>Failed</span>
          <strong>{summary.failed}</strong>
        </button>
        <button
          type="button"
          className={`ap-kpi is-violet${statusFilter === "refunded" ? " is-active" : ""}`}
          onClick={() => {
            setStatusFilter("refunded");
            setPage(1);
          }}
        >
          <span>Refunded</span>
          <strong>{summary.refunded}</strong>
        </button>
        <button
          type="button"
          className={`ap-kpi is-danger${statusFilter === "disputed" ? " is-active" : ""}`}
          onClick={() => {
            setStatusFilter("disputed");
            setPage(1);
          }}
        >
          <span>Disputed</span>
          <strong>{summary.disputed}</strong>
        </button>
        <button
          type="button"
          className={`ap-kpi is-flag${flaggedOnly ? " is-active" : ""}`}
          onClick={() => {
            setFlaggedOnly((v) => !v);
            setPage(1);
          }}
        >
          <span>Flagged Alerts</span>
          <strong>{summary.flagged}</strong>
        </button>
      </section>

      {/* Filter Toolbar + Ledger Table */}
      <section className="ap-panel">
        <div className="ap-toolbar">
          <label className="ap-search">
            <Search size={14} />
            <input
              type="search"
              placeholder="Search order ID, payment ID, email, user..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </label>

          <select
            className="ap-select"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as AdminPaymentStatusFilter);
              setPage(1);
            }}
            aria-label="Filter by payment status"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <input
            type="date"
            className="ap-date-input"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            aria-label="Start date"
          />
          <input
            type="date"
            className="ap-date-input"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            aria-label="End date"
          />

          <button
            type="button"
            className="ap-btn ap-btn--ghost ap-btn--sm"
            onClick={handleResetFilters}
          >
            <RotateCcw size={13} />
            <span>Reset</span>
          </button>
        </div>

        {loading ? (
          <div className="ap-state">
            <RefreshCw size={18} className="ap-spin" />
            <p>Loading Razorpay payment ledger...</p>
          </div>
        ) : payments.length === 0 ? (
          <div className="ap-state">
            <ShieldCheck size={20} />
            <strong>No matching payment orders</strong>
            <p>Adjust filters or date range to inspect other orders.</p>
          </div>
        ) : (
          <div className="ap-table-wrap">
            <table className="ap-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Order &amp; Payment IDs</th>
                  <th>Amount Breakdown</th>
                  <th>Method Details</th>
                  <th>Fee / Tax</th>
                  <th>Status &amp; Flags</th>
                  <th>Validity</th>
                  <th style={{ textAlign: "right" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((row) => {
                  const tone = getStatusTone(row.status);
                  const methodInfo = formatMethodDetails(row);
                  const isBusy = reconcilingOrderId === row.orderId;
                  return (
                    <tr
                      key={row.id}
                      className={row.isFlagged ? "is-flagged-row" : undefined}
                    >
                      <td className="ap-nowrap">
                        <span>{formatDateTime(row.paidAt || row.createdAt)}</span>
                      </td>

                      <td>
                        <div className="ap-cust">
                          <strong>{row.user?.name || "—"}</strong>
                          <small>{row.user?.email || row.userId || "—"}</small>
                          {row.user?.companyName && (
                            <small className="ap-cust__org">{row.user.companyName}</small>
                          )}
                        </div>
                      </td>

                      <td>
                        <div className="ap-ids">
                          <span className="ap-id-line">
                            <code title={row.orderId}>{row.orderId}</code>
                            <button
                              type="button"
                              onClick={() => handleCopy(row.orderId)}
                              aria-label="Copy Order ID"
                            >
                              {copiedId === row.orderId ? (
                                <Check size={11} />
                              ) : (
                                <Copy size={11} />
                              )}
                            </button>
                          </span>
                          {row.paymentId && (
                            <span className="ap-id-line ap-id-line--sub">
                              <code title={row.paymentId}>{row.paymentId}</code>
                              <button
                                type="button"
                                onClick={() => handleCopy(row.paymentId!)}
                                aria-label="Copy Payment ID"
                              >
                                {copiedId === row.paymentId ? (
                                  <Check size={11} />
                                ) : (
                                  <Copy size={11} />
                                )}
                              </button>
                            </span>
                          )}
                          {row.receipt && (
                            <small className="ap-receipt">rcpt: {row.receipt}</small>
                          )}
                        </div>
                      </td>

                      <td className="ap-nowrap">
                        <strong>{formatPaymentAmount(row.amount, row.currency)}</strong>
                        {row.gstAmount > 0 && (
                          <small className="ap-sub">
                            {formatPaymentAmount(row.baseAmount, row.currency)} +{" "}
                            {formatPaymentAmount(row.gstAmount, row.currency)} GST
                          </small>
                        )}
                      </td>

                      <td>
                        <strong className="ap-method">{methodInfo.primary}</strong>
                        {methodInfo.detail && (
                          <small className="ap-sub">{methodInfo.detail}</small>
                        )}
                      </td>

                      <td className="ap-nowrap">
                        {row.fee !== undefined || row.tax !== undefined ? (
                          <div className="ap-fee">
                            <span>Fee: {formatPaymentAmount(row.fee || 0, row.currency)}</span>
                            <small>
                              Tax: {formatPaymentAmount(row.tax || 0, row.currency)}
                            </small>
                          </div>
                        ) : (
                          <span className="ap-muted">—</span>
                        )}
                      </td>

                      <td>
                        <div className="ap-status-cell">
                          <span className={`ap-status is-${tone}`}>
                            {tone === "ok" ? (
                              <CheckCircle2 size={11} />
                            ) : tone === "danger" ? (
                              <XCircle size={11} />
                            ) : (
                              <Clock size={11} />
                            )}
                            <span>{row.status}</span>
                          </span>
                          {row.disputed && (
                            <span className="ap-flag-pill is-dispute">Disputed</span>
                          )}
                          {row.isFlagged && (
                            <div className="ap-flag-row">
                              {row.securityFlags.length > 0 ? (
                                row.securityFlags.map((flag) => (
                                  <span key={flag} className="ap-flag-pill">
                                    <ShieldAlert size={10} /> {flag}
                                  </span>
                                ))
                              ) : (
                                <span className="ap-flag-pill">
                                  <ShieldAlert size={10} /> Flagged
                                </span>
                              )}
                            </div>
                          )}
                          {row.failureReason && (
                            <small className="ap-fail-note">{row.failureReason}</small>
                          )}
                        </div>
                      </td>

                      <td className="ap-nowrap">
                        {row.planStartedAt || row.planValidTill ? (
                          <small className="ap-validity">
                            {row.planStartedAt ? formatShortDate(row.planStartedAt) : "—"} →{" "}
                            {row.planValidTill ? formatShortDate(row.planValidTill) : "—"}
                          </small>
                        ) : (
                          <span className="ap-muted">—</span>
                        )}
                      </td>

                      <td style={{ textAlign: "right" }}>
                        <div className="ap-row-actions">
                          {isInvoiceEligibleStatus(row.status) && (
                            <button
                              type="button"
                              className="ap-btn ap-btn--ghost ap-btn--xs"
                              onClick={() =>
                                setActiveInvoice({
                                  orderId: row.orderId,
                                  paymentId: row.paymentId,
                                  plan: row.plan,
                                  status: row.status,
                                  method: row.method,
                                  paidAt: row.paidAt,
                                  createdAt: row.createdAt,
                                  planStartedAt: row.planStartedAt,
                                  planValidTill: row.planValidTill,
                                  amountPaise: row.amount,
                                  baseAmountPaise: row.baseAmount,
                                  gstRatePercent: row.gstRatePercent,
                                  gstAmountPaise: row.gstAmount,
                                  currency: row.currency,
                                  customerName: row.user?.name || "Customer",
                                  customerCompany: row.user?.companyName,
                                  customerEmail: row.user?.email || row.userId || "—",
                                })
                              }
                            >
                              <FileText size={12} />
                              <span>Invoice</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="ap-btn ap-btn--ghost ap-btn--xs"
                            onClick={() => void openTimeline(row)}
                          >
                            <History size={12} />
                            <span>Timeline</span>
                          </button>
                          <button
                            type="button"
                            className="ap-btn ap-btn--teal ap-btn--xs"
                            onClick={() => void handleReconcile(row)}
                            disabled={isBusy}
                          >
                            <RefreshCw
                              size={12}
                              className={isBusy ? "ap-spin" : undefined}
                            />
                            <span>{isBusy ? "Syncing..." : "Reconcile"}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="ap-pagination">
          <span>
            Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({totalCount}{" "}
            order{totalCount === 1 ? "" : "s"})
          </span>
          <div className="ap-pagination__btns">
            <button
              type="button"
              className="ap-btn ap-btn--ghost ap-btn--sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={14} /> Prev
            </button>
            <button
              type="button"
              className="ap-btn ap-btn--ghost ap-btn--sm"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </section>

      {activeRow && (
        <TimelineDrawer
          row={activeRow}
          events={timelineEvents}
          loading={timelineLoading}
          error={timelineError}
          reconciling={reconcilingOrderId === activeRow.orderId}
          onReconcile={() => void handleReconcile(activeRow)}
          onClose={() => setActiveRow(null)}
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
