import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, Clock, Eye, EyeOff } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { getPostAuthRoute } from "../../services/authApi";
import { USE_MOCK } from "../../services/httpClient";
import "./AuthPages.scss";

export default function LoginPage() {
  const { isAuthenticated, user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const requestedFrom = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isAuthenticated && user) {
    const dest = getPostAuthRoute(user);
    const target =
      dest === "/dashboard" && requestedFrom && requestedFrom !== "/billing"
        ? requestedFrom
        : dest;
    return <Navigate to={target} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setError("Please enter your email and password.");
      return;
    }

    setSubmitting(true);
    try {
      const session = await login({ email: normalizedEmail, password, rememberMe: remember });
      const dest = getPostAuthRoute(session.user);
      const target =
        dest === "/dashboard" && requestedFrom && requestedFrom !== "/billing"
          ? requestedFrom
          : dest;
      navigate(target, { replace: true });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to sign in. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-layout">
      <aside className="auth-showcase">
        <div className="auth-glass-card">
          <div className="auth-brand">
            <img src="/assets/jervixMail-light-transparent.png" alt="JervixMail" />
          </div>

          <p className="auth-glass-card__welcome">Welcome to</p>
          <h1>Your Unified Campaign Studio.</h1>
          <p className="auth-glass-card__desc">
            We are glad to see you again! Access your contacts, HTML templates,
            bulk campaigns, and delivery logs in one place.
          </p>

          <div className="auth-glass-card__footer">
            <div>Don&apos;t have an account?</div>
            <Link to="/register">Register</Link>
          </div>
        </div>
      </aside>

      <section className="auth-panel" aria-labelledby="login-heading">
        <div className="auth-card">
          <div className="auth-card__mobile-brand">
            <img src="/assets/jervixMail-logo.png" alt="JervixMail" />
          </div>

          <h2 id="login-heading">Log In</h2>
          <p className="auth-card__subtitle">
            Log in to continue to your Jervix Campaign workspace
          </p>

          {USE_MOCK && (
            <div className="auth-mock-banner" role="note">
              Offline Demo Mode enabled (<code>VITE_USE_MOCK=true</code>). Register an account or sign in locally.
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {error && (() => {
              const isPending = /under review|pending|approv/i.test(error);
              return (
                <div
                  className={`auth-alert${isPending ? " auth-alert--pending" : ""}`}
                  role="alert"
                >
                  {isPending ? <Clock size={17} /> : <AlertCircle size={17} />}
                  <span>{error}</span>
                </div>
              );
            })()}

            <div className="auth-field">
              <label htmlFor="login-email">Email Address</label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                required
              />
            </div>

            <div className="auth-field">
              <label htmlFor="login-password">Password</label>
              <div className="auth-password-group">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  required
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <label className="auth-checkbox">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              <span>Remember me</span>
            </label>

            <button type="submit" className="auth-submit" disabled={submitting}>
              {submitting ? "Logging in..." : "Log in"}
            </button>
          </form>

          <div className="auth-switch">
            Don&apos;t have an account?
            <Link to="/register">Create workspace</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
