import { useMemo, useState, type FormEvent } from "react";
import { FolderPlus, Trash2, Upload, X } from "lucide-react";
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
  importing,
  onClose,
  onCreateGroupInline,
  onConfirm,
}: {
  groups: ContactGroup[];
  defaultGroups: string[];
  importing: boolean;
  onClose: () => void;
  onCreateGroupInline: (name: string) => Promise<void>;
  onConfirm: (payload: {
    csvText: string;
    fileName: string;
    assignedGroups: string[];
    rows?: CsvRecipientRow[];
  }) => Promise<void>;
}) {
  const [step, setStep] = useState<"upload" | "map">("upload");
  const [selectedGroups, setSelectedGroups] = useState<string[]>(defaultGroups);
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState("manual-paste.csv");
  const [isDragging, setIsDragging] = useState(false);
  const [hasHeaderOverride, setHasHeaderOverride] = useState<boolean | undefined>(undefined);
  const [mapping, setMapping] = useState<CsvColumnMapping>({
    email: -1,
    name: -1,
    businessName: -1,
    groups: -1,
    phone: -1,
    website: -1,
    location: -1,
    category: -1,
  });
  const [newGroup, setNewGroup] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [error, setError] = useState<string | null>(null);

  const table = useMemo(
    () => (csvText.trim() ? inspectRawCsv(csvText, hasHeaderOverride) : null),
    [csvText, hasHeaderOverride]
  );

  const buildResult = useMemo(
    () => (table ? buildRecipientsFromMapping(table, mapping) : null),
    [table, mapping]
  );

  const previewRows = useMemo(
    () => (buildResult ? buildResult.rows.slice(0, 5) : []),
    [buildResult]
  );

  const visibleGroups = useMemo(() => {
    const q = groupFilter.trim().toLowerCase();
    return q ? groups.filter((g) => g.name.toLowerCase().includes(q)) : groups;
  }, [groups, groupFilter]);

  const applyParsedText = (text: string, name: string) => {
    setCsvText(text);
    setFileName(name);
    setHasHeaderOverride(undefined);
    const inspected = inspectRawCsv(text);
    if (!inspected || inspected.rawRows.length === 0) {
      setError("Could not find any rows in this file. Please check the CSV content.");
      return;
    }
    setMapping(inspected.suggestedMapping);
    setError(null);
    setStep("map");
  };

  const handleFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      applyParsedText(content, file.name);
    };
    reader.readAsText(file);
  };

  const handleHeaderToggle = (checked: boolean) => {
    setHasHeaderOverride(checked);
    const reInspected = inspectRawCsv(csvText, checked);
    if (reInspected) {
      setMapping(reInspected.suggestedMapping);
    }
  };

  const updateFieldMap = (key: CsvFieldKey, value: string) => {
    setMapping((prev) => ({
      ...prev,
      [key]: Number(value),
    }));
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

  const handleNextStep = () => {
    if (!csvText.trim()) {
      setError("Upload a CSV/TSV file or paste your contact rows first.");
      return;
    }
    applyParsedText(csvText, fileName);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (step === "upload") {
      handleNextStep();
      return;
    }
    if (!table || mapping.email < 0) {
      setError("Please select which column contains the Email Address.");
      return;
    }
    const validRows = (buildResult?.rows || []).filter((r) => r.valid);
    if (validRows.length === 0) {
      setError("No valid email addresses found using the selected Email column.");
      return;
    }
    setError(null);
    await onConfirm({
      csvText,
      fileName,
      assignedGroups: selectedGroups,
      rows: validRows,
    });
  };

  const delimLabel =
    table?.delimiter === "\t"
      ? "Tab"
      : table?.delimiter === ";"
        ? "Semicolon (;)"
        : table?.delimiter === "|"
          ? "Pipe (|)"
          : "Comma (,)";

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal ec-modal--wide"
        style={{ maxWidth: 860 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ec-import-csv-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">
              Smart Bulk Import &middot; Step {step === "upload" ? "1 of 2" : "2 of 2"}
            </span>
            <h2 id="ec-import-csv-title">
              {step === "upload"
                ? "Upload Any CSV or Paste Contacts"
                : "Match Your Columns & Preview"}
            </h2>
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
          {/* Step Progress Strip */}
          <div className="ec-import-steps">
            <button
              type="button"
              className={`ec-import-step${step === "upload" ? " is-active" : " is-done"}`}
              onClick={() => setStep("upload")}
            >
              <span>1</span> Upload / Paste CSV
            </button>
            <span className="ec-import-step__sep">&rarr;</span>
            <button
              type="button"
              className={`ec-import-step${step === "map" ? " is-active" : ""}`}
              disabled={!table}
              onClick={() => table && setStep("map")}
            >
              <span>2</span> Match Columns &amp; Assign Groups
            </button>
          </div>

          {step === "upload" ? (
            <>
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
                  <Upload size={20} />
                  <div>
                    <strong>Drag &amp; drop any CSV, TSV, or TXT file here</strong>
                    <span>
                      Works with any column order, any header names, or even headerless email lists.
                    </span>
                  </div>
                </div>
                <label className="ec-btn ec-btn--secondary ec-btn--sm" style={{ cursor: "pointer" }}>
                  <span>Browse File</span>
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

              <label className="ec-field">
                <span>Or paste rows directly from Excel / Google Sheets</span>
                <textarea
                  className="ec-csv-textarea"
                  rows={7}
                  placeholder={
                    "Any format works! Example:\nFirm Name,Owner,Mobile No.,Mail ID,City\nApex Academy,Rajesh Kumar,9835012345,info@apexacademy.in,Patna\n\nOr simply paste plain emails:\nhello@salon.com\nowner@clinic.in"
                  }
                  value={csvText}
                  onChange={(e) => {
                    setCsvText(e.target.value);
                    setFileName("pasted-contacts.csv");
                  }}
                />
              </label>
            </>
          ) : (
            table && (
              <>
                {/* Smart Detection Summary */}
                <div className="ec-csv-stats">
                  <span className="ec-csv-stat">
                    File: <strong>{fileName}</strong>
                  </span>
                  <span className="ec-csv-stat">
                    Format: <strong>{delimLabel}</strong>
                  </span>
                  <span className="ec-csv-stat ec-csv-stat--ok">
                    <strong>{buildResult?.validCount || 0}</strong> ready
                  </span>
                  {(buildResult?.invalidCount || 0) > 0 && (
                    <span className="ec-csv-stat ec-csv-stat--err">
                      <strong>{buildResult?.invalidCount}</strong> invalid
                    </span>
                  )}
                  {(buildResult?.duplicateCount || 0) > 0 && (
                    <span className="ec-csv-stat">
                      <strong>{buildResult?.duplicateCount}</strong> duplicate skipped
                    </span>
                  )}
                  <label className="ec-check-label" style={{ marginLeft: "auto", fontSize: "0.75rem" }}>
                    <input
                      type="checkbox"
                      checked={table.hasHeader}
                      onChange={(e) => handleHeaderToggle(e.target.checked)}
                    />
                    <span>First row is header</span>
                  </label>
                </div>

                {/* Column Mapper Grid */}
                <div className="ec-field">
                  <span>Match your CSV columns (auto-detected &mdash; adjust anything if needed)</span>
                  <div className="ec-csv-map-grid">
                    {CSV_FIELD_DEFINITIONS.map((def) => {
                      const selectedIdx = mapping[def.key];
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
                              {def.required ? "— Select Email Column —" : "— Skip / Ignore —"}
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

                {/* Live 5-Row Preview */}
                {previewRows.length > 0 && (
                  <div className="ec-field">
                    <span>
                      Live Preview (showing first {previewRows.length} of{" "}
                      {buildResult?.rows.length || 0} rows)
                    </span>
                    <div className="ec-csv-preview-wrap">
                      <table className="ec-csv-preview">
                        <thead>
                          <tr>
                            <th>Email</th>
                            <th>Name</th>
                            <th>Business</th>
                            <th>Phone</th>
                            <th>Location</th>
                            <th>Group(s)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {previewRows.map((row) => (
                            <tr key={row.id} className={row.valid ? "" : "is-invalid"}>
                              <td>
                                <strong>{row.email}</strong>
                                {!row.valid && <small style={{ color: "#be123c" }}> (Invalid)</small>}
                              </td>
                              <td>{row.name}</td>
                              <td>{row.businessName}</td>
                              <td>{row.phone || "—"}</td>
                              <td>{row.location || "—"}</td>
                              <td>{row.groups.join(", ") || selectedGroups.join(", ") || "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Assign Groups */}
                <div className="ec-field">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                    <span>Assign all imported contacts to group(s) (optional)</span>
                    {groups.length > 6 && (
                      <input
                        type="search"
                        value={groupFilter}
                        onChange={(e) => setGroupFilter(e.target.value)}
                        placeholder="Filter groups..."
                        style={{
                          border: "1px solid #dbe4ee",
                          borderRadius: 8,
                          fontSize: "0.73rem",
                          padding: "0.24rem 0.56rem",
                          width: 150,
                        }}
                      />
                    )}
                  </div>
                  <div className="ec-group-chip-picker" style={{ maxHeight: 110, overflowY: "auto" }}>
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
              </>
            )
          )}

          {error && <div className="ec-inline-error">{error}</div>}

          <div className="ec-modal__actions">
            {step === "map" ? (
              <button
                type="button"
                className="ec-btn ec-btn--ghost"
                onClick={() => setStep("upload")}
                disabled={importing}
              >
                &larr; Change File
              </button>
            ) : (
              <button
                type="button"
                className="ec-btn ec-btn--ghost"
                onClick={onClose}
                disabled={importing}
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              className="ec-btn ec-btn--primary"
              disabled={importing || (step === "map" && (buildResult?.validCount || 0) === 0)}
            >
              {importing
                ? "Importing..."
                : step === "upload"
                  ? "Next: Match Columns →"
                  : `Import ${buildResult?.validCount || 0} Contact${(buildResult?.validCount || 0) === 1 ? "" : "s"}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
