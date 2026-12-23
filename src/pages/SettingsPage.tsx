import { useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { isProtectedSuperAdmin } from "../services/authApi";
import { API_ORIGIN, USE_MOCK } from "../services/httpClient";

export default function SettingsPage() {
  const { user, updateProfile } = useAuth();
  const isProtectedSuperAdminAccount = isProtectedSuperAdmin(user);
  const [name, setName] = useState(user?.name || "");
  const [companyName, setCompanyName] = useState(user?.companyName || "");
  const [defaultSenderName, setDefaultSenderName] = useState(
    user?.defaultSenderName || user?.companyName || ""
  );
  const [defaultSenderEmail, setDefaultSenderEmail] = useState(
    user?.defaultSenderEmail || user?.email || ""
  );
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (isProtectedSuperAdminAccount) {
      setError("Super Admin account is protected and cannot be modified.");
      return;
    }
    setSaving(true);
    setError(null);
    setToast(null);
    try {
      await updateProfile({
        name,
        companyName,
        defaultSenderName,
        defaultSenderEmail,
      });
      setToast("Workspace profile and default sender settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="ec-page">
      <section className="ec-hero">
        <div className="ec-shell">
          <div className="ec-hero__top">
            <div className="ec-hero__copy">
              <span className="ec-hero__pill">
                <span className="ec-hero__dot" />
                Workspace Configuration
              </span>
              <h1>
                Account &amp; <span>Sender Settings</span>
              </h1>
              <p>
                Update your workspace details, default From name and email for new campaigns, and review your connected API environment.
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="ec-shell ec-body">
        {toast && (
          <div className="ec-banner ec-banner--success" role="status">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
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

        <div className="ec-settings-grid">
          <form className="ec-card" onSubmit={handleSave}>
            <div className="ec-card__head">
              <div>
                <span className="ec-step-kicker">Profile &amp; Defaults</span>
                <h2>Workspace Settings</h2>
              </div>
              {isProtectedSuperAdminAccount && (
                <span className="ec-status-pill ec-status-pill--sent">
                  <Lock size={12} style={{ marginRight: "0.25rem", verticalAlign: "-1px" }} />
                  Protected
                </span>
              )}
            </div>

            {isProtectedSuperAdminAccount && (
              <div className="ec-banner ec-banner--error" role="status" style={{ marginBottom: "1rem" }}>
                <span>
                  This Super Admin account is permanently protected and cannot be edited, rejected, or deleted by any user — including itself.
                </span>
              </div>
            )}

            <label className="ec-field">
              <span>Full Name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={isProtectedSuperAdminAccount}
                required
              />
            </label>

            <label className="ec-field">
              <span>Account Email</span>
              <input type="email" value={user?.email || ""} disabled />
            </label>

            <label className="ec-field">
              <span>Company / Workspace Name</span>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                disabled={isProtectedSuperAdminAccount}
                required
              />
            </label>

            <label className="ec-field">
              <span>Default Sender Name</span>
              <input
                type="text"
                value={defaultSenderName}
                onChange={(e) => setDefaultSenderName(e.target.value)}
                placeholder="e.g., Jervix Technologies"
                disabled={isProtectedSuperAdminAccount}
              />
            </label>

            <label className="ec-field">
              <span>Default Sender Email</span>
              <input
                type="email"
                value={defaultSenderEmail}
                onChange={(e) => setDefaultSenderEmail(e.target.value)}
                placeholder="e.g., info@jervix.com"
                disabled={isProtectedSuperAdminAccount}
              />
            </label>

            <div className="ec-action-bar">
              <span className="ec-muted-note">
                {isProtectedSuperAdminAccount
                  ? "Super Admin profile is read-only"
                  : "Applied automatically to new campaigns"}
              </span>
              <button
                type="submit"
                className="ec-btn ec-btn--primary"
                disabled={saving || isProtectedSuperAdminAccount}
              >
                {saving ? "Saving..." : isProtectedSuperAdminAccount ? "Protected" : "Save Settings"}
              </button>
            </div>
          </form>

          <section className="ec-card">
            <div className="ec-card__head">
              <div>
                <span className="ec-step-kicker">Backend Connection</span>
                <h2>API Environment</h2>
              </div>
              <span
                className={`ec-status-pill ${
                  USE_MOCK ? "ec-status-pill--draft" : "ec-status-pill--sent"
                }`}
              >
                {USE_MOCK ? "Mock / Local" : "Live API"}
              </span>
            </div>

            <dl className="ec-review-grid">
              <div>
                <dt>API Origin</dt>
                <dd>{API_ORIGIN}</dd>
              </div>
              <div>
                <dt>Auth Endpoints</dt>
                <dd>/api/v1/auth/*</dd>
              </div>
              <div>
                <dt>Campaign Endpoints</dt>
                <dd>/api/v1/campaigns/*</dd>
              </div>
              <div>
                <dt>Offline Demo Flag</dt>
                <dd>{USE_MOCK ? "VITE_USE_MOCK=true" : "VITE_USE_MOCK=false"}</dd>
              </div>
            </dl>

            <div className="ec-summary-chip">
              <small>Sample .env configuration</small>
              <pre className="ec-code-block" style={{ marginTop: "0.5rem" }}>
{`VITE_API_BASE_URL=https://mailapi.jervix.com
# Or point to your local dev server:
# VITE_API_BASE_URL=http://localhost:4000
VITE_USE_MOCK=false`}
              </pre>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
