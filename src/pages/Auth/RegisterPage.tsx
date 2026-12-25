import { useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { getPostAuthRoute } from "../../services/authApi";
import { USE_MOCK } from "../../services/httpClient";
import "./AuthPages.scss";

export default function RegisterPage() {
  const { isAuthenticated, user, register } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isAuthenticated && user) {
    return <Navigate to={getPostAuthRoute(user)} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Please enter your full name.");
      return;
    }
    if (!companyName.trim()) {
      setError("Please enter your company or workspace name.");
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError("Please enter a valid work email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!acceptedTerms) {
      setError("Please accept the sending policy to continue.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await register({
        name: name.trim(),
        companyName: companyName.trim(),
        email: normalizedEmail,
        password,
      });
      navigate("/under-review", {
        replace: true,
        state: {
          email: result.email,
          name: result.name,
          companyName: result.companyName,
          message: result.message,
        },
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create your account. Please try again."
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

          <p className="auth-glass-card__welcome">Get started with</p>
          <h1>Your Dedicated Outreach OS.</h1>
          <p className="auth-glass-card__desc">
            Create your workspace in seconds to import CSV lists, author reusable
            HTML campaigns, send pre-flight tests, and track delivery logs.
          </p>

          <div className="auth-glass-card__footer">
            <div>Already have an account?</div>
            <Link to="/login">Log In</Link>
          </div>
        </div>
      </aside>

      <section className="auth-panel" aria-labelledby="register-heading">
        <div className="auth-card auth-card--wide">
          <div className="auth-card__mobile-brand">
            <img src="/assets/jervixMail-logo.png" alt="JervixMail" />
          </div>

          <h2 id="register-heading">Create Workspace</h2>
          <p className="auth-card__subtitle">
            Register your organization to start launching email campaigns
          </p>

          {USE_MOCK && (
            <div className="auth-mock-banner" role="note">
              Offline Demo Mode enabled (<code>VITE_USE_MOCK=true</code>). Your account will be stored locally in your browser.
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="auth-alert" role="alert">
                <AlertCircle size={17} />
                <span>{error}</span>
              </div>
            )}

            <div className="auth-row-2">
              <div className="auth-field">
                <label htmlFor="reg-name">Full Name</label>
                <input
                  id="reg-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  placeholder="Bipin Kumar"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError(null);
                  }}
                  required
                />
              </div>

              <div className="auth-field">
                <label htmlFor="reg-company">Workspace Name</label>
                <input
                  id="reg-company"
                  name="companyName"
                  type="text"
                  autoComplete="organization"
                  placeholder="Jervix Technologies"
                  value={companyName}
                  onChange={(e) => {
                    setCompanyName(e.target.value);
                    if (error) setError(null);
                  }}
                  required
                />
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="reg-email">Work Email Address</label>
              <input
                id="reg-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                required
              />
            </div>

            <div className="auth-row-2">
              <div className="auth-field">
                <label htmlFor="reg-password">Password</label>
                <div className="auth-password-group">
                  <input
                    id="reg-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Min. 8 chars"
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
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="auth-field">
                <label htmlFor="reg-confirm">Confirm Password</label>
                <input
                  id="reg-confirm"
                  name="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Repeat password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  required
                />
              </div>
            </div>

            <span className="auth-hint">Minimum 8 characters required.</span>

            <label className="auth-checkbox">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
              />
              <span>I will only send campaigns to opted-in or verified contacts.</span>
            </label>

            <button type="submit" className="auth-submit" disabled={submitting}>
              {submitting ? "Creating workspace..." : "Create workspace"}
            </button>
          </form>

          <div className="auth-switch">
            Already have an account?
            <Link to="/login">Log in</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
