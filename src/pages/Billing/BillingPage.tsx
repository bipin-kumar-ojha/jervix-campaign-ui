import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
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
  isSuperAdminAccount,
} from "../../services/authApi";
import {
  createSubscriptionOrder,
  formatPaymentAmount,
  formatPlanName,
  getPaymentHistory,
  verifySubscriptionPayment,
  type PaymentHistoryRecord,
} from "../../services/paymentsApi";
import { loadRazorpayScript } from "../../utils/loadRazorpay";
import { USE_MOCK } from "../../services/httpClient";
import "./BillingPage.scss";

interface BillingLocationState {
  from?: string;
  notice?: string;
}

const PRO_FEATURES = [
  "Bulk email campaigns with real Brevo delivery tracking",
  "Full responsive Template Library & HTML Studio",
  "Smart CSV import with free MX & duplicate validation",
  "Contact groups, bounce suppression & unsubscribe reasons",
  "Real-time open, click, bounce & delivery analytics",
  "Client follow-ups & outreach pipeline management",
] as const;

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
        name: "JervixMail",
        description: "JervixMail Pro Plan (₹499/month)",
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
    try {
      const updated = await refreshProfile();
      if (updated && (isSuperAdminAccount(updated) || updated.hasActiveSubscription)) {
        setSuccessMsg("Subscription confirmed! Redirecting to your dashboard...");
        window.setTimeout(() => {
          navigate("/dashboard", { replace: true });
        }, 700);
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
                    ? "Plan Active"
                    : isExpired
                      ? "Renewal Required"
                      : "Account Approved"}
                </span>
              </span>
              {USE_MOCK && (
                <span className="bill-badge bill-badge--mock">Demo Mode</span>
              )}
            </div>

            <h1>
              {hasActive
                ? "JervixMail Pro Is Active"
                : isExpired
                  ? "Renew JervixMail Pro — ₹499/month"
                  : "Account Approved! Activate JervixMail Pro — ₹499/month"}
            </h1>

            <p className="bill-lead">
              {hasActive
                ? `Your ${user.companyName} workspace has full access to campaign sending, templates, analytics, and lead tools.`
                : isExpired
                  ? "Your previous JervixMail Pro subscription has ended. Reactivate below to resume launching campaigns and test emails."
                  : `Welcome, ${user.companyName}! Your workspace has been approved. Complete your ₹499/month activation via Razorpay to unlock your dashboard.`}
            </p>

            {(user.plan || user.subscriptionStatus || validTillLabel) && (
              <div className="bill-sub-meta">
                <div>
                  <span>Workspace</span>
                  <strong>{user.companyName}</strong>
                </div>
                <div>
                  <span>Plan</span>
                  <strong>
                    {user.plan === "pro_499"
                      ? "JervixMail Pro (pro_499)"
                      : user.plan || "JervixMail Pro"}
                  </strong>
                </div>
                <div>
                  <span>Status</span>
                  <strong className={hasActive ? "is-ok" : "is-warn"}>
                    {user.subscriptionStatus
                      ? user.subscriptionStatus.charAt(0).toUpperCase() +
                        user.subscriptionStatus.slice(1)
                      : hasActive
                        ? "Active"
                        : "Inactive"}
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
                    <span>{hasActive ? "Valid Till" : "Expired On"}</span>
                    <strong className={hasActive ? "is-ok" : "is-danger"}>
                      {validTillLabel}
                    </strong>
                  </div>
                )}
              </div>
            )}

            <div className="bill-features">
              <span className="bill-features__title">
                <Sparkles size={14} />
                Everything included in Pro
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
          </div>

          <aside className="bill-card__right" aria-label="Checkout summary">
            <div className="bill-checkout-box">
              <div className="bill-plan-header">
                <div>
                  <span className="bill-plan-kicker">Monthly Plan · pro_499</span>
                  <h2>JervixMail Pro</h2>
                </div>
                <div className="bill-price">
                  <span className="bill-price__currency">₹</span>
                  <strong>499</strong>
                  <span className="bill-price__period">/month</span>
                </div>
              </div>

              <div className="bill-summary-lines">
                <div>
                  <span>Billing cycle</span>
                  <strong>30 days access</strong>
                </div>
                <div>
                  <span>Account</span>
                  <strong>{user.email}</strong>
                </div>
                <div>
                  <span>Payment gateway</span>
                  <strong>Razorpay (UPI, Cards, NetBanking)</strong>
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
                        ? "Renew Early — ₹499 / Month"
                        : "Pay ₹499 / Month"}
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
                  Secured by Razorpay. Plan activates automatically once verified.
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
    </main>
  );
}
