import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileText,
  LogOut,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  applyMockSubscriptionActivation,
  formatBillingAddress,
  isBillingAddressComplete,
  isSuperAdminAccount,
} from "../../services/authApi";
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
} from "../../services/paymentsApi";
import { loadRazorpayScript } from "../../utils/loadRazorpay";
import { USE_MOCK } from "../../services/httpClient";
import GstInvoiceModal from "../../components/Billing/GstInvoiceModal";
import {
  isInvoiceEligibleStatus,
  type GstInvoiceData,
} from "../../utils/gstInvoice";
import "./BillingPage.scss";

interface BillingLocationState {
  from?: string;
  notice?: string;
}

const PRO_FEATURES = [
  "High-deliverability email campaigns crafted for real inboxes",
  "Curated responsive templates & easy visual HTML Studio",
  "Smart CSV import with automatic email & duplicate checks",
  "Organized contact groups, bounce protection & unsubscribe insights",
  "Live open, click & delivery analytics at a glance",
  "Thoughtful follow-ups to nurture every customer relationship",
] as const;

function getFriendlyPlanLabel(plan?: string): string {
  if (!plan || plan.trim().toLowerCase() === "none") return "JervixMail Pro";
  return formatPlanName(plan);
}

function getFriendlyStatusLabel(
  status?: string,
  hasActive?: boolean,
  isExpired?: boolean
): string {
  if (hasActive) return "Active";
  const normalized = (status || "").trim().toLowerCase();
  if (!normalized || normalized === "none" || normalized === "inactive") {
    return isExpired ? "Renewal Due" : "Ready to Activate";
  }
  return status!.charAt(0).toUpperCase() + status!.slice(1);
}

function formatPlanDate(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function BillingPage() {
  const { isAuthenticated, user, refreshProfile, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as BillingLocationState | null) || null;

  const [paying, setPaying] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(state?.notice || null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [payments, setPayments] = useState<PaymentHistoryRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<GstInvoiceData | null>(null);
  const [confirmingOrderId, setConfirmingOrderId] = useState<string | null>(null);
  const [checkoutPricing, setCheckoutPricing] = useState<PaymentPricingBreakdown>(
    DEFAULT_PRO_PRICING
  );

  useEffect(() => {
    if (state?.notice) {
      setNotice(state.notice);
    }
  }, [state?.notice]);

  const userId = user?.id;
  useEffect(() => {
    if (!isAuthenticated || !userId) return;
    setHistoryLoading(true);
    void getPaymentHistory()
      .then((res) => setPayments(res.payments))
      .catch(() => setPayments([]))
      .finally(() => setHistoryLoading(false));
  }, [isAuthenticated, userId]);

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace state={{ from: "/billing" }} />;
  }

  const superAdmin = isSuperAdminAccount(user);
  if (!superAdmin && user.approvalStatus !== "approved") {
    return (
      <Navigate
        to="/under-review"
        replace
        state={{
          email: user.email,
          name: user.name,
          companyName: user.companyName,
          approvalStatus: user.approvalStatus,
        }}
      />
    );
  }

  const hasActive = superAdmin || Boolean(user.hasActiveSubscription);
  const validTillLabel = formatPlanDate(user.planValidTill);
  const startedLabel = formatPlanDate(user.planStartedAt);
  const isExpired =
    !hasActive &&
    Boolean(
      user.planValidTill ||
        user.subscriptionStatus === "expired" ||
        user.subscriptionStatus === "inactive" ||
        user.subscriptionStatus === "cancelled"
    );

  const handlePayNow = async () => {
    if (paying || verifying) return;
    setError(null);
    setSuccessMsg(null);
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
        await refreshProfile();
        setSuccessMsg(verified.message);
        window.setTimeout(() => {
          navigate("/dashboard", { replace: true });
        }, 900);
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
        theme: {
          color: "#0d8a78",
        },
        modal: {
          ondismiss: () => {
            setPaying(false);
          },
        },
        handler: async (response) => {
          setVerifying(true);
          setError(null);
          try {
            const verified = await verifySubscriptionPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            await refreshProfile();
            setSuccessMsg(
              verified.message || "Payment successful! JervixMail Pro is now active."
            );
            window.setTimeout(() => {
              navigate("/dashboard", { replace: true });
            }, 900);
          } catch (verifyErr) {
            setError(
              verifyErr instanceof Error
                ? verifyErr.message
                : "Could not verify payment. Please click Refresh Payment Status."
            );
            setVerifying(false);
            setPaying(false);
          }
        },
      });

      rzp.on("payment.failed", (failure) => {
        const desc =
          failure?.error?.description ||
          failure?.error?.reason ||
          "Payment failed or was cancelled. Please try again.";
        setError(desc);
        setPaying(false);
        setVerifying(false);
      });

      rzp.open();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to launch Razorpay Checkout. Please try again."
      );
      setPaying(false);
      setVerifying(false);
    }
  };

  const handleRefreshStatus = async () => {
    if (refreshing || paying || verifying) return;
    setRefreshing(true);
    setError(null);
    setNotice(null);
    setSuccessMsg(null);
    try {
      const pendingOrder = payments.find((p) => {
        const s = p.status.toLowerCase();
        return s === "created" || s === "pending" || s === "authorized";
      });
      const rec = await reconcileOwnPayment(
        pendingOrder?.orderId || user.razorpayOrderId || undefined
      );
      const [updated, historyRes] = await Promise.all([
        refreshProfile(),
        getPaymentHistory().catch(() => null),
      ]);
      if (historyRes) {
        setPayments(historyRes.payments);
      }

      if (
        rec.outcome === "captured" ||
        (updated && (isSuperAdminAccount(updated) || updated.hasActiveSubscription))
      ) {
        setSuccessMsg(
          rec.outcome === "captured"
            ? "Payment captured & verified! Redirecting to your dashboard..."
            : "Subscription confirmed! Redirecting to your dashboard..."
        );
        window.setTimeout(() => {
          navigate("/dashboard", { replace: true });
        }, 800);
      } else if (rec.outcome === "authorized") {
        setNotice(
          rec.message ||
            "Your payment is authorized and awaiting capture from your bank/Razorpay. Please check again in a minute."
        );
      } else if (rec.outcome === "failed") {
        setError(
          rec.message ||
            "Your last payment attempt didn’t go through. Please try again whenever you’re ready."
        );
      } else if (rec.outcome === "refunded") {
        setNotice(
          rec.message || "Your last payment was refunded. Activate Pro to continue."
        );
      } else {
        setNotice(
          "No active subscription detected yet. If your payment just completed, wait a few seconds and click Refresh Payment Status again."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to refresh payment status right now."
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const redirectToBillingAddress = (reason?: string) => {
    navigate("/settings?section=billing", {
      state: {
        fromInvoice: true,
        returnTo: "/billing",
        notice:
          reason ||
          "Please complete your Billing Address (line 1, city, state, state code, and pincode) before generating or downloading a GST invoice.",
      },
    });
  };

  const handleOpenInvoice = async (pay: PaymentHistoryRecord) => {
    if (confirmingOrderId) return;
    if (!superAdmin && !isBillingAddressComplete(user.billingAddress)) {
      redirectToBillingAddress();
      return;
    }

    setConfirmingOrderId(pay.orderId);
    setError(null);
    try {
      const confirmation = await requestInvoiceConfirmation(pay.orderId, "view");
      if (!confirmation.confirmed) {
        setError(
          confirmation.message ||
            "Invoice could not be confirmed by the server. Please try again."
        );
        return;
      }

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
      return confirmation.confirmed;
    } catch (err) {
      if (isBillingAddressRequiredError(err)) {
        setActiveInvoice(null);
        redirectToBillingAddress(err.message);
        return false;
      }
      throw err;
    }
  };

  return (
    <main className="bill-page">
      <header className="bill-topbar">
        <Link to={hasActive ? "/dashboard" : "/billing"} className="bill-brand">
          <img src="/assets/jervixMail-logo.png" alt="JervixMail" />
        </Link>
        <div className="bill-topbar__right">
          <span className="bill-user-pill">
            <strong>{user.name}</strong>
            <small>{user.email}</small>
          </span>
          {hasActive && (
            <Link to="/dashboard" className="bill-link-btn">
              Back to Dashboard
            </Link>
          )}
          <button type="button" className="bill-logout-btn" onClick={handleLogout}>
            <LogOut size={15} />
            <span>Log out</span>
          </button>
        </div>
      </header>

      <section className="bill-shell">
        <div className="bill-card">
          <div className="bill-card__left">
            <div className="bill-status-row">
              <span
                className={`bill-badge${
                  hasActive ? " bill-badge--active" : isExpired ? " bill-badge--expired" : ""
                }`}
              >
                <CheckCircle2 size={14} />
                <span>
                  {hasActive
                    ? "Active Membership"
                    : isExpired
                      ? "Welcome Back"
                      : "Approved by Jervix"}
                </span>
              </span>
              {USE_MOCK && (
                <span className="bill-badge bill-badge--mock">Demo Mode</span>
              )}
            </div>

            <h1>
              {hasActive
                ? "Your JervixMail workspace is ready."
                : isExpired
                  ? "Ready to pick up right where you left off?"
                  : "A warm welcome to JervixMail."}
            </h1>

            <p className="bill-lead">
              {hasActive
                ? `Dear ${user.companyName} Team, thank you for trusting Jervix Technologies. Your campaigns, templates, and analytics are ready whenever you are.`
                : isExpired
                  ? `Dear ${user.companyName} Team, we’re glad to have you back. Your contacts, groups, and templates are safely waiting—reactivate whenever you’re ready to continue.`
                  : `Dear ${user.companyName} Team, thank you for joining the Jervix Technologies family. Your workspace is approved and thoughtfully prepared—activate your membership to begin connecting with your audience.`}
            </p>

            <div className="bill-sub-meta">
              <div>
                <span>Workspace</span>
                <strong>{user.companyName}</strong>
              </div>
              <div>
                <span>Plan</span>
                <strong>{getFriendlyPlanLabel(user.plan)}</strong>
              </div>
              <div>
                <span>Status</span>
                <strong className={hasActive ? "is-ok" : "is-warn"}>
                  {getFriendlyStatusLabel(
                    user.subscriptionStatus,
                    hasActive,
                    isExpired
                  )}
                </strong>
              </div>
              {startedLabel && (
                <div>
                  <span>Started</span>
                  <strong>{startedLabel}</strong>
                </div>
              )}
              {validTillLabel && (
                <div>
                  <span>{hasActive ? "Valid Till" : "Ended On"}</span>
                  <strong className={hasActive ? "is-ok" : "is-danger"}>
                    {validTillLabel}
                  </strong>
                </div>
              )}
            </div>

            <div className="bill-features">
              <span className="bill-features__title">
                <Sparkles size={14} />
                Everything included in your workspace
              </span>
              <ul>
                {PRO_FEATURES.map((feat) => (
                  <li key={feat}>
                    <CheckCircle2 size={15} />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="bill-signoff">
              We’re always happy to help you grow.
              <strong>Warm regards, Team Jervix Technologies</strong>
            </p>
          </div>

          <aside className="bill-card__right" aria-label="Checkout summary">
            <div className="bill-checkout-box">
              <div className="bill-plan-header">
                <div>
                  <span className="bill-plan-kicker">Monthly Membership</span>
                  <h2>JervixMail Pro</h2>
                </div>
                <div className="bill-price">
                  <span className="bill-price__currency">₹</span>
                  <strong>
                    {Number.isInteger(checkoutPricing.baseAmount / 100)
                      ? String(checkoutPricing.baseAmount / 100)
                      : (checkoutPricing.baseAmount / 100).toFixed(2)}
                  </strong>
                  <span className="bill-price__period">/ month</span>
                </div>
              </div>

              <div className="bill-summary-lines">
                <div>
                  <span>Membership (30 days)</span>
                  <strong>{formatPaymentAmount(checkoutPricing.baseAmount)}</strong>
                </div>
                {checkoutPricing.gstAmount > 0 && (
                  <div>
                    <span>GST ({checkoutPricing.gstRatePercent}%)</span>
                    <strong>{formatPaymentAmount(checkoutPricing.gstAmount)}</strong>
                  </div>
                )}
                <div className="bill-summary-total">
                  <span>Total Payable</span>
                  <strong>{formatPaymentAmount(checkoutPricing.totalAmount)}</strong>
                </div>
                <div>
                  <span>Account</span>
                  <strong>{user.email}</strong>
                </div>
                <div>
                  <span>Payment options</span>
                  <strong>UPI, Cards &amp; NetBanking</strong>
                </div>
              </div>

              {successMsg && (
                <div className="bill-alert bill-alert--success" role="status">
                  <CheckCircle2 size={17} />
                  <span>{successMsg}</span>
                </div>
              )}

              {notice && !successMsg && (
                <div className="bill-alert bill-alert--info" role="status">
                  <CalendarClock size={17} />
                  <span>{notice}</span>
                </div>
              )}

              {error && (
                <div className="bill-alert bill-alert--error" role="alert">
                  <AlertCircle size={17} />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                className="bill-pay-btn"
                onClick={() => void handlePayNow()}
                disabled={paying || verifying || refreshing}
              >
                <CreditCard size={17} />
                <span>
                  {verifying
                    ? "Verifying payment..."
                    : paying
                      ? "Opening Razorpay..."
                      : hasActive
                        ? `Renew Membership — ${formatPaymentAmount(checkoutPricing.totalAmount)}`
                        : `Activate Workspace — ${formatPaymentAmount(checkoutPricing.totalAmount)}`}
                </span>
                {!paying && !verifying && <ArrowRight size={16} />}
              </button>

              <button
                type="button"
                className="bill-refresh-btn"
                onClick={() => void handleRefreshStatus()}
                disabled={refreshing || paying || verifying}
              >
                <RefreshCw size={15} className={refreshing ? "bill-spin" : ""} />
                <span>
                  {refreshing ? "Checking status..." : "Refresh Payment Status"}
                </span>
              </button>

              {hasActive && (
                <Link to="/dashboard" className="bill-dashboard-btn">
                  Go to Dashboard →
                </Link>
              )}

              <div className="bill-trust">
                <ShieldCheck size={15} />
                <span>
                  Secured by Razorpay. Instant activation with GST invoice included.
                </span>
              </div>
            </div>
          </aside>
        </div>

        {(historyLoading || payments.length > 0) && (
          <div className="bill-history-card" aria-label="Previous payments">
            <div className="bill-history-card__head">
              <div>
                <span className="bill-history-kicker">
                  <Receipt size={13} /> Payment History
                </span>
                <h2>Previous Razorpay Transactions</h2>
              </div>
              {hasActive && (
                <Link to="/plan" className="bill-link-btn">
                  Open full Plan &amp; Payments →
                </Link>
              )}
            </div>

            {historyLoading ? (
              <p className="bill-history-loading">Loading previous payments...</p>
            ) : (
              <div className="bill-history-table-wrap">
                <table className="bill-history-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Plan</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Order / Payment ID</th>
                      <th style={{ textAlign: "right" }}>Invoice</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.slice(0, 8).map((pay) => {
                      const s = pay.status.toLowerCase();
                      const isPaid =
                        s === "paid" || s === "captured" || s === "success" || s === "completed";
                      const isFailed =
                        s === "failed" || s === "error" || s === "cancelled" || s === "expired";
                      return (
                        <tr key={pay.id}>
                          <td>{formatPlanDate(pay.paidAt || pay.createdAt) || "—"}</td>
                          <td>{formatPlanName(pay.plan)}</td>
                          <td>
                            <strong>{formatPaymentAmount(pay.amountPaise, pay.currency)}</strong>
                            {(pay.gstAmount ?? 0) > 0 && (
                              <small style={{ display: "block", color: "#64748b", fontSize: "0.7rem" }}>
                                {formatPaymentAmount(
                                  pay.baseAmount ?? pay.amountPaise - (pay.gstAmount || 0),
                                  pay.currency
                                )}{" "}
                                + {formatPaymentAmount(pay.gstAmount || 0, pay.currency)} GST (
                                {pay.gstRatePercent || 18}%)
                              </small>
                            )}
                          </td>
                          <td>
                            <span
                              className={`bill-pay-pill${
                                isPaid ? " is-paid" : isFailed ? " is-failed" : " is-pending"
                              }`}
                            >
                              {isPaid ? (
                                <CheckCircle2 size={12} />
                              ) : isFailed ? (
                                <XCircle size={12} />
                              ) : (
                                <CalendarClock size={12} />
                              )}
                              <span>
                                {pay.status.charAt(0).toUpperCase() + pay.status.slice(1)}
                              </span>
                            </span>
                          </td>
                          <td>
                            <code>{pay.paymentId || pay.orderId}</code>
                          </td>
                          <td style={{ textAlign: "right" }}>
                            {isInvoiceEligibleStatus(pay.status) ? (
                              <button
                                type="button"
                                className="bill-logout-btn"
                                style={{ padding: "0.3rem 0.62rem", fontSize: "0.73rem" }}
                                disabled={confirmingOrderId === pay.orderId}
                                onClick={() => void handleOpenInvoice(pay)}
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
            )}
          </div>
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
