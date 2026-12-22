import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Eye,
  MailOpen,
  MailPlus,
  MousePointerClick,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import {
  getCampaignHistory,
  getCampaignHistoryById,
  syncAllCampaignStatuses,
  syncCampaignStatus,
  type CampaignHistoryRecord,
  type CampaignStatus,
} from "../services/emailCampaignApi";
import { HistoryDetailModal } from "../components/Campaigns/CampaignModals";
import { formatShortDate } from "../utils/csvParser";
import "./HistoryPage.scss";

type TimeRange = "7d" | "30d" | "all";
type DonutView = "status" | "engagement";

interface TrendPoint {
  key: string;
  label: string;
  delivered: number;
  opened: number;
  clicked: number;
  failed: number;
  sent: number;
  campaigns: number;
}

interface DonutSeg {
  label: string;
  value: number;
  color: string;
}

function toDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function formatDayLabel(dayKey: string): string {
  const d = new Date(`${dayKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dayKey;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function safePct(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 100);
}

function MiniRing({ pct, color }: { pct: number; color: string }) {
  const r = 17;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = circ - (clamped / 100) * circ;
  return (
    <svg className="hist-ring-mini" viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r={r} fill="none" stroke="#e2e8f0" strokeWidth="4.5" />
      <circle
        cx="22"
        cy="22"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeDasharray={circ}
        strokeDashoffset={offset}
        transform="rotate(-90 22 22)"
      />
    </svg>
  );
}

function DeliveryTrendChart({
  points,
  hasData,
}: {
  points: TrendPoint[];
  hasData: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 680;
  const height = 232;
  const padL = 38;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxVal = Math.max(
    4,
    ...points.map((p) => Math.max(p.delivered + p.failed, p.sent))
  );
  const niceMax = Math.ceil(maxVal / 4) * 4;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(niceMax * t));

  const stepX = points.length > 1 ? innerW / (points.length - 1) : innerW / 2;
  const barW = Math.max(7, Math.min(26, (innerW / Math.max(points.length, 1)) * 0.44));

  const coords = points.map((p, i) => {
    const x = points.length > 1 ? padL + i * stepX : padL + innerW / 2;
    const yDel = padT + innerH - (p.delivered / niceMax) * innerH;
    const yOpen = padT + innerH - (p.opened / niceMax) * innerH;
    const delH = (p.delivered / niceMax) * innerH;
    const failH = (p.failed / niceMax) * innerH;
    return { x, yDel, yOpen, delH, failH, point: p };
  });

  const delLine = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.yDel.toFixed(1)}`)
    .join(" ");
  const openLine = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.yOpen.toFixed(1)}`)
    .join(" ");
  const delArea =
    coords.length > 0
      ? `${delLine} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : "";

  const labelEvery = Math.max(1, Math.ceil(points.length / 8));
  const activePoint = hoverIdx !== null ? coords[hoverIdx]?.point : null;

  return (
    <div className="hist-chart-box" onMouseLeave={() => setHoverIdx(null)}>
      {activePoint && (
        <div className="hist-tooltip">
          <strong>{activePoint.label}</strong>
          <span>Delivered: {activePoint.delivered} · Sent: {activePoint.sent}</span>
          <span>Opened: {activePoint.opened} · Clicked: {activePoint.clicked}</span>
          <span>Bounced/Failed: {activePoint.failed} ({activePoint.campaigns} camp.)</span>
        </div>
      )}

      <svg
        className="hist-trend-svg"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Delivery and engagement trend chart"
      >
        <defs>
          <linearGradient id="histTealGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((val) => {
          const y = padT + innerH - (val / niceMax) * innerH;
          return (
            <g key={val}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#eef2f6" strokeWidth="1" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10.5" fill="#94a3b8">
                {val}
              </text>
            </g>
          );
        })}

        {hasData && delArea && <path d={delArea} fill="url(#histTealGrad)" />}

        {hasData &&
          coords.map((c, i) => (
            <g key={c.point.key}>
              {c.delH > 0 && (
                <rect
                  x={c.x - barW / 2}
                  y={padT + innerH - c.delH}
                  width={barW}
                  height={Math.max(2, c.delH)}
                  rx="3"
                  fill={hoverIdx === i ? "#047857" : "#10b981"}
                  fillOpacity="0.28"
                />
              )}
              {c.failH > 0 && (
                <rect
                  x={c.x - barW / 2}
                  y={padT + innerH - c.delH - c.failH}
                  width={barW}
                  height={Math.max(2, c.failH)}
                  rx="3"
                  fill="#ef4444"
                  fillOpacity="0.72"
                />
              )}
            </g>
          ))}

        {hasData && delLine && (
          <path
            d={delLine}
            fill="none"
            stroke="#059669"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {hasData && openLine && (
          <path
            d={openLine}
            fill="none"
            stroke="#0284c7"
            strokeWidth="2"
            strokeDasharray="4 3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((c, i) => (
          <g
            key={`hit-${c.point.key}`}
            onMouseEnter={() => setHoverIdx(i)}
            style={{ cursor: hasData ? "pointer" : "default" }}
          >
            {hasData && (
              <>
                <circle
                  cx={c.x}
                  cy={c.yDel}
                  r={hoverIdx === i ? 5 : 3.2}
                  fill="#ffffff"
                  stroke="#059669"
                  strokeWidth="2.2"
                />
                {c.point.opened > 0 && (
                  <circle
                    cx={c.x}
                    cy={c.yOpen}
                    r={hoverIdx === i ? 4.4 : 2.8}
                    fill="#ffffff"
                    stroke="#0284c7"
                    strokeWidth="2"
                  />
                )}
              </>
            )}
            <rect
              x={c.x - Math.max(barW, stepX / 2) * 0.6}
              y={padT}
              width={Math.max(barW * 1.2, stepX)}
              height={innerH}
              fill="transparent"
            />
            {(i % labelEvery === 0 || i === coords.length - 1) && (
              <text x={c.x} y={height - 10} textAnchor="middle" fontSize="10.5" fill="#94a3b8">
                {c.point.label}
              </text>
            )}
          </g>
        ))}
      </svg>

      {!hasData && (
        <div className="hist-chart-empty">
          <strong>No delivery data for this period</strong>
          <span>Try switching to All time or click Sync Brevo Status to pull events.</span>
        </div>
      )}
    </div>
  );
}

function StatusDonutChart({
  segments,
  centerValue,
  centerLabel,
}: {
  segments: DonutSeg[];
  centerValue: string;
  centerLabel: string;
}) {
  const total = segments.reduce((s, item) => s + item.value, 0);
  const r = 62;
  const circ = 2 * Math.PI * r;
  let offsetAcc = 0;

  return (
    <div className="hist-donut-wrap">
      <div className="hist-donut-box">
        <svg viewBox="0 0 162 162" role="img" aria-label={centerLabel}>
          <circle cx="81" cy="81" r={r} fill="none" stroke="#eef2f6" strokeWidth="18" />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.value <= 0) return null;
              const frac = seg.value / total;
              const dash = frac * circ;
              const offset = -offsetAcc * circ;
              offsetAcc += frac;
              return (
                <circle
                  key={seg.label}
                  cx="81"
                  cy="81"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="18"
                  strokeDasharray={`${dash} ${circ - dash}`}
                  strokeDashoffset={offset}
                  transform="rotate(-90 81 81)"
                />
              );
            })}
        </svg>
        <div className="hist-donut-center">
          <strong>{centerValue}</strong>
          <span>{centerLabel}</span>
        </div>
      </div>

      <div className="hist-donut-legend">
        {segments.map((seg) => {
          const pct = safePct(seg.value, total);
          return (
            <div className="hist-donut-row" key={seg.label}>
              <span className="hist-donut-row__left">
                <span className="hist-legend__dot" style={{ background: seg.color }} />
                <span>{seg.label}</span>
              </span>
              <strong>
                {seg.value}{" "}
                <span style={{ color: "#94a3b8", fontWeight: 500 }}>({pct}%)</span>
              </strong>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HistorySkeleton() {
  return (
    <div aria-busy="true" style={{ display: "grid", gap: "1.15rem" }}>
      <div className="hist-loader-banner" role="status">
        <span className="hist-spinner" aria-hidden="true" />
        <span>Loading campaign delivery statistics and Brevo event logs...</span>
      </div>
      <section className="hist-kpi-grid" aria-hidden="true">
        {Array.from({ length: 5 }).map((_, i) => (
          <div className="hist-kpi" key={i}>
            <div className="hist-kpi__top">
              <span className="hist-skel" style={{ height: 32, width: 32, borderRadius: 9 }} />
              <span className="hist-skel" style={{ height: 18, width: 52, borderRadius: 999 }} />
            </div>
            <span className="hist-skel" style={{ height: 12, width: "58%" }} />
            <span className="hist-skel" style={{ height: 28, width: "42%", marginTop: "0.45rem" }} />
            <span className="hist-skel" style={{ height: 11, width: "75%", marginTop: "0.55rem" }} />
          </div>
        ))}
      </section>
      <section className="hist-charts-grid" aria-hidden="true">
        <article className="hist-panel">
          <div className="hist-skel-bars">
            {[46, 72, 58, 88, 64, 92, 50, 78].map((h, i) => (
              <span className="hist-skel" key={i} style={{ height: `${h}%` }} />
            ))}
          </div>
        </article>
        <article className="hist-panel">
          <div className="hist-donut-wrap">
            <span className="hist-skel hist-skel--circle" style={{ height: 152, width: 152 }} />
            <div style={{ display: "grid", gap: "0.65rem", flex: 1 }}>
              <span className="hist-skel" style={{ height: 14, width: "86%" }} />
              <span className="hist-skel" style={{ height: 14, width: "72%" }} />
              <span className="hist-skel" style={{ height: 14, width: "80%" }} />
            </div>
          </div>
        </article>
      </section>
    </div>
  );
}

export default function HistoryPage() {
  const [history, setHistory] = useState<CampaignHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<CampaignStatus | "All">("All");
  const [timeRange, setTimeRange] = useState<TimeRange>("30d");
  const [donutView, setDonutView] = useState<DonutView>("status");
  const [activeRecord, setActiveRecord] = useState<CampaignHistoryRecord | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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

  const handleSyncAll = async () => {
    setSyncingAll(true);
    setError(null);
    setNotice(null);
    try {
      const result = await syncAllCampaignStatuses();
      setHistory(result.records);
      setNotice(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sync statuses from Brevo.");
    } finally {
      setSyncingAll(false);
    }
  };

  const handleSyncSingle = async (id: string) => {
    setSyncingId(id);
    setError(null);
    setNotice(null);
    try {
      const result = await syncCampaignStatus(id);
      setActiveRecord((cur) => (cur?.id === result.record.id ? result.record : cur));
      setHistory((prev) =>
        prev.map((item) => (item.id === result.record.id ? result.record : item))
      );
      setNotice(result.message);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to sync campaign status from Brevo."
      );
    } finally {
      setSyncingId(null);
    }
  };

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

  const stats = useMemo(() => {
    const acc = history.reduce(
      (sum, cur) => ({
        total: sum.total + (cur.total || 0),
        sent: sum.sent + (cur.sent || 0),
        delivered: sum.delivered + (cur.delivered || 0),
        opened: sum.opened + (cur.opened || 0),
        clicked: sum.clicked + (cur.clicked || 0),
        bounced: sum.bounced + (cur.bounced || 0),
        blocked: sum.blocked + (cur.blocked || 0),
        deferred: sum.deferred + (cur.deferred || 0),
        spam: sum.spam + (cur.spam || 0),
        unsubscribed: sum.unsubscribed + (cur.unsubscribed || 0),
        skipped: sum.skipped + (cur.skipped || 0),
        failed: sum.failed + (cur.failed || 0),
      }),
      {
        total: 0,
        sent: 0,
        delivered: 0,
        opened: 0,
        clicked: 0,
        bounced: 0,
        blocked: 0,
        deferred: 0,
        spam: 0,
        unsubscribed: 0,
        skipped: 0,
        failed: 0,
      }
    );

    const effectiveTotal = Math.max(0, acc.total - acc.skipped);
    const awaiting = Math.max(0, acc.sent - acc.delivered);
    const deliveryRate = safePct(acc.delivered, effectiveTotal);
    const openRate = safePct(acc.opened, acc.delivered);
    const clickRate = safePct(acc.clicked, acc.delivered);
    const bounceRate = safePct(acc.failed, effectiveTotal);

    const latestSync = history
      .map((h) => h.lastSyncedAt)
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop();

    return {
      ...acc,
      effectiveTotal,
      awaiting,
      deliveryRate,
      openRate,
      clickRate,
      bounceRate,
      latestSync,
    };
  }, [history]);

  const trendData = useMemo(() => {
    const byDay = new Map<string, TrendPoint>();
    history.forEach((cmp) => {
      const key = toDayKey(cmp.date);
      const cur = byDay.get(key) || {
        key,
        label: formatDayLabel(key),
        delivered: 0,
        opened: 0,
        clicked: 0,
        failed: 0,
        sent: 0,
        campaigns: 0,
      };
      cur.delivered += cmp.delivered || 0;
      cur.opened += cmp.opened || 0;
      cur.clicked += cmp.clicked || 0;
      cur.failed += cmp.failed || 0;
      cur.sent += cmp.sent || 0;
      cur.campaigns += 1;
      byDay.set(key, cur);
    });

    if (timeRange === "all") {
      const sorted = Array.from(byDay.values()).sort((a, b) => a.key.localeCompare(b.key));
      return {
        points:
          sorted.length > 0
            ? sorted
            : [
                {
                  key: toDayKey(new Date().toISOString()),
                  label: formatDayLabel(toDayKey(new Date().toISOString())),
                  delivered: 0,
                  opened: 0,
                  clicked: 0,
                  failed: 0,
                  sent: 0,
                  campaigns: 0,
                },
              ],
        hasData: history.length > 0,
      };
    }

    const days = timeRange === "7d" ? 7 : 30;
    const now = new Date();
    const series: TrendPoint[] = [];
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = toDayKey(d.toISOString());
      series.push(
        byDay.get(key) || {
          key,
          label: formatDayLabel(key),
          delivered: 0,
          opened: 0,
          clicked: 0,
          failed: 0,
          sent: 0,
          campaigns: 0,
        }
      );
    }
    const hasData = series.some(
      (p) => p.sent > 0 || p.delivered > 0 || p.failed > 0 || p.campaigns > 0
    );
    return { points: series, hasData };
  }, [history, timeRange]);

  const donutSegments = useMemo<DonutSeg[]>(() => {
    if (donutView === "engagement") {
      return [
        { label: "Clicked", value: stats.clicked, color: "#4f46e5" },
        {
          label: "Opened (no click)",
          value: Math.max(0, stats.opened - stats.clicked),
          color: "#0284c7",
        },
        {
          label: "Delivered (unopened)",
          value: Math.max(0, stats.delivered - stats.opened),
          color: "#10b981",
        },
      ];
    }
    return [
      { label: "Clicked", value: stats.clicked, color: "#4f46e5" },
      {
        label: "Opened",
        value: Math.max(0, stats.opened - stats.clicked),
        color: "#0d8a78",
      },
      {
        label: "Delivered",
        value: Math.max(0, stats.delivered - stats.opened),
        color: "#10b981",
      },
      { label: "Awaiting event", value: stats.awaiting, color: "#94a3b8" },
      { label: "Bounced / Failed", value: stats.failed, color: "#ef4444" },
      { label: "Skipped", value: stats.skipped, color: "#cbd5e1" },
    ].filter((s, idx) => s.value > 0 || idx < 5);
  }, [donutView, stats]);

  const topCampaigns = useMemo(() => {
    return [...history]
      .filter((c) => c.total > 0)
      .sort((a, b) => {
        const aRate = safePct(a.delivered || 0, Math.max(1, a.total - (a.skipped || 0)));
        const bRate = safePct(b.delivered || 0, Math.max(1, b.total - (b.skipped || 0)));
        if (bRate !== aRate) return bRate - aRate;
        return (b.opened || 0) - (a.opened || 0);
      })
      .slice(0, 5);
  }, [history]);

  const handleOpenDetail = async (record: CampaignHistoryRecord) => {
    setActiveRecord(record);
    try {
      const detailed = await getCampaignHistoryById(record.id);
      setActiveRecord((cur) => (cur?.id === detailed.id ? detailed : cur));
    } catch {
      // Keep summary displayed
    }
  };

  return (
    <main className="hist-page">
      {/* Executive Header Card with Bespoke Analytics Illustration */}
      <header className={`hist-hero${loading ? " is-loading" : ""}`}>
        <div className="hist-hero__copy">
          <div className="hist-hero__eyebrow">
            <span className="hist-hero__dot" />
            <span>Brevo Delivery Analytics</span>
            {stats.latestSync && (
              <span className="hist-hero__synced">
                Synced {new Date(stats.latestSync).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
            )}
          </div>
          <h1>Delivery History &amp; Performance</h1>
          <p>
            Real-time statistics across all dispatched campaigns — track actual deliveries,
            first openings, clicks, bounces, blocks, and unsubscribes synced directly from Brevo.
          </p>
          <div className="hist-hero__actions">
            <button
              type="button"
              className="hist-action-btn hist-action-btn--ghost"
              onClick={() => void handleSyncAll()}
              disabled={syncingAll || loading}
            >
              <RefreshCw size={14} className={syncingAll ? "hist-spin" : undefined} />
              <span>{syncingAll ? "Syncing Brevo..." : "Sync Brevo Status"}</span>
            </button>
            <button
              type="button"
              className="hist-action-btn hist-action-btn--ghost"
              onClick={() => void loadHistory()}
              disabled={loading}
            >
              <Activity size={14} />
              <span>Refresh</span>
            </button>
            <Link to="/campaigns?tab=compose" className="hist-action-btn hist-action-btn--primary">
              <MailPlus size={14} />
              <span>New Campaign</span>
            </Link>
          </div>
        </div>

        <div className="hist-hero__visual">
          <img
            src="/assets/jervix-ai-blockchain-hero.jpg"
            alt="Email campaign delivery and engagement analytics visual"
          />
        </div>
      </header>

      {notice && (
        <div className="ec-banner ec-banner--success" role="status">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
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

      {loading ? (
        <HistorySkeleton />
      ) : (
        <div className="hist-fade-in">
          {/* 5-Card Interactive KPI Strip */}
          <section className="hist-kpi-grid" aria-label="Delivery summary KPIs">
            <article className="hist-kpi">
              <div className="hist-kpi__top">
                <span className="hist-kpi__icon hist-kpi__icon--slate">
                  <Send size={16} />
                </span>
                <span className="hist-kpi__badge">{history.length} campaigns</span>
              </div>
              <span className="hist-kpi__label">Total Targeted</span>
              <strong className="hist-kpi__value">{stats.total}</strong>
              <span className="hist-kpi__foot">
                {stats.sent} accepted · {stats.skipped} skipped
              </span>
            </article>

            <article className="hist-kpi">
              <div className="hist-kpi__top">
                <span className="hist-kpi__icon hist-kpi__icon--emerald">
                  <CheckCircle2 size={16} />
                </span>
                <span className="hist-kpi__badge hist-kpi__badge--emerald">
                  {stats.deliveryRate}% rate
                </span>
              </div>
              <div className="hist-kpi__body">
                <div>
                  <span className="hist-kpi__label">Delivered</span>
                  <strong className="hist-kpi__value">{stats.delivered}</strong>
                </div>
                <MiniRing pct={stats.deliveryRate} color="#10b981" />
              </div>
              <span className="hist-kpi__foot">
                {stats.awaiting > 0
                  ? `${stats.awaiting} awaiting event`
                  : "All sent synced"}
              </span>
            </article>

            <article className="hist-kpi">
              <div className="hist-kpi__top">
                <span className="hist-kpi__icon hist-kpi__icon--teal">
                  <MailOpen size={16} />
                </span>
                <span className="hist-kpi__badge hist-kpi__badge--teal">
                  {stats.openRate}% open
                </span>
              </div>
              <div className="hist-kpi__body">
                <div>
                  <span className="hist-kpi__label">Opened</span>
                  <strong className="hist-kpi__value">{stats.opened}</strong>
                </div>
                <MiniRing pct={stats.openRate} color="#0284c7" />
              </div>
              <span className="hist-kpi__foot">Unique / first openings</span>
            </article>

            <article className="hist-kpi">
              <div className="hist-kpi__top">
                <span className="hist-kpi__icon hist-kpi__icon--indigo">
                  <MousePointerClick size={16} />
                </span>
                <span className="hist-kpi__badge hist-kpi__badge--indigo">
                  {stats.clickRate}% CTR
                </span>
              </div>
              <div className="hist-kpi__body">
                <div>
                  <span className="hist-kpi__label">Clicked</span>
                  <strong className="hist-kpi__value">{stats.clicked}</strong>
                </div>
                <MiniRing pct={stats.clickRate} color="#4f46e5" />
              </div>
              <span className="hist-kpi__foot">Link interactions tracked</span>
            </article>

            <article className={`hist-kpi${stats.failed > 0 ? " hist-kpi--danger" : ""}`}>
              <div className="hist-kpi__top">
                <span className="hist-kpi__icon hist-kpi__icon--rose">
                  <AlertTriangle size={16} />
                </span>
                <span
                  className={`hist-kpi__badge${
                    stats.failed > 0 ? " hist-kpi__badge--rose" : ""
                  }`}
                >
                  {stats.bounceRate}% fail
                </span>
              </div>
              <span className="hist-kpi__label">Bounced / Failed</span>
              <strong
                className="hist-kpi__value"
                style={{ color: stats.failed > 0 ? "#dc2626" : "#0f172a" }}
              >
                {stats.failed}
              </strong>
              <span className="hist-kpi__foot">
                {stats.bounced} bounced · {stats.blocked} blocked
              </span>
            </article>
          </section>

          {/* Graphical Analytics Row */}
          <section className="hist-charts-grid" aria-label="Delivery trends and breakdown">
            <article className="hist-panel">
              <div className="hist-panel__head">
                <div>
                  <span className="hist-panel__kicker">
                    <TrendingUp size={12} />
                    <span>Volume &amp; Engagement</span>
                  </span>
                  <h2>Delivery &amp; open trend</h2>
                  <p className="hist-panel__sub">
                    Hover any day to view delivered, opened, clicked, and bounce counts
                  </p>
                </div>
                <div className="hist-segmented" role="tablist" aria-label="Trend period">
                  {(["7d", "30d", "all"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={timeRange === r ? "is-active" : ""}
                      onClick={() => setTimeRange(r)}
                    >
                      {r === "all" ? "All" : r.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <DeliveryTrendChart points={trendData.points} hasData={trendData.hasData} />

              <div className="hist-legend">
                <span className="hist-legend__item">
                  <span className="hist-legend__dot" style={{ background: "#059669" }} />
                  <span>Delivered</span>
                </span>
                <span className="hist-legend__item">
                  <span className="hist-legend__dot" style={{ background: "#0284c7" }} />
                  <span>Opened (dashed)</span>
                </span>
                <span className="hist-legend__item">
                  <span className="hist-legend__dot" style={{ background: "#ef4444" }} />
                  <span>Bounced / Failed</span>
                </span>
              </div>
            </article>

            <article className="hist-panel">
              <div className="hist-panel__head">
                <div>
                  <span className="hist-panel__kicker">
                    <BarChart3 size={12} />
                    <span>Breakdown</span>
                  </span>
                  <h2>
                    {donutView === "status" ? "Recipient statuses" : "Engagement share"}
                  </h2>
                </div>
                <div className="hist-segmented" role="tablist" aria-label="Donut mode">
                  <button
                    type="button"
                    className={donutView === "status" ? "is-active" : ""}
                    onClick={() => setDonutView("status")}
                  >
                    Status
                  </button>
                  <button
                    type="button"
                    className={donutView === "engagement" ? "is-active" : ""}
                    onClick={() => setDonutView("engagement")}
                  >
                    Opens
                  </button>
                </div>
              </div>

              <StatusDonutChart
                segments={donutSegments}
                centerValue={
                  donutView === "status"
                    ? `${stats.deliveryRate}%`
                    : `${stats.openRate}%`
                }
                centerLabel={donutView === "status" ? "Delivered" : "Open rate"}
              />
            </article>
          </section>

          {/* Funnel & Top Performing Campaigns */}
          <section className="hist-mid-grid" aria-label="Funnel and top campaigns">
            <article className="hist-panel">
              <div className="hist-panel__head">
                <div>
                  <span className="hist-panel__kicker">Conversion Funnel</span>
                  <h2>Recipient journey</h2>
                </div>
                <span className="hist-kpi__badge">Overall {stats.total}</span>
              </div>

              <div className="hist-funnel-list">
                {[
                  {
                    label: "Targeted",
                    value: stats.total,
                    pct: stats.total > 0 ? 100 : 0,
                    color: "#64748b",
                  },
                  {
                    label: "Accepted by Brevo",
                    value: stats.sent,
                    pct: safePct(stats.sent, stats.total),
                    color: "#38bdf8",
                  },
                  {
                    label: "Delivered to Inbox",
                    value: stats.delivered,
                    pct: safePct(stats.delivered, stats.effectiveTotal),
                    color: "#10b981",
                  },
                  {
                    label: "Opened",
                    value: stats.opened,
                    pct: safePct(stats.opened, stats.effectiveTotal),
                    color: "#0284c7",
                  },
                  {
                    label: "Clicked Link",
                    value: stats.clicked,
                    pct: safePct(stats.clicked, stats.effectiveTotal),
                    color: "#4f46e5",
                  },
                ].map((stage) => (
                  <div className="hist-funnel-row" key={stage.label}>
                    <div className="hist-funnel-row__top">
                      <span className="hist-funnel-row__label">{stage.label}</span>
                      <span className="hist-funnel-row__val">
                        <strong>{stage.value}</strong> ({stage.pct}%)
                      </span>
                    </div>
                    <div className="hist-bar-track">
                      <div
                        className="hist-bar-fill"
                        style={{
                          width: `${stage.value > 0 ? Math.max(3, stage.pct) : 0}%`,
                          background: stage.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="hist-health-chips">
                <span className="hist-health-chip hist-health-chip--danger">
                  <ShieldAlert size={12} />
                  <span>Bounced</span>
                  <b>{stats.bounced}</b>
                </span>
                <span className="hist-health-chip hist-health-chip--danger">
                  <span>Blocked</span>
                  <b>{stats.blocked}</b>
                </span>
                <span className="hist-health-chip hist-health-chip--amber">
                  <span>Deferred</span>
                  <b>{stats.deferred}</b>
                </span>
                <span className="hist-health-chip hist-health-chip--danger">
                  <span>Spam</span>
                  <b>{stats.spam}</b>
                </span>
                <span className="hist-health-chip hist-health-chip--slate">
                  <span>Unsubscribed</span>
                  <b>{stats.unsubscribed}</b>
                </span>
                <span className="hist-health-chip hist-health-chip--slate">
                  <span>Skipped</span>
                  <b>{stats.skipped}</b>
                </span>
              </div>
            </article>

            <article className="hist-panel">
              <div className="hist-panel__head">
                <div>
                  <span className="hist-panel__kicker">Campaign Comparison</span>
                  <h2>Top delivery performance</h2>
                </div>
                <span className="hist-kpi__badge">Top {topCampaigns.length}</span>
              </div>

              {topCampaigns.length === 0 ? (
                <div className="hist-empty-state" style={{ padding: "1.6rem 1rem" }}>
                  <p>Launch and sync a campaign to compare delivery rates here.</p>
                </div>
              ) : (
                <div className="hist-funnel-list">
                  {topCampaigns.map((camp, idx) => {
                    const eff = Math.max(1, camp.total - (camp.skipped || 0));
                    const dRate = safePct(camp.delivered || 0, eff);
                    const colors = ["#059669", "#0d8a78", "#0284c7", "#4f46e5", "#7c3aed"];
                    return (
                      <div className="hist-funnel-row" key={camp.id}>
                        <div className="hist-funnel-row__top">
                          <span
                            className="hist-funnel-row__label"
                            style={{
                              maxWidth: "62%",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                            title={camp.campaignTitle}
                          >
                            {camp.campaignTitle}
                          </span>
                          <span className="hist-funnel-row__val">
                            <strong>{dRate}%</strong> · {camp.opened || 0} open · {camp.clicked || 0} click
                          </span>
                        </div>
                        <div className="hist-bar-track">
                          <div
                            className="hist-bar-fill"
                            style={{
                              width: `${(camp.delivered || 0) > 0 ? Math.max(4, dRate) : 0}%`,
                              background: colors[idx % colors.length],
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          </section>

          {/* All Dispatched Campaigns Table */}
          <section className="hist-panel" aria-label="All dispatched campaigns">
            <div className="hist-panel__head">
              <div>
                <span className="hist-panel__kicker">Audit Log</span>
                <h2>All dispatched campaigns</h2>
                <p className="hist-panel__sub">
                  Click any campaign row to inspect recipient-level Brevo events
                </p>
              </div>

              <div className="hist-toolbar">
                <div className="hist-segmented" role="tablist" aria-label="Filter by status">
                  {(["All", "Completed", "Sending", "Draft"] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      className={statusFilter === status ? "is-active" : ""}
                      onClick={() => setStatusFilter(status)}
                    >
                      {status}
                    </button>
                  ))}
                </div>
                <div className="hist-search-wrap">
                  <Search size={14} />
                  <input
                    type="search"
                    placeholder="Search campaign or subject..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Search campaign history"
                  />
                </div>
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="hist-empty-state">
                <img
                  src="/assets/jervix-ai-blockchain-hero.jpg"
                  alt="No matching campaigns"
                />
                <h3>
                  {history.length === 0
                    ? "No campaigns dispatched yet"
                    : "No campaigns match your filter"}
                </h3>
                <p>
                  {history.length === 0
                    ? "Create and launch your first campaign to start tracking real deliveries, opens, and clicks here."
                    : "Try clearing the search query or switching to All campaigns."}
                </p>
                {history.length === 0 && (
                  <Link
                    to="/campaigns?tab=compose"
                    className="hist-action-btn hist-action-btn--primary"
                    style={{ marginTop: "0.4rem" }}
                  >
                    <MailPlus size={14} />
                    <span>Launch First Campaign</span>
                  </Link>
                )}
              </div>
            ) : (
              <div className="hist-table-wrap">
                <table className="hist-table">
                  <thead>
                    <tr>
                      <th>Campaign</th>
                      <th>Delivered</th>
                      <th>Opened</th>
                      <th>Clicked</th>
                      <th>Bounced / Failed</th>
                      <th>Status</th>
                      <th>Date</th>
                      <th style={{ textAlign: "right" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((item) => {
                      const eff = Math.max(0, item.total - (item.skipped || 0));
                      const delPct = safePct(item.delivered || 0, eff);
                      const openPct = safePct(item.opened || 0, item.delivered || 0);
                      const isRowSyncing = syncingId === item.id;

                      return (
                        <tr key={item.id} onClick={() => void handleOpenDetail(item)}>
                          <td>
                            <div className="hist-camp-cell">
                              <strong title={item.campaignTitle}>{item.campaignTitle}</strong>
                              <span title={item.subject}>{item.subject || item.senderEmail}</span>
                            </div>
                          </td>
                          <td>
                            <div className="hist-mini-bar-cell">
                              <div className="hist-mini-bar-cell__top">
                                <strong>{item.delivered || 0}/{item.total}</strong>
                                <span>{delPct}%</span>
                              </div>
                              <div className="hist-bar-track">
                                <div
                                  className="hist-bar-fill"
                                  style={{ width: `${delPct}%`, background: "#10b981" }}
                                />
                              </div>
                            </div>
                          </td>
                          <td>
                            <div className="hist-mini-bar-cell">
                              <div className="hist-mini-bar-cell__top">
                                <strong>{item.opened || 0}</strong>
                                <span>{openPct}%</span>
                              </div>
                              <div className="hist-bar-track">
                                <div
                                  className="hist-bar-fill"
                                  style={{ width: `${openPct}%`, background: "#0284c7" }}
                                />
                              </div>
                            </div>
                          </td>
                          <td style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600, color: "#4338ca" }}>
                            {item.clicked || 0}
                          </td>
                          <td
                            style={{
                              fontVariantNumeric: "tabular-nums",
                              fontWeight: item.failed > 0 ? 700 : 500,
                              color: item.failed > 0 ? "#dc2626" : "#64748b",
                            }}
                          >
                            {item.failed || 0}
                          </td>
                          <td>
                            <span
                              className={`ec-status-pill ec-status-pill--${item.status.toLowerCase()}`}
                            >
                              {item.status}
                            </span>
                          </td>
                          <td style={{ whiteSpace: "nowrap", color: "#64748b", fontSize: "0.78rem" }}>
                            {formatShortDate(item.date)}
                          </td>
                          <td onClick={(e) => e.stopPropagation()}>
                            <div className="hist-row-actions">
                              <button
                                type="button"
                                className="hist-icon-btn"
                                title="Sync this campaign from Brevo"
                                disabled={isRowSyncing}
                                onClick={() => void handleSyncSingle(item.id)}
                              >
                                <RefreshCw
                                  size={13}
                                  className={isRowSyncing ? "hist-spin" : undefined}
                                />
                              </button>
                              <button
                                type="button"
                                className="hist-report-btn"
                                onClick={() => void handleOpenDetail(item)}
                              >
                                <Eye size={13} />
                                <span>Report</span>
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
      )}

      {activeRecord && (
        <HistoryDetailModal
          record={activeRecord}
          syncing={syncingId === activeRecord.id}
          onSync={() => void handleSyncSingle(activeRecord.id)}
          onClose={() => setActiveRecord(null)}
        />
      )}
    </main>
  );
}
