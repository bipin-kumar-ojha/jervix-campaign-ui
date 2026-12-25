import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  CalendarClock,
  CheckCircle2,
  FileCode2,
  Gauge,
  MailPlus,
  RefreshCw,
  Send,
  UserPlus,
  Users,
  UserX,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { isSuperAdminAccount } from "../services/authApi";
import {
  buildUnsubscribedEntries,
  DEFAULT_DAILY_EMAIL_LIMIT,
  getCampaignHistory,
  getCampaignHistoryById,
  getCampaignQuota,
  getGroups,
  getLeads,
  getTemplates,
  syncAllCampaignStatuses,
  syncCampaignStatus,
  type CampaignHistoryRecord,
  type CampaignLeadRecipient,
  type CampaignQuota,
  type ContactGroup,
  type EmailTemplate,
} from "../services/emailCampaignApi";
import {
  getFollowUpBucket,
  getOfflineVisits,
  VISIT_OUTCOMES,
  type OfflineVisit,
  type VisitOutcome,
} from "../services/offlineVisitsApi";
import {
  HistoryDetailModal,
  UnsubscribedUsersModal,
} from "../components/Campaigns/CampaignModals";
import { formatShortDate } from "../utils/csvParser";
import "./DashboardPage.scss";

type TimeRange = "7d" | "30d" | "all";
type DonutMode = "delivery" | "audience";
type QuickTab = "templates" | "contacts";

interface ChartPoint {
  key: string;
  label: string;
  sent: number;
  failed: number;
  campaigns: number;
}

const GROUP_COLORS = ["#0d8a78", "#2563eb", "#7c3aed", "#0891b2", "#d97706", "#e11d48"];

const OUTCOME_COLORS: Record<VisitOutcome, string> = {
  Interested: "#2563eb",
  "Follow-Up Needed": "#f59e0b",
  "Proposal Sent": "#7c3aed",
  Converted: "#10b981",
  "Not Interested": "#94a3b8",
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function getFormattedToday(): string {
  return new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function toLocalDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shortDayLabel(dayKey: string): string {
  const d = new Date(`${dayKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dayKey;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function MiniProgressRing({ pct, color = "#0d8a78" }: { pct: number; color?: string }) {
  const r = 17;
  const circ = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = circ - (clamped / 100) * circ;
  return (
    <svg className="dash-ring-mini" viewBox="0 0 44 44" aria-hidden="true">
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

function EmailTrendChart({
  points,
  hasData,
}: {
  points: ChartPoint[];
  hasData: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 680;
  const height = 226;
  const padL = 38;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxVal = Math.max(
    4,
    ...points.map((p) => p.sent + p.failed)
  );
  const niceMax = Math.ceil(maxVal / 4) * 4;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(niceMax * t));

  const stepX = points.length > 1 ? innerW / (points.length - 1) : innerW / 2;
  const barW = Math.max(6, Math.min(24, (innerW / Math.max(points.length, 1)) * 0.44));

  const coords = points.map((p, i) => {
    const x = points.length > 1 ? padL + i * stepX : padL + innerW / 2;
    const ySent = padT + innerH - (p.sent / niceMax) * innerH;
    const totalH = ((p.sent + p.failed) / niceMax) * innerH;
    const sentH = (p.sent / niceMax) * innerH;
    const failH = (p.failed / niceMax) * innerH;
    return { x, ySent, totalH, sentH, failH, point: p };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.ySent.toFixed(1)}`)
    .join(" ");

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : "";

  const activePoint = hoverIdx !== null ? coords[hoverIdx]?.point : null;

  // Decide how many x-axis labels to show to prevent crowding
  const labelEvery = Math.max(1, Math.ceil(points.length / 8));

  return (
    <div className="dash-chart-box" onMouseLeave={() => setHoverIdx(null)}>
      {activePoint && (
        <div className="dash-chart-tooltip">
          <strong>{activePoint.label}</strong>
          <span>{activePoint.sent} sent · {activePoint.failed} failed</span>
          <span>{activePoint.campaigns} campaign{activePoint.campaigns === 1 ? "" : "s"}</span>
        </div>
      )}

      <svg
        className="dash-area-svg"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Email delivery activity chart"
      >
        <defs>
          <linearGradient id="dashTealFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#14b8a6" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#14b8a6" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Grid lines & Y-axis labels */}
        {yTicks.map((val) => {
          const y = padT + innerH - (val / niceMax) * innerH;
          return (
            <g key={val}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#eef2f6"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10.5"
                fill="#94a3b8"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Area fill */}
        {hasData && areaPath && <path d={areaPath} fill="url(#dashTealFill)" />}

        {/* Stacked Bars */}
        {hasData &&
          coords.map((c, i) => (
            <g key={c.point.key}>
              {c.sentH > 0 && (
                <rect
                  x={c.x - barW / 2}
                  y={padT + innerH - c.sentH}
                  width={barW}
                  height={Math.max(2, c.sentH)}
                  rx="3"
                  fill={hoverIdx === i ? "#0a6f61" : "#14b8a6"}
                  fillOpacity="0.32"
                />
              )}
              {c.failH > 0 && (
                <rect
                  x={c.x - barW / 2}
                  y={padT + innerH - c.sentH - c.failH}
                  width={barW}
                  height={Math.max(2, c.failH)}
                  rx="3"
                  fill="#ef4444"
                  fillOpacity="0.7"
                />
              )}
            </g>
          ))}

        {/* Trend line */}
        {hasData && linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="#0d8a78"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Dots + interactive hitzones */}
        {coords.map((c, i) => (
          <g
            key={`dot-${c.point.key}`}
            onMouseEnter={() => setHoverIdx(i)}
            style={{ cursor: hasData ? "pointer" : "default" }}
          >
            {hasData && (
              <circle
                cx={c.x}
                cy={c.ySent}
                r={hoverIdx === i ? 5 : 3.2}
                fill="#ffffff"
                stroke="#0d8a78"
                strokeWidth="2.2"
              />
            )}
            <rect
              x={c.x - Math.max(barW, stepX / 2) * 0.6}
              y={padT}
              width={Math.max(barW * 1.2, stepX)}
              height={innerH}
              fill="transparent"
            />
            {(i % labelEvery === 0 || i === coords.length - 1) && (
              <text
                x={c.x}
                y={height - 10}
                textAnchor="middle"
                fontSize="10.5"
                fill="#94a3b8"
              >
                {c.point.label}
              </text>
            )}
          </g>
        ))}
      </svg>

      {!hasData && (
        <div className="dash-chart-empty">
          <strong>No emails dispatched in this period</strong>
          <span>Launch a campaign to see real-time delivery volume and trends here.</span>
          <Link to="/campaigns?tab=compose" className="dash-view-all" style={{ marginTop: "0.2rem" }}>
            Launch campaign →
          </Link>
        </div>
      )}
    </div>
  );
}

interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

function DonutChart({
  segments,
  centerValue,
  centerLabel,
}: {
  segments: DonutSegment[];
  centerValue: string;
  centerLabel: string;
}) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const r = 60;
  const circ = 2 * Math.PI * r;
  let cumulative = 0;

  return (
    <div className="dash-donut-wrap">
      <div className="dash-donut-svg-box">
        <svg viewBox="0 0 158 158" role="img" aria-label={centerLabel}>
          <circle cx="79" cy="79" r={r} fill="none" stroke="#eef2f6" strokeWidth="18" />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.value <= 0) return null;
              const frac = seg.value / total;
              const dash = frac * circ;
              const offset = -cumulative * circ;
              cumulative += frac;
              return (
                <circle
                  key={seg.label}
                  cx="79"
                  cy="79"
                  r={r}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="18"
                  strokeDasharray={`${dash} ${circ - dash}`}
                  strokeDashoffset={offset}
                  transform="rotate(-90 79 79)"
                />
              );
            })}
        </svg>
        <div className="dash-donut-center">
          <strong>{centerValue}</strong>
          <span>{centerLabel}</span>
        </div>
      </div>

      <div className="dash-donut-legend">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <div className="dash-donut-row" key={seg.label}>
              <span className="dash-donut-row__left">
                <span className="dash-legend-dot" style={{ background: seg.color }} />
                <span>{seg.label}</span>
              </span>
              <strong>
                {seg.value} <span style={{ color: "#94a3b8", fontWeight: 500 }}>({pct}%)</span>
              </strong>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading dashboard data" style={{ display: "grid", gap: "1.15rem" }}>
      <div className="dash-loader-banner" role="status">
        <span className="dash-spinner" aria-hidden="true" />
        <span>Syncing contacts, campaigns, templates, and follow-ups...</span>
      </div>

      {/* Quota Skeleton */}
      <div className="dash-quota-card" aria-hidden="true">
        <div className="dash-quota-card__info">
          <span className="dash-skel dash-skel--icon" />
          <div style={{ display: "grid", gap: "0.38rem", flex: 1 }}>
            <span className="dash-skel" style={{ height: 12, width: 170 }} />
            <span className="dash-skel" style={{ height: 10, width: 240 }} />
          </div>
        </div>
        <span className="dash-skel" style={{ height: 10, width: 220, borderRadius: 999 }} />
        <span className="dash-skel" style={{ height: 32, width: 92, borderRadius: 999 }} />
      </div>

      {/* KPI Skeletons */}
      <section className="dash-kpi-grid" aria-hidden="true">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div className="dash-kpi" key={idx}>
            <div className="dash-kpi__top">
              <span className="dash-skel dash-skel--icon" />
              <span className="dash-skel dash-skel--pill" />
            </div>
            <span className="dash-skel" style={{ height: 12, width: "62%" }} />
            <span className="dash-skel" style={{ height: 28, width: "44%", marginTop: "0.45rem" }} />
            <span className="dash-skel" style={{ height: 11, width: "78%", marginTop: "0.6rem" }} />
          </div>
        ))}
      </section>

      {/* Chart Skeletons */}
      <section className="dash-charts-grid" aria-hidden="true">
        <article className="dash-panel">
          <div className="dash-panel__head">
            <div style={{ display: "grid", gap: "0.4rem", flex: 1 }}>
              <span className="dash-skel" style={{ height: 10, width: 110 }} />
              <span className="dash-skel" style={{ height: 18, width: 185 }} />
            </div>
            <span className="dash-skel" style={{ height: 28, width: 116 }} />
          </div>
          <div className="dash-skel-bars">
            {[42, 70, 52, 86, 60, 94, 48, 76].map((h, i) => (
              <span className="dash-skel" key={i} style={{ height: `${h}%` }} />
            ))}
          </div>
        </article>

        <article className="dash-panel">
          <div className="dash-panel__head">
            <div style={{ display: "grid", gap: "0.4rem", flex: 1 }}>
              <span className="dash-skel" style={{ height: 10, width: 92 }} />
              <span className="dash-skel" style={{ height: 18, width: 150 }} />
            </div>
            <span className="dash-skel" style={{ height: 28, width: 118 }} />
          </div>
          <div className="dash-donut-wrap">
            <span className="dash-skel dash-skel--circle" style={{ height: 148, width: 148 }} />
            <div style={{ display: "grid", gap: "0.65rem", flex: 1, minWidth: 140 }}>
              <span className="dash-skel" style={{ height: 14, width: "90%" }} />
              <span className="dash-skel" style={{ height: 14, width: "75%" }} />
              <span className="dash-skel" style={{ height: 14, width: "82%" }} />
            </div>
          </div>
        </article>
      </section>

      {/* Mid Breakdown Skeletons */}
      <section className="dash-mid-grid" aria-hidden="true">
        {[0, 1].map((col) => (
          <article className="dash-panel" key={col}>
            <div className="dash-panel__head">
              <div style={{ display: "grid", gap: "0.4rem", flex: 1 }}>
                <span className="dash-skel" style={{ height: 10, width: 120 }} />
                <span className="dash-skel" style={{ height: 18, width: 190 }} />
              </div>
              <span className="dash-skel" style={{ height: 14, width: 78 }} />
            </div>
            <div className="dash-skel-rows">
              {[72, 48, 84, 34].map((w, i) => (
                <div key={i} style={{ display: "grid", gap: "0.38rem" }}>
                  <span className="dash-skel" style={{ height: 12, width: `${Math.min(92, w + 10)}%` }} />
                  <span className="dash-skel dash-skel--bar" style={{ height: 8 }} />
                </div>
              ))}
            </div>
          </article>
        ))}
      </section>

      {/* Table Skeleton */}
      <article className="dash-panel" aria-hidden="true">
        <div className="dash-panel__head">
          <div style={{ display: "grid", gap: "0.4rem" }}>
            <span className="dash-skel" style={{ height: 10, width: 90 }} />
            <span className="dash-skel" style={{ height: 18, width: 165 }} />
          </div>
          <span className="dash-skel" style={{ height: 14, width: 72 }} />
        </div>
        <div className="dash-skel-rows">
          {Array.from({ length: 4 }).map((_, i) => (
            <div className="dash-skel-row" key={i}>
              <div className="dash-skel-row__left">
                <span className="dash-skel" style={{ height: 13, width: `${55 + (i % 2) * 18}%` }} />
                <span className="dash-skel" style={{ height: 10, width: `${38 + (i % 3) * 12}%` }} />
              </div>
              <span className="dash-skel dash-skel--pill" />
              <span className="dash-skel" style={{ height: 12, width: 76 }} />
              <span className="dash-skel" style={{ height: 28, width: 92 }} />
            </div>
          ))}
        </div>
      </article>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const isSuperAdmin = isSuperAdminAccount(user);
  const [leads, setLeads] = useState<CampaignLeadRecipient[]>([]);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [history, setHistory] = useState<CampaignHistoryRecord[]>([]);
  const [visits, setVisits] = useState<OfflineVisit[]>([]);
  const [quota, setQuota] = useState<CampaignQuota | null>(null);
  const [refreshingQuota, setRefreshingQuota] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeRecord, setActiveRecord] = useState<CampaignHistoryRecord | null>(null);
  const [showUnsubscribedModal, setShowUnsubscribedModal] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<TimeRange>("7d");
  const [donutMode, setDonutMode] = useState<DonutMode>("delivery");
  const [quickTab, setQuickTab] = useState<QuickTab>("templates");

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [fetchedLeads, fetchedGroups, fetchedTemplates, fetchedCampaigns, visitsRes] =
        await Promise.all([
          getLeads(),
          getGroups().catch(() => [] as ContactGroup[]),
          getTemplates(),
          getCampaignHistory(),
          getOfflineVisits().catch(() => ({
            visits: [] as OfflineVisit[],
            storageMode: "local" as const,
          })),
        ]);
      setLeads(fetchedLeads);
      setGroups(fetchedGroups);
      setTemplates(fetchedTemplates);
      setHistory(fetchedCampaigns);
      setVisits(visitsRes.visits);
      const fetchedQuota = await getCampaignQuota(
        fetchedCampaigns,
        DEFAULT_DAILY_EMAIL_LIMIT,
        { isSuperAdmin }
      );
      setQuota(fetchedQuota);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load workspace metrics.");
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const metrics = useMemo(() => {
    const totalRecipients = history.reduce((sum, item) => sum + item.total, 0);
    const totalSent = history.reduce((sum, item) => sum + item.sent, 0);
    const totalDelivered = history.reduce((sum, item) => sum + (item.delivered || 0), 0);
    const totalOpened = history.reduce((sum, item) => sum + (item.opened || 0), 0);
    const totalClicked = history.reduce((sum, item) => sum + (item.clicked || 0), 0);
    const totalFailed = history.reduce((sum, item) => sum + item.failed, 0);
    const totalBounced = history.reduce((sum, item) => sum + (item.bounced || 0), 0);
    const totalSkipped = history.reduce((sum, item) => sum + (item.skipped || 0), 0);
    const awaitingDelivery = Math.max(0, totalSent - totalDelivered);
    const totalQueued = Math.max(0, totalRecipients - totalSent - totalFailed - totalSkipped);
    const effectiveDelivered = totalDelivered;
    const deliveryRate =
      totalRecipients - totalSkipped > 0
        ? Math.round((effectiveDelivered / (totalRecipients - totalSkipped)) * 100)
        : 0;
    const activeSending = history.filter((item) => item.status === "Sending");
    const unsubscribed = leads.filter((l) => l.unsubscribed).length;
    const subscribed = leads.length - unsubscribed;
    const customTemplates = templates.filter((t) => !t.isDefault).length;
    return {
      totalRecipients,
      totalSent,
      totalDelivered,
      totalOpened,
      totalClicked,
      totalFailed,
      totalBounced,
      totalSkipped,
      awaitingDelivery,
      totalQueued,
      deliveryRate,
      activeSending,
      subscribed,
      unsubscribed,
      customTemplates,
    };
  }, [history, leads, templates]);

  const groupDistribution = useMemo(() => {
    const counts = new Map<string, { name: string; count: number; unsub: number }>();
    groups.forEach((g) =>
      counts.set(g.name.toLowerCase(), { name: g.name, count: 0, unsub: 0 })
    );
    let ungrouped = 0;

    leads.forEach((lead) => {
      if (!lead.groups || lead.groups.length === 0) {
        ungrouped += 1;
        return;
      }
      lead.groups.forEach((gName) => {
        const key = gName.toLowerCase();
        const existing = counts.get(key) || { name: gName, count: 0, unsub: 0 };
        existing.count += 1;
        if (lead.unsubscribed) existing.unsub += 1;
        counts.set(key, existing);
      });
    });

    const list = Array.from(counts.values()).sort((a, b) => b.count - a.count);
    if (ungrouped > 0) {
      list.push({ name: "Ungrouped", count: ungrouped, unsub: 0 });
    }
    return list;
  }, [groups, leads]);

  const followUpStats = useMemo(() => {
    let overdue = 0;
    let today = 0;
    let upcoming = 0;
    let moved = 0;
    const byOutcome: Record<VisitOutcome, number> = {
      Interested: 0,
      "Follow-Up Needed": 0,
      "Proposal Sent": 0,
      Converted: 0,
      "Not Interested": 0,
    };
    const byChannel = new Map<string, number>();

    visits.forEach((v) => {
      const bucket = getFollowUpBucket(v);
      if (bucket === "overdue") overdue += 1;
      if (bucket === "today") today += 1;
      if (bucket === "upcoming") upcoming += 1;
      if (v.movedToContacts) moved += 1;
      byOutcome[v.outcome] += 1;
      const ch = v.channel || "Phone Call";
      byChannel.set(ch, (byChannel.get(ch) || 0) + 1);
    });

    const channels = Array.from(byChannel.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    return { overdue, today, upcoming, moved, byOutcome, channels };
  }, [visits]);

  const upcomingFollowUps = useMemo(() => {
    return visits
      .filter((v) => {
        const bucket = getFollowUpBucket(v);
        return bucket === "overdue" || bucket === "today" || bucket === "upcoming";
      })
      .sort((a, b) => a.followUpDate.localeCompare(b.followUpDate))
      .slice(0, 4);
  }, [visits]);

  const trendData = useMemo(() => {
    const byDay = new Map<string, ChartPoint>();
    history.forEach((cmp) => {
      const dayKey = toLocalDayKey(cmp.date);
      const cur = byDay.get(dayKey) || {
        key: dayKey,
        label: shortDayLabel(dayKey),
        sent: 0,
        failed: 0,
        campaigns: 0,
      };
      cur.sent += cmp.sent;
      cur.failed += cmp.failed;
      cur.campaigns += 1;
      byDay.set(dayKey, cur);
    });

    if (timeRange === "all") {
      const sorted = Array.from(byDay.values()).sort((a, b) => a.key.localeCompare(b.key));
      return {
        points: sorted.length > 0 ? sorted : [
          { key: toLocalDayKey(new Date().toISOString()), label: shortDayLabel(toLocalDayKey(new Date().toISOString())), sent: 0, failed: 0, campaigns: 0 },
        ],
        hasData: history.length > 0,
      };
    }

    const days = timeRange === "7d" ? 7 : 30;
    const series: ChartPoint[] = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = toLocalDayKey(d.toISOString());
      series.push(
        byDay.get(key) || {
          key,
          label: shortDayLabel(key),
          sent: 0,
          failed: 0,
          campaigns: 0,
        }
      );
    }
    const hasData = series.some((p) => p.sent > 0 || p.failed > 0 || p.campaigns > 0);
    return { points: series, hasData };
  }, [history, timeRange]);

  const unsubscribedEntries = useMemo(
    () => buildUnsubscribedEntries(leads, history),
    [leads, history]
  );

  const donutSegments = useMemo<DonutSegment[]>(() => {
    if (donutMode === "audience") {
      return [
        { label: "Subscribed", value: metrics.subscribed, color: "#10b981" },
        { label: "Unsubscribed", value: metrics.unsubscribed, color: "#f43f5e" },
      ];
    }
    return [
      { label: "Clicked", value: metrics.totalClicked, color: "#4338ca" },
      { label: "Opened", value: Math.max(0, metrics.totalOpened - metrics.totalClicked), color: "#0d8a78" },
      { label: "Delivered", value: Math.max(0, metrics.totalDelivered - metrics.totalOpened), color: "#10b981" },
      { label: "Sent / Pending", value: metrics.awaitingDelivery + metrics.totalQueued, color: "#94a3b8" },
      { label: "Bounced / Failed", value: metrics.totalFailed, color: "#ef4444" },
    ];
  }, [donutMode, metrics]);

  const handleSyncAll = async () => {
    setSyncingAll(true);
    setError(null);
    setNotice(null);
    try {
      const result = await syncAllCampaignStatuses();
      setHistory(result.records);
      const updatedQuota = await getCampaignQuota(
        result.records,
        DEFAULT_DAILY_EMAIL_LIMIT,
        { isSuperAdmin }
      );
      setQuota(updatedQuota);
      setNotice(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sync statuses from Brevo.");
    } finally {
      setSyncingAll(false);
    }
  };

  const handleRefreshQuota = async () => {
    setRefreshingQuota(true);
    try {
      const updatedQuota = await getCampaignQuota(
        history,
        DEFAULT_DAILY_EMAIL_LIMIT,
        { isSuperAdmin }
      );
      setQuota(updatedQuota);
    } finally {
      setRefreshingQuota(false);
    }
  };

  const handleSyncRecord = async (id: string) => {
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
      setError(err instanceof Error ? err.message : "Unable to sync status from Brevo.");
    } finally {
      setSyncingId(null);
    }
  };

  const handleOpenRecord = async (record: CampaignHistoryRecord) => {
    setActiveRecord(record);
    try {
      const detailed = await getCampaignHistoryById(record.id);
      setActiveRecord((cur) => (cur?.id === detailed.id ? detailed : cur));
    } catch {
      // Keep summary displayed
    }
  };

  const firstName = user?.name?.trim().split(/\s+/)[0] || "there";
  const dueFollowUps = followUpStats.overdue + followUpStats.today;
  const effectiveQuota: CampaignQuota = quota || {
    dailyLimit: DEFAULT_DAILY_EMAIL_LIMIT,
    usedToday: 0,
    remainingToday: DEFAULT_DAILY_EMAIL_LIMIT,
    source: isSuperAdmin ? "history" : "workspace",
    isWarmup: false,
    updatedAt: new Date().toISOString(),
  };
  const showBrevoQuota =
    isSuperAdmin &&
    (effectiveQuota.source === "brevo" || effectiveQuota.source === "history");
  const isWarmupActive = !isSuperAdmin && Boolean(effectiveQuota.isWarmup);
  const warmupEndsLabel = effectiveQuota.warmupEndsAt
    ? new Date(effectiveQuota.warmupEndsAt).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;
  const quotaUsedPct = Math.min(
    100,
    Math.round((effectiveQuota.usedToday / Math.max(1, effectiveQuota.dailyLimit)) * 100)
  );
  const quotaTone = isWarmupActive
    ? quotaUsedPct >= 95
      ? "danger"
      : "warn"
    : quotaUsedPct >= 95
      ? "danger"
      : quotaUsedPct >= 75
        ? "warn"
        : "ok";

  return (
    <main className="dash-page">
      {/* Open Borderless Ambient Executive Header */}
      <header className={`dash-header${loading ? " is-loading" : ""}`}>
        <div className="dash-header__left">
          <div className="dash-header__eyebrow">
            <span className="dash-header__dot" />
            <span>{getFormattedToday()}</span>
            {loading && (
              <span className="dash-loading-pill">
                <span className="dash-spinner" aria-hidden="true" />
                <span>Syncing</span>
              </span>
            )}
          </div>
          <h1>
            {getGreeting()}, <span>{firstName}</span>
          </h1>
          <div className="dash-header__stats">
            {loading ? (
              <span className="dash-header__stat-pill">Fetching latest workspace metrics...</span>
            ) : (
              <>
                <Link to="/contacts" className="dash-header__stat-pill">
                  <b>{metrics.subscribed}</b> subscribed
                </Link>
                <button
                  type="button"
                  className={`dash-header__stat-pill dash-header__stat-pill--btn${
                    unsubscribedEntries.length > 0 ? " is-rose" : ""
                  }`}
                  onClick={() => setShowUnsubscribedModal(true)}
                  title="View unsubscribed users and why they left"
                >
                  <UserX size={12} />
                  <b>{unsubscribedEntries.length}</b> unsubscribed
                </button>
                <Link to="/contacts" className="dash-header__stat-pill">
                  <b>{groupDistribution.filter((g) => g.name !== "Ungrouped").length}</b> groups
                </Link>
                <Link to="/history" className="dash-header__stat-pill">
                  <b>{history.length}</b> campaigns
                </Link>
                <Link to="/follow-ups" className="dash-header__stat-pill">
                  <b>{dueFollowUps}</b> follow-up{dueFollowUps === 1 ? "" : "s"} due
                </Link>
                <span className={`dash-header__stat-pill dash-header__stat-pill--${quotaTone}`}>
                  <b>{effectiveQuota.remainingToday}</b> / {effectiveQuota.dailyLimit}{" "}
                  {showBrevoQuota
                    ? "Brevo credits left"
                    : isWarmupActive
                      ? "left today (warm-up)"
                      : "left today"}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="dash-header__actions">
          <div className="dash-action-dock" role="toolbar" aria-label="Quick workspace actions">
            <button
              type="button"
              className="dash-action-btn dash-action-btn--ghost"
              onClick={() => void handleSyncAll()}
              disabled={syncingAll || loading}
            >
              <RefreshCw size={14} />
              <span>{syncingAll ? "Syncing..." : "Sync Brevo"}</span>
            </button>
            <span className="dash-dock-sep" aria-hidden="true" />
            <Link to="/contacts" className="dash-action-btn dash-action-btn--ghost">
              <UserPlus size={14} />
              <span>Add Contact</span>
            </Link>
            <span className="dash-dock-sep" aria-hidden="true" />
            <Link to="/follow-ups" className="dash-action-btn dash-action-btn--ghost">
              <CalendarClock size={14} />
              <span>Follow-Ups</span>
            </Link>
            {isSuperAdmin && (
              <>
                <span className="dash-dock-sep" aria-hidden="true" />
                <Link to="/templates/new" className="dash-action-btn dash-action-btn--ghost">
                  <FileCode2 size={14} />
                  <span>New Template</span>
                </Link>
              </>
            )}
          </div>

          <Link to="/campaigns?tab=compose" className="dash-action-btn dash-action-btn--primary">
            <MailPlus size={15} />
            <span>New Campaign</span>
          </Link>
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
        <DashboardSkeleton />
      ) : (
        <div className="dash-fade-in" style={{ display: "grid", gap: "1.15rem" }}>
      {/* Daily Sending Quota Strip (Brevo credits visible strictly to Super Admin) */}
      <section
        className={`dash-quota-card dash-quota-card--${quotaTone}`}
        aria-label={
          showBrevoQuota
            ? "Brevo credits left"
            : isWarmupActive
              ? "New account daily limit"
              : "Today's sending usage"
        }
      >
        <div className="dash-quota-card__info">
          <span className={`dash-quota-card__icon dash-quota-card__icon--${quotaTone}`}>
            <Gauge size={18} />
          </span>
          <div className="dash-quota-card__copy">
            <div className="dash-quota-card__title-row">
              <strong>
                {showBrevoQuota
                  ? "Brevo Credits Left"
                  : isWarmupActive
                    ? "New Account Daily Limit"
                    : "Today's Sending Usage"}
              </strong>
              <span
                className={`dash-quota-badge ${
                  showBrevoQuota && effectiveQuota.source === "brevo"
                    ? "dash-quota-badge--live"
                    : isWarmupActive
                      ? "dash-quota-badge--warn"
                      : "dash-quota-badge--calc"
                }`}
              >
                {showBrevoQuota
                  ? effectiveQuota.source === "brevo"
                    ? effectiveQuota.planType
                      ? `Live · ${effectiveQuota.planType}`
                      : "Live from Brevo"
                    : "Est. from today's sends"
                  : isWarmupActive
                    ? `${effectiveQuota.warmupDays || 2}-day warm-up`
                    : effectiveQuota.source === "local"
                      ? "Demo mode"
                      : "Workspace limit"}
              </span>
            </div>
            <p>
              <b>
                {effectiveQuota.usedToday} / {effectiveQuota.dailyLimit}
              </b>{" "}
              sent today ({effectiveQuota.remainingToday} remaining)
              {effectiveQuota.resetsAt
                ? ` · Resets ${new Date(effectiveQuota.resetsAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`
                : " · Resets daily"}
            </p>
            {isWarmupActive && (
              <p className="dash-quota-warmup-note">
                Up to {effectiveQuota.dailyLimit} emails/day for your first{" "}
                {effectiveQuota.warmupDays || 2} days
                {warmupEndsLabel
                  ? ` — resets automatically on ${warmupEndsLabel}`
                  : " — lifts automatically after warm-up"}
                .
              </p>
            )}
          </div>
        </div>

        <div className="dash-quota-card__meter">
          <div className="dash-quota-card__numbers">
            <strong>{effectiveQuota.remainingToday}</strong>
            <span>{showBrevoQuota ? "credits left" : "remaining"}</span>
          </div>
          <div
            className="dash-quota-track"
            role="progressbar"
            aria-valuenow={quotaUsedPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Daily email quota used"
          >
            <div
              className={`dash-quota-fill dash-quota-fill--${quotaTone}`}
              style={{ width: `${quotaUsedPct}%` }}
            />
          </div>
        </div>

        <div className="dash-quota-card__actions">
          <button
            type="button"
            className="dash-quota-refresh"
            onClick={() => void handleRefreshQuota()}
            disabled={refreshingQuota}
            title="Refresh remaining daily quota"
          >
            <RefreshCw size={13} className={refreshingQuota ? "is-spinning" : ""} />
            <span>{refreshingQuota ? "Checking..." : "Refresh"}</span>
          </button>
        </div>
      </section>

      {/* 5-Card KPI Strip */}
      <section className="dash-kpi-grid" aria-label="Workspace KPI metrics">
        <Link to="/contacts" className="dash-kpi">
          <div className="dash-kpi__top">
            <span className="dash-kpi__icon dash-kpi__icon--teal">
              <Users size={16} />
            </span>
            <span className="dash-kpi__pill">
              {groups.length} {groups.length === 1 ? "group" : "groups"}
            </span>
          </div>
          <span className="dash-kpi__label">Subscribed Contacts</span>
          <strong className="dash-kpi__value">{loading ? "—" : metrics.subscribed}</strong>
          <span className="dash-kpi__foot">
            {metrics.unsubscribed > 0
              ? `${metrics.unsubscribed} unsubscribed excluded`
              : `${leads.length} total contacts saved`}
          </span>
        </Link>

        <Link to="/history" className="dash-kpi">
          <div className="dash-kpi__top">
            <span className="dash-kpi__icon dash-kpi__icon--blue">
              <Send size={16} />
            </span>
            <span className="dash-kpi__pill">
              {metrics.activeSending.length > 0
                ? `${metrics.activeSending.length} live`
                : "History"}
            </span>
          </div>
          <span className="dash-kpi__label">Campaigns Sent</span>
          <strong className="dash-kpi__value">{loading ? "—" : history.length}</strong>
          <span className="dash-kpi__foot">
            {metrics.totalDelivered} delivered · {metrics.totalOpened} opened · {metrics.totalClicked} clicked
          </span>
        </Link>

        <Link to="/history" className="dash-kpi">
          <div className="dash-kpi__top">
            <span className="dash-kpi__icon dash-kpi__icon--emerald">
              <CheckCircle2 size={16} />
            </span>
            <span
              className={`dash-kpi__pill ${
                metrics.deliveryRate >= 90 && history.length > 0
                  ? "dash-kpi__pill--good"
                  : ""
              }`}
            >
              Health
            </span>
          </div>
          <div className="dash-kpi__body">
            <div>
              <span className="dash-kpi__label">Delivery Rate</span>
              <strong className="dash-kpi__value">
                {loading ? "—" : history.length > 0 ? `${metrics.deliveryRate}%` : "0%"}
              </strong>
            </div>
            <MiniProgressRing
              pct={metrics.deliveryRate}
              color={metrics.deliveryRate >= 80 || history.length === 0 ? "#10b981" : "#f59e0b"}
            />
          </div>
          <span className="dash-kpi__foot">
            {metrics.totalFailed > 0
              ? `${metrics.totalBounced} bounced · ${metrics.totalFailed} failed total`
              : `${metrics.awaitingDelivery} awaiting Brevo delivery event`}
          </span>
        </Link>

        <Link to="/templates" className="dash-kpi">
          <div className="dash-kpi__top">
            <span className="dash-kpi__icon dash-kpi__icon--indigo">
              <FileCode2 size={16} />
            </span>
            <span className="dash-kpi__pill">Library</span>
          </div>
          <span className="dash-kpi__label">Email Templates</span>
          <strong className="dash-kpi__value">{loading ? "—" : templates.length}</strong>
          <span className="dash-kpi__foot">
            {metrics.customTemplates} custom · {templates.length - metrics.customTemplates} built-in
          </span>
        </Link>

        <Link
          to="/follow-ups"
          className={`dash-kpi${dueFollowUps > 0 ? " dash-kpi--warn" : ""}`}
        >
          <div className="dash-kpi__top">
            <span className="dash-kpi__icon dash-kpi__icon--amber">
              <CalendarClock size={16} />
            </span>
            {followUpStats.overdue > 0 ? (
              <span className="dash-kpi__pill dash-kpi__pill--danger">
                {followUpStats.overdue} overdue
              </span>
            ) : followUpStats.today > 0 ? (
              <span className="dash-kpi__pill dash-kpi__pill--warn">Due today</span>
            ) : (
              <span className="dash-kpi__pill">Outreach</span>
            )}
          </div>
          <span className="dash-kpi__label">Follow-Ups Due</span>
          <strong className="dash-kpi__value">{loading ? "—" : dueFollowUps}</strong>
          <span className="dash-kpi__foot">
            {visits.length} total outreach · separate list
          </span>
        </Link>
      </section>

      {/* Primary Graphical Analytics Row */}
      <section className="dash-charts-grid" aria-label="Campaign and audience analytics">
        <article className="dash-panel">
          <div className="dash-panel__head">
            <div>
              <span className="dash-panel__kicker">Performance Trends</span>
              <h2>Email delivery activity</h2>
              <p className="dash-panel__sub">
                Sent vs failed volume across campaigns (hover bars for breakdown)
              </p>
            </div>
            <div className="dash-segmented" role="tablist" aria-label="Chart range">
              <button
                type="button"
                className={timeRange === "7d" ? "is-active" : ""}
                onClick={() => setTimeRange("7d")}
              >
                7D
              </button>
              <button
                type="button"
                className={timeRange === "30d" ? "is-active" : ""}
                onClick={() => setTimeRange("30d")}
              >
                30D
              </button>
              <button
                type="button"
                className={timeRange === "all" ? "is-active" : ""}
                onClick={() => setTimeRange("all")}
              >
                All
              </button>
            </div>
          </div>

          <EmailTrendChart points={trendData.points} hasData={trendData.hasData} />

          <div className="dash-chart-legend">
            <span className="dash-legend-item">
              <span className="dash-legend-dot" style={{ background: "#0d8a78" }} />
              <span>Delivered trend</span>
            </span>
            <span className="dash-legend-item">
              <span className="dash-legend-dot" style={{ background: "#14b8a6", opacity: 0.45 }} />
              <span>Sent volume</span>
            </span>
            <span className="dash-legend-item">
              <span className="dash-legend-dot" style={{ background: "#ef4444" }} />
              <span>Failed</span>
            </span>
          </div>
        </article>

        <article className="dash-panel">
          <div className="dash-panel__head">
            <div>
              <span className="dash-panel__kicker">Distribution</span>
              <h2>{donutMode === "delivery" ? "Delivery breakdown" : "Audience status"}</h2>
            </div>
            <div className="dash-segmented" role="tablist" aria-label="Donut metric">
              <button
                type="button"
                className={donutMode === "delivery" ? "is-active" : ""}
                onClick={() => setDonutMode("delivery")}
              >
                Delivery
              </button>
              <button
                type="button"
                className={donutMode === "audience" ? "is-active" : ""}
                onClick={() => setDonutMode("audience")}
              >
                Audience
              </button>
            </div>
          </div>

          <DonutChart
            segments={donutSegments}
            centerValue={
              donutMode === "delivery"
                ? history.length > 0
                  ? `${metrics.deliveryRate}%`
                  : "0%"
                : String(leads.length)
            }
            centerLabel={donutMode === "delivery" ? "Delivered" : "Contacts"}
          />
          <div className="dash-panel-foot" style={{ marginTop: "0.75rem" }}>
            <span>
              {unsubscribedEntries.length > 0
                ? `${unsubscribedEntries.length} opted-out contact${
                    unsubscribedEntries.length === 1 ? "" : "s"
                  } tracked`
                : "No unsubscribes recorded"}
            </span>
            <button
              type="button"
              className="dash-view-all dash-link-btn"
              onClick={() => setShowUnsubscribedModal(true)}
            >
              View unsubscribed →
            </button>
          </div>
        </article>
      </section>

      {/* Secondary Visual Breakdown Row: Contact Groups + Client Outreach Pipeline */}
      <section className="dash-mid-grid" aria-label="Audience groups and outreach pipeline">
        <article className="dash-panel">
          <div className="dash-panel__head">
            <div>
              <span className="dash-panel__kicker">Audience Segmentation</span>
              <h2>Contacts by group</h2>
            </div>
            <Link to="/contacts" className="dash-view-all">
              Manage groups →
            </Link>
          </div>

          {groupDistribution.length === 0 ? (
            <div className="dash-empty-box">
              <span className="dash-empty-box__icon">
                <Users size={16} />
              </span>
              <div className="dash-empty-box__text">
                <strong>No contact groups created yet</strong>
                <span>Organize businesses by category (Clinics, Coaching, Real Estate, etc.).</span>
              </div>
            </div>
          ) : (
            <div className="dash-hbar-list">
              {groupDistribution.slice(0, 6).map((grp, idx) => {
                const pct = leads.length > 0 ? Math.round((grp.count / leads.length) * 100) : 0;
                const color =
                  grp.name === "Ungrouped"
                    ? "#94a3b8"
                    : GROUP_COLORS[idx % GROUP_COLORS.length];
                return (
                  <div className="dash-hbar-row" key={grp.name}>
                    <div className="dash-hbar-row__top">
                      <strong>{grp.name}</strong>
                      <span>
                        {grp.count} ({pct}%)
                        {grp.name !== "Ungrouped" && grp.count > 0 && (
                          <Link
                            to={`/campaigns?tab=compose&group=${encodeURIComponent(grp.name)}`}
                            className="dash-hbar-link"
                          >
                            Email →
                          </Link>
                        )}
                      </span>
                    </div>
                    <div className="dash-hbar-track">
                      <div
                        className="dash-hbar-fill"
                        style={{ width: `${Math.max(grp.count > 0 ? 4 : 0, pct)}%`, background: color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </article>

        <article className="dash-panel">
          <div className="dash-panel__head">
            <div>
              <span className="dash-panel__kicker">Client Outreach (Separate)</span>
              <h2>Follow-up pipeline &amp; channels</h2>
            </div>
            <Link to="/follow-ups" className="dash-view-all">
              Open tracker →
            </Link>
          </div>

          <div className="dash-funnel-bar" role="img" aria-label="Outreach outcome pipeline">
            {visits.length > 0 &&
              VISIT_OUTCOMES.map((outcome) => {
                const count = followUpStats.byOutcome[outcome];
                if (count === 0) return null;
                const widthPct = (count / visits.length) * 100;
                return (
                  <div
                    key={outcome}
                    className="dash-funnel-seg"
                    title={`${outcome}: ${count}`}
                    style={{
                      width: `${widthPct}%`,
                      background: OUTCOME_COLORS[outcome],
                    }}
                  />
                );
              })}
          </div>

          <div className="dash-outcome-grid">
            {VISIT_OUTCOMES.map((outcome) => (
              <div className="dash-outcome-chip" key={outcome}>
                <span title={outcome}>
                  {outcome === "Follow-Up Needed"
                    ? "Follow-Up"
                    : outcome === "Proposal Sent"
                      ? "Proposal"
                      : outcome === "Not Interested"
                        ? "Closed"
                        : outcome}
                </span>
                <strong style={{ color: followUpStats.byOutcome[outcome] > 0 ? OUTCOME_COLORS[outcome] : "#94a3b8" }}>
                  {followUpStats.byOutcome[outcome]}
                </strong>
              </div>
            ))}
          </div>

          <div className="dash-channel-wrap">
            <small>Active communication channels</small>
            {followUpStats.channels.length === 0 ? (
              <span style={{ fontSize: "0.76rem", color: "#64748b" }}>
                Log calls, WhatsApp, email, Instagram, LinkedIn, or meetings to view channel stats.
              </span>
            ) : (
              <div className="dash-channel-pills">
                {followUpStats.channels.map((ch) => (
                  <span className="dash-channel-pill" key={ch.name}>
                    <span>{ch.name}</span>
                    <b>{ch.count}</b>
                  </span>
                ))}
              </div>
            )}
          </div>
        </article>
      </section>

      {/* Full-Width Recent Campaigns Table */}
      <section aria-label="Recent campaign deliveries">
        <article className="dash-panel">
          <div className="dash-panel__head">
            <div>
              <span className="dash-panel__kicker">Campaigns</span>
              <h2>Recent deliveries</h2>
              <p className="dash-panel__sub">
                Full delivery status for your latest email campaigns
              </p>
            </div>
            <Link to="/history" className="dash-view-all">
              View all ({history.length}) →
            </Link>
          </div>

          {history.length === 0 ? (
            <div className="dash-empty-box">
              <span className="dash-empty-box__icon">
                <Activity size={16} />
              </span>
              <div className="dash-empty-box__text">
                <strong>No campaigns launched yet</strong>
                <span>Send your first campaign to track delivery logs here.</span>
              </div>
            </div>
          ) : (
            <div className="dash-table-wrap">
              <table className="dash-table">
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Status</th>
                    <th>Delivered</th>
                    <th>Opened / Clicked</th>
                    <th>Delivery Rate</th>
                    <th>Sent On</th>
                    <th style={{ textAlign: "right" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {history.slice(0, 5).map((item) => {
                    const effectiveTotal = Math.max(0, item.total - (item.skipped || 0));
                    const deliveredCount = item.delivered || 0;
                    const pct =
                      effectiveTotal > 0
                        ? Math.round((deliveredCount / effectiveTotal) * 100)
                        : 0;
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="dash-table-title">
                            <strong title={item.campaignTitle}>{item.campaignTitle}</strong>
                            <span title={item.subject}>{item.subject || "—"}</span>
                          </div>
                        </td>
                        <td>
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
                        </td>
                        <td style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                          <strong style={{ color: "#047857" }}>{deliveredCount}</strong> / {item.total}
                          {item.failed > 0 && (
                            <span style={{ color: "#dc2626", fontSize: "0.72rem", marginLeft: "0.35rem" }}>
                              ({item.failed} bounced/failed)
                            </span>
                          )}
                        </td>
                        <td style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", fontSize: "0.78rem" }}>
                          <span style={{ color: "#0f766e", fontWeight: 600 }}>{item.opened || 0}</span>
                          <span style={{ color: "#94a3b8" }}> / </span>
                          <span style={{ color: "#4338ca", fontWeight: 600 }}>{item.clicked || 0}</span>
                        </td>
                        <td>
                          <div className="dash-table-progress">
                            <div className="dash-bar">
                              <div className="dash-bar__fill" style={{ width: `${pct}%` }} />
                            </div>
                            <span>{pct}%</span>
                          </div>
                        </td>
                        <td style={{ whiteSpace: "nowrap", color: "#64748b", fontSize: "0.78rem" }}>
                          {formatShortDate(item.date)}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            type="button"
                            className="dash-link-btn"
                            onClick={() => void handleOpenRecord(item)}
                          >
                            View report →
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </section>

      {/* Balanced 2-Column Lower Row: Upcoming Follow-Ups + Quick Launch */}
      <section className="dash-lower-grid" aria-label="Follow-ups and quick launch">
        {/* Left: Upcoming Follow-Ups */}
        <article className="dash-panel">
          <div className="dash-panel__head">
            <div>
              <span className="dash-panel__kicker">Outreach Queue</span>
              <h2>Upcoming follow-ups</h2>
            </div>
            <Link to="/follow-ups" className="dash-view-all">
              View all →
            </Link>
          </div>

          {upcomingFollowUps.length === 0 ? (
            <div className="dash-empty-box">
              <span className="dash-empty-box__icon">
                <CalendarClock size={16} />
              </span>
              <div className="dash-empty-box__text">
                <strong>No pending follow-ups</strong>
                <span>Scheduled call, email, and social reminders show up here.</span>
              </div>
            </div>
          ) : (
            <div className="dash-mini-list">
              {upcomingFollowUps.map((visit) => {
                const bucket = getFollowUpBucket(visit);
                return (
                  <Link key={visit.id} to="/follow-ups" className="dash-mini-row">
                    <div className="dash-mini-row__main">
                      <strong>{visit.businessName}</strong>
                      <span>
                        {visit.channel || "Phone Call"} · {visit.contactPerson} ·{" "}
                        {formatShortDate(visit.followUpDate)}
                      </span>
                    </div>
                    <div className="dash-mini-row__right">
                      <span
                        className={`dash-mini-row__badge ${
                          bucket === "overdue"
                            ? "dash-mini-row__badge--overdue"
                            : bucket === "today"
                              ? "dash-mini-row__badge--today"
                              : "dash-mini-row__badge--upcoming"
                        }`}
                      >
                        {bucket === "overdue"
                          ? "Overdue"
                          : bucket === "today"
                            ? "Today"
                            : "Upcoming"}
                      </span>
                      <span
                        className={`dash-mini-row__action${
                          bucket === "overdue" ? " is-urgent" : ""
                        }`}
                      >
                        Open →
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          <div className="dash-panel-foot" style={{ marginTop: "0.95rem" }}>
            <span>{visits.length} total records kept separate from campaigns</span>
            <Link to="/follow-ups" className="dash-view-all">
              + Log follow-up
            </Link>
          </div>
        </article>

        {/* Right: Tabbed Quick Launch (Templates | Recent Contacts) */}
        <article className="dash-panel">
          <div className="dash-panel__head">
            <div>
              <span className="dash-panel__kicker">Quick Launch</span>
              <h2>{quickTab === "templates" ? "Saved templates" : "Recent contacts"}</h2>
            </div>
            <div className="dash-segmented" role="tablist" aria-label="Quick launch view">
              <button
                type="button"
                className={quickTab === "templates" ? "is-active" : ""}
                onClick={() => setQuickTab("templates")}
              >
                Templates ({templates.length})
              </button>
              <button
                type="button"
                className={quickTab === "contacts" ? "is-active" : ""}
                onClick={() => setQuickTab("contacts")}
              >
                Contacts ({leads.length})
              </button>
            </div>
          </div>

          {quickTab === "templates" ? (
            templates.length === 0 ? (
              <div className="dash-empty-box">
                <span className="dash-empty-box__icon">
                  <FileCode2 size={16} />
                </span>
                <div className="dash-empty-box__text">
                  <strong>No templates yet</strong>
                  <span>
                    {isSuperAdmin
                      ? "Create an HTML template in Template Studio."
                      : "Templates assigned to your workspace by Jervix will appear here."}
                  </span>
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
                      <strong title={tpl.name}>{tpl.name}</strong>
                      <span title={tpl.subject}>{tpl.subject}</span>
                    </div>
                    <span className="dash-mini-row__action">Use →</span>
                  </Link>
                ))}
              </div>
            )
          ) : leads.length === 0 ? (
            <div className="dash-empty-box">
              <span className="dash-empty-box__icon">
                <Users size={16} />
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
                    <strong title={lead.name}>{lead.name}</strong>
                    <span title={`${lead.businessName} · ${lead.email}`}>
                      {lead.businessName} · {lead.email}
                    </span>
                  </div>
                  <span className="dash-mini-row__action">Email →</span>
                </Link>
              ))}
            </div>
          )}

          <div className="dash-panel-foot" style={{ marginTop: "0.95rem" }}>
            <span>
              {quickTab === "templates" ? (
                `${metrics.customTemplates} custom · ${templates.length - metrics.customTemplates} built-in`
              ) : (
                <>
                  {metrics.subscribed} subscribed ·{" "}
                  <button
                    type="button"
                    className="dash-link-btn dash-link-btn--rose"
                    onClick={() => setShowUnsubscribedModal(true)}
                  >
                    {unsubscribedEntries.length} unsubscribed
                  </button>
                </>
              )}
            </span>
            <Link
              to={quickTab === "templates" ? "/templates" : "/contacts"}
              className="dash-view-all"
            >
              {quickTab === "templates" ? "Open library →" : "Manage contacts →"}
            </Link>
          </div>
        </article>
      </section>
        </div>
      )}

      {activeRecord && (
        <HistoryDetailModal
          record={activeRecord}
          syncing={syncingId === activeRecord.id}
          onSync={() => void handleSyncRecord(activeRecord.id)}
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
