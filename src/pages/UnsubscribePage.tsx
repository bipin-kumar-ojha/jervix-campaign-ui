import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, MailX } from "lucide-react";
import { unsubscribeEmail } from "../services/emailCampaignApi";
import { USE_MOCK } from "../services/httpClient";
import "./UnsubscribePage.scss";

const REASONS = [
  "Emails are no longer relevant to me",
  "I receive too many emails",
  "I didn't sign up for these emails",
  "Other",
] as const;

export default function UnsubscribePage() {
  const [searchParams] = useSearchParams();
  const initialEmail = (searchParams.get("email") || "").trim().toLowerCase();
  const token = searchParams.get("token") || undefined;
  const campaignId = searchParams.get("campaignId") || undefined;

  const [email, setEmail] = useState(initialEmail);
  const [reason, setReason] = useState<string>(REASONS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const cleanedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setError("Please enter a valid email address to unsubscribe.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await unsubscribeEmail({
        email: cleanedEmail,
        token,
        campaignId,
        reason,
      });
      setDoneMessage(result.message);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to process your unsubscribe request. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="unsub-page">
      <section className="unsub-card" aria-labelledby="unsub-heading">
        <header className="unsub-card__header">
          <img src="/assets/jervixMail-logo.png" alt="JervixMail" />
        </header>

        <div className="unsub-card__body">
          {doneMessage ? (
            <div className="unsub-success" role="status">
              <span className="unsub-success__icon">
                <CheckCircle2 size={30} />
              </span>
              <h1 id="unsub-heading">You&rsquo;re unsubscribed</h1>
              <p>{doneMessage}</p>
              <p style={{ fontSize: "0.82rem", color: "#64748b" }}>
                You will no longer receive promotional campaigns from us at{" "}
                <strong>{email.trim().toLowerCase()}</strong>.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} style={{ display: "grid", gap: "1.1rem" }} noValidate>
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                <MailX size={22} color="#0d8a78" />
                <h1 id="unsub-heading">Unsubscribe from emails</h1>
              </div>

              <p>
                Confirm below to stop receiving future promotional and campaign emails from Jervix Technologies.
              </p>

              {USE_MOCK && (
                <div className="unsub-mock-note">
                  Demo Mode enabled (<code>VITE_USE_MOCK=true</code>). This unsubscribe status is saved locally.
                </div>
              )}

              {error && (
                <div className="auth-alert" role="alert">
                  <AlertCircle size={17} />
                  <span>{error}</span>
                </div>
              )}

              {initialEmail ? (
                <div className="unsub-email-pill">{initialEmail}</div>
              ) : (
                <label className="ec-field">
                  <span>Email Address *</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="you@company.com"
                    required
                  />
                </label>
              )}

              <div className="unsub-reasons">
                <span>Optional: Tell us why you&rsquo;re leaving</span>
                {REASONS.map((option) => (
                  <label
                    key={option}
                    className={`unsub-reason-item${reason === option ? " is-selected" : ""}`}
                  >
                    <input
                      type="radio"
                      name="reason"
                      value={option}
                      checked={reason === option}
                      onChange={() => setReason(option)}
                    />
                    <span>{option}</span>
                  </label>
                ))}
              </div>

              <button type="submit" className="unsub-submit" disabled={submitting}>
                {submitting ? "Updating preferences..." : "Confirm Unsubscribe"}
              </button>
            </form>
          )}
        </div>

        <footer className="unsub-footer">
          Powered by JervixMail · <Link to="/login">Sign in to workspace</Link>
        </footer>
      </section>
    </main>
  );
}
