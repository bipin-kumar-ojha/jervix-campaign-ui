import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  FileCode2,
  MailPlus,
  Send,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  getCampaignHistory,
  getCampaignHistoryById,
  getLeads,
  getTemplates,
  type CampaignHistoryRecord,
  type CampaignLeadRecipient,
  type EmailTemplate,
} from "../services/emailCampaignApi";
import {
  getFollowUpBucket,
  getOfflineVisits,
  type OfflineVisit,
} from "../services/offlineVisitsApi";
import { HistoryDetailModal } from "../components/Campaigns/CampaignModals";
import { formatShortDate } from "../utils/csvParser";
import "./DashboardPage.scss";

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function getFormattedToday(): string {
  return new Date()
    .toLocaleDateString("en-IN", {
      weekday: "long",
      day: "2-digit",
      month: "long",
      year: "numeric",
    })
    .toUpperCase();
}

function getWorkspaceMonogram(name?: string): string {
  const parts = (name || "JT").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (parts[0] || "JT").slice(0, 2).toUpperCase();
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [leads, setLeads] = useState<CampaignLeadRecipient[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [history, setHistory] = useState<CampaignHistoryRecord[]>([]);
  const [visits, setVisits] = useState<OfflineVisit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeRecord, setActiveRecord] = useState<CampaignHistoryRecord | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [fetchedLeads, fetchedTemplates, fetchedCampaigns, visitsRes] =
        await Promise.all([
          getLeads(),
          getTemplates(),
          getCampaignHistory(),
          getOfflineVisits().catch(() => ({ visits: [] as OfflineVisit[], storageMode: "local" as const })),
        ]);
      setLeads(fetchedLeads);
      setTemplates(fetchedTemplates);
      setHistory(fetchedCampaigns);
      setVisits(visitsRes.visits);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load workspace metrics.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const metrics = useMemo(() => {
    const totalRecipients = history.reduce((sum, item) => sum + item.total, 0);
    const totalSent = history.reduce((sum, item) => sum + item.sent, 0);
    const totalFailed = history.reduce((sum, item) => sum + item.failed, 0);
    const deliveryRate =
      totalRecipients > 0 ? Math.round((totalSent / totalRecipients) * 100) : 0;
    const activeSending = history.filter((item) => item.status === "Sending");
    return { totalRecipients, totalSent, totalFailed, deliveryRate, activeSending };
  }, [history]);

  const upcomingFollowUps = useMemo(() => {
    return visits
      .filter((v) => {
        const bucket = getFollowUpBucket(v);
        return bucket === "overdue" || bucket === "today" || bucket === "upcoming";
      })
      .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate))
      .slice(0, 4);
  }, [visits]);

  const handleOpenRecord = async (record: CampaignHistoryRecord) => {
    setActiveRecord(record);
    try {
      const detailed = await getCampaignHistoryById(record.id);
      setActiveRecord((cur) => (cur?.id === detailed.id ? detailed : cur));
    } catch {
      // Keep summary record displayed
    }
  };

  const firstName = user?.name?.trim().split(/\s+/)[0] || "there";

  return (
    <main className="dash-page">
      {/* Deep Emerald-Teal Greeting Banner */}
      <section className="dash-hero">
        <div className="dash-hero__left">
          <div className="dash-hero__date">{getFormattedToday()}</div>
          <h1>
            {getGreeting()}, {firstName}
          </h1>
          <p className="dash-hero__subtitle">
            Your workspace has {leads.length} active contacts, {templates.length} saved
            templates and {history.length} campaigns dispatched.
          </p>

          <div className="dash-hero__actions">
            <Link to="/campaigns?tab=compose" className="dash-hero-btn dash-hero-btn--primary">
              <MailPlus size={15} />
              <span>New Campaign</span>
            </Link>
            <Link to="/templates/new" className="dash-hero-btn dash-hero-btn--ghost">
              <FileCode2 size={15} />
              <span>Create Template</span>
            </Link>
            <Link to="/contacts" className="dash-hero-btn dash-hero-btn--ghost">
              <UserPlus size={15} />
              <span>Add Contact</span>
            </Link>
            <Link to="/follow-ups" className="dash-hero-btn dash-hero-btn--ghost">
              <CalendarClock size={15} />
              <span>Client Follow-Ups</span>
            </Link>
            <Link to="/history" className="dash-hero-btn dash-hero-btn--ghost">
              <Send size={15} />
              <span>View History</span>
            </Link>
          </div>
        </div>

        <div className="dash-workspace-card">
          <span className="dash-workspace-card__mark">
            {getWorkspaceMonogram(user?.companyName)}
          </span>
          <div className="dash-workspace-card__meta">
            <span>Workspace</span>
            <strong>{user?.companyName || "Jervix Campaign Studio"}</strong>
          </div>
        </div>
      </section>

      {error && (
        <div className="ec-banner ec-banner--error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {/* 4 KPI Stat Cards */}
      <section className="dash-kpi-grid" aria-label="Workspace metrics">
        <article className="dash-kpi">
          <div className="dash-kpi__top">
            <span className="dash-kpi__icon">
              <Users size={18} />
            </span>
            <span className="dash-kpi__live">LIVE</span>
          </div>
          <span className="dash-kpi__label">Total Contacts</span>
          <strong className="dash-kpi__value">{loading ? "—" : leads.length}</strong>
          <span className="dash-kpi__caption">
            {leads.length} active recipients ready
          </span>
        </article>

        <article className="dash-kpi">
          <div className="dash-kpi__top">
            <span className="dash-kpi__icon">
              <FileCode2 size={18} />
            </span>
            <span className="dash-kpi__live">LIVE</span>
          </div>
          <span className="dash-kpi__label">Saved Templates</span>
          <strong className="dash-kpi__value">{loading ? "—" : templates.length}</strong>
          <span className="dash-kpi__caption">
            {templates.length} layouts in your workspace
          </span>
        </article>

        <article className="dash-kpi">
          <div className="dash-kpi__top">
            <span className="dash-kpi__icon">
              <Send size={18} />
            </span>
            <span className="dash-kpi__live">LIVE</span>
          </div>
          <span className="dash-kpi__label">Campaigns Sent</span>
          <strong className="dash-kpi__value">{loading ? "—" : history.length}</strong>
          <span className="dash-kpi__caption">
            {metrics.totalSent} total emails delivered
          </span>
        </article>

        <article className="dash-kpi">
          <div className="dash-kpi__top">
            <span className="dash-kpi__icon">
              <CheckCircle2 size={18} />
            </span>
            <span className="dash-kpi__live">LIVE</span>
          </div>
          <span className="dash-kpi__label">Delivery Rate</span>
          <strong className="dash-kpi__value">
            {loading ? "—" : history.length > 0 ? `${metrics.deliveryRate}%` : "0%"}
          </strong>
          <span className="dash-kpi__caption">
            {metrics.totalFailed > 0
              ? `${metrics.totalFailed} failed deliveries`
              : "No delivery failures logged"}
          </span>
        </article>
      </section>

      {/* 2-Column Bento Grid */}
      <section className="dash-bento">
        <div className="dash-col">
          {/* Campaign progress */}
          <article className="dash-panel">
            <div className="dash-panel__head">
              <div>
                <span className="dash-panel__kicker">Campaign Overview</span>
                <h2>Campaign delivery progress</h2>
              </div>
              <Link to="/history" className="dash-view-all">
                View all →
              </Link>
            </div>

            {loading ? (
              <div className="ec-muted-note">Loading campaigns...</div>
            ) : history.length === 0 ? (
              <div className="dash-empty-box">
                <span className="dash-empty-box__icon">
                  <Send size={17} />
                </span>
                <div className="dash-empty-box__text">
                  <strong>No campaigns launched yet</strong>
                  <span>Launch your first promotional campaign to track live delivery progress here.</span>
                </div>
              </div>
            ) : (
              <div className="dash-progress-list">
                {history.slice(0, 4).map((item) => {
                  const pct =
                    item.total > 0 ? Math.round((item.sent / item.total) * 100) : 0;
                  return (
                    <div className="dash-progress-item" key={item.id}>
                      <div className="dash-progress-item__top">
                        <div className="dash-progress-item__title">
                          <strong>{item.campaignTitle}</strong>
                          <span
                            className={`dash-pill ${
                              item.status === "Sending"
                                ? "dash-pill--sending"
                                : item.status === "Draft"
                                  ? "dash-pill--draft"
                                  : ""
                            }`}
                          >
                            {item.status}
                          </span>
                        </div>
                        <span className="dash-progress-item__pct">{pct}%</span>
                      </div>

                      <div className="dash-bar">
                        <div className="dash-bar__fill" style={{ width: `${pct}%` }} />
                      </div>

                      <div className="dash-progress-item__meta">
                        <span className="dash-progress-item__dates">
                          <span>Sent {formatShortDate(item.date)}</span>
                          <span>
                            {item.sent} / {item.total} recipients
                          </span>
                        </span>
                        <button
                          type="button"
                          className="dash-link-btn"
                          onClick={() => void handleOpenRecord(item)}
                        >
                          View report
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </article>

          {/* Saved Templates quick launch */}
          <article className="dash-panel">
            <div className="dash-panel__head">
              <div>
                <span className="dash-panel__kicker">Your Focus</span>
                <h2>Reusable email templates</h2>
              </div>
              <Link to="/templates" className="dash-view-all">
                View all →
              </Link>
            </div>

            {loading ? (
              <div className="ec-muted-note">Loading templates...</div>
            ) : templates.length === 0 ? (
              <div className="dash-empty-box">
                <span className="dash-empty-box__icon">
                  <FileCode2 size={17} />
                </span>
                <div className="dash-empty-box__text">
                  <strong>No templates saved yet</strong>
                  <span>Create a reusable HTML template in Template Studio.</span>
                </div>
              </div>
            ) : (
              <div className="dash-mini-list">
                {templates.slice(0, 4).map((tpl) => (
                  <Link
                    key={tpl.id}
                    to={`/campaigns?templateId=${encodeURIComponent(tpl.id)}`}
                    className="dash-mini-row"
                  >
                    <div className="dash-mini-row__main">
                      <strong>{tpl.name}</strong>
                      <span>{tpl.subject}</span>
                    </div>
                    <span className="dash-mini-row__action">Use →</span>
                  </Link>
                ))}
              </div>
            )}
          </article>
        </div>

        <div className="dash-col">
          {/* Active sends */}
          <article className="dash-panel">
            <div className="dash-panel__head">
              <div>
                <span className="dash-panel__kicker">Live Now</span>
                <h2>Active sends</h2>
              </div>
            </div>

            {metrics.activeSending.length === 0 ? (
              <div className="dash-empty-box">
                <span className="dash-empty-box__icon">
                  <Clock size={17} />
                </span>
                <div className="dash-empty-box__text">
                  <strong>No active sends</strong>
                  <span>Running campaigns will appear here.</span>
                </div>
              </div>
            ) : (
              <div className="dash-mini-list">
                {metrics.activeSending.map((item) => (
                  <div className="dash-mini-row" key={item.id}>
                    <div className="dash-mini-row__main">
                      <strong>{item.campaignTitle}</strong>
                      <span>
                        {item.sent} / {item.total} dispatched
                      </span>
                    </div>
                    <span className="dash-pill dash-pill--sending">Sending</span>
                  </div>
                ))}
              </div>
            )}
          </article>

          {/* Client outreach follow-ups (separate from campaign contacts) */}
          <article className="dash-panel">
            <div className="dash-panel__head">
              <div>
                <span className="dash-panel__kicker">Client Outreach</span>
                <h2>Upcoming follow-ups</h2>
              </div>
              <Link to="/follow-ups" className="dash-view-all">
                View all →
              </Link>
            </div>

            {upcomingFollowUps.length === 0 ? (
              <div className="dash-empty-box">
                <span className="dash-empty-box__icon">
                  <CalendarClock size={17} />
                </span>
                <div className="dash-empty-box__text">
                  <strong>No pending follow-ups</strong>
                  <span>Call, email, social, and meeting follow-ups appear here separately from campaign contacts.</span>
                </div>
              </div>
            ) : (
              <div className="dash-mini-list">
                {upcomingFollowUps.map((visit) => {
                  const bucket = getFollowUpBucket(visit);
                  return (
                    <Link
                      key={visit.id}
                      to="/follow-ups"
                      className="dash-mini-row"
                    >
                      <div className="dash-mini-row__main">
                        <strong>{visit.businessName}</strong>
                        <span>
                          {visit.contactPerson} · {visit.channel || "Phone Call"} ·{" "}
                          {bucket === "overdue"
                            ? `Overdue (${formatShortDate(visit.followUpDate)})`
                            : bucket === "today"
                              ? "Due Today"
                              : `Follow-up ${formatShortDate(visit.followUpDate)}`}
                        </span>
                      </div>
                      <span
                        className="dash-mini-row__action"
                        style={bucket === "overdue" ? { color: "#dc2626" } : undefined}
                      >
                        {bucket === "overdue" ? "Urgent" : "Open"}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </article>

          {/* Recent contacts */}
          <article className="dash-panel">
            <div className="dash-panel__head">
              <div>
                <span className="dash-panel__kicker">Audience Feed</span>
                <h2>Recent contacts</h2>
              </div>
              <Link to="/contacts" className="dash-view-all">
                View all →
              </Link>
            </div>

            {leads.length === 0 ? (
              <div className="dash-empty-box">
                <span className="dash-empty-box__icon">
                  <Users size={17} />
                </span>
                <div className="dash-empty-box__text">
                  <strong>No contacts yet</strong>
                  <span>Import a CSV or add contacts to start sending.</span>
                </div>
              </div>
            ) : (
              <div className="dash-mini-list">
                {leads.slice(0, 4).map((lead) => (
                  <Link
                    key={lead.id}
                    to={`/campaigns?tab=compose&leads=${encodeURIComponent(lead.id)}`}
                    className="dash-mini-row"
                  >
                    <div className="dash-mini-row__main">
                      <strong>{lead.name}</strong>
                      <span>
                        {lead.email} · {lead.businessName}
                      </span>
                    </div>
                    <span className="dash-mini-row__action">Email</span>
                  </Link>
                ))}
              </div>
            )}
          </article>
        </div>
      </section>

      {activeRecord && (
        <HistoryDetailModal
          record={activeRecord}
          onClose={() => setActiveRecord(null)}
        />
      )}
    </main>
  );
}
