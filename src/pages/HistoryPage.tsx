import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  Ban,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  LayoutGrid,
  List,
  MailOpen,
  MailPlus,
  MousePointerClick,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  SkipForward,
  TrendingUp,
  Trophy,
  UserX,
} from "lucide-react";
import {
  buildUnsubscribedEntries,
  getCampaignHistory,
  getCampaignHistoryById,
  getLeads,
  syncAllCampaignStatuses,
  syncCampaignStatus,
  type CampaignHistoryRecord,
  type CampaignLeadRecipient,
  type CampaignStatus,
} from "../services/emailCampaignApi";
import {
  HistoryDetailModal,
  UnsubscribedUsersModal,
} from "../components/Campaigns/CampaignModals";
import { formatShortDate } from "../utils/csvParser";
import "./HistoryPage.scss";

type TimeRange = "all" | "7d" | "30d";
type DonutView = "status" | "engagement";
type AuditView = "list" | "grid";
type SortField = "date" | "delivered" | "opened" | "total";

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

function addDays(dayKey: string, delta: number): string {
  const d = new Date(`${dayKey}T00:00:00`);
  d.setDate(d.getDate() + delta);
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

/** Smooth cubic bezier SVG path generator (prevents jagged zigzag lines) */
function buildSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  if (pts.length === 2) {
    return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
  }

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function MiniRing({ pct, color }: { pct: number; color: string }) {
  const r = 17;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = circ - (clamped / 100) * circ;
  return (
    <svg className="hist-ring-mini" viewBox="0 0 44 44" aria-hidden="true">
      <circle cx="22" cy="22" r={r} fill="none" stroke="#e9eff5" strokeWidth="4.5" />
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

  const width = 720;
  const height = 256;
  const padL = 44;
  const padR = 26;
  const padT = 26;
  const padB = 38;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxVal = Math.max(
    4,
    ...points.map((p) => Math.max(p.delivered + p.failed, p.sent, p.opened))
  );
  const stepUnit = maxVal <= 10 ? 2 : maxVal <= 40 ? 10 : Math.ceil(maxVal / 4 / 5) * 5;
  const niceMax = Math.max(stepUnit * 4, Math.ceil(maxVal / stepUnit) * stepUnit);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(niceMax * t));

  const xPadEdge = points.length <= 2 ? innerW * 0.22 : points.length <= 5 ? innerW * 0.08 : 0;
  const usableW = innerW - xPadEdge * 2;
  const stepX = points.length > 1 ? usableW / (points.length - 1) : 0;
  const barW = Math.max(12, Math.min(44, (innerW / Math.max(points.length, 1)) * 0.34));

  const coords = points.map((p, i) => {
    const x = points.length > 1 ? padL + xPadEdge + i * stepX : padL + innerW / 2;
    const yDel = padT + innerH - (p.delivered / niceMax) * innerH;
    const yOpen = padT + innerH - (p.opened / niceMax) * innerH;
    const yClick = padT + innerH - (p.clicked / niceMax) * innerH;
    const delH = (p.delivered / niceMax) * innerH;
    const failH = (p.failed / niceMax) * innerH;
    const xPct = (x / width) * 100;
    return { x, xPct, yDel, yOpen, yClick, delH, failH, point: p };
  });

  const delLine = buildSmoothPath(coords.map((c) => ({ x: c.x, y: c.yDel })));
  const openLine = buildSmoothPath(coords.map((c) => ({ x: c.x, y: c.yOpen })));
  const clickLine = buildSmoothPath(coords.map((c) => ({ x: c.x, y: c.yClick })));

  const baseLineY = padT + innerH;
  const delArea =
    coords.length > 1
      ? `${delLine} L ${coords[coords.length - 1].x.toFixed(1)} ${baseLineY} L ${coords[0].x.toFixed(1)} ${baseLineY} Z`
      : "";
  const openArea =
    coords.length > 1
      ? `${openLine} L ${coords[coords.length - 1].x.toFixed(1)} ${baseLineY} L ${coords[0].x.toFixed(1)} ${baseLineY} Z`
      : "";

  const labelEvery = Math.max(1, Math.ceil(points.length / 8));
  const showValueLabels = hasData && points.length <= 10;
  const activeCoord = hoverIdx !== null ? coords[hoverIdx] : null;
  const clampedLeftPct = activeCoord
    ? Math.max(14, Math.min(86, activeCoord.xPct))
    : 50;

  return (
    <div className="hist-chart-box" onMouseLeave={() => setHoverIdx(null)}>
      {activeCoord && (
        <div className="hist-tooltip" style={{ left: `${clampedLeftPct}%` }}>
          <div className="hist-tooltip__title">
            <span>{activeCoord.point.label}</span>
            <span style={{ color: "#94a3b8", fontWeight: 500 }}>
              {activeCoord.point.campaigns} camp.
            </span>
          </div>
          <div className="hist-tooltip__row">
            <span>
              <i className="hist-legend__dot" style={{ background: "#10b981", display: "inline-block" }} />
              Delivered
            </span>
            <b>{activeCoord.point.delivered}</b>
          </div>
          <div className="hist-tooltip__row">
            <span>
              <i className="hist-legend__dot" style={{ background: "#38bdf8", display: "inline-block" }} />
              Opened
            </span>
            <b>
              {activeCoord.point.opened}{" "}
              <small style={{ color: "#94a3b8", fontWeight: 500 }}>
                ({safePct(activeCoord.point.opened, activeCoord.point.delivered)}%)
              </small>
            </b>
          </div>
          <div className="hist-tooltip__row">
            <span>
              <i className="hist-legend__dot" style={{ background: "#818cf8", display: "inline-block" }} />
              Clicked
            </span>
            <b>{activeCoord.point.clicked}</b>
          </div>
          <div className="hist-tooltip__row">
            <span>
              <i className="hist-legend__dot" style={{ background: "#fb7185", display: "inline-block" }} />
              Bounced / Failed
            </span>
            <b>{activeCoord.point.failed}</b>
          </div>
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
          <linearGradient id="histDelArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="histOpenArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="histBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.06" />
          </linearGradient>
        </defs>

        {/* Horizontal dashed grid lines */}
        {yTicks.map((val) => {
          const y = padT + innerH - (val / niceMax) * innerH;
          return (
            <g key={val}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke={val === 0 ? "#cbd5e1" : "#eef2f6"}
                strokeWidth="1"
                strokeDasharray={val === 0 ? undefined : "4 4"}
              />
              <text x={padL - 10} y={y + 4} textAnchor="end" fontSize="11" fill="#94a3b8" fontWeight="500">
                {val}
              </text>
            </g>
          );
        })}

        {/* Hover vertical guide line */}
        {activeCoord && (
          <line
            x1={activeCoord.x}
            y1={padT - 4}
            x2={activeCoord.x}
            y2={baseLineY}
            stroke="#cbd5e1"
            strokeWidth="1.2"
            strokeDasharray="3 3"
          />
        )}

        {/* Soft area gradients */}
        {hasData && delArea && <path d={delArea} fill="url(#histDelArea)" />}
        {hasData && openArea && <path d={openArea} fill="url(#histOpenArea)" />}

        {/* Rounded background volume bars */}
        {hasData &&
          coords.map((c, i) => (
            <g key={`bar-${c.point.key}`}>
              {c.delH > 0 && (
                <rect
                  x={c.x - barW / 2}
                  y={baseLineY - c.delH}
                  width={barW}
                  height={Math.max(4, c.delH)}
                  rx="6"
                  fill={hoverIdx === i ? "#059669" : "url(#histBarGrad)"}
                  fillOpacity={hoverIdx === i ? "0.24" : "1"}
                />
              )}
              {c.failH > 0 && (
                <rect
                  x={c.x - barW / 2}
                  y={baseLineY - c.delH - c.failH - 2}
                  width={barW}
                  height={Math.max(4, c.failH)}
                  rx="4"
                  fill="#ef4444"
                  fillOpacity="0.72"
                />
              )}
            </g>
          ))}

        {/* Smooth curves */}
        {hasData && points.length > 1 && (
          <>
            <path d={delLine} fill="none" stroke="#059669" strokeWidth="2.8" strokeLinecap="round" />
            <path d={openLine} fill="none" stroke="#0284c7" strokeWidth="2.2" strokeLinecap="round" />
            {coords.some((c) => c.point.clicked > 0) && (
              <path d={clickLine} fill="none" stroke="#4f46e5" strokeWidth="2" strokeLinecap="round" />
            )}
          </>
        )}

        {/* Data markers, direct numeric labels & interactive hover hitboxes */}
        {coords.map((c, i) => {
          const hitW = Math.max(barW * 1.4, stepX || 120);
          return (
            <g
              key={`pt-${c.point.key}`}
              onMouseEnter={() => setHoverIdx(i)}
              style={{ cursor: hasData ? "pointer" : "default" }}
            >
              {hasData && (
                <>
                  <circle
                    cx={c.x}
                    cy={c.yDel}
                    r={hoverIdx === i ? 6 : 4.2}
                    fill="#ffffff"
                    stroke="#059669"
                    strokeWidth="2.6"
                  />
                  {c.point.opened > 0 && (
                    <circle
                      cx={c.x}
                      cy={c.yOpen}
                      r={hoverIdx === i ? 5 : 3.5}
                      fill="#ffffff"
                      stroke="#0284c7"
                      strokeWidth="2.2"
                    />
                  )}
                  {c.point.clicked > 0 && (
                    <circle
                      cx={c.x}
                      cy={c.yClick}
                      r={hoverIdx === i ? 4.8 : 3.2}
                      fill="#ffffff"
                      stroke="#4f46e5"
                      strokeWidth="2"
                    />
                  )}
                  {showValueLabels && c.point.delivered > 0 && (
                    <text
                      x={c.x}
                      y={Math.max(13, c.yDel - 11)}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="700"
                      fill="#047857"
                    >
                      {c.point.delivered}
                    </text>
                  )}
                </>
              )}
              <rect
                x={c.x - hitW / 2}
                y={padT - 8}
                width={hitW}
                height={innerH + 20}
                fill="transparent"
              />
              {(i % labelEvery === 0 || i === coords.length - 1) && (
                <text
                  x={c.x}
                  y={height - 12}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={hoverIdx === i ? "700" : "500"}
                  fill={hoverIdx === i ? "#0f172a" : "#64748b"}
                >
                  {c.point.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {!hasData && (
        <div className="hist-chart-empty">
          <strong>No delivery data yet</strong>
          <span>Launch a campaign or click Sync Brevo Status to populate real analytics.</span>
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
  const r = 64;
  const circ = 2 * Math.PI * r;
  let offsetAcc = 0;

  return (
    <div className="hist-donut-wrap">
      <div className="hist-donut-box">
        <svg viewBox="0 0 170 170" role="img" aria-label={centerLabel}>
          <circle cx="85" cy="85" r={r} fill="none" stroke="#eef2f6" strokeWidth="18" />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.value <= 0) return null;
              const frac = seg.value / total;
              const dash = Math.max(2, frac * circ - 2);
              const offset = -offsetAcc * circ;
              offsetAcc += frac;
              return (
                <circle
                  key={seg.label}
                  cx="85"
                  cy="85"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="18"
                  strokeLinecap="butt"
                  strokeDasharray={`${dash} ${circ - dash}`}
                  strokeDashoffset={offset}
                  transform="rotate(-90 85 85)"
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

function StackedCampaignBar({ item }: { item: CampaignHistoryRecord }) {
  const denom = Math.max(1, item.total);
  const clicked = item.clicked || 0;
  const openedOnly = Math.max(0, (item.opened || 0) - clicked);
  const deliveredOnly = Math.max(0, (item.delivered || 0) - (item.opened || 0));
  const failed = item.failed || 0;
  const pending = Math.max(0, item.total - clicked - openedOnly - deliveredOnly - failed - (item.skipped || 0));

  return (
    <div className="hist-stack-bar" role="img" aria-label={`Delivery breakdown for ${item.campaignTitle}`}>
      {clicked > 0 && (
        <div className="hist-stack-seg" title={`Clicked: ${clicked}`} style={{ width: `${(clicked / denom) * 100}%`, background: "#4f46e5" }} />
      )}
      {openedOnly > 0 && (
        <div className="hist-stack-seg" title={`Opened: ${openedOnly}`} style={{ width: `${(openedOnly / denom) * 100}%`, background: "#0284c7" }} />
      )}
      {deliveredOnly > 0 && (
        <div className="hist-stack-seg" title={`Delivered: ${deliveredOnly}`} style={{ width: `${(deliveredOnly / denom) * 100}%`, background: "#10b981" }} />
      )}
      {pending > 0 && (
        <div className="hist-stack-seg" title={`Awaiting event: ${pending}`} style={{ width: `${(pending / denom) * 100}%`, background: "#cbd5e1" }} />
      )}
      {failed > 0 && (
        <div className="hist-stack-seg" title={`Bounced / Failed: ${failed}`} style={{ width: `${(failed / denom) * 100}%`, background: "#ef4444" }} />
      )}
    </div>
  );
}

function HistorySkeleton() {
  return (
    <div aria-busy="true" style={{ display: "grid", gap: "1.2rem" }}>
      <div className="hist-loader-banner" role="status">
        <span className="hist-spinner" aria-hidden="true" />
        <span>Loading campaign delivery statistics and Brevo event logs...</span>
      </div>
      <section className="hist-kpi-grid" aria-hidden="true">
        {Array.from({ length: 5 }).map((_, i) => (
          <div className="hist-kpi hist-kpi--slate" key={i}>
            <div className="hist-kpi__top">
              <span className="hist-skel" style={{ height: 34, width: 34, borderRadius: 10 }} />
              <span className="hist-skel" style={{ height: 18, width: 58, borderRadius: 999 }} />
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
            <span className="hist-skel hist-skel--circle" style={{ height: 162, width: 162 }} />
            <div style={{ display: "grid", gap: "0.55rem", width: "100%" }}>
              <span className="hist-skel" style={{ height: 28, width: "100%" }} />
              <span className="hist-skel" style={{ height: 28, width: "100%" }} />
              <span className="hist-skel" style={{ height: 28, width: "100%" }} />
            </div>
          </div>
        </article>
      </section>
    </div>
  );
}

export default function HistoryPage() {
  const [history, setHistory] = useState<CampaignHistoryRecord[]>([]);
  const [leads, setLeads] = useState<CampaignLeadRecipient[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<CampaignStatus | "All">("All");
  const [timeRange, setTimeRange] = useState<TimeRange>("all");
  const [donutView, setDonutView] = useState<DonutView>("status");
  const [auditView, setAuditView] = useState<AuditView>("list");
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [activeRecord, setActiveRecord] = useState<CampaignHistoryRecord | null>(null);
  const [showUnsubscribedModal, setShowUnsubscribedModal] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, fetchedLeads] = await Promise.all([
        getCampaignHistory(),
        getLeads().catch(() => [] as CampaignLeadRecipient[]),
      ]);
      setHistory(list);
      setLeads(fetchedLeads);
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

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = history.filter((item) => {
      const matchesStatus = statusFilter === "All" || item.status === statusFilter;
      const matchesSearch =
        !q ||
        item.campaignTitle.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        item.senderEmail.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
    const mult = sortDir === "desc" ? -1 : 1;
    return [...list].sort((a, b) => {
      if (sortField === "delivered") return ((a.delivered || 0) - (b.delivered || 0)) * mult;
      if (sortField === "opened") return ((a.opened || 0) - (b.opened || 0)) * mult;
      if (sortField === "total") return ((a.total || 0) - (b.total || 0)) * mult;
      return a.date.localeCompare(b.date) * mult;
    });
  }, [history, search, statusFilter, sortField, sortDir]);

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

  const unsubscribedEntries = useMemo(
    () => buildUnsubscribedEntries(leads, history),
    [leads, history]
  );

  const totalUnsubscribedCount = Math.max(stats.unsubscribed, unsubscribedEntries.length);

  /** Starts STRICTLY from the earliest date present in the API response (zero wasted empty days before data exists) */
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

    const dataKeys = Array.from(byDay.keys()).sort();
    if (dataKeys.length === 0) {
      return {
        points: [] as TrendPoint[],
        hasData: false,
        rangeLabel: "No data yet",
      };
    }

    const earliestKey = dataKeys[0];
    const latestKey = dataKeys[dataKeys.length - 1];

    // Clamp window start so we NEVER prepend empty dates earlier than the first real campaign
    let startKey = earliestKey;
    if (timeRange === "7d") {
      const candidate = addDays(latestKey, -6);
      startKey = candidate > earliestKey ? candidate : earliestKey;
    } else if (timeRange === "30d") {
      const candidate = addDays(latestKey, -29);
      startKey = candidate > earliestKey ? candidate : earliestKey;
    }

    const series: TrendPoint[] = [];
    let cursor = startKey;
    let safety = 0;
    while (cursor <= latestKey && safety < 180) {
      series.push(
        byDay.get(cursor) || {
          key: cursor,
          label: formatDayLabel(cursor),
          delivered: 0,
          opened: 0,
          clicked: 0,
          failed: 0,
          sent: 0,
          campaigns: 0,
        }
      );
      cursor = addDays(cursor, 1);
      safety += 1;
    }

    const rangeLabel =
      startKey === latestKey
        ? formatDayLabel(startKey)
        : `${formatDayLabel(startKey)} – ${formatDayLabel(latestKey)}`;

    return {
      points: series,
      hasData: series.length > 0,
      rangeLabel,
    };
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
        color: "#0284c7",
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
        const aOpen = safePct(a.opened || 0, Math.max(1, a.delivered || 0));
        const bOpen = safePct(b.opened || 0, Math.max(1, b.delivered || 0));
        if (bOpen !== aOpen) return bOpen - aOpen;
        return (b.total || 0) - (a.total || 0);
      })
      .slice(0, 5);
  }, [history]);

  const funnelStages = useMemo(() => {
    return [
      {
        step: "01",
        label: "Targeted",
        value: stats.total,
        pct: stats.total > 0 ? 100 : 0,
        nextNote: `${stats.skipped} skipped before send`,
        badgeBg: "#f1f5f9",
        badgeColor: "#475569",
        gradient: "linear-gradient(90deg, #64748b, #94a3b8)",
      },
      {
        step: "02",
        label: "Accepted by Brevo",
        value: stats.sent,
        pct: safePct(stats.sent, stats.total),
        nextNote: `${safePct(stats.sent, stats.total)}% of total list`,
        badgeBg: "#e0f2fe",
        badgeColor: "#0369a1",
        gradient: "linear-gradient(90deg, #0284c7, #38bdf8)",
      },
      {
        step: "03",
        label: "Delivered to Inbox",
        value: stats.delivered,
        pct: safePct(stats.delivered, stats.effectiveTotal),
        nextNote: `${safePct(stats.delivered, stats.sent)}% of accepted`,
        badgeBg: "#dcfce7",
        badgeColor: "#166534",
        gradient: "linear-gradient(90deg, #059669, #34d399)",
      },
      {
        step: "04",
        label: "Opened",
        value: stats.opened,
        pct: safePct(stats.opened, stats.delivered),
        nextNote: `${safePct(stats.opened, stats.delivered)}% open rate`,
        badgeBg: "#ccfbf1",
        badgeColor: "#0f766e",
        gradient: "linear-gradient(90deg, #0d8a78, #2dd4bf)",
      },
      {
        step: "05",
        label: "Clicked Link",
        value: stats.clicked,
        pct: safePct(stats.clicked, stats.delivered),
        nextNote: `${safePct(stats.clicked, stats.opened)}% of openers`,
        badgeBg: "#e0e7ff",
        badgeColor: "#3730a3",
        gradient: "linear-gradient(90deg, #4f46e5, #818cf8)",
      },
    ];
  }, [stats]);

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
      {/* Executive Header Banner */}
      <header className={`hist-hero${loading ? " is-loading" : ""}`}>
        <div className="hist-hero__copy">
          <div className="hist-hero__eyebrow">
            <span className="hist-hero__dot" />
            <span>Brevo Delivery Analytics</span>
            {stats.latestSync && (
              <span className="hist-hero__synced">
                Synced{" "}
                {new Date(stats.latestSync).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            )}
          </div>
          <h1>
            Delivery History <span>&amp; Analytics</span>
          </h1>
          <p>
            Track real inbox deliveries, unique openings, link clicks, bounces, blocks,
            and unsubscribes across every campaign — plotted strictly from your live send history.
          </p>
          <div className="hist-hero__actions">
            <div className="hist-action-dock" role="toolbar" aria-label="History sync actions">
              <button
                type="button"
                className="hist-action-btn hist-action-btn--ghost"
                onClick={() => void handleSyncAll()}
                disabled={syncingAll || loading}
              >
                <RefreshCw size={14} className={syncingAll ? "hist-spin" : undefined} />
                <span>{syncingAll ? "Syncing Brevo..." : "Sync Brevo Status"}</span>
              </button>
              <span className="hist-dock-sep" aria-hidden="true" />
              <button
                type="button"
                className="hist-action-btn hist-action-btn--ghost"
                onClick={() => void loadHistory()}
                disabled={loading}
              >
                <Activity size={14} />
                <span>Refresh</span>
              </button>
              <span className="hist-dock-sep" aria-hidden="true" />
              <button
                type="button"
                className={`hist-action-btn hist-action-btn--ghost${
                  totalUnsubscribedCount > 0 ? " hist-action-btn--rose" : ""
                }`}
                onClick={() => setShowUnsubscribedModal(true)}
                disabled={loading}
                title="View unsubscribed users and why they left"
              >
                <UserX size={14} />
                <span>Unsubscribed ({totalUnsubscribedCount})</span>
              </button>
            </div>
            <Link to="/campaigns?tab=compose" className="hist-action-btn hist-action-btn--primary">
              <MailPlus size={15} />
              <span>New Campaign</span>
            </Link>
          </div>
        </div>

        <div className="hist-hero__visual">
          <img
            src="/assets/jervix-ai-blockchain-hero.jpg"
            alt="Email campaign delivery and engagement analytics visual"
          />
          <span className="hist-hero__visual__badge">
            <Calendar size={12} />
            <span>{loading ? "Syncing..." : trendData.rangeLabel}</span>
          </span>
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
          {/* 5-Card KPI Strip with Accent Bottom Bars & Ring Gauges */}
          <section className="hist-kpi-grid" aria-label="Delivery summary KPIs">
            <article className="hist-kpi hist-kpi--slate">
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

            <article className="hist-kpi hist-kpi--emerald">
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

            <article className="hist-kpi hist-kpi--teal">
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

            <article className="hist-kpi hist-kpi--indigo">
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

            <article className={`hist-kpi hist-kpi--rose${stats.failed > 0 ? " hist-kpi--danger" : ""}`}>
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
                  <div className="hist-panel__title-row">
                    <h2>Delivery &amp; engagement trend</h2>
                    <span className="hist-date-chip">{trendData.rangeLabel}</span>
                  </div>
                  <p className="hist-panel__sub">
                    Starts automatically from your first campaign date in the API response
                  </p>
                </div>
                <div className="hist-segmented" role="tablist" aria-label="Trend period">
                  {(["all", "7d", "30d"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={timeRange === r ? "is-active" : ""}
                      onClick={() => setTimeRange(r)}
                    >
                      {r === "all" ? "All Data" : r.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <DeliveryTrendChart points={trendData.points} hasData={trendData.hasData} />

              <div className="hist-legend">
                <div className="hist-legend__group">
                  <span className="hist-legend__item">
                    <span className="hist-legend__line" style={{ background: "#059669" }} />
                    <span>Delivered</span>
                  </span>
                  <span className="hist-legend__item">
                    <span className="hist-legend__line" style={{ background: "#0284c7" }} />
                    <span>Opened</span>
                  </span>
                  <span className="hist-legend__item">
                    <span className="hist-legend__line" style={{ background: "#4f46e5" }} />
                    <span>Clicked</span>
                  </span>
                  <span className="hist-legend__item">
                    <span className="hist-legend__dot" style={{ background: "#ef4444" }} />
                    <span>Bounced / Failed</span>
                  </span>
                </div>
                <span style={{ fontSize: "0.72rem", color: "#94a3b8" }}>
                  Hover any point for daily breakdown
                </span>
              </div>
            </article>

            <article className="hist-panel">
              <div className="hist-panel__head">
                <div>
                  <span className="hist-panel__kicker">
                    <BarChart3 size={12} />
                    <span>Distribution</span>
                  </span>
                  <div className="hist-panel__title-row">
                    <h2>
                      {donutView === "status" ? "Recipient statuses" : "Engagement share"}
                    </h2>
                  </div>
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

          {/* Premium Full-Width Stepped Conversion Funnel */}
          <section className="hist-panel" aria-label="Conversion funnel">
            <div className="hist-panel__head">
              <div>
                <span className="hist-panel__kicker">
                  <Activity size={12} />
                  <span>Conversion Funnel</span>
                </span>
                <div className="hist-panel__title-row">
                  <h2>Recipient journey pipeline</h2>
                  <span className="hist-date-chip">{stats.total} total contacts targeted</span>
                </div>
                <p className="hist-panel__sub">
                  End-to-end progression from initial send queue through inbox delivery, opens, and clicks
                </p>
              </div>
            </div>

            <div className="hist-funnel-stage-grid">
              {funnelStages.map((stage) => (
                <div className="hist-funnel-card" key={stage.step}>
                  <div>
                    <div className="hist-funnel-card__top">
                      <span className="hist-funnel-card__step">STEP {stage.step}</span>
                      <span
                        className="hist-funnel-card__rate"
                        style={{ background: stage.badgeBg, color: stage.badgeColor }}
                      >
                        {stage.pct}%
                      </span>
                    </div>
                    <div className="hist-funnel-card__label">{stage.label}</div>
                    <div className="hist-funnel-card__num">{stage.value}</div>
                    <div className="hist-funnel-card__conv">
                      <ArrowRight size={11} />
                      <span>{stage.nextNote}</span>
                    </div>
                  </div>
                  <div className="hist-funnel-card__bar-wrap">
                    <div
                      className="hist-funnel-card__bar-fill"
                      style={{
                        width: `${stage.value > 0 ? Math.max(4, stage.pct) : 0}%`,
                        background: stage.gradient,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="hist-health-grid">
              <div className="hist-health-tile">
                <span className="hist-health-tile__icon hist-health-tile__icon--danger">
                  <ShieldAlert size={14} />
                </span>
                <div>
                  <span>Bounced</span>
                  <strong>{stats.bounced}</strong>
                </div>
              </div>
              <div className="hist-health-tile">
                <span className="hist-health-tile__icon hist-health-tile__icon--danger">
                  <Ban size={14} />
                </span>
                <div>
                  <span>Blocked</span>
                  <strong>{stats.blocked}</strong>
                </div>
              </div>
              <div className="hist-health-tile">
                <span className="hist-health-tile__icon hist-health-tile__icon--amber">
                  <Clock size={14} />
                </span>
                <div>
                  <span>Deferred</span>
                  <strong>{stats.deferred}</strong>
                </div>
              </div>
              <div className="hist-health-tile">
                <span className="hist-health-tile__icon hist-health-tile__icon--danger">
                  <AlertTriangle size={14} />
                </span>
                <div>
                  <span>Spam Reports</span>
                  <strong>{stats.spam}</strong>
                </div>
              </div>
              <button
                type="button"
                className={`hist-health-tile hist-health-tile--interactive${
                  totalUnsubscribedCount > 0 ? " is-rose" : ""
                }`}
                onClick={() => setShowUnsubscribedModal(true)}
                title="View unsubscribed users and why they left"
              >
                <span
                  className={`hist-health-tile__icon ${
                    totalUnsubscribedCount > 0
                      ? "hist-health-tile__icon--danger"
                      : "hist-health-tile__icon--slate"
                  }`}
                >
                  <UserX size={14} />
                </span>
                <div>
                  <span>Unsubscribed</span>
                  <strong>{totalUnsubscribedCount}</strong>
                  <small className="hist-health-tile__hint">View reasons →</small>
                </div>
              </button>
              <div className="hist-health-tile">
                <span className="hist-health-tile__icon hist-health-tile__icon--slate">
                  <SkipForward size={14} />
                </span>
                <div>
                  <span>Skipped</span>
                  <strong>{stats.skipped}</strong>
                </div>
              </div>
            </div>
          </section>

          {/* Enterprise Campaign Comparison Matrix */}
          <section className="hist-panel" aria-label="Campaign comparison">
            <div className="hist-panel__head">
              <div>
                <span className="hist-panel__kicker">
                  <Trophy size={12} />
                  <span>Campaign Comparison</span>
                </span>
                <div className="hist-panel__title-row">
                  <h2>Delivery performance matrix</h2>
                  <span className="hist-date-chip">Top {topCampaigns.length} campaigns</span>
                </div>
                <p className="hist-panel__sub">
                  Side-by-side comparison ranked by real inbox delivery and engagement rate
                </p>
              </div>
              <div className="hist-legend__group" style={{ fontSize: "0.71rem", color: "#64748b" }}>
                <span className="hist-legend__item">
                  <span className="hist-legend__dot" style={{ background: "#4f46e5" }} />
                  Clicked
                </span>
                <span className="hist-legend__item">
                  <span className="hist-legend__dot" style={{ background: "#0284c7" }} />
                  Opened
                </span>
                <span className="hist-legend__item">
                  <span className="hist-legend__dot" style={{ background: "#10b981" }} />
                  Delivered
                </span>
                <span className="hist-legend__item">
                  <span className="hist-legend__dot" style={{ background: "#cbd5e1" }} />
                  Pending
                </span>
                <span className="hist-legend__item">
                  <span className="hist-legend__dot" style={{ background: "#ef4444" }} />
                  Failed
                </span>
              </div>
            </div>

            {topCampaigns.length > 0 && (
              <div className="hist-bench-strip">
                <div className="hist-bench-item">
                  <span>Workspace Avg Delivery</span>
                  <strong style={{ color: "#059669" }}>{stats.deliveryRate}%</strong>
                </div>
                <div className="hist-bench-item">
                  <span>Workspace Avg Open Rate</span>
                  <strong style={{ color: "#0284c7" }}>{stats.openRate}%</strong>
                </div>
                <div className="hist-bench-item">
                  <span>Leading Campaign</span>
                  <strong title={topCampaigns[0].campaignTitle}>
                    {topCampaigns[0].campaignTitle}
                  </strong>
                </div>
              </div>
            )}

            {topCampaigns.length === 0 ? (
              <div className="hist-empty-state" style={{ padding: "1.6rem 1rem" }}>
                <p>Launch and sync a campaign to populate the comparison matrix.</p>
              </div>
            ) : (
              <div className="hist-matrix-wrap">
                <table className="hist-matrix">
                  <thead>
                    <tr>
                      <th>Campaign</th>
                      <th className="is-num">Sent</th>
                      <th style={{ width: "200px" }}>Distribution</th>
                      <th className="is-num">Delivered</th>
                      <th className="is-num">Open Rate</th>
                      <th className="is-num">Click Rate</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {topCampaigns.map((camp, idx) => {
                      const eff = Math.max(1, camp.total - (camp.skipped || 0));
                      const dRate = safePct(camp.delivered || 0, eff);
                      const oRate = safePct(camp.opened || 0, camp.delivered || 0);
                      const cRate = safePct(camp.clicked || 0, camp.delivered || 0);

                      return (
                        <tr key={camp.id} onClick={() => void handleOpenDetail(camp)}>
                          <td>
                            <div className="hist-matrix-camp">
                              <span className="hist-rank-num">
                                {String(idx + 1).padStart(2, "0")}
                              </span>
                              <div className="hist-matrix-title">
                                <strong title={camp.campaignTitle}>{camp.campaignTitle}</strong>
                                <span title={camp.subject}>
                                  {camp.subject || camp.senderEmail} · {formatShortDate(camp.date)}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="is-num" style={{ color: "#475569", fontWeight: 600 }}>
                            {camp.total}
                          </td>
                          <td>
                            <StackedCampaignBar item={camp} />
                          </td>
                          <td className="is-num">
                            <span className="hist-metric-inline">
                              <i className="hist-metric-dot" style={{ background: "#10b981" }} />
                              <span>{dRate}%</span>
                              <small>({camp.delivered || 0})</small>
                            </span>
                          </td>
                          <td className="is-num">
                            <span className="hist-metric-inline">
                              <i className="hist-metric-dot" style={{ background: "#0284c7" }} />
                              <span>{oRate}%</span>
                              <small>({camp.opened || 0})</small>
                            </span>
                          </td>
                          <td className="is-num">
                            <span className="hist-metric-inline">
                              <i className="hist-metric-dot" style={{ background: "#4f46e5" }} />
                              <span>{cRate}%</span>
                              <small>({camp.clicked || 0})</small>
                            </span>
                          </td>
                          <td>
                            <span className="hist-row-open-icon" aria-hidden="true">
                              <ArrowUpRight size={16} />
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Precision Audit Log Ledger & Minimal Cards View */}
          <section className="hist-panel" aria-label="All dispatched campaigns">
            <div className="hist-panel__head">
              <div>
                <span className="hist-panel__kicker">
                  <Activity size={12} />
                  <span>Audit Log</span>
                </span>
                <div className="hist-panel__title-row">
                  <h2>All dispatched campaigns</h2>
                  <span className="hist-date-chip">{filtered.length} records</span>
                </div>
                <p className="hist-panel__sub">
                  Complete dispatch ledger with sortable columns, live Brevo sync, and recipient-level inspection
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

                <div className="hist-segmented" role="tablist" aria-label="Layout view">
                  <button
                    type="button"
                    className={auditView === "list" ? "is-active" : ""}
                    onClick={() => setAuditView("list")}
                    title="Ledger table view"
                  >
                    <List size={13} />
                  </button>
                  <button
                    type="button"
                    className={auditView === "grid" ? "is-active" : ""}
                    onClick={() => setAuditView("grid")}
                    title="Cards view"
                  >
                    <LayoutGrid size={13} />
                  </button>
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
            ) : auditView === "list" ? (
              <div className="hist-matrix-wrap">
                <table className="hist-matrix" style={{ minWidth: "940px" }}>
                  <thead>
                    <tr>
                      <th>Campaign</th>
                      <th>
                        <button
                          type="button"
                          className={`hist-sort-btn${sortField === "date" ? " is-active" : ""}`}
                          onClick={() => handleSort("date")}
                        >
                          <span>Sent On</span>
                          <ArrowUpDown size={11} />
                        </button>
                      </th>
                      <th>Status</th>
                      <th>
                        <button
                          type="button"
                          className={`hist-sort-btn${sortField === "delivered" ? " is-active" : ""}`}
                          onClick={() => handleSort("delivered")}
                        >
                          <span>Delivery</span>
                          <ArrowUpDown size={11} />
                        </button>
                      </th>
                      <th className="is-num">
                        <button
                          type="button"
                          className={`hist-sort-btn${sortField === "opened" ? " is-active" : ""}`}
                          onClick={() => handleSort("opened")}
                        >
                          <span>Engagement</span>
                          <ArrowUpDown size={11} />
                        </button>
                      </th>
                      <th className="is-num">Issues</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((item) => {
                      const eff = Math.max(0, item.total - (item.skipped || 0));
                      const delPct = safePct(item.delivered || 0, eff);
                      const isRowSyncing = syncingId === item.id;
                      const statusSlug = item.status.toLowerCase();

                      return (
                        <tr key={item.id} onClick={() => void handleOpenDetail(item)}>
                          <td>
                            <div className="hist-matrix-title" style={{ maxWidth: "330px" }}>
                              <strong title={item.campaignTitle}>{item.campaignTitle}</strong>
                              <span title={item.subject}>
                                {item.subject || "(No subject)"}
                              </span>
                            </div>
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "#0f172a" }}>
                              {formatShortDate(item.date)}
                            </div>
                            <div style={{ fontSize: "0.7rem", color: "#94a3b8", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                              <span>{item.senderEmail}</span>
                              {item.lastSyncedAt && (
                                <span className="hist-sync-chip">
                                  <CheckCircle2 size={10} />
                                  Synced
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <span className={`hist-status-tag hist-status-tag--${statusSlug}`}>
                              <i />
                              {item.status}
                            </span>
                          </td>
                          <td>
                            <div className="hist-deliv-cell">
                              <div className="hist-deliv-cell__top">
                                <strong>
                                  {item.delivered || 0} / {item.total}
                                </strong>
                                <span>{delPct}%</span>
                              </div>
                              <StackedCampaignBar item={item} />
                            </div>
                          </td>
                          <td className="is-num">
                            <div className="hist-eng-cell">
                              <span title="Opened">
                                <MailOpen size={13} color="#0284c7" />
                                {item.opened || 0}
                              </span>
                              <span title="Clicked">
                                <MousePointerClick size={13} color="#4f46e5" />
                                {item.clicked || 0}
                              </span>
                            </div>
                          </td>
                          <td
                            className="is-num"
                            style={{
                              fontWeight: item.failed > 0 ? 700 : 500,
                              color: item.failed > 0 ? "#dc2626" : "#94a3b8",
                            }}
                          >
                            {item.failed || 0}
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
            ) : (
              <div className="hist-audit-grid">
                {filtered.map((item) => {
                  const eff = Math.max(0, item.total - (item.skipped || 0));
                  const delPct = safePct(item.delivered || 0, eff);
                  const isRowSyncing = syncingId === item.id;
                  const statusSlug = item.status.toLowerCase();

                  return (
                    <article
                      key={item.id}
                      className="hist-grid-card"
                      onClick={() => void handleOpenDetail(item)}
                    >
                      <div className="hist-grid-card__head">
                        <div className="hist-grid-card__title">
                          <strong title={item.campaignTitle}>{item.campaignTitle}</strong>
                          <span title={item.subject}>{item.subject || "(No subject)"}</span>
                        </div>
                        <span className={`hist-status-tag hist-status-tag--${statusSlug}`}>
                          <i />
                          {item.status}
                        </span>
                      </div>

                      <div>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: "0.73rem",
                            color: "#64748b",
                            marginBottom: "0.35rem",
                          }}
                        >
                          <span>Delivery progress</span>
                          <strong style={{ color: "#0f172a" }}>{delPct}%</strong>
                        </div>
                        <StackedCampaignBar item={item} />
                      </div>

                      <div className="hist-grid-card__stats">
                        <div>
                          <span>Deliv</span>
                          <strong style={{ color: "#059669" }}>{item.delivered || 0}</strong>
                        </div>
                        <div>
                          <span>Open</span>
                          <strong style={{ color: "#0284c7" }}>{item.opened || 0}</strong>
                        </div>
                        <div>
                          <span>Click</span>
                          <strong style={{ color: "#4f46e5" }}>{item.clicked || 0}</strong>
                        </div>
                        <div>
                          <span>Fail</span>
                          <strong style={{ color: item.failed > 0 ? "#dc2626" : "#94a3b8" }}>
                            {item.failed || 0}
                          </strong>
                        </div>
                      </div>

                      <div
                        className="hist-grid-card__foot"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span style={{ fontSize: "0.72rem", color: "#64748b" }}>
                          {formatShortDate(item.date)}
                        </span>
                        <div className="hist-row-actions">
                          <button
                            type="button"
                            className="hist-icon-btn"
                            title="Sync from Brevo"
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
                      </div>
                    </article>
                  );
                })}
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

      {showUnsubscribedModal && (
        <UnsubscribedUsersModal
          leads={leads}
          history={history}
          onClose={() => setShowUnsubscribedModal(false)}
        />
      )}
    </main>
  );
}
