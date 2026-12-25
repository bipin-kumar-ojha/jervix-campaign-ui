import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Download,
  FolderPlus,
  Maximize2,
  Minimize2,
  Monitor,
  Pencil,
  Search,
  Send,
  Smartphone,
  Trash2,
  Upload,
  UserX,
  X,
} from "lucide-react";
import {
  buildRecipientsFromMapping,
  CSV_FIELD_DEFINITIONS,
  inspectRawCsv,
  type CsvColumnMapping,
  type CsvFieldKey,
  type CsvRecipientRow,
} from "../../utils/csvParser";
import {
  applyPreviewMergeTags,
  buildUnsubscribedEntries,
  SUGGESTED_GROUP_NAMES,
  type CampaignHistoryRecord,
  type CampaignLeadRecipient,
  type ContactGroup,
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

const SAMPLE_EMAIL_PREVIEW_RECIPIENT = {
  name: "Rohan Verma",
  businessName: "FinScale Labs",
  email: "rohan@finscalelabs.in",
};

export function TemplatePreviewModal({
  template,
  onClose,
  onLoadTemplate,
  onEditTemplate,
}: {
  template: EmailTemplate;
  onClose: () => void;
  onLoadTemplate: (template: EmailTemplate) => void;
  onEditTemplate?: (template: EmailTemplate) => void;
}) {
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");
  const [expanded, setExpanded] = useState(false);

  const sampleRecipient = SAMPLE_EMAIL_PREVIEW_RECIPIENT;

  const renderedHtml = useMemo(
    () => applyPreviewMergeTags(template.htmlContent, SAMPLE_EMAIL_PREVIEW_RECIPIENT),
    [template.htmlContent]
  );

  const renderedSubject = useMemo(
    () => applyPreviewMergeTags(template.subject, SAMPLE_EMAIL_PREVIEW_RECIPIENT),
    [template.subject]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  return (
    <div
      className={`ec-modal-backdrop ec-reader-backdrop${expanded ? " is-expanded" : ""}`}
      role="presentation"
      onClick={onClose}
    >
      <div
        className={`ec-reader${expanded ? " is-expanded" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-tpl-preview-title"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Toolbar */}
        <div className="ec-reader__bar">
          <div className="ec-reader__title-group">
            <span className="ec-modal__kicker">Email Reader Preview</span>
            <h2 id="ec-tpl-preview-title" title={template.name}>
              {template.name}
            </h2>
          </div>

          <div className="ec-reader__controls">
            <div className="ec-viewport-toggle" role="group" aria-label="Preview width">
              <button
                type="button"
                className={viewport === "desktop" ? "is-active" : ""}
                onClick={() => setViewport("desktop")}
                title="Desktop email view"
              >
                <Monitor size={13} />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                className={viewport === "mobile" ? "is-active" : ""}
                onClick={() => setViewport("mobile")}
                title="Mobile email view (390px)"
              >
                <Smartphone size={13} />
                <span>Mobile</span>
              </button>
            </div>

            <button
              type="button"
              className="ec-reader__icon-btn"
              onClick={() => setExpanded((v) => !v)}
              title={expanded ? "Exit full screen" : "Expand full screen"}
              aria-label={expanded ? "Exit full screen" : "Expand full screen"}
            >
              {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>

            <button
              type="button"
              className="ec-reader__icon-btn"
              onClick={onClose}
              title="Close preview (Esc)"
              aria-label="Close preview"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Realistic Email Inbox Envelope Header */}
        <div className="ec-reader__envelope">
          <div className="ec-reader__subject" title={renderedSubject}>
            {renderedSubject || "(No subject)"}
          </div>
          <div className="ec-reader__meta">
            <span className="ec-reader__avatar" aria-hidden="true">J</span>
            <div className="ec-reader__addresses">
              <span>
                <strong>JervixMail</strong>{" "}
                <small>&lt;info@jervix.com&gt;</small>
              </span>
              <small className="ec-reader__to">
                To: {sampleRecipient.name} ({sampleRecipient.businessName}) &lt;
                {sampleRecipient.email}&gt;
              </small>
            </div>
            <span className="ec-reader__sample-pill">Sample Merge Preview</span>
          </div>
        </div>

        {/* Full-Height Clear Email Body Stage (single scrollbar inside email) */}
        <div className={`ec-reader__stage ec-reader__stage--${viewport}`}>
          <div className="ec-reader__sheet">
            <iframe
              sandbox=""
              title={`Full email preview of ${template.name}`}
              srcDoc={renderedHtml}
            />
          </div>
        </div>

        {/* Crisp Footer Actions */}
        <div className="ec-reader__footer">
          <span className="ec-reader__hint">
            Scroll inside the email to read from top to bottom · Press Esc to close
          </span>
          <div className="ec-reader__actions">
            <button type="button" className="ec-btn ec-btn--ghost ec-btn--sm" onClick={onClose}>
              Close
            </button>
            {onEditTemplate && (
              <button
                type="button"
                className="ec-btn ec-btn--ghost ec-btn--sm"
                onClick={() => {
                  onClose();
                  onEditTemplate(template);
                }}
              >
                <Pencil size={13} />
                <span>Edit HTML</span>
              </button>
            )}
            <button
              type="button"
              className="ec-btn ec-btn--primary ec-btn--sm"
              onClick={() => {
                onLoadTemplate(template);
                onClose();
              }}
            >
              <Send size={13} />
              <span>Use in Campaign</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function HistoryDetailModal({
  record,
  syncing = false,
  onSync,
  onClose,
}: {
  record: CampaignHistoryRecord;
  syncing?: boolean;
  onSync?: () => void;
  onClose: () => void;
}) {
  const formatRecipientBadge = (rec: CampaignHistoryRecord["recipients"][number]) => {
    if (rec.status === "Bounced") {
      if (rec.detail.toLowerCase().includes("hard bounce")) return "Hard bounce";
      if (rec.detail.toLowerCase().includes("soft bounce")) return "Soft bounce";
    }
    if (rec.status === "Opened" && rec.detail.toLowerCase().includes("first opening")) {
      return "First opening";
    }
    return rec.status;
  };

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
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            {onSync && (
              <button
                type="button"
                className="ec-btn ec-btn--ghost"
                onClick={onSync}
                disabled={syncing}
                style={{ padding: "0.4rem 0.75rem", fontSize: "0.78rem" }}
              >
                {syncing ? "Syncing..." : "Sync Brevo"}
              </button>
            )}
            <button
              type="button"
              className="ec-modal__close"
              onClick={onClose}
              aria-label="Close report"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="ec-drawer__body">
          <div className="ec-summary-chip">
            <small>Subject</small>
            <strong>{record.subject}</strong>
            {record.lastSyncedAt && (
              <small style={{ display: "block", marginTop: "0.25rem", color: "#64748b" }}>
                Last synced with Brevo: {new Date(record.lastSyncedAt).toLocaleString()}
              </small>
            )}
          </div>

          <div className="ec-drawer__kpis" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(92px, 1fr))" }}>
            <article>
              <span>Total</span>
              <strong>{record.total}</strong>
            </article>
            <article className="is-green">
              <span>Delivered</span>
              <strong>{record.delivered}</strong>
            </article>
            <article>
              <span>Opened</span>
              <strong>{record.opened}</strong>
            </article>
            <article>
              <span>Clicked</span>
              <strong>{record.clicked}</strong>
            </article>
            <article className="is-red">
              <span>Bounced / Failed</span>
              <strong>{record.failed}</strong>
            </article>
            <article>
              <span>Skipped</span>
              <strong>{record.skipped}</strong>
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
                    <th>Brevo Event / Note</th>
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
                            {formatRecipientBadge(rec)}
                          </span>
                        </td>
                        <td>
                          <span>{rec.detail}</span>
                          {rec.lastEventAt && (
                            <small style={{ display: "block", color: "#64748b" }}>
                              {new Date(rec.lastEventAt).toLocaleString()}
                            </small>
                          )}
                        </td>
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

export function UnsubscribedUsersModal({
  leads,
  history,
  onClose,
}: {
  leads: CampaignLeadRecipient[];
  history: CampaignHistoryRecord[];
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [reasonFilter, setReasonFilter] = useState<string>("All");

  const entries = useMemo(
    () => buildUnsubscribedEntries(leads, history),
    [leads, history]
  );

  const reasonCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of entries) {
      map.set(item.reason, (map.get(item.reason) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [entries]);

  const withReasonCount = useMemo(
    () => entries.filter((e) => e.hasExplicitReason).length,
    [entries]
  );

  const fromCampaignCount = useMemo(
    () => entries.filter((e) => Boolean(e.campaignTitle)).length,
    [entries]
  );

  const topReason = useMemo(() => {
    const explicit = reasonCounts.find(([r]) => r !== "No reason provided");
    return explicit ? explicit[0] : reasonCounts[0]?.[0] || "—";
  }, [reasonCounts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((item) => {
      if (reasonFilter !== "All" && item.reason !== reasonFilter) return false;
      if (!q) return true;
      return (
        item.email.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.businessName.toLowerCase().includes(q) ||
        item.reason.toLowerCase().includes(q) ||
        (item.campaignTitle || "").toLowerCase().includes(q) ||
        (item.detailNote || "").toLowerCase().includes(q) ||
        item.groups.some((g) => g.toLowerCase().includes(q))
      );
    });
  }, [entries, reasonFilter, search]);

  const handleExportCsv = () => {
    const header = [
      "Name",
      "Email",
      "Business",
      "Groups",
      "Why They Left",
      "Source",
      "Detail Note",
      "Campaign",
      "Unsubscribed At",
    ];
    const escape = (v: string) => `"${(v || "").replace(/"/g, '""')}"`;
    const rows = filtered.map((e) =>
      [
        e.name,
        e.email,
        e.businessName === "—" ? "" : e.businessName,
        e.groups.join("; "),
        e.reason,
        e.sourceLabel,
        e.detailNote || "",
        e.campaignTitle || "",
        e.unsubscribedAt ? new Date(e.unsubscribedAt).toISOString() : "",
      ]
        .map(escape)
        .join(",")
    );
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `unsubscribed-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-drawer ec-drawer--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-unsub-users-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">Audience Feedback</span>
            <h2 id="ec-unsub-users-title">Unsubscribed Users &amp; Reasons</h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            {filtered.length > 0 && (
              <button
                type="button"
                className="ec-btn ec-btn--ghost"
                onClick={handleExportCsv}
                style={{ padding: "0.4rem 0.78rem", fontSize: "0.78rem", gap: "0.35rem" }}
              >
                <Download size={14} />
                <span>Export CSV</span>
              </button>
            )}
            <button
              type="button"
              className="ec-modal__close"
              onClick={onClose}
              aria-label="Close unsubscribed users dialog"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="ec-drawer__body">
          <div
            className="ec-drawer__kpis"
            style={{ gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))" }}
          >
            <article className="is-red">
              <span>Total Unsubscribed</span>
              <strong>{entries.length}</strong>
            </article>
            <article>
              <span>Reason Provided</span>
              <strong>{withReasonCount}</strong>
            </article>
            <article>
              <span>Linked to Campaign</span>
              <strong>{fromCampaignCount}</strong>
            </article>
            <article>
              <span>Top Reason</span>
              <strong
                style={{ fontSize: "0.82rem", lineHeight: 1.3, fontWeight: 700 }}
                title={topReason}
              >
                {topReason}
              </strong>
            </article>
          </div>

          {entries.length > 0 && (
            <>
              <div className="ec-unsub-toolbar">
                <label className="ec-unsub-search">
                  <Search size={14} />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search name, email, business, reason, or campaign..."
                  />
                </label>
              </div>

              {reasonCounts.length > 1 && (
                <div className="ec-unsub-pills" role="group" aria-label="Filter by reason">
                  <button
                    type="button"
                    className={`ec-unsub-pill${reasonFilter === "All" ? " is-active" : ""}`}
                    onClick={() => setReasonFilter("All")}
                  >
                    All <span>{entries.length}</span>
                  </button>
                  {reasonCounts.map(([reason, count]) => (
                    <button
                      key={reason}
                      type="button"
                      className={`ec-unsub-pill${reasonFilter === reason ? " is-active" : ""}`}
                      onClick={() => setReasonFilter(reason)}
                      title={reason}
                    >
                      <span className="ec-unsub-pill__label">{reason}</span>
                      <span>{count}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          <div className="ec-drawer__table-wrap">
            <h3>
              Opted-Out Contacts{" "}
              <small style={{ color: "#64748b", fontWeight: 500 }}>
                ({filtered.length} shown)
              </small>
            </h3>
            {entries.length === 0 ? (
              <div className="ec-unsub-empty">
                <span className="ec-unsub-empty__icon">
                  <UserX size={20} />
                </span>
                <strong>No unsubscribed contacts yet</strong>
                <p>
                  When someone clicks Unsubscribe in an email or opts out via Brevo,
                  their details and reason for leaving will appear here.
                </p>
              </div>
            ) : (
              <div className="ec-table-scroll">
                <table className="ec-table">
                  <thead>
                    <tr>
                      <th>Contact</th>
                      <th>Business &amp; Group</th>
                      <th>Why They Left</th>
                      <th>Campaign</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="ec-empty-cell">
                          No unsubscribed contacts match your search or reason filter.
                        </td>
                      </tr>
                    ) : (
                      filtered.map((item) => (
                        <tr key={item.email}>
                          <td>
                            <strong>{item.name}</strong>
                            <small>{item.email}</small>
                          </td>
                          <td>
                            <span>{item.businessName}</span>
                            {item.groups.length > 0 && (
                              <small style={{ display: "block", color: "#0d8a78" }}>
                                {item.groups.join(", ")}
                              </small>
                            )}
                          </td>
                          <td>
                            <span
                              className={`ec-unsub-reason${
                                item.hasExplicitReason ? " is-explicit" : ""
                              }`}
                            >
                              {item.reason}
                            </span>
                            <div className="ec-unsub-meta">
                              <span className="ec-unsub-source">{item.sourceLabel}</span>
                              {item.detailNote && (
                                <small>{item.detailNote}</small>
                              )}
                            </div>
                          </td>
                          <td>
                            {item.campaignTitle ? (
                              <span style={{ fontSize: "0.79rem", color: "#334155" }}>
                                {item.campaignTitle}
                              </span>
                            ) : (
                              <small style={{ color: "#94a3b8" }}>—</small>
                            )}
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            {item.unsubscribedAt ? (
                              <>
                                <span style={{ fontSize: "0.79rem", color: "#334155" }}>
                                  {new Date(item.unsubscribedAt).toLocaleDateString("en-IN", {
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                  })}
                                </span>
                                <small style={{ display: "block", color: "#94a3b8" }}>
                                  {new Date(item.unsubscribedAt).toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </small>
                              </>
                            ) : (
                              <small style={{ color: "#94a3b8" }}>—</small>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function AddContactModal({
  saving,
  groups,
  defaultGroups = [],
  onClose,
  onCreateGroupInline,
  onConfirm,
}: {
  saving: boolean;
  groups: ContactGroup[];
  defaultGroups?: string[];
  onClose: () => void;
  onCreateGroupInline: (name: string) => Promise<void>;
  onConfirm: (payload: {
    name: string;
    email: string;
    businessName: string;
    source: string;
    groups: string[];
    website?: string;
    phone?: string;
    location?: string;
    category?: string;
  }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [source, setSource] = useState("Manual Entry");
  const [website, setWebsite] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [category, setCategory] = useState("");
  const [selectedGroups, setSelectedGroups] = useState<string[]>(defaultGroups);
  const [newGroupInput, setNewGroupInput] = useState("");
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleGroup = (groupName: string) => {
    setSelectedGroups((prev) =>
      prev.includes(groupName)
        ? prev.filter((item) => item !== groupName)
        : [...prev, groupName]
    );
  };

  const handleQuickAddGroup = async () => {
    const trimmed = newGroupInput.trim();
    if (!trimmed) return;
    setCreatingGroup(true);
    try {
      await onCreateGroupInline(trimmed);
      setSelectedGroups((prev) =>
        prev.some((g) => g.toLowerCase() === trimmed.toLowerCase()) ? prev : [...prev, trimmed]
      );
      setNewGroupInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group.");
    } finally {
      setCreatingGroup(false);
    }
  };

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
    try {
      await onConfirm({
        name: name.trim(),
        email: cleanedEmail,
        businessName: businessName.trim() || "—",
        source: source.trim() || "Manual Entry",
        groups: selectedGroups,
        website: website.trim() || undefined,
        phone: phone.trim() || undefined,
        location: location.trim() || undefined,
        category: category.trim() || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add contact.");
    }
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
              placeholder="e.g., Spice Court Bistro"
            />
          </label>

          <div className="ec-meta-grid ec-meta-grid--two">
            <label className="ec-field">
              <span>Website (Optional)</span>
              <input
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://example.com"
              />
            </label>
            <label className="ec-field">
              <span>Phone (Optional)</span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91-9811012345"
              />
            </label>
            <label className="ec-field">
              <span>Location (Optional)</span>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., New Delhi, Patna"
              />
            </label>
            <label className="ec-field">
              <span>Category (Optional)</span>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g., Fine Dining, Coaching"
              />
            </label>
          </div>

          <div className="ec-field">
            <span>Assign to Group(s)</span>
            <div className="ec-group-chip-picker">
              {groups.length === 0 ? (
                <small className="ec-muted-note">No groups yet — create one below.</small>
              ) : (
                groups.map((grp) => {
                  const active = selectedGroups.includes(grp.name);
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      className={`ec-group-pick${active ? " is-active" : ""}`}
                      onClick={() => toggleGroup(grp.name)}
                    >
                      {active ? "✓ " : "+ "}
                      {grp.name}
                    </button>
                  );
                })
              )}
            </div>
            <div className="ec-inline-create">
              <input
                type="text"
                value={newGroupInput}
                onChange={(e) => setNewGroupInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleQuickAddGroup();
                  }
                }}
                placeholder="New group name (e.g., Restaurant)"
              />
              <button
                type="button"
                className="ec-btn ec-btn--secondary ec-btn--sm"
                disabled={creatingGroup || !newGroupInput.trim()}
                onClick={() => void handleQuickAddGroup()}
              >
                {creatingGroup ? "Adding..." : "Add Group"}
              </button>
            </div>
          </div>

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

export function EditContactModal({
  lead,
  groups,
  saving,
  onClose,
  onCreateGroupInline,
  onConfirm,
}: {
  lead: CampaignLeadRecipient;
  groups: ContactGroup[];
  saving: boolean;
  onClose: () => void;
  onCreateGroupInline: (name: string) => Promise<void>;
  onConfirm: (payload: {
    name: string;
    businessName: string;
    source: string;
    groups: string[];
    website?: string;
    phone?: string;
    location?: string;
    category?: string;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(lead.name);
  const [businessName, setBusinessName] = useState(lead.businessName === "—" ? "" : lead.businessName);
  const [source, setSource] = useState(lead.source || "Manual Entry");
  const [website, setWebsite] = useState(lead.website || "");
  const [phone, setPhone] = useState(lead.phone || "");
  const [location, setLocation] = useState(lead.location || "");
  const [category, setCategory] = useState(lead.category || "");
  const [selectedGroups, setSelectedGroups] = useState<string[]>(lead.groups || []);
  const [newGroup, setNewGroup] = useState("");
  const [error, setError] = useState<string | null>(null);

  const toggleGroup = (groupName: string) => {
    setSelectedGroups((prev) =>
      prev.includes(groupName)
        ? prev.filter((item) => item !== groupName)
        : [...prev, groupName]
    );
  };

  const handleAddInline = async () => {
    const trimmed = newGroup.trim();
    if (!trimmed) return;
    try {
      await onCreateGroupInline(trimmed);
      setSelectedGroups((prev) =>
        prev.some((g) => g.toLowerCase() === trimmed.toLowerCase()) ? prev : [...prev, trimmed]
      );
      setNewGroup("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group.");
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Contact name is required.");
      return;
    }
    setError(null);
    await onConfirm({
      name: name.trim(),
      businessName: businessName.trim() || "—",
      source: source.trim() || "Manual Entry",
      groups: selectedGroups,
      website: website.trim() || undefined,
      phone: phone.trim() || undefined,
      location: location.trim() || undefined,
      category: category.trim() || undefined,
    });
  };

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-edit-contact-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">Business Info</span>
            <h2 id="ec-edit-contact-title">Edit Contact Details</h2>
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
          <div className="ec-summary-chip">
            <small>Email (read-only)</small>
            <strong>{lead.email}</strong>
          </div>

          <div className="ec-meta-grid ec-meta-grid--two">
            <label className="ec-field">
              <span>Full Name *</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="ec-field">
              <span>Business Name</span>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g., Spice Court Bistro"
              />
            </label>
            <label className="ec-field">
              <span>Website (Optional)</span>
              <input
                type="url"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://example.com"
              />
            </label>
            <label className="ec-field">
              <span>Phone (Optional)</span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91-9811012345"
              />
            </label>
            <label className="ec-field">
              <span>Location (Optional)</span>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., New Delhi, Patna"
              />
            </label>
            <label className="ec-field">
              <span>Category (Optional)</span>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g., Fine Dining, Coaching"
              />
            </label>
          </div>

          <div className="ec-field">
            <span>Group(s)</span>
            <div className="ec-group-chip-picker">
              {groups.map((grp) => {
                const active = selectedGroups.includes(grp.name);
                return (
                  <button
                    key={grp.id}
                    type="button"
                    className={`ec-group-pick${active ? " is-active" : ""}`}
                    onClick={() => toggleGroup(grp.name)}
                  >
                    {active ? "✓ " : "+ "}
                    {grp.name}
                  </button>
                );
              })}
            </div>
            <div className="ec-inline-create">
              <input
                type="text"
                value={newGroup}
                onChange={(e) => setNewGroup(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleAddInline();
                  }
                }}
                placeholder="Or create new group..."
              />
              <button
                type="button"
                className="ec-btn ec-btn--secondary ec-btn--sm"
                disabled={!newGroup.trim()}
                onClick={() => void handleAddInline()}
              >
                Add
              </button>
            </div>
          </div>

          <label className="ec-field">
            <span>Source</span>
            <input
              type="text"
              value={source}
              onChange={(e) => setSource(e.target.value)}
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
              {saving ? "Saving..." : "Save Details"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ManageGroupsModal({
  groups,
  groupCounts,
  onClose,
  onCreateGroups,
  onDeleteGroup,
}: {
  groups: ContactGroup[];
  groupCounts: Record<string, number>;
  onClose: () => void;
  onCreateGroups: (names: string[]) => Promise<void>;
  onDeleteGroup: (group: ContactGroup) => Promise<void>;
}) {
  const [input, setInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const existingLower = new Set(groups.map((g) => g.name.toLowerCase()));
  const suggestions = SUGGESTED_GROUP_NAMES.filter(
    (name) => !existingLower.has(name.toLowerCase())
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const names = input
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) {
      setError("Enter at least one group name (you can separate multiple with commas).");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onCreateGroups(names);
      setInput("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group(s).");
    } finally {
      setSaving(false);
    }
  };

  const handleQuickSuggest = async (name: string) => {
    setError(null);
    setSaving(true);
    try {
      await onCreateGroups([name]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (group: ContactGroup) => {
    setDeletingId(group.id);
    try {
      await onDeleteGroup(group);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete group.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-manage-groups-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">Audience Segmentation</span>
            <h2 id="ec-manage-groups-title">Manage Contact Groups</h2>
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
          <form onSubmit={handleSubmit} className="ec-field">
            <span>Create One or Multiple Groups (comma-separated)</span>
            <div className="ec-inline-create">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="e.g., Restaurant, Institute, College"
                autoFocus
              />
              <button
                type="submit"
                className="ec-btn ec-btn--primary ec-btn--sm"
                disabled={saving}
              >
                <FolderPlus size={14} />
                <span>{saving ? "Adding..." : "Create"}</span>
              </button>
            </div>
          </form>

          {suggestions.length > 0 && (
            <div className="ec-field">
              <span>Quick Add Suggestions</span>
              <div className="ec-group-chip-picker">
                {suggestions.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className="ec-group-pick"
                    disabled={saving}
                    onClick={() => void handleQuickSuggest(name)}
                  >
                    + {name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {error && <div className="ec-inline-error">{error}</div>}

          <div className="ec-field">
            <span>Your Groups ({groups.length})</span>
            {groups.length === 0 ? (
              <div className="ec-summary-chip">
                <small>No groups created yet. Add groups like Restaurant, Institute, or College above.</small>
              </div>
            ) : (
              <div className="ec-group-manage-list">
                {groups.map((grp) => (
                  <div className="ec-group-manage-row" key={grp.id}>
                    <div>
                      <strong>{grp.name}</strong>
                      <small>{groupCounts[grp.name.toLowerCase()] || 0} contacts</small>
                    </div>
                    <button
                      type="button"
                      className="ec-btn ec-btn--danger ec-btn--icon"
                      disabled={deletingId === grp.id}
                      onClick={() => void handleDelete(grp)}
                      aria-label={`Delete group ${grp.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="ec-modal__actions">
            <button type="button" className="ec-btn ec-btn--primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AssignGroupsModal({
  title,
  subtitle,
  groups,
  initialGroups,
  saving,
  onClose,
  onCreateGroupInline,
  onConfirm,
}: {
  title: string;
  subtitle: string;
  groups: ContactGroup[];
  initialGroups: string[];
  saving: boolean;
  onClose: () => void;
  onCreateGroupInline: (name: string) => Promise<void>;
  onConfirm: (selectedGroups: string[]) => Promise<void>;
}) {
  const [selected, setSelected] = useState<string[]>(initialGroups);
  const [newGroup, setNewGroup] = useState("");
  const [error, setError] = useState<string | null>(null);

  const toggle = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  };

  const handleAddInline = async () => {
    const trimmed = newGroup.trim();
    if (!trimmed) return;
    try {
      await onCreateGroupInline(trimmed);
      setSelected((prev) =>
        prev.some((g) => g.toLowerCase() === trimmed.toLowerCase()) ? prev : [...prev, trimmed]
      );
      setNewGroup("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group.");
    }
  };

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-assign-groups-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">Group Assignment</span>
            <h2 id="ec-assign-groups-title">{title}</h2>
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
          <p className="ec-modal__desc">{subtitle}</p>

          <div className="ec-group-chip-picker">
            {groups.map((grp) => {
              const active = selected.includes(grp.name);
              return (
                <button
                  key={grp.id}
                  type="button"
                  className={`ec-group-pick${active ? " is-active" : ""}`}
                  onClick={() => toggle(grp.name)}
                >
                  {active ? "✓ " : "+ "}
                  {grp.name}
                </button>
              );
            })}
          </div>

          <div className="ec-inline-create">
            <input
              type="text"
              value={newGroup}
              onChange={(e) => setNewGroup(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleAddInline();
                }
              }}
              placeholder="Or create new group..."
            />
            <button
              type="button"
              className="ec-btn ec-btn--secondary ec-btn--sm"
              disabled={!newGroup.trim()}
              onClick={() => void handleAddInline()}
            >
              Add
            </button>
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
            <button
              type="button"
              className="ec-btn ec-btn--primary"
              disabled={saving}
              onClick={() => void onConfirm(selected)}
            >
              {saving ? "Saving..." : "Save Groups"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ImportCsvModal({
  groups,
  defaultGroups,
  existingLeads = [],
  importing,
  onClose,
  onCreateGroupInline,
  onConfirm,
}: {
  groups: ContactGroup[];
  defaultGroups: string[];
  existingLeads?: CampaignLeadRecipient[];
  importing: boolean;
  onClose: () => void;
  onCreateGroupInline: (name: string) => Promise<void>;
  onConfirm: (payload: {
    csvText: string;
    fileName: string;
    assignedGroups: string[];
    rows?: CsvRecipientRow[];
    skippedDuplicates?: Array<{ email: string; detail: string }>;
  }) => Promise<void>;
}) {
  const [selectedGroups, setSelectedGroups] = useState<string[]>(defaultGroups);
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState("pasted-contacts.csv");
  const [isDragging, setIsDragging] = useState(false);
  const [showMapper, setShowMapper] = useState(false);
  const [showDuplicates, setShowDuplicates] = useState(false);
  const [hasHeaderOverride, setHasHeaderOverride] = useState<boolean | undefined>(undefined);
  const [mappingOverride, setMappingOverride] = useState<CsvColumnMapping | null>(null);
  const [newGroup, setNewGroup] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [error, setError] = useState<string | null>(null);

  const existingLeadMap = useMemo(() => {
    const map = new Map<string, CampaignLeadRecipient>();
    for (const lead of existingLeads) {
      map.set(lead.email.trim().toLowerCase(), lead);
    }
    return map;
  }, [existingLeads]);

  const table = useMemo(
    () => (csvText.trim() ? inspectRawCsv(csvText, hasHeaderOverride) : null),
    [csvText, hasHeaderOverride]
  );

  const activeMapping = useMemo<CsvColumnMapping>(() => {
    if (mappingOverride) return mappingOverride;
    if (table) return table.suggestedMapping;
    return {
      email: -1,
      name: -1,
      businessName: -1,
      groups: -1,
      phone: -1,
      website: -1,
      location: -1,
      category: -1,
    };
  }, [mappingOverride, table]);

  const buildResult = useMemo(
    () => (table ? buildRecipientsFromMapping(table, activeMapping) : null),
    [table, activeMapping]
  );

  // Split valid CSV rows into genuinely NEW vs ALREADY IN CONTACTS DB
  const { newRows, duplicateDbRows } = useMemo(() => {
    const fresh: CsvRecipientRow[] = [];
    const dupes: Array<{ row: CsvRecipientRow; existing: CampaignLeadRecipient }> = [];
    for (const row of buildResult?.rows || []) {
      if (!row.valid) continue;
      const existing = existingLeadMap.get(row.email.trim().toLowerCase());
      if (existing) {
        dupes.push({ row, existing });
      } else {
        fresh.push(row);
      }
    }
    return { newRows: fresh, duplicateDbRows: dupes };
  }, [buildResult, existingLeadMap]);

  const previewRows = useMemo(() => newRows.slice(0, 3), [newRows]);

  const detectedFieldLabels = useMemo(() => {
    if (!table) return [];
    return CSV_FIELD_DEFINITIONS.filter((d) => activeMapping[d.key] >= 0).map(
      (d) => d.label.split(" / ")[0]
    );
  }, [table, activeMapping]);

  const visibleGroups = useMemo(() => {
    const q = groupFilter.trim().toLowerCase();
    return q ? groups.filter((g) => g.name.toLowerCase().includes(q)) : groups;
  }, [groups, groupFilter]);

  const handleTextUpdate = (text: string, name: string) => {
    setCsvText(text);
    setFileName(name);
    setHasHeaderOverride(undefined);
    setMappingOverride(null);
    setError(null);
    const inspected = text.trim() ? inspectRawCsv(text) : null;
    // Only open column mapper automatically in the rare case Email wasn't auto-detected
    setShowMapper(Boolean(inspected && inspected.suggestedMapping.email < 0));
  };

  const handleFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      handleTextUpdate(content, file.name);
    };
    reader.readAsText(file);
  };

  const handleHeaderToggle = (checked: boolean) => {
    setHasHeaderOverride(checked);
    setMappingOverride(null);
  };

  const updateFieldMap = (key: CsvFieldKey, value: string) => {
    setMappingOverride({ ...activeMapping, [key]: Number(value) });
    setError(null);
  };

  const toggleGroup = (name: string) => {
    setSelectedGroups((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  };

  const handleAddInline = async () => {
    const trimmed = newGroup.trim();
    if (!trimmed) return;
    try {
      await onCreateGroupInline(trimmed);
      setSelectedGroups((prev) =>
        prev.some((g) => g.toLowerCase() === trimmed.toLowerCase()) ? prev : [...prev, trimmed]
      );
      setNewGroup("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group.");
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!csvText.trim() || !table) {
      setError("Upload a CSV file or paste your contacts below.");
      return;
    }
    if (activeMapping.email < 0) {
      setShowMapper(true);
      setError("We couldn't find an email column automatically — please pick it below.");
      return;
    }
    if (newRows.length === 0 && duplicateDbRows.length > 0) {
      setShowDuplicates(true);
      setError("All valid emails in this file are already saved in your contacts.");
      return;
    }
    if (newRows.length === 0) {
      setError("No valid new email addresses found in this file.");
      return;
    }
    setError(null);
    const skippedDuplicates = duplicateDbRows.map(({ row, existing }) => {
      const statusNote = existing.bounced
        ? "Bounced"
        : existing.unsubscribed
          ? "Unsubscribed"
          : "Active";
      const groupNote =
        existing.groups && existing.groups.length > 0
          ? `Group: ${existing.groups.join(", ")}`
          : "Ungrouped";
      const bizNote =
        existing.businessName && existing.businessName !== "—"
          ? `${existing.businessName} · `
          : "";
      return {
        email: row.email,
        detail: `Already saved (${bizNote}${groupNote} · ${statusNote})`,
      };
    });
    await onConfirm({
      csvText,
      fileName,
      assignedGroups: selectedGroups,
      rows: newRows,
      skippedDuplicates,
    });
  };

  const readyCount = newRows.length;

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal ec-modal--wide"
        style={{ maxWidth: showMapper ? 820 : 680 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-import-csv-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">One-Click Bulk Import</span>
            <h2 id="ec-import-csv-title">Import Contacts from CSV</h2>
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
          {/* Optional Group Picker */}
          <div className="ec-field">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
              <span>Assign to group(s) (optional)</span>
              {groups.length > 6 && (
                <input
                  type="search"
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  placeholder="Find group..."
                  style={{
                    border: "1px solid #dbe4ee",
                    borderRadius: 8,
                    fontSize: "0.73rem",
                    padding: "0.22rem 0.56rem",
                    width: 145,
                  }}
                />
              )}
            </div>
            <div className="ec-group-chip-picker" style={{ maxHeight: 96, overflowY: "auto" }}>
              {visibleGroups.map((grp) => {
                const active = selectedGroups.includes(grp.name);
                return (
                  <button
                    key={grp.id}
                    type="button"
                    className={`ec-group-pick${active ? " is-active" : ""}`}
                    onClick={() => toggleGroup(grp.name)}
                  >
                    {active ? "✓ " : "+ "}
                    {grp.name}
                  </button>
                );
              })}
            </div>
            <div className="ec-inline-create">
              <input
                type="text"
                value={newGroup}
                onChange={(e) => setNewGroup(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleAddInline();
                  }
                }}
                placeholder="Or create new group (e.g., Restaurant)..."
              />
              <button
                type="button"
                className="ec-btn ec-btn--secondary ec-btn--sm"
                disabled={!newGroup.trim()}
                onClick={() => void handleAddInline()}
              >
                Add Group
              </button>
            </div>
          </div>

          {/* Drag & Drop Any CSV */}
          <div
            className={`ec-csv-drop ec-csv-drop--zone${isDragging ? " is-dragging" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFile(e.dataTransfer.files?.[0]);
            }}
          >
            <div className="ec-csv-drop__content">
              <Upload size={19} />
              <div>
                <strong>
                  {csvText.trim() ? fileName : "Drop any CSV, TSV, or TXT file here"}
                </strong>
                <span>
                  Any column order or heading works — we match everything automatically.
                </span>
              </div>
            </div>
            <label className="ec-btn ec-btn--secondary ec-btn--sm" style={{ cursor: "pointer" }}>
              <span>{csvText.trim() ? "Replace File" : "Choose File"}</span>
              <input
                type="file"
                accept=".csv,.tsv,.txt"
                className="ec-sr-only"
                onChange={(e) => {
                  handleFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </div>

          {!csvText.trim() && (
            <textarea
              className="ec-csv-textarea"
              rows={4}
              placeholder="Or simply paste rows/emails here from Excel or Google Sheets..."
              value={csvText}
              onChange={(e) => handleTextUpdate(e.target.value, "pasted-contacts.csv")}
            />
          )}

          {/* Instant Auto-Detect Summary + Tiny Preview (Zero extra clicks!) */}
          {table && buildResult && (
            <>
              <div className="ec-csv-stats">
                <span className="ec-csv-stat ec-csv-stat--ok">
                  <strong>{readyCount}</strong> new to import
                </span>
                {duplicateDbRows.length > 0 && (
                  <button
                    type="button"
                    className="ec-csv-stat ec-csv-stat--warn"
                    style={{
                      background: "#fef3c7",
                      border: "1px solid #fcd34d",
                      color: "#92400e",
                      cursor: "pointer",
                      fontFamily: "inherit",
                    }}
                    onClick={() => setShowDuplicates((prev) => !prev)}
                  >
                    <strong>{duplicateDbRows.length}</strong> already in DB (skipped) ·{" "}
                    {showDuplicates ? "Hide" : "View"}
                  </button>
                )}
                {buildResult.duplicateCount > 0 && (
                  <span className="ec-csv-stat">
                    <strong>{buildResult.duplicateCount}</strong> duplicate in file
                  </span>
                )}
                {buildResult.invalidCount > 0 && (
                  <span className="ec-csv-stat ec-csv-stat--err">
                    <strong>{buildResult.invalidCount}</strong> invalid skipped
                  </span>
                )}
                {detectedFieldLabels.length > 0 && (
                  <span className="ec-csv-stat">
                    Detected: <strong>{detectedFieldLabels.join(", ")}</strong>
                  </span>
                )}
                <button
                  type="button"
                  className="ec-text-btn"
                  style={{ marginLeft: "auto", fontSize: "0.74rem" }}
                  onClick={() => setShowMapper((prev) => !prev)}
                >
                  {showMapper ? "Hide column options" : "Adjust columns"}
                </button>
              </div>

              {duplicateDbRows.length > 0 && showDuplicates && !showMapper && (
                <div className="ec-csv-preview-wrap" style={{ maxHeight: 165, overflowY: "auto", borderColor: "#fde68a" }}>
                  <table className="ec-csv-preview">
                    <thead>
                      <tr>
                        <th>Already Saved Email (Will Skip)</th>
                        <th>Existing Business</th>
                        <th>Group(s)</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {duplicateDbRows.slice(0, 100).map(({ row, existing }) => (
                        <tr key={row.id}>
                          <td><strong>{row.email}</strong></td>
                          <td>{existing.businessName || existing.name || "—"}</td>
                          <td>
                            {existing.groups && existing.groups.length > 0
                              ? existing.groups.join(", ")
                              : "Ungrouped"}
                          </td>
                          <td>
                            {existing.bounced
                              ? "Bounced"
                              : existing.unsubscribed
                                ? "Unsubscribed"
                                : "Active"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {duplicateDbRows.length > 100 && (
                    <div style={{ padding: "0.4rem 0.65rem", fontSize: "0.72rem", color: "#92400e", background: "#fffbeb" }}>
                      Showing first 100 of {duplicateDbRows.length} duplicate emails already stored in your contacts.
                    </div>
                  )}
                </div>
              )}

              {previewRows.length > 0 && !showMapper && (
                <div className="ec-csv-preview-wrap">
                  <table className="ec-csv-preview">
                    <thead>
                      <tr>
                        <th>New Email</th>
                        <th>Name</th>
                        <th>Business</th>
                        <th>Phone</th>
                        <th>Location</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <strong>{row.email}</strong>
                          </td>
                          <td>{row.name}</td>
                          <td>{row.businessName}</td>
                          <td>{row.phone || "—"}</td>
                          <td>{row.location || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {readyCount === 0 && duplicateDbRows.length > 0 && !showMapper && (
                <div
                  style={{
                    background: "#fffbeb",
                    border: "1px solid #fde68a",
                    borderRadius: 10,
                    color: "#92400e",
                    fontSize: "0.8rem",
                    padding: "0.65rem 0.85rem",
                  }}
                >
                  All <strong>{duplicateDbRows.length}</strong> valid email
                  {duplicateDbRows.length === 1 ? " is" : "s are"} already stored in your contacts — nothing new to import.
                </div>
              )}

              {/* Optional Collapsed Column Adjuster (Only shown if clicked or Email undetected) */}
              {showMapper && (
                <div className="ec-field">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                    <span>Adjust matched columns</span>
                    <label className="ec-check-label" style={{ fontSize: "0.74rem" }}>
                      <input
                        type="checkbox"
                        checked={table.hasHeader}
                        onChange={(e) => handleHeaderToggle(e.target.checked)}
                      />
                      <span>First row is header</span>
                    </label>
                  </div>
                  <div className="ec-csv-map-grid">
                    {CSV_FIELD_DEFINITIONS.map((def) => {
                      const selectedIdx = activeMapping[def.key];
                      const missingRequired = def.required && selectedIdx < 0;
                      return (
                        <label
                          key={def.key}
                          className={`ec-csv-map-item${missingRequired ? " is-missing" : selectedIdx >= 0 ? " is-mapped" : ""}`}
                        >
                          <div className="ec-csv-map-item__top">
                            <strong>
                              {def.label}
                              {def.required ? " *" : ""}
                            </strong>
                            <small>{def.hint}</small>
                          </div>
                          <select
                            value={selectedIdx}
                            onChange={(e) => updateFieldMap(def.key, e.target.value)}
                          >
                            <option value={-1}>
                              {def.required ? "— Select Email Column —" : "— Auto / Skip —"}
                            </option>
                            {table.headers.map((header, idx) => (
                              <option key={`${header}-${idx}`} value={idx}>
                                {header}
                                {table.samples[idx] ? `  (e.g. ${table.samples[idx]})` : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}

          {error && <div className="ec-inline-error">{error}</div>}

          <div className="ec-modal__actions">
            <button
              type="button"
              className="ec-btn ec-btn--ghost"
              onClick={onClose}
              disabled={importing}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="ec-btn ec-btn--primary"
              disabled={importing || !csvText.trim() || (Boolean(table) && activeMapping.email >= 0 && readyCount === 0)}
            >
              {importing
                ? "Importing..."
                : readyCount > 0
                  ? `Import ${readyCount} New Contact${readyCount === 1 ? "" : "s"}`
                  : duplicateDbRows.length > 0
                    ? "All Emails Already Exist"
                    : "Import Contacts"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
