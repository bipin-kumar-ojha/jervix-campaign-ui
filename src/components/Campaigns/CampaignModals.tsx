import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import {
  applyPreviewMergeTags,
  type CampaignHistoryRecord,
  type EmailTemplate,
} from "../../services/emailCampaignApi";

export function SaveTemplateModal({
  initialName,
  subject,
  saving,
  onClose,
  onConfirm,
}: {
  initialName: string;
  subject: string;
  saving: boolean;
  onClose: () => void;
  onConfirm: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Please enter a template name.");
      return;
    }
    setError(null);
    await onConfirm(name.trim());
  };

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-save-tpl-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">Template Library</span>
            <h2 id="ec-save-tpl-title">Save Email Template</h2>
          </div>
          <button
            type="button"
            className="ec-modal__close"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="ec-modal__body">
          <p className="ec-modal__desc">
            Save your current subject line and HTML body into your reusable template library.
          </p>

          <label className="ec-field">
            <span>Template Name *</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Year-End Free Homepage Follow-Up"
              autoFocus
            />
          </label>

          <div className="ec-summary-chip">
            <small>Subject preview</small>
            <strong>{subject || "(No subject entered yet)"}</strong>
          </div>

          {error && <div className="ec-inline-error">{error}</div>}

          <div className="ec-modal__actions">
            <button
              type="button"
              className="ec-btn ec-btn--ghost"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="ec-btn ec-btn--primary" disabled={saving}>
              {saving ? "Saving..." : "Save Template"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function SendTestModal({
  senderEmail,
  subject,
  sending,
  onClose,
  onConfirm,
}: {
  senderEmail: string;
  subject: string;
  sending: boolean;
  onClose: () => void;
  onConfirm: (testEmail: string) => Promise<void>;
}) {
  const [testEmail, setTestEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = testEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setError("Please enter a valid email address for the test send.");
      return;
    }
    setError(null);
    await onConfirm(cleaned);
  };

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-test-email-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">Pre-Flight Check</span>
            <h2 id="ec-test-email-title">Send Test Email</h2>
          </div>
          <button
            type="button"
            className="ec-modal__close"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="ec-modal__body">
          <p className="ec-modal__desc">
            Dispatch a single sample email from{" "}
            <strong>{senderEmail || "info@jervix.com"}</strong> to inspect inbox rendering before sending to your list.
          </p>

          <label className="ec-field">
            <span>Recipient Test Email *</span>
            <input
              type="email"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              placeholder="e.g., team@company.com"
              autoFocus
            />
          </label>

          <div className="ec-summary-chip">
            <small>Subject line</small>
            <strong>{subject || "(No subject entered)"}</strong>
          </div>

          {error && <div className="ec-inline-error">{error}</div>}

          <div className="ec-modal__actions">
            <button
              type="button"
              className="ec-btn ec-btn--ghost"
              onClick={onClose}
              disabled={sending}
            >
              Cancel
            </button>
            <button type="submit" className="ec-btn ec-btn--primary" disabled={sending}>
              {sending ? "Sending Test..." : "Send Test Email"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function LaunchConfirmModal({
  campaignTitle,
  senderName,
  senderEmail,
  subject,
  recipientCount,
  launching,
  onClose,
  onConfirm,
}: {
  campaignTitle: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  recipientCount: number;
  launching: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-launch-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">Final Review</span>
            <h2 id="ec-launch-title">Confirm &amp; Launch Campaign</h2>
          </div>
          <button
            type="button"
            className="ec-modal__close"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="ec-modal__body">
          <div className="ec-warning-box" role="alert">
            <strong>Verify HTML preview before sending</strong>
            <span>
              Check Desktop and Mobile views and confirm merge tags (
              <code>{"{{name}}"}</code>, <code>{"{{business_name}}"}</code>) render properly before queuing delivery.
            </span>
          </div>

          <dl className="ec-review-grid">
            <div>
              <dt>Campaign Title</dt>
              <dd>{campaignTitle}</dd>
            </div>
            <div>
              <dt>Total Recipients</dt>
              <dd>
                <span className="ec-count-pill">{recipientCount} recipients</span>
              </dd>
            </div>
            <div>
              <dt>Sender</dt>
              <dd>
                {senderName} &lt;{senderEmail}&gt;
              </dd>
            </div>
            <div>
              <dt>Subject Line</dt>
              <dd>{subject}</dd>
            </div>
          </dl>

          <div className="ec-modal__actions">
            <button
              type="button"
              className="ec-btn ec-btn--ghost"
              onClick={onClose}
              disabled={launching}
            >
              Review Preview
            </button>
            <button
              type="button"
              className="ec-btn ec-btn--primary"
              onClick={onConfirm}
              disabled={launching}
            >
              {launching
                ? "Launching Campaign..."
                : `Launch to ${recipientCount} Recipients`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function TemplatePreviewModal({
  template,
  onClose,
  onLoadTemplate,
}: {
  template: EmailTemplate;
  onClose: () => void;
  onLoadTemplate: (template: EmailTemplate) => void;
}) {
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const renderedHtml = applyPreviewMergeTags(template.htmlContent, {
    name: "Rohan Verma",
    businessName: "FinScale Labs",
  });

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal ec-modal--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-tpl-preview-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">Template Preview</span>
            <h2 id="ec-tpl-preview-title">{template.name}</h2>
          </div>
          <div className="ec-modal__head-right">
            <div className="ec-viewport-toggle" role="group" aria-label="Preview width">
              <button
                type="button"
                className={viewport === "desktop" ? "is-active" : ""}
                onClick={() => setViewport("desktop")}
              >
                Desktop
              </button>
              <button
                type="button"
                className={viewport === "mobile" ? "is-active" : ""}
                onClick={() => setViewport("mobile")}
              >
                Mobile
              </button>
            </div>
            <button
              type="button"
              className="ec-modal__close"
              onClick={onClose}
              aria-label="Close preview"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="ec-modal__body">
          <div className="ec-summary-chip">
            <small>Subject (personalized preview)</small>
            <strong>
              {applyPreviewMergeTags(template.subject, {
                name: "Rohan Verma",
                businessName: "FinScale Labs",
              })}
            </strong>
          </div>

          <div className={`ec-preview-stage ec-preview-stage--${viewport}`}>
            <iframe
              sandbox=""
              title={`Preview of ${template.name}`}
              srcDoc={renderedHtml}
            />
          </div>

          <div className="ec-modal__actions">
            <button type="button" className="ec-btn ec-btn--ghost" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="ec-btn ec-btn--primary"
              onClick={() => {
                onLoadTemplate(template);
                onClose();
              }}
            >
              Load into Composer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function HistoryDetailModal({
  record,
  onClose,
}: {
  record: CampaignHistoryRecord;
  onClose: () => void;
}) {
  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-history-detail-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">Campaign Report</span>
            <h2 id="ec-history-detail-title">{record.campaignTitle}</h2>
          </div>
          <button
            type="button"
            className="ec-modal__close"
            onClick={onClose}
            aria-label="Close report"
          >
            <X size={16} />
          </button>
        </div>

        <div className="ec-drawer__body">
          <div className="ec-summary-chip">
            <small>Subject</small>
            <strong>{record.subject}</strong>
          </div>

          <div className="ec-drawer__kpis">
            <article>
              <span>Total</span>
              <strong>{record.total}</strong>
            </article>
            <article className="is-green">
              <span>Sent</span>
              <strong>{record.sent}</strong>
            </article>
            <article className="is-red">
              <span>Failed</span>
              <strong>{record.failed}</strong>
            </article>
            <article>
              <span>Status</span>
              <strong>{record.status}</strong>
            </article>
          </div>

          <div className="ec-drawer__table-wrap">
            <h3>Recipient Delivery Breakdown</h3>
            <div className="ec-table-scroll">
              <table className="ec-table">
                <thead>
                  <tr>
                    <th>Recipient</th>
                    <th>Business</th>
                    <th>Status</th>
                    <th>Delivery Note</th>
                  </tr>
                </thead>
                <tbody>
                  {record.recipients.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="ec-empty-cell">
                        No recipient-level logs available for this campaign.
                      </td>
                    </tr>
                  ) : (
                    record.recipients.map((rec, idx) => (
                      <tr key={`${rec.email}-${idx}`}>
                        <td>
                          <strong>{rec.name}</strong>
                          <small>{rec.email}</small>
                        </td>
                        <td>{rec.businessName}</td>
                        <td>
                          <span
                            className={`ec-status-pill ec-status-pill--${rec.status.toLowerCase()}`}
                          >
                            {rec.status}
                          </span>
                        </td>
                        <td>{rec.detail}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AddContactModal({
  saving,
  onClose,
  onConfirm,
}: {
  saving: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    name: string;
    email: string;
    businessName: string;
    source: string;
  }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [source, setSource] = useState("Manual Entry");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedEmail = email.trim().toLowerCase();
    if (!name.trim()) {
      setError("Contact name is required.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanedEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    setError(null);
    await onConfirm({
      name: name.trim(),
      email: cleanedEmail,
      businessName: businessName.trim() || "—",
      source: source.trim() || "Manual Entry",
    });
  };

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-add-contact-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">Audience</span>
            <h2 id="ec-add-contact-title">Add New Contact</h2>
          </div>
          <button
            type="button"
            className="ec-modal__close"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="ec-modal__body">
          <label className="ec-field">
            <span>Full Name *</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Ananya Sharma"
              autoFocus
            />
          </label>
          <label className="ec-field">
            <span>Email Address *</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g., ananya@company.com"
            />
          </label>
          <label className="ec-field">
            <span>Business / Organization</span>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g., MedBridge Care"
            />
          </label>
          <label className="ec-field">
            <span>Source</span>
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="e.g., Website Form, Referral"
            />
          </label>

          {error && <div className="ec-inline-error">{error}</div>}

          <div className="ec-modal__actions">
            <button
              type="button"
              className="ec-btn ec-btn--ghost"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="ec-btn ec-btn--primary" disabled={saving}>
              {saving ? "Adding..." : "Add Contact"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
