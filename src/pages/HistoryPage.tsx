import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  getCampaignHistory,
  getCampaignHistoryById,
  type CampaignHistoryRecord,
  type CampaignStatus,
} from "../services/emailCampaignApi";
import { HistoryDetailModal } from "../components/Campaigns/CampaignModals";
import { formatShortDate } from "../utils/csvParser";

export default function HistoryPage() {
  const [history, setHistory] = useState<CampaignHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<CampaignStatus | "All">("All");
  const [activeRecord, setActiveRecord] = useState<CampaignHistoryRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await getCampaignHistory();
      setHistory(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load campaign history.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      const matchesStatus = statusFilter === "All" || item.status === statusFilter;
      const matchesSearch =
        !q ||
        item.campaignTitle.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.senderEmail.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [history, search, statusFilter]);

  const totals = useMemo(() => {
    return history.reduce(
      (acc, cur) => ({
        total: acc.total + cur.total,
        sent: acc.sent + cur.sent,
        failed: acc.failed + cur.failed,
      }),
      { total: 0, sent: 0, failed: 0 }
    );
  }, [history]);

  const handleOpenDetail = async (record: CampaignHistoryRecord) => {
    setActiveRecord(record);
    try {
      const detailed = await getCampaignHistoryById(record.id);
      setActiveRecord((current) => (current?.id === detailed.id ? detailed : current));
    } catch {
      // Keep summary record displayed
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
                Dispatch Audit Logs
              </span>
              <h1>
                Campaign <span>History</span>
              </h1>
              <p>
                Inspect every dispatched campaign, delivery success rates, and recipient-level SMTP status notes.
              </p>
            </div>
            <div className="ec-hero__actions">
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={() => void loadHistory()}
                disabled={loading}
              >
                Refresh
              </button>
              <Link to="/campaigns?tab=compose" className="ec-hero-btn ec-hero-btn--primary">
                + New Campaign
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="ec-shell ec-body">
        {error && (
          <div className="ec-banner ec-banner--error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
              ✕
            </button>
          </div>
        )}

        <section className="ec-kpi-grid">
          <article className="ec-kpi-card">
            <div className="ec-kpi-card__head">
              <span>Total Campaigns</span>
            </div>
            <strong>{history.length}</strong>
            <small>Logged dispatches</small>
          </article>
          <article className="ec-kpi-card">
            <div className="ec-kpi-card__head">
              <span>Recipients Targeted</span>
            </div>
            <strong>{totals.total}</strong>
            <small>Across all batches</small>
          </article>
          <article className="ec-kpi-card">
            <div className="ec-kpi-card__head">
              <span>Total Sent</span>
            </div>
            <strong style={{ color: "#059669" }}>{totals.sent}</strong>
            <small>Accepted by relay</small>
          </article>
          <article className="ec-kpi-card">
            <div className="ec-kpi-card__head">
              <span>Total Failed</span>
            </div>
            <strong style={{ color: totals.failed > 0 ? "#dc2626" : "#0a2540" }}>
              {totals.failed}
            </strong>
            <small>Review recipient logs</small>
          </article>
        </section>

        <section className="ec-card">
          <div className="ec-card__head">
            <div>
              <span className="ec-step-kicker">Delivery Log</span>
              <h2>All Dispatched Campaigns</h2>
            </div>

            <div className="ec-inline-actions">
              <div className="ec-mode-pills">
                {(["All", "Completed", "Sending", "Draft"] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    className={`ec-mode-pill${statusFilter === status ? " is-active" : ""}`}
                    onClick={() => setStatusFilter(status)}
                  >
                    {status}
                  </button>
                ))}
              </div>
              <input
                type="search"
                className="ec-search-input"
                style={{ width: 220 }}
                placeholder="Search title or subject..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="ec-table-scroll ec-table-scroll--tall">
            <table className="ec-table ec-table--clickable">
              <thead>
                <tr>
                  <th>Campaign Title</th>
                  <th>Subject</th>
                  <th>Total</th>
                  <th>Sent</th>
                  <th>Failed</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className="ec-empty-cell">
                      Loading history...
                    </td>
                  </tr>
                ) : filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="ec-empty-cell">
                      No matching campaigns found.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => (
                    <tr key={item.id} onClick={() => void handleOpenDetail(item)}>
                      <td>
                        <strong>{item.campaignTitle}</strong>
                        <small>{item.senderEmail}</small>
                      </td>
                      <td className="ec-subject-cell">{item.subject}</td>
                      <td>{item.total}</td>
                      <td className="is-num-green">{item.sent}</td>
                      <td className={item.failed > 0 ? "is-num-red" : ""}>{item.failed}</td>
                      <td>
                        <span
                          className={`ec-status-pill ec-status-pill--${item.status.toLowerCase()}`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td>{formatShortDate(item.date)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {activeRecord && (
        <HistoryDetailModal
          record={activeRecord}
          onClose={() => setActiveRecord(null)}
        />
      )}
    </main>
  );
}
