import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRightCircle,
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  Flame,
  Info,
  Mail,
  MapPin,
  MessageSquarePlus,
  MessagesSquare,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  createLead,
  getGroups,
  type ContactGroup,
} from "../services/emailCampaignApi";
import {
  addVisitFollowUpLog,
  COMMUNICATION_CHANNELS,
  createOfflineVisit,
  deleteOfflineVisit,
  exportVisitsCsv,
  getFollowUpBucket,
  getOfflineVisits,
  updateOfflineVisit,
  VISIT_OUTCOMES,
  type CommunicationChannel,
  type CreateVisitPayload,
  type OfflineVisit,
  type VisitOutcome,
} from "../services/offlineVisitsApi";
import { formatShortDate } from "../utils/csvParser";
import "./OfflineVisitsPage.scss";

type VisitFilter =
  | "all"
  | "overdue"
  | "today"
  | "upcoming"
  | "moved"
  | VisitOutcome;

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getOutcomeClass(outcome: VisitOutcome): string {
  switch (outcome) {
    case "Interested":
      return "ov-outcome ov-outcome--interested";
    case "Proposal Sent":
      return "ov-outcome ov-outcome--proposal";
    case "Converted":
      return "ov-outcome ov-outcome--converted";
    case "Not Interested":
      return "ov-outcome ov-outcome--not-interested";
    default:
      return "ov-outcome ov-outcome--follow-up";
  }
}

function getChannelClass(channel?: CommunicationChannel): string {
  switch (channel) {
    case "WhatsApp":
      return "ov-channel-badge ov-channel-badge--whatsapp";
    case "Email":
      return "ov-channel-badge ov-channel-badge--email";
    case "Instagram":
      return "ov-channel-badge ov-channel-badge--instagram";
    case "LinkedIn":
      return "ov-channel-badge ov-channel-badge--linkedin";
    case "In-Person Visit":
      return "ov-channel-badge ov-channel-badge--visit";
    case "Other":
      return "ov-channel-badge ov-channel-badge--other";
    default:
      return "ov-channel-badge ov-channel-badge--call";
  }
}

function normalizeUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function VisitFormModal({
  initial,
  defaultVisitedBy,
  saving,
  onClose,
  onSave,
}: {
  initial: OfflineVisit | null;
  defaultVisitedBy: string;
  saving: boolean;
  onClose: () => void;
  onSave: (payload: CreateVisitPayload) => Promise<void>;
}) {
  const [businessName, setBusinessName] = useState(initial?.businessName || "");
  const [contactPerson, setContactPerson] = useState(initial?.contactPerson || "");
  const [channel, setChannel] = useState<CommunicationChannel>(
    initial?.channel || "Phone Call"
  );
  const [socialLink, setSocialLink] = useState(initial?.socialLink || "");
  const [phone, setPhone] = useState(initial?.phone || "");
  const [email, setEmail] = useState(initial?.email || "");
  const [location, setLocation] = useState(initial?.location || "");
  const [category, setCategory] = useState(initial?.category || "");
  const [website, setWebsite] = useState(initial?.website || "");
  const [visitDate, setVisitDate] = useState(initial?.visitDate || todayISO());
  const [visitedBy, setVisitedBy] = useState(initial?.visitedBy || defaultVisitedBy);
  const [outcome, setOutcome] = useState<VisitOutcome>(
    initial?.outcome || "Follow-Up Needed"
  );
  const [remarks, setRemarks] = useState(initial?.remarks || "");
  const [followUpDate, setFollowUpDate] = useState(initial?.followUpDate || "");
  const [followUpNote, setFollowUpNote] = useState(initial?.followUpNote || "");
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!businessName.trim()) {
      setError("Please enter the business or client name.");
      return;
    }
    if (!contactPerson.trim()) {
      setError("Please enter the contact person name.");
      return;
    }
    if (!remarks.trim()) {
      setError("Please add brief remarks or conversation notes.");
      return;
    }
    setError(null);
    await onSave({
      businessName: businessName.trim(),
      contactPerson: contactPerson.trim(),
      channel,
      socialLink: socialLink.trim(),
      phone: phone.trim(),
      email: email.trim(),
      location: location.trim(),
      category: category.trim(),
      website: website.trim(),
      visitDate: visitDate || todayISO(),
      visitedBy: visitedBy.trim(),
      outcome,
      remarks: remarks.trim(),
      followUpDate: followUpDate.trim(),
      followUpNote: followUpNote.trim(),
      followUpCompleted: initial?.followUpCompleted ?? false,
    });
  };

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal ec-modal--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ov-form-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">Client Outreach &amp; Follow-Ups</span>
            <h2 id="ov-form-title">
              {initial ? "Edit Client Record" : "Add Client Follow-Up"}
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
          <div className="ov-form-grid">
            <label className="ec-field">
              <span>Business / Client Name *</span>
              <input
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="e.g., Horizon Coaching Institute"
                autoFocus
              />
            </label>

            <label className="ec-field">
              <span>Contact Person *</span>
              <input
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="e.g., Rajesh Sharma"
              />
            </label>

            <label className="ec-field">
              <span>Phone Number</span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g., +91-9835012345"
              />
            </label>

            <label className="ec-field">
              <span>Email (optional until moving to Campaigns)</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="e.g., info@business.com"
              />
            </label>

            <label className="ec-field">
              <span>Location / Area</span>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Boring Road, Patna"
              />
            </label>

            <label className="ec-field">
              <span>Category / Industry</span>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g., Coaching, Real Estate, Restaurant"
              />
            </label>

            <label className="ec-field">
              <span>Existing Website (optional)</span>
              <input
                type="text"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="e.g., www.example.com"
              />
            </label>

            <label className="ec-field">
              <span>Contact Channel *</span>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as CommunicationChannel)}
              >
                {COMMUNICATION_CHANNELS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>

            <label className="ec-field">
              <span>Instagram / LinkedIn / Profile Link</span>
              <input
                type="text"
                value={socialLink}
                onChange={(e) => setSocialLink(e.target.value)}
                placeholder="e.g., @handle or linkedin.com/in/..."
              />
            </label>

            <label className="ec-field">
              <span>Last Contact Date *</span>
              <input
                type="date"
                value={visitDate}
                onChange={(e) => setVisitDate(e.target.value)}
              />
            </label>

            <label className="ec-field">
              <span>Handled By</span>
              <input
                type="text"
                value={visitedBy}
                onChange={(e) => setVisitedBy(e.target.value)}
                placeholder="Team member name"
              />
            </label>

            <label className="ec-field">
              <span>Outcome / Status *</span>
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value as VisitOutcome)}
              >
                {VISIT_OUTCOMES.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>

            <label className="ec-field ov-form-grid__full">
              <span>Remarks / Conversation Notes *</span>
              <textarea
                className="ov-field-textarea"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Call summary, DM reply, meeting notes, requirements, or next steps..."
              />
            </label>

            <label className="ec-field">
              <span>Next Follow-Up Date</span>
              <input
                type="date"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
              />
            </label>

            <label className="ec-field">
              <span>Follow-Up Plan / Reminder</span>
              <input
                type="text"
                value={followUpNote}
                onChange={(e) => setFollowUpNote(e.target.value)}
                placeholder="e.g., Call at 4 PM with sample link"
              />
            </label>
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
              {saving ? "Saving..." : initial ? "Save Changes" : "Save Record"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function VisitDetailModal({
  visit,
  defaultAuthor,
  saving,
  onClose,
  onAddLog,
  onToggleDone,
  onMoveClick,
}: {
  visit: OfflineVisit;
  defaultAuthor: string;
  saving: boolean;
  onClose: () => void;
  onAddLog: (
    visitId: string,
    payload: {
      note: string;
      channel: CommunicationChannel;
      outcome: VisitOutcome;
      nextFollowUpDate: string;
      followUpCompleted: boolean;
      addedBy: string;
    }
  ) => Promise<void>;
  onToggleDone: (visit: OfflineVisit) => Promise<void>;
  onMoveClick: (visit: OfflineVisit) => void;
}) {
  const [note, setNote] = useState("");
  const [logChannel, setLogChannel] = useState<CommunicationChannel>(
    visit.channel || "Phone Call"
  );
  const [outcome, setOutcome] = useState<VisitOutcome>(visit.outcome);
  const [nextDate, setNextDate] = useState("");
  const [markDone, setMarkDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) {
      setError("Please write a follow-up update or remark.");
      return;
    }
    setError(null);
    await onAddLog(visit.id, {
      note: note.trim(),
      channel: logChannel,
      outcome,
      nextFollowUpDate: markDone ? visit.followUpDate : nextDate || visit.followUpDate,
      followUpCompleted: markDone,
      addedBy: defaultAuthor,
    });
    setNote("");
    setNextDate("");
    setMarkDone(false);
  };

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal ec-modal--wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ov-detail-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">
              Client Record · Last contacted {formatShortDate(visit.visitDate)}
            </span>
            <h2 id="ov-detail-title">{visit.businessName}</h2>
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
          <div className="ov-detail-grid">
            <div>
              <small>Contact Person</small>
              <strong>{visit.contactPerson}</strong>
            </div>
            <div>
              <small>Outcome</small>
              <span className={getOutcomeClass(visit.outcome)}>{visit.outcome}</span>
            </div>
            <div>
              <small>Phone</small>
              {visit.phone ? (
                <a href={`tel:${visit.phone}`}>{visit.phone}</a>
              ) : (
                <strong>—</strong>
              )}
            </div>
            <div>
              <small>Email</small>
              {visit.email ? (
                <a href={`mailto:${visit.email}`}>{visit.email}</a>
              ) : (
                <strong>Not collected yet</strong>
              )}
            </div>
            <div>
              <small>Location</small>
              <strong>{visit.location || "—"}</strong>
            </div>
            <div>
              <small>Category</small>
              <strong>{visit.category || "—"}</strong>
            </div>
            <div>
              <small>Handled By</small>
              <strong>{visit.visitedBy || "—"}</strong>
            </div>
            <div>
              <small>Primary Channel</small>
              <span className={getChannelClass(visit.channel)}>
                {visit.channel || "Phone Call"}
              </span>
            </div>
            <div>
              <small>Instagram / LinkedIn / Profile</small>
              {visit.socialLink ? (
                <a
                  href={normalizeUrl(visit.socialLink)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {visit.socialLink}
                </a>
              ) : (
                <strong>—</strong>
              )}
            </div>
            <div>
              <small>Website</small>
              {visit.website ? (
                <a
                  href={normalizeUrl(visit.website)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {visit.website}
                </a>
              ) : (
                <strong>—</strong>
              )}
            </div>
          </div>

          <div className="ec-summary-chip" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            <div>
              <small>Next Follow-Up</small>
              <strong>
                {visit.followUpDate
                  ? `${formatShortDate(visit.followUpDate)}${visit.followUpCompleted ? " (Completed)" : ""}`
                  : "No follow-up date scheduled"}
              </strong>
              {visit.followUpNote && (
                <div style={{ fontSize: "0.78rem", color: "#475569", marginTop: "0.2rem" }}>
                  {visit.followUpNote}
                </div>
              )}
            </div>

            <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
              {visit.followUpDate && (
                <button
                  type="button"
                  className="ec-btn ec-btn--ghost"
                  onClick={() => void onToggleDone(visit)}
                  disabled={saving}
                >
                  <CheckCircle2 size={14} />
                  <span>{visit.followUpCompleted ? "Reopen" : "Mark Done"}</span>
                </button>
              )}
              <button
                type="button"
                className="ec-btn ec-btn--primary"
                onClick={() => {
                  onClose();
                  onMoveClick(visit);
                }}
              >
                <ArrowRightCircle size={14} />
                <span>
                  {visit.movedToContacts ? "Add Again to Contacts" : "Move to Contacts"}
                </span>
              </button>
            </div>
          </div>

          {/* Add Follow-up Update Form */}
          <form onSubmit={handleSubmit}>
            <div className="ov-form-grid">
              <label className="ec-field ov-form-grid__full">
                <span>Add Follow-Up Update / New Remark *</span>
                <textarea
                  className="ov-field-textarea"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Log call summary, client response, revised quote, or next action..."
                />
              </label>

              <label className="ec-field">
                <span>Channel Used</span>
                <select
                  value={logChannel}
                  onChange={(e) => setLogChannel(e.target.value as CommunicationChannel)}
                >
                  {COMMUNICATION_CHANNELS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ec-field">
                <span>Update Outcome</span>
                <select
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as VisitOutcome)}
                >
                  {VISIT_OUTCOMES.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ec-field ov-form-grid__full">
                <span>Next Follow-Up Date (optional)</span>
                <input
                  type="date"
                  value={nextDate}
                  onChange={(e) => setNextDate(e.target.value)}
                  disabled={markDone}
                />
              </label>
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "0.75rem",
                marginTop: "0.7rem",
              }}
            >
              <label style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem", fontSize: "0.82rem", color: "#334155", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={markDone}
                  onChange={(e) => setMarkDone(e.target.checked)}
                />
                <span>Mark current follow-up as completed</span>
              </label>

              <button type="submit" className="ec-btn ec-btn--primary" disabled={saving}>
                <MessageSquarePlus size={14} />
                <span>{saving ? "Saving..." : "Save Update"}</span>
              </button>
            </div>

            {error && <div className="ec-inline-error" style={{ marginTop: "0.5rem" }}>{error}</div>}
          </form>

          {/* Remarks & Follow-Up Timeline */}
          <div>
            <span className="ec-modal__kicker">
              Remarks &amp; Follow-Up History ({visit.logs.length})
            </span>
            {visit.logs.length === 0 ? (
              <p className="ec-muted-note" style={{ marginTop: "0.4rem" }}>
                {visit.remarks || "No updates logged yet."}
              </p>
            ) : (
              <div className="ov-timeline">
                {visit.logs.map((entry) => (
                  <div className="ov-timeline-item" key={entry.id}>
                    <div className="ov-timeline-item__head">
                      <span>
                        <strong>{entry.addedBy || "Team"}</strong> ·{" "}
                        {formatShortDate(entry.date)}
                      </span>
                      <span style={{ display: "inline-flex", gap: "0.35rem", flexWrap: "wrap" }}>
                        {entry.channel && (
                          <span className={getChannelClass(entry.channel)}>
                            {entry.channel}
                          </span>
                        )}
                        {entry.outcome && (
                          <span className={getOutcomeClass(entry.outcome)}>
                            {entry.outcome}
                          </span>
                        )}
                      </span>
                    </div>
                    <p>{entry.note}</p>
                    {entry.nextFollowUpDate && (
                      <div className="ov-timeline-item__next">
                        Follow-up set for {formatShortDate(entry.nextFollowUpDate)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function MoveToContactsModal({
  visit,
  groups,
  moving,
  onClose,
  onConfirm,
}: {
  visit: OfflineVisit;
  groups: ContactGroup[];
  moving: boolean;
  onClose: () => void;
  onConfirm: (options: {
    name: string;
    email: string;
    businessName: string;
    groups: string[];
    removeFromVisits: boolean;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(visit.contactPerson === "—" ? "" : visit.contactPerson);
  const [businessName, setBusinessName] = useState(visit.businessName);
  const [email, setEmail] = useState(visit.email || "");
  const [selectedGroups, setSelectedGroups] = useState<string[]>(() => {
    if (!visit.category) return [];
    const exact = groups.find(
      (g) => g.name.toLowerCase() === visit.category.toLowerCase()
    );
    return exact ? [exact.name] : [];
  });
  const [removeFromVisits, setRemoveFromVisits] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleGroup = (groupName: string) => {
    setSelectedGroups((prev) =>
      prev.includes(groupName)
        ? prev.filter((item) => item !== groupName)
        : [...prev, groupName]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("A valid email address is required to move this client to Campaign Contacts.");
      return;
    }
    if (!businessName.trim()) {
      setError("Business name is required.");
      return;
    }
    setError(null);
    await onConfirm({
      name: name.trim() || businessName.trim(),
      email: cleanEmail,
      businessName: businessName.trim(),
      groups: selectedGroups,
      removeFromVisits,
    });
  };

  return (
    <div className="ec-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ec-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ov-move-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ec-modal__head">
          <div>
            <span className="ec-modal__kicker">Campaign Contacts &amp; Leads</span>
            <h2 id="ov-move-title">Move to Campaign Contacts</h2>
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
            Add <strong>{visit.businessName}</strong> to your email campaign contacts list
            along with phone, location, category, and website details.
          </p>

          <label className="ec-field">
            <span>Business Name *</span>
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
            />
          </label>

          <label className="ec-field">
            <span>Contact Name *</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Recipient full name"
            />
          </label>

          <label className="ec-field">
            <span>Email Address *</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              autoFocus={!visit.email}
            />
          </label>

          {groups.length > 0 && (
            <div className="ec-field">
              <span>Assign to Contact Group(s) (optional)</span>
              <div className="ov-group-chips">
                {groups.map((grp) => {
                  const active = selectedGroups.includes(grp.name);
                  return (
                    <button
                      type="button"
                      key={grp.id}
                      className={`ov-group-chip${active ? " is-selected" : ""}`}
                      onClick={() => toggleGroup(grp.name)}
                    >
                      {active ? "✓ " : "+ "}
                      {grp.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <label className={`ov-radio-card${!removeFromVisits ? " is-active" : ""}`}>
              <input
                type="radio"
                name="moveMode"
                checked={!removeFromVisits}
                onChange={() => setRemoveFromVisits(false)}
              />
              <div>
                <strong>Keep history &amp; mark as &ldquo;In Contacts&rdquo;</strong>
                <small>Recommended — keeps your remarks and follow-up timeline intact.</small>
              </div>
            </label>

            <label className={`ov-radio-card${removeFromVisits ? " is-active" : ""}`}>
              <input
                type="radio"
                name="moveMode"
                checked={removeFromVisits}
                onChange={() => setRemoveFromVisits(true)}
              />
              <div>
                <strong>Move &amp; remove from Client Follow-Ups</strong>
                <small>Removes this record here after saving it to Campaign Contacts.</small>
              </div>
            </label>
          </div>

          {error && <div className="ec-inline-error">{error}</div>}

          <div className="ec-modal__actions">
            <button
              type="button"
              className="ec-btn ec-btn--ghost"
              onClick={onClose}
              disabled={moving}
            >
              Cancel
            </button>
            <button type="submit" className="ec-btn ec-btn--primary" disabled={moving}>
              {moving ? "Moving..." : "Add to Campaign Contacts"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function OfflineVisitsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [visits, setVisits] = useState<OfflineVisit[]>([]);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [storageMode, setStorageMode] = useState<"api" | "local">("api");
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<VisitFilter>("all");
  const [channelFilter, setChannelFilter] = useState<string>("all");
  const [search, setSearch] = useState("");

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingVisit, setEditingVisit] = useState<OfflineVisit | null>(null);
  const [detailVisitId, setDetailVisitId] = useState<string | null>(null);
  const [movingVisit, setMovingVisit] = useState<OfflineVisit | null>(null);

  const [saving, setSaving] = useState(false);
  const [moving, setMoving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 4200);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [visitResult, groupList] = await Promise.all([
        getOfflineVisits(),
        getGroups().catch(() => [] as ContactGroup[]),
      ]);
      setVisits(visitResult.visits);
      setStorageMode(visitResult.storageMode);
      setGroups(groupList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load client follow-ups.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const counts = useMemo(() => {
    let overdue = 0;
    let today = 0;
    let upcoming = 0;
    let moved = 0;
    let hot = 0;
    const byOutcome: Record<VisitOutcome, number> = {
      Interested: 0,
      "Follow-Up Needed": 0,
      "Proposal Sent": 0,
      Converted: 0,
      "Not Interested": 0,
    };

    visits.forEach((v) => {
      const bucket = getFollowUpBucket(v);
      if (bucket === "overdue") overdue += 1;
      if (bucket === "today") today += 1;
      if (bucket === "upcoming") upcoming += 1;
      if (v.movedToContacts) moved += 1;
      if (v.outcome === "Interested" || v.outcome === "Proposal Sent") hot += 1;
      byOutcome[v.outcome] += 1;
    });

    return { overdue, today, upcoming, moved, hot, byOutcome };
  }, [visits]);

  const filteredVisits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visits.filter((v) => {
      const bucket = getFollowUpBucket(v);
      const matchesFilter =
        activeFilter === "all"
          ? true
          : activeFilter === "overdue"
            ? bucket === "overdue"
            : activeFilter === "today"
              ? bucket === "today"
              : activeFilter === "upcoming"
                ? bucket === "upcoming"
                : activeFilter === "moved"
                  ? v.movedToContacts
                  : v.outcome === activeFilter;

      const matchesChannel =
        channelFilter === "all" || (v.channel || "Phone Call") === channelFilter;

      const matchesSearch =
        !q ||
        v.businessName.toLowerCase().includes(q) ||
        v.contactPerson.toLowerCase().includes(q) ||
        (v.channel || "").toLowerCase().includes(q) ||
        (v.socialLink || "").toLowerCase().includes(q) ||
        v.phone.toLowerCase().includes(q) ||
        v.email.toLowerCase().includes(q) ||
        v.location.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        v.remarks.toLowerCase().includes(q) ||
        v.followUpNote.toLowerCase().includes(q) ||
        v.visitedBy.toLowerCase().includes(q);

      return matchesFilter && matchesChannel && matchesSearch;
    });
  }, [visits, activeFilter, channelFilter, search]);

  const activeDetailVisit = useMemo(
    () => visits.find((v) => v.id === detailVisitId) || null,
    [visits, detailVisitId]
  );

  const handleCreateOrEdit = async (payload: CreateVisitPayload) => {
    setSaving(true);
    setError(null);
    try {
      if (editingVisit) {
        const res = await updateOfflineVisit(editingVisit.id, payload);
        setStorageMode(res.storageMode);
        setVisits((prev) =>
          prev.map((item) => (item.id === editingVisit.id ? res.visit : item))
        );
        setEditingVisit(null);
        showToast(`Updated record for ${res.visit.businessName}.`);
      } else {
        const res = await createOfflineVisit(payload);
        setStorageMode(res.storageMode);
        setVisits((prev) => [res.visit, ...prev]);
        setShowAddModal(false);
        showToast(`Saved follow-up record for ${res.visit.businessName}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save client record.");
    } finally {
      setSaving(false);
    }
  };

  const handleAddLog = async (
    visitId: string,
    payload: {
      note: string;
      channel: CommunicationChannel;
      outcome: VisitOutcome;
      nextFollowUpDate: string;
      followUpCompleted: boolean;
      addedBy: string;
    }
  ) => {
    setSaving(true);
    setError(null);
    try {
      const res = await addVisitFollowUpLog(visitId, payload);
      setStorageMode(res.storageMode);
      setVisits((prev) =>
        prev.map((item) => (item.id === visitId ? res.visit : item))
      );
      showToast("Follow-up update added.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add follow-up update.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleFollowUpDone = async (visit: OfflineVisit) => {
    setSaving(true);
    setError(null);
    try {
      const nextDone = !visit.followUpCompleted;
      const res = await updateOfflineVisit(visit.id, {
        followUpCompleted: nextDone,
      });
      setVisits((prev) =>
        prev.map((item) => (item.id === visit.id ? res.visit : item))
      );
      showToast(
        nextDone
          ? `Follow-up marked done for ${visit.businessName}.`
          : `Follow-up reopened for ${visit.businessName}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update follow-up status.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (visit: OfflineVisit) => {
    if (!window.confirm(`Delete follow-up record for "${visit.businessName}"?`)) {
      return;
    }
    setDeletingId(visit.id);
    setError(null);
    try {
      await deleteOfflineVisit(visit.id);
      setVisits((prev) => prev.filter((item) => item.id !== visit.id));
      if (detailVisitId === visit.id) setDetailVisitId(null);
      showToast(`Deleted record for ${visit.businessName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete record.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleMoveToContacts = async (options: {
    name: string;
    email: string;
    businessName: string;
    groups: string[];
    removeFromVisits: boolean;
  }) => {
    if (!movingVisit) return;
    setMoving(true);
    setError(null);
    try {
      const createdLead = await createLead({
        name: options.name,
        email: options.email,
        businessName: options.businessName,
        source: movingVisit.channel || "Client Follow-Up",
        groups: options.groups,
        phone: movingVisit.phone || undefined,
        location: movingVisit.location || undefined,
        category: movingVisit.category || undefined,
        website: movingVisit.website || undefined,
      });

      if (options.removeFromVisits) {
        await deleteOfflineVisit(movingVisit.id);
        setVisits((prev) => prev.filter((item) => item.id !== movingVisit.id));
        showToast(
          `Moved ${options.businessName} to Campaign Contacts & Leads and removed from Client Follow-Ups.`
        );
      } else {
        const res = await updateOfflineVisit(movingVisit.id, {
          email: options.email,
          movedToContacts: true,
          movedAt: new Date().toISOString(),
          movedLeadId: createdLead.id,
        });
        setVisits((prev) =>
          prev.map((item) => (item.id === movingVisit.id ? res.visit : item))
        );
        showToast(
          `Added ${options.businessName} to Campaign Contacts & Leads (follow-up history kept here).`
        );
      }
      setMovingVisit(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to move this client to Campaign Contacts."
      );
    } finally {
      setMoving(false);
    }
  };

  const dueNowCount = counts.overdue + counts.today;

  return (
    <main className="ov-page">
      {/* Emerald-Teal Hero */}
      <section className="ec-hero">
        <div className="ec-shell">
          <div className="ec-hero__top">
            <div className="ec-hero__copy">
              <div className="ec-hero__pill">
                <span className="ec-hero__dot" />
                Separate from Campaign Contacts
              </div>
              <h1>Client Follow-Ups &amp; Outreach</h1>
              <p>
                Keep records of calls, emails, WhatsApp, Instagram, LinkedIn, or meetings
                with remarks and follow-up schedules. Nothing appears in Campaign Contacts
                unless you explicitly move it over.
              </p>
            </div>

            <div className="ec-hero__actions">
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={() => exportVisitsCsv(filteredVisits)}
                disabled={filteredVisits.length === 0}
              >
                <Download size={15} />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--primary"
                onClick={() => setShowAddModal(true)}
              >
                <Plus size={15} />
                <span>Add Client Record</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {storageMode === "local" && (
        <div className="ov-notice" role="status">
          <span className="ov-notice__left">
            <Info size={16} />
            <span>
              <strong>Saved in this browser for now.</strong> Your client follow-ups are
              stored separately and ready to sync automatically once the{" "}
              <code>/api/v1/follow-ups</code> endpoint is live on the backend.
            </span>
          </span>
        </div>
      )}

      {toast && (
        <div
          className="ec-banner ec-banner--success"
          role="status"
          style={{
            width: "min(calc(100% - clamp(1.5rem, 4vw, 3.5rem)), 1340px)",
            margin: "1rem auto 0",
          }}
        >
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {error && (
        <div
          className="ec-banner ec-banner--error"
          role="alert"
          style={{
            width: "min(calc(100% - clamp(1.5rem, 4vw, 3.5rem)), 1340px)",
            margin: "1rem auto 0",
          }}
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <section className="ov-kpi-grid" aria-label="Client follow-up metrics">
        <article className="ov-kpi">
          <div className="ov-kpi__top">
            <span className="ov-kpi__icon">
              <MessagesSquare size={18} />
            </span>
            <span className="ov-kpi__tag">SEPARATE</span>
          </div>
          <span className="ov-kpi__label">Total Client Records</span>
          <strong className="ov-kpi__value">{loading ? "—" : visits.length}</strong>
          <span className="ov-kpi__caption">Kept outside campaign audience</span>
        </article>

        <article className={`ov-kpi${dueNowCount > 0 ? " ov-kpi--alert" : ""}`}>
          <div className="ov-kpi__top">
            <span className="ov-kpi__icon ov-kpi__icon--amber">
              <CalendarClock size={18} />
            </span>
            {counts.overdue > 0 ? (
              <span className="ov-kpi__tag ov-kpi__tag--danger">
                {counts.overdue} OVERDUE
              </span>
            ) : counts.today > 0 ? (
              <span className="ov-kpi__tag ov-kpi__tag--warn">DUE TODAY</span>
            ) : (
              <span className="ov-kpi__tag">ON TRACK</span>
            )}
          </div>
          <span className="ov-kpi__label">Follow-Ups Due</span>
          <strong className="ov-kpi__value">{loading ? "—" : dueNowCount}</strong>
          <span className="ov-kpi__caption">
            {counts.today} today · {counts.overdue} overdue · {counts.upcoming} upcoming
          </span>
        </article>

        <article className="ov-kpi">
          <div className="ov-kpi__top">
            <span className="ov-kpi__icon ov-kpi__icon--blue">
              <Flame size={18} />
            </span>
            <span className="ov-kpi__tag">PIPELINE</span>
          </div>
          <span className="ov-kpi__label">Hot Prospects</span>
          <strong className="ov-kpi__value">{loading ? "—" : counts.hot}</strong>
          <span className="ov-kpi__caption">
            {counts.byOutcome.Interested} interested ·{" "}
            {counts.byOutcome["Proposal Sent"]} proposal sent
          </span>
        </article>

        <article className="ov-kpi">
          <div className="ov-kpi__top">
            <span className="ov-kpi__icon ov-kpi__icon--green">
              <UserCheck size={18} />
            </span>
            <span className="ov-kpi__tag">CAMPAIGNS</span>
          </div>
          <span className="ov-kpi__label">Moved to Contacts</span>
          <strong className="ov-kpi__value">{loading ? "—" : counts.moved}</strong>
          <span className="ov-kpi__caption">
            {counts.byOutcome.Converted} converted clients overall
          </span>
        </article>
      </section>

      {/* Main Records Panel */}
      <div className="ov-shell">
        <section className="ov-panel">
          <div className="ov-toolbar">
            <div className="ov-toolbar__row">
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.55rem", alignItems: "center", flex: 1 }}>
                <div className="ov-search-wrap">
                  <Search size={15} />
                  <input
                    type="search"
                    placeholder="Search business, person, phone, social, or remarks..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Search client follow-ups"
                  />
                </div>

                <select
                  className="ov-channel-select"
                  value={channelFilter}
                  onChange={(e) => setChannelFilter(e.target.value)}
                  aria-label="Filter by communication channel"
                >
                  <option value="all">All Channels</option>
                  {COMMUNICATION_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                className="ec-btn ec-btn--ghost"
                onClick={() => navigate("/contacts")}
              >
                <span>Open Campaign Contacts →</span>
              </button>
            </div>

            <div className="ov-filter-bar" role="tablist" aria-label="Filter client records">
              <button
                type="button"
                className={`ov-filter-pill${activeFilter === "all" ? " is-active" : ""}`}
                onClick={() => setActiveFilter("all")}
              >
                All Records
                <span className="ov-filter-pill__count">{visits.length}</span>
              </button>

              <button
                type="button"
                className={`ov-filter-pill ov-filter-pill--danger${activeFilter === "overdue" ? " is-active" : ""}`}
                onClick={() => setActiveFilter("overdue")}
              >
                Overdue
                <span className="ov-filter-pill__count">{counts.overdue}</span>
              </button>

              <button
                type="button"
                className={`ov-filter-pill${activeFilter === "today" ? " is-active" : ""}`}
                onClick={() => setActiveFilter("today")}
              >
                Due Today
                <span className="ov-filter-pill__count">{counts.today}</span>
              </button>

              <button
                type="button"
                className={`ov-filter-pill${activeFilter === "upcoming" ? " is-active" : ""}`}
                onClick={() => setActiveFilter("upcoming")}
              >
                Upcoming
                <span className="ov-filter-pill__count">{counts.upcoming}</span>
              </button>

              <button
                type="button"
                className={`ov-filter-pill${activeFilter === "Interested" ? " is-active" : ""}`}
                onClick={() => setActiveFilter("Interested")}
              >
                Interested
                <span className="ov-filter-pill__count">
                  {counts.byOutcome.Interested}
                </span>
              </button>

              <button
                type="button"
                className={`ov-filter-pill${activeFilter === "Proposal Sent" ? " is-active" : ""}`}
                onClick={() => setActiveFilter("Proposal Sent")}
              >
                Proposal Sent
                <span className="ov-filter-pill__count">
                  {counts.byOutcome["Proposal Sent"]}
                </span>
              </button>

              <button
                type="button"
                className={`ov-filter-pill${activeFilter === "Converted" ? " is-active" : ""}`}
                onClick={() => setActiveFilter("Converted")}
              >
                Converted
                <span className="ov-filter-pill__count">
                  {counts.byOutcome.Converted}
                </span>
              </button>

              <button
                type="button"
                className={`ov-filter-pill${activeFilter === "moved" ? " is-active" : ""}`}
                onClick={() => setActiveFilter("moved")}
              >
                In Contacts
                <span className="ov-filter-pill__count">{counts.moved}</span>
              </button>
            </div>
          </div>

          {loading ? (
            <div className="ov-empty">
              <p>Loading client follow-up records...</p>
            </div>
          ) : filteredVisits.length === 0 ? (
            <div className="ov-empty">
              <span className="ov-empty__icon">
                <MessagesSquare size={24} />
              </span>
              <h3>
                {visits.length === 0
                  ? "No client follow-ups logged yet"
                  : "No records match this filter"}
              </h3>
              <p>
                {visits.length === 0
                  ? "Track conversations from calls, emails, WhatsApp, Instagram, LinkedIn, or meetings here. They stay separate from Campaign Contacts until you move them."
                  : "Try clearing the search query or changing your channel/status filter."}
              </p>
              {visits.length === 0 && (
                <button
                  type="button"
                  className="ec-btn ec-btn--primary"
                  style={{ marginTop: "0.5rem" }}
                  onClick={() => setShowAddModal(true)}
                >
                  <Plus size={15} />
                  <span>Add First Client Record</span>
                </button>
              )}
            </div>
          ) : (
            <div className="ov-table-wrap">
              <table className="ov-table">
                <thead>
                  <tr>
                    <th>Client / Business</th>
                    <th>Channel &amp; Contact</th>
                    <th>Last Contact</th>
                    <th>Outcome</th>
                    <th>Next Follow-Up</th>
                    <th>Remarks</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredVisits.map((visit) => {
                    const bucket = getFollowUpBucket(visit);
                    return (
                      <tr key={visit.id}>
                        <td>
                          <div className="ov-client-cell">
                            <div className="ov-client-cell__title">
                              <strong>{visit.businessName}</strong>
                              {visit.movedToContacts && (
                                <span className="ov-moved-chip">
                                  <CheckCircle2 size={10} />
                                  In Contacts
                                </span>
                              )}
                            </div>
                            <span className="ov-client-cell__person">
                              {visit.contactPerson}
                            </span>
                            {(visit.category || visit.location || visit.website) && (
                              <div className="ov-client-cell__meta">
                                {visit.category && <span>{visit.category}</span>}
                                {visit.location && (
                                  <span>
                                    <MapPin size={11} />
                                    {visit.location}
                                  </span>
                                )}
                                {visit.website && (
                                  <a
                                    href={normalizeUrl(visit.website)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: "0.2rem",
                                      color: "#0f766e",
                                      textDecoration: "none",
                                    }}
                                  >
                                    <ExternalLink size={11} />
                                    Site
                                  </a>
                                )}
                              </div>
                            )}
                          </div>
                        </td>

                        <td>
                          <div className="ov-contact-cell">
                            <span
                              className={getChannelClass(visit.channel)}
                              style={{ width: "fit-content", marginBottom: "0.12rem" }}
                            >
                              {visit.channel || "Phone Call"}
                            </span>
                            {visit.phone ? (
                              <a href={`tel:${visit.phone}`}>
                                <Phone size={12} />
                                {visit.phone}
                              </a>
                            ) : (
                              <span style={{ color: "#94a3b8" }}>No phone</span>
                            )}
                            {visit.email ? (
                              <a href={`mailto:${visit.email}`}>
                                <Mail size={12} />
                                {visit.email}
                              </a>
                            ) : (
                              <span style={{ color: "#94a3b8", fontSize: "0.75rem" }}>
                                No email yet
                              </span>
                            )}
                            {visit.socialLink && (
                              <a
                                href={normalizeUrl(visit.socialLink)}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ fontSize: "0.74rem", color: "#0369a1" }}
                              >
                                <ExternalLink size={11} />
                                Profile
                              </a>
                            )}
                          </div>
                        </td>

                        <td style={{ whiteSpace: "nowrap" }}>
                          <div style={{ fontWeight: 600, fontSize: "0.82rem" }}>
                            {formatShortDate(visit.visitDate)}
                          </div>
                          {visit.visitedBy && (
                            <div style={{ fontSize: "0.73rem", color: "#64748b" }}>
                              by {visit.visitedBy}
                            </div>
                          )}
                        </td>

                        <td>
                          <span className={getOutcomeClass(visit.outcome)}>
                            {visit.outcome}
                          </span>
                        </td>

                        <td>
                          {visit.followUpDate ? (
                            <div className="ov-followup-cell">
                              <span className="ov-followup-cell__date">
                                <CalendarClock size={12} />
                                {formatShortDate(visit.followUpDate)}
                              </span>
                              {bucket === "overdue" && (
                                <span className="ov-followup-cell__badge ov-followup-cell__badge--overdue">
                                  Overdue
                                </span>
                              )}
                              {bucket === "today" && (
                                <span className="ov-followup-cell__badge ov-followup-cell__badge--today">
                                  Due Today
                                </span>
                              )}
                              {bucket === "upcoming" && (
                                <span className="ov-followup-cell__badge ov-followup-cell__badge--upcoming">
                                  Upcoming
                                </span>
                              )}
                              {bucket === "completed" && (
                                <span className="ov-followup-cell__badge ov-followup-cell__badge--done">
                                  Completed
                                </span>
                              )}
                              {visit.followUpNote && (
                                <span className="ov-followup-cell__note">
                                  {visit.followUpNote}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: "#94a3b8", fontSize: "0.78rem" }}>
                              Not set
                            </span>
                          )}
                        </td>

                        <td>
                          <div
                            className="ov-remarks-preview"
                            title={visit.remarks}
                            onClick={() => setDetailVisitId(visit.id)}
                            style={{ cursor: "pointer" }}
                          >
                            {visit.remarks || "—"}
                          </div>
                          <button
                            type="button"
                            onClick={() => setDetailVisitId(visit.id)}
                            style={{
                              background: "none",
                              border: 0,
                              padding: 0,
                              cursor: "pointer",
                            }}
                          >
                            <span className="ov-log-count">
                              {visit.logs.length > 0
                                ? `${visit.logs.length} update${visit.logs.length > 1 ? "s" : ""} · Log follow-up`
                                : "View / Add update"}
                            </span>
                          </button>
                        </td>

                        <td>
                          <div className="ov-actions">
                            <button
                              type="button"
                              className="ov-icon-btn ov-icon-btn--move"
                              title="Move or copy this client to Campaign Contacts & Leads"
                              onClick={() => setMovingVisit(visit)}
                            >
                              <ArrowRightCircle size={13} />
                              <span>
                                {visit.movedToContacts ? "In Contacts" : "Move"}
                              </span>
                            </button>

                            <button
                              type="button"
                              className="ov-icon-btn"
                              title="View details & add follow-up remark"
                              onClick={() => setDetailVisitId(visit.id)}
                            >
                              <MessageSquarePlus size={14} />
                            </button>

                            <button
                              type="button"
                              className="ov-icon-btn"
                              title="Edit record"
                              onClick={() => setEditingVisit(visit)}
                            >
                              <Pencil size={14} />
                            </button>

                            <button
                              type="button"
                              className="ov-icon-btn ov-icon-btn--danger"
                              title="Delete record"
                              onClick={() => void handleDelete(visit)}
                              disabled={deletingId === visit.id}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Modals */}
      {(showAddModal || editingVisit) && (
        <VisitFormModal
          initial={editingVisit}
          defaultVisitedBy={user?.name || ""}
          saving={saving}
          onClose={() => {
            setShowAddModal(false);
            setEditingVisit(null);
          }}
          onSave={handleCreateOrEdit}
        />
      )}

      {activeDetailVisit && (
        <VisitDetailModal
          visit={activeDetailVisit}
          defaultAuthor={user?.name || "Team"}
          saving={saving}
          onClose={() => setDetailVisitId(null)}
          onAddLog={handleAddLog}
          onToggleDone={handleToggleFollowUpDone}
          onMoveClick={(v) => setMovingVisit(v)}
        />
      )}

      {movingVisit && (
        <MoveToContactsModal
          visit={movingVisit}
          groups={groups}
          moving={moving}
          onClose={() => setMovingVisit(null)}
          onConfirm={handleMoveToContacts}
        />
      )}
    </main>
  );
}
