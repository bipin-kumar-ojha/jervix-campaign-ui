import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { CheckCircle2, Clock, MailCheck, RefreshCw } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { getPostAuthRoute, isSuperAdminAccount } from "../../services/authApi";
import "./AuthPages.scss";

interface PendingState {
  email?: string;
  name?: string;
  companyName?: string;
  message?: string;
  approvalStatus?: string;
}

export default function AccountPendingPage() {
  const { isAuthenticated, user, refreshProfile, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const state = (location.state as PendingState | null) || null;
  const [checking, setChecking] = useState(false);

  if (isAuthenticated && user && (isSuperAdminAccount(user) || user.approvalStatus === "approved")) {
    return <Navigate to={getPostAuthRoute(user)} replace />;
  }

  const displayEmail = state?.email || user?.email;
  const displayName = state?.name || user?.name;
  const displayCompany = state?.companyName || user?.companyName;
  const isRejected = (state?.approvalStatus || user?.approvalStatus) === "rejected";

  const handleRefresh = async () => {
    setChecking(true);
    try {
      const updated = await refreshProfile();
      if (updated && (isSuperAdminAccount(updated) || updated.approvalStatus === "approved")) {
        navigate(getPostAuthRoute(updated), { replace: true });
      }
    } finally {
      setChecking(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  return (
    <main className="auth-layout">
      <aside className="auth-showcase">
        <div className="auth-glass-card">
          <div className="auth-brand">
            <img src="/assets/jervixMail-light-transparent.png" alt="JervixMail" />
          </div>

          <p className="auth-glass-card__welcome">
            {isRejected ? "Account status" : "Registration received"}
          </p>
          <h1>
            {isRejected
              ? "Account Not Approved."
              : "Your Workspace Is Almost Ready."}
          </h1>
          <p className="auth-glass-card__desc">
            Every new workspace is briefly reviewed by our team to keep email
            deliverability high and protect sender reputation.
          </p>

          <div className="auth-glass-card__footer">
            <div>Already received approval?</div>
            <Link to="/login">Log In</Link>
          </div>
        </div>
      </aside>

      <section className="auth-panel" aria-labelledby="pending-heading">
        <div className="auth-card">
          <div className="auth-card__mobile-brand">
            <img src="/assets/jervixMail-logo.png" alt="JervixMail" />
          </div>

          <div className="auth-pending-icon" aria-hidden="true">
            <Clock size={26} />
          </div>

          <div className="auth-pending-badge">
            <span>{isRejected ? "Not Approved" : "Under Review"}</span>
          </div>

          <h2 id="pending-heading">
            {isRejected ? "Registration Not Approved" : "Account Under Review"}
          </h2>
          <p className="auth-card__subtitle">
            {state?.message ||
              (isRejected
                ? "Your registration could not be approved at this time. Please contact info@jervix.com for assistance."
                : "Your account is under review. Please check your email later for confirmation, then come back and log in once approved.")}
          </p>

          {(displayEmail || displayCompany) && (
            <div className="auth-pending-meta">
              {displayCompany && (
                <div>
                  <span>Workspace</span>
                  <strong>{displayCompany}</strong>
                </div>
              )}
              {displayName && (
                <div>
                  <span>Name</span>
                  <strong>{displayName}</strong>
                </div>
              )}
              {displayEmail && (
                <div>
                  <span>Email</span>
                  <strong>{displayEmail}</strong>
                </div>
              )}
            </div>
          )}

          {!isRejected && (
            <div className="auth-pending-steps" aria-label="Approval progress">
              <div className="auth-pending-step is-done">
                <span className="auth-pending-step__icon">
                  <CheckCircle2 size={15} />
                </span>
                <span>Registration submitted successfully</span>
              </div>
              <div className="auth-pending-step is-active">
                <span className="auth-pending-step__icon">
                  <Clock size={14} />
                </span>
                <span>Account review &amp; approval in progress</span>
              </div>
              <div className="auth-pending-step">
                <span className="auth-pending-step__icon">
                  <MailCheck size={14} />
                </span>
                <span>Activate JervixMail Pro (₹499/mo + 18% GST) &amp; enter dashboard</span>
              </div>
            </div>
          )}

          <div className="auth-pending-actions">
            {isAuthenticated ? (
              <>
                <button
                  type="button"
                  className="auth-submit"
                  onClick={() => void handleRefresh()}
                  disabled={checking}
                  style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "0.45rem" }}
                >
                  <RefreshCw size={15} />
                  <span>{checking ? "Checking approval..." : "Refresh Approval Status"}</span>
                </button>
                <button
                  type="button"
                  className="auth-secondary-btn"
                  onClick={handleLogout}
                >
                  Log out
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="auth-submit">
                  Back to Log In
                </Link>
                <Link to="/register" className="auth-secondary-btn">
                  Register another workspace
                </Link>
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
