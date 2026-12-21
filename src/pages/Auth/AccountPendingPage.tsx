import { Link, Navigate, useLocation } from "react-router-dom";
import { CheckCircle2, Clock, MailCheck } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import "./AuthPages.scss";

interface PendingState {
  email?: string;
  name?: string;
  companyName?: string;
  message?: string;
}

export default function AccountPendingPage() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const state = (location.state as PendingState | null) || null;

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <main className="auth-layout">
      <aside className="auth-showcase">
        <div className="auth-glass-card">
          <div className="auth-brand">
            <img src="/assets/jervixMail-light-transparent.png" alt="JervixMail" />
          </div>

          <p className="auth-glass-card__welcome">Registration received</p>
          <h1>Your Workspace Is Almost Ready.</h1>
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
            <span>Under Review</span>
          </div>

          <h2 id="pending-heading">Account Under Review</h2>
          <p className="auth-card__subtitle">
            {state?.message ||
              "Your account is under review. Please check your email later for confirmation, then come back and log in once approved."}
          </p>

          {(state?.email || state?.companyName) && (
            <div className="auth-pending-meta">
              {state.companyName && (
                <div>
                  <span>Workspace</span>
                  <strong>{state.companyName}</strong>
                </div>
              )}
              {state.name && (
                <div>
                  <span>Name</span>
                  <strong>{state.name}</strong>
                </div>
              )}
              {state.email && (
                <div>
                  <span>Email</span>
                  <strong>{state.email}</strong>
                </div>
              )}
            </div>
          )}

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
              <span>Check your email for confirmation &amp; log in</span>
            </div>
          </div>

          <div className="auth-pending-actions">
            <Link to="/login" className="auth-submit">
              Back to Log In
            </Link>
            <Link to="/register" className="auth-secondary-btn">
              Register another workspace
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
