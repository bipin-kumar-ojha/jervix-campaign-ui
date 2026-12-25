import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Ban,
  CheckCircle2,
  Download,
  FolderKanban,
  FolderPlus,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Tag,
  Trash2,
  Upload,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import {
  applyBounceSuppression,
  createGroup,
  createLead,
  deleteGroup,
  deleteLead,
  exportBouncedContactsCsv,
  getCampaignHistory,
  getGroups,
  getLeads,
  importLeads,
  isLeadSendable,
  setLeadBounceStatus,
  updateLead,
  updateLeadGroups,
  type CampaignHistoryRecord,
  type CampaignLeadRecipient,
  type ContactGroup,
  type ImportLeadsResponse,
} from "../services/emailCampaignApi";
import {
  AddContactModal,
  AssignGroupsModal,
  EditContactModal,
  ImportCsvModal,
  ManageGroupsModal,
} from "../components/Campaigns/CampaignModals";
import {
  downloadSampleCsv,
  formatShortDate,
  parseRecipientsCsv,
  type CsvRecipientRow,
} from "../utils/csvParser";
import "./ContactsPage.scss";

const ALL_GROUPS = "__all__";
const UNGROUPED = "__ungrouped__";
type StatusFilter = "active" | "bounced" | "unsubscribed" | "all";
type GroupSort = "count" | "alpha";

const GROUP_DOT_COLORS = [
  "#0d8a78",
  "#2563eb",
  "#7c3aed",
  "#d97706",
  "#0891b2",
  "#e11d48",
  "#16a34a",
  "#4f46e5",
];

function getGroupDotColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return GROUP_DOT_COLORS[hash % GROUP_DOT_COLORS.length];
}

function getRejectionBadge(reason: string): { label: string; tone: string } {
  switch (reason) {
    case "invalid_syntax":
      return { label: "Invalid syntax", tone: "danger" };
    case "disposable_domain":
      return { label: "Disposable domain", tone: "danger" };
    case "no_mx_record":
      return { label: "No MX / Dead domain", tone: "danger" };
    case "duplicate_in_file":
      return { label: "Duplicate in file", tone: "warn" };
    case "already_exists":
      return { label: "Already exists", tone: "muted" };
    default:
      return { label: reason.replace(/_/g, " "), tone: "muted" };
  }
}

export default function ContactsPage() {
  const navigate = useNavigate();
  const [leads, setLeads] = useState<CampaignLeadRecipient[]>([]);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [activeGroup, setActiveGroup] = useState<string>(ALL_GROUPS);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [groupSearch, setGroupSearch] = useState("");
  const [groupSort, setGroupSort] = useState<GroupSort>("count");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleOnly, setRoleOnly] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [importSummary, setImportSummary] = useState<ImportLeadsResponse | null>(null);
  const [showRejectedDetails, setShowRejectedDetails] = useState(true);

  const [showAddModal, setShowAddModal] = useState(false);
  const [showGroupsModal, setShowGroupsModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [editingLead, setEditingLead] = useState<CampaignLeadRecipient | null>(null);
  const [assignTargetLead, setAssignTargetLead] = useState<CampaignLeadRecipient | null>(null);
  const [showBulkAssignModal, setShowBulkAssignModal] = useState(false);

  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 4200);
  };

  const loadContactsAndGroups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [leadList, groupList, historyList] = await Promise.all([
        getLeads(),
        getGroups(),
        getCampaignHistory().catch(() => [] as CampaignHistoryRecord[]),
      ]);
      const processedLeads = applyBounceSuppression(leadList, historyList);
      setLeads(processedLeads);

      const mergedMap = new Map<string, ContactGroup>();
      groupList.forEach((g) => mergedMap.set(g.name.toLowerCase(), g));
      processedLeads.forEach((lead) => {
        (lead.groups || []).forEach((name) => {
          const key = name.toLowerCase();
          if (!mergedMap.has(key)) {
            mergedMap.set(key, {
              id: `grp-derived-${key.replace(/\s+/g, "-")}`,
              name,
            });
          }
        });
      });
      setGroups(Array.from(mergedMap.values()));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load contacts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContactsAndGroups();
  }, [loadContactsAndGroups]);

  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    leads.forEach((lead) => {
      (lead.groups || []).forEach((name) => {
        const key = name.toLowerCase();
        counts[key] = (counts[key] || 0) + 1;
      });
    });
    return counts;
  }, [leads]);

  const visibleGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    const filteredGroups = q
      ? groups.filter((g) => g.name.toLowerCase().includes(q))
      : groups;
    return [...filteredGroups].sort((a, b) => {
      if (groupSort === "alpha") return a.name.localeCompare(b.name);
      const diff =
        (groupCounts[b.name.toLowerCase()] || 0) -
        (groupCounts[a.name.toLowerCase()] || 0);
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    });
  }, [groups, groupSearch, groupSort, groupCounts]);

  const ungroupedCount = useMemo(
    () => leads.filter((l) => !l.groups || l.groups.length === 0).length,
    [leads]
  );

  const scopedLeads = useMemo(() => {
    return leads.filter((l) => {
      if (activeGroup === ALL_GROUPS) return true;
      if (activeGroup === UNGROUPED) return !l.groups || l.groups.length === 0;
      return (l.groups || []).some(
        (g) => g.toLowerCase() === activeGroup.toLowerCase()
      );
    });
  }, [leads, activeGroup]);

  const scopedActiveCount = useMemo(
    () => scopedLeads.filter((l) => isLeadSendable(l)).length,
    [scopedLeads]
  );

  const scopedBouncedLeads = useMemo(
    () => scopedLeads.filter((l) => Boolean(l.bounced)),
    [scopedLeads]
  );

  const scopedUnsubscribedCount = useMemo(
    () => scopedLeads.filter((l) => Boolean(l.unsubscribed) && !l.bounced).length,
    [scopedLeads]
  );

  const scopedRoleCount = useMemo(
    () => scopedLeads.filter((l) => Boolean(l.isRoleAddress)).length,
    [scopedLeads]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedLeads.filter((l) => {
      const matchesStatus =
        statusFilter === "all"
          ? true
          : statusFilter === "bounced"
            ? Boolean(l.bounced)
            : statusFilter === "unsubscribed"
              ? Boolean(l.unsubscribed) && !l.bounced
              : isLeadSendable(l);
      const matchesRole = !roleOnly || Boolean(l.isRoleAddress);
      const matchesSearch =
        !q ||
        l.name.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q) ||
        l.businessName.toLowerCase().includes(q) ||
        l.source.toLowerCase().includes(q) ||
        (l.bounceReason || "").toLowerCase().includes(q) ||
        (l.website || "").toLowerCase().includes(q) ||
        (l.phone || "").toLowerCase().includes(q) ||
        (l.location || "").toLowerCase().includes(q) ||
        (l.category || "").toLowerCase().includes(q) ||
        (q === "role" && Boolean(l.isRoleAddress)) ||
        (l.groups || []).some((g) => g.toLowerCase().includes(q));
      return matchesStatus && matchesRole && matchesSearch;
    });
  }, [scopedLeads, statusFilter, roleOnly, search]);

  const selectableFiltered = useMemo(
    () => filtered.filter((l) => isLeadSendable(l)),
    [filtered]
  );

  const activeGroupSubscribedCount = useMemo(() => {
    if (activeGroup === ALL_GROUPS || activeGroup === UNGROUPED) return 0;
    return leads.filter(
      (l) =>
        isLeadSendable(l) &&
        (l.groups || []).some((g) => g.toLowerCase() === activeGroup.toLowerCase())
    ).length;
  }, [leads, activeGroup]);

  const activeCount = useMemo(
    () => leads.filter((l) => isLeadSendable(l)).length,
    [leads]
  );

  const bouncedLeads = useMemo(
    () => leads.filter((l) => Boolean(l.bounced)),
    [leads]
  );

  const unsubscribedCount = useMemo(
    () => leads.filter((l) => Boolean(l.unsubscribed) && !l.bounced).length,
    [leads]
  );

  const allSelected =
    selectableFiltered.length > 0 &&
    selectableFiltered.every((l) => selectedIds.includes(l.id));

  const toggleOne = (id: string) => {
    const target = leads.find((l) => l.id === id);
    if (!target || !isLeadSendable(target)) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleAll = () => {
    const ids = selectableFiltered.map((l) => l.id);
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const handleToggleBounce = async (lead: CampaignLeadRecipient, bounced: boolean) => {
    const updated = await setLeadBounceStatus(
      lead,
      bounced,
      bounced ? "Manually marked invalid / bounced" : undefined
    );
    setLeads((prev) => prev.map((item) => (item.id === lead.id ? updated : item)));
    if (bounced) {
      setSelectedIds((prev) => prev.filter((id) => id !== lead.id));
    }
    showToast(
      bounced
        ? `${lead.email} moved to Bounced / Failed (excluded from future sends).`
        : `${lead.email} restored to Active contacts.`
    );
  };

  const ensureGroupExists = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      if (groups.some((g) => g.name.toLowerCase() === trimmed.toLowerCase())) {
        return;
      }
      const created = await createGroup({ name: trimmed });
      setGroups((prev) =>
        prev.some((g) => g.name.toLowerCase() === created.name.toLowerCase())
          ? prev
          : [...prev, created]
      );
    },
    [groups]
  );

  const handleQuickCreateSearchedGroup = async () => {
    const clean = groupSearch.trim();
    if (!clean) return;
    await handleCreateGroups([clean]);
    setGroupSearch("");
    setActiveGroup(clean);
  };

  const handleCreateGroups = async (names: string[]) => {
    let added = 0;
    const newlyCreated: ContactGroup[] = [];
    const existingLower = new Set(groups.map((g) => g.name.toLowerCase()));

    for (const rawName of names) {
      const clean = rawName.trim();
      if (!clean || existingLower.has(clean.toLowerCase())) continue;
      const created = await createGroup({ name: clean });
      existingLower.add(created.name.toLowerCase());
      newlyCreated.push(created);
      added += 1;
    }

    if (newlyCreated.length > 0) {
      setGroups((prev) => [...prev, ...newlyCreated]);
      showToast(
        `Created ${added} group${added === 1 ? "" : "s"}: ${newlyCreated
          .map((g) => g.name)
          .join(", ")}.`
      );
    }
  };

  const handleDeleteGroup = async (group: ContactGroup) => {
    await deleteGroup(group);
    setGroups((prev) => prev.filter((g) => g.id !== group.id));
    setLeads((prev) =>
      prev.map((l) => ({
        ...l,
        groups: (l.groups || []).filter(
          (g) => g.toLowerCase() !== group.name.toLowerCase()
        ),
      }))
    );
    if (activeGroup.toLowerCase() === group.name.toLowerCase()) {
      setActiveGroup(ALL_GROUPS);
    }
    showToast(`Deleted group "${group.name}".`);
  };

  const handleAddContact = async (payload: {
    name: string;
    email: string;
    businessName: string;
    source: string;
    groups: string[];
    website?: string;
    phone?: string;
    location?: string;
    category?: string;
  }) => {
    setSaving(true);
    try {
      const created = await createLead(payload);
      setLeads((prev) => [created, ...prev]);
      setShowAddModal(false);
      showToast(
        `Added "${created.name}"${
          created.groups.length > 0 ? ` to ${created.groups.join(", ")}` : ""
        }.`
      );
    } catch (err) {
      // Re-throw so AddContactModal displays backend 400 validation errors without closing
      throw err instanceof Error ? err : new Error("Could not add contact.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEditedLead = async (payload: {
    name: string;
    businessName: string;
    source: string;
    groups: string[];
    website?: string;
    phone?: string;
    location?: string;
    category?: string;
  }) => {
    if (!editingLead) return;
    setSaving(true);
    try {
      const updated = await updateLead(editingLead, payload);
      setLeads((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setEditingLead(null);
      showToast(`Updated details for "${updated.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update contact details.");
    } finally {
      setSaving(false);
    }
  };

  const handleAssignSingleLead = async (selectedGroups: string[]) => {
    if (!assignTargetLead) return;
    setSaving(true);
    try {
      const updated = await updateLeadGroups(assignTargetLead, selectedGroups);
      setLeads((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setAssignTargetLead(null);
      showToast(`Updated groups for "${updated.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update groups.");
    } finally {
      setSaving(false);
    }
  };

  const handleBulkAssignGroups = async (selectedGroups: string[]) => {
    if (selectedIds.length === 0) return;
    setSaving(true);
    try {
      const targets = leads.filter((l) => selectedIds.includes(l.id));
      const updatedMap = new Map<string, CampaignLeadRecipient>();
      for (const lead of targets) {
        const merged = Array.from(new Set([...(lead.groups || []), ...selectedGroups]));
        const updated = await updateLeadGroups(lead, merged);
        updatedMap.set(updated.id, updated);
      }
      setLeads((prev) => prev.map((item) => updatedMap.get(item.id) || item));
      setShowBulkAssignModal(false);
      showToast(
        `Assigned ${selectedGroups.join(", ") || "no groups"} to ${targets.length} contact${
          targets.length === 1 ? "" : "s"
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign groups.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (lead: CampaignLeadRecipient) => {
    setDeletingId(lead.id);
    try {
      await deleteLead(lead.id);
      setLeads((prev) => prev.filter((item) => item.id !== lead.id));
      setSelectedIds((prev) => prev.filter((id) => id !== lead.id));
      showToast(`Removed "${lead.email}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete contact.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleImportCsv = async (payload: {
    csvText: string;
    fileName: string;
    assignedGroups: string[];
    rows?: CsvRecipientRow[];
    skippedDuplicates?: Array<{ email: string; detail: string }>;
  }) => {
    const incomingRows = payload.rows ?? parseRecipientsCsv(payload.csvText);
    const localExistingDupes = (payload.skippedDuplicates || []).map((item) => ({
      email: item.email,
      reason: "already_exists" as const,
      detail: item.detail,
    }));

    // Double-check against current state in case caller didn't pre-filter
    const existingMap = new Map(leads.map((l) => [l.email.toLowerCase(), l]));
    const rowsToSend: CsvRecipientRow[] = [];
    for (const row of incomingRows) {
      const existing = existingMap.get(row.email.trim().toLowerCase());
      if (existing) {
        const groupNote =
          existing.groups && existing.groups.length > 0
            ? `Group: ${existing.groups.join(", ")}`
            : "Ungrouped";
        localExistingDupes.push({
          email: row.email,
          reason: "already_exists",
          detail: `Already saved (${existing.businessName && existing.businessName !== "—" ? `${existing.businessName} · ` : ""}${groupNote})`,
        });
      } else {
        rowsToSend.push(row);
      }
    }

    if (rowsToSend.length === 0) {
      if (localExistingDupes.length > 0) {
        setImportSummary({
          success: true,
          totalReceived: localExistingDupes.length,
          importedCount: 0,
          rejectedCount: localExistingDupes.length,
          rejectedPreview: localExistingDupes.slice(0, 200),
          rejectedTruncated: localExistingDupes.length > 200,
          data: [],
        });
        setShowRejectedDetails(true);
        setShowImportModal(false);
        showToast(
          `No new contacts imported — ${localExistingDupes.length} email${
            localExistingDupes.length === 1 ? " already exists" : "s already exist"
          }.`
        );
      } else {
        setError("No rows found in the CSV.");
      }
      return;
    }

    setImporting(true);
    setError(null);
    try {
      const allGroupNames = new Set<string>(payload.assignedGroups);
      rowsToSend.forEach((r) => r.groups.forEach((g) => allGroupNames.add(g)));
      for (const groupName of allGroupNames) {
        await ensureGroupExists(groupName);
      }

      const batchPayload = rowsToSend.map((row) => ({
        name: row.name,
        email: row.email,
        businessName: row.businessName,
        source: "CSV Import",
        groups: Array.from(new Set([...payload.assignedGroups, ...row.groups])),
        website: row.website,
        phone: row.phone,
        location: row.location,
        category: row.category,
      }));

      const res = await importLeads(batchPayload);
      const mergedRejected = [...localExistingDupes, ...res.rejectedPreview];
      const mergedRejectedCount = localExistingDupes.length + res.rejectedCount;
      setImportSummary({
        ...res,
        totalReceived: res.totalReceived + localExistingDupes.length,
        rejectedCount: mergedRejectedCount,
        rejectedPreview: mergedRejected.slice(0, 200),
        rejectedTruncated: res.rejectedTruncated || mergedRejected.length > 200,
      });
      setShowRejectedDetails(mergedRejectedCount > 0);

      if (res.data.length > 0) {
        setLeads((prev) => {
          const existingEmails = new Set(res.data.map((l) => l.email.toLowerCase()));
          const kept = prev.filter((l) => !existingEmails.has(l.email.toLowerCase()));
          return [...res.data, ...kept];
        });
      }

      setShowImportModal(false);
      showToast(
        `Imported ${res.importedCount} new contact${
          res.importedCount === 1 ? "" : "s"
        }${mergedRejectedCount > 0 ? ` (${mergedRejectedCount} skipped)` : ""}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk CSV import failed.");
    } finally {
      setImporting(false);
    }
  };

  const handleSendCampaignToSelected = () => {
    if (selectedIds.length > 0) {
      navigate(
        `/campaigns?tab=compose&leads=${encodeURIComponent(selectedIds.join(","))}`
      );
      return;
    }
    if (activeGroup !== ALL_GROUPS && activeGroup !== UNGROUPED) {
      navigate(
        `/campaigns?tab=compose&group=${encodeURIComponent(activeGroup)}`
      );
      return;
    }
    navigate("/campaigns?tab=compose");
  };

  const defaultModalGroups =
    activeGroup !== ALL_GROUPS && activeGroup !== UNGROUPED ? [activeGroup] : [];

  const activeGroupLabel =
    activeGroup === ALL_GROUPS
      ? "All Contacts"
      : activeGroup === UNGROUPED
        ? "Ungrouped Contacts"
        : activeGroup;

  return (
    <main className="ct-page">
      {/* Open Ambient Header */}
      <section className="ec-hero">
        <div className="ec-shell">
          <div className="ec-hero__top">
            <div className="ec-hero__copy">
              <span className="ec-hero__pill">
                <span className="ec-hero__dot" />
                Audience Directory
              </span>
              <h1>
                Contacts &amp; <span>Groups</span>
              </h1>
              <p>
                Find any group in seconds, keep bounced emails separated automatically,
                and launch targeted campaigns in one click.
              </p>
            </div>
            <div className="ec-hero__actions">
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={downloadSampleCsv}
              >
                <Download size={14} />
                <span>Sample CSV</span>
              </button>
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={() => setShowGroupsModal(true)}
              >
                <FolderKanban size={14} />
                <span>Manage Groups</span>
              </button>
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={() => setShowImportModal(true)}
              >
                <Upload size={14} />
                <span>Import CSV</span>
              </button>
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--primary"
                onClick={() => setShowAddModal(true)}
              >
                <Plus size={14} />
                <span>Add Contact</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {toast && (
        <div
          className="ec-banner ec-banner--success"
          role="status"
          style={{
            width: "min(calc(100% - clamp(1.25rem, 3.6vw, 3rem)), 1380px)",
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
            width: "min(calc(100% - clamp(1.25rem, 3.6vw, 3rem)), 1380px)",
            margin: "1rem auto 0",
          }}
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {/* 4 Compact Clickable KPI Cards */}
      <section className="ct-kpi-grid" aria-label="Audience summary">
        <button
          type="button"
          className={`ct-kpi${statusFilter === "active" ? " is-selected" : ""}`}
          onClick={() => {
            setStatusFilter("active");
            setSelectedIds([]);
          }}
        >
          <div className="ct-kpi__top">
            <span className="ct-kpi__icon">
              <CheckCircle2 size={15} />
            </span>
            <span className="ct-kpi__tag">Sendable</span>
          </div>
          <span className="ct-kpi__label">Active Contacts</span>
          <strong className="ct-kpi__value">{loading ? "—" : activeCount}</strong>
          <span className="ct-kpi__caption">Ready for campaigns</span>
        </button>

        <button
          type="button"
          className={`ct-kpi ct-kpi--rose${statusFilter === "bounced" ? " is-selected" : ""}`}
          onClick={() => {
            setStatusFilter("bounced");
            setSelectedIds([]);
          }}
        >
          <div className="ct-kpi__top">
            <span className="ct-kpi__icon ct-kpi__icon--rose">
              <Ban size={15} />
            </span>
            {bouncedLeads.length > 0 ? (
              <span className="ct-kpi__tag ct-kpi__tag--danger">Auto-skipped</span>
            ) : (
              <span className="ct-kpi__tag">Clean</span>
            )}
          </div>
          <span className="ct-kpi__label">Bounced / Failed</span>
          <strong className="ct-kpi__value">{loading ? "—" : bouncedLeads.length}</strong>
          <span className="ct-kpi__caption">Protected from re-sending</span>
        </button>

        <button
          type="button"
          className={`ct-kpi ct-kpi--slate${statusFilter === "unsubscribed" ? " is-selected" : ""}`}
          onClick={() => {
            setStatusFilter("unsubscribed");
            setSelectedIds([]);
          }}
        >
          <div className="ct-kpi__top">
            <span className="ct-kpi__icon ct-kpi__icon--slate">
              <UserMinus size={15} />
            </span>
            <span className="ct-kpi__tag">Opted out</span>
          </div>
          <span className="ct-kpi__label">Unsubscribed</span>
          <strong className="ct-kpi__value">{loading ? "—" : unsubscribedCount}</strong>
          <span className="ct-kpi__caption">Excluded automatically</span>
        </button>

        <button
          type="button"
          className="ct-kpi"
          onClick={() => setShowGroupsModal(true)}
        >
          <div className="ct-kpi__top">
            <span className="ct-kpi__icon ct-kpi__icon--blue">
              <FolderKanban size={15} />
            </span>
            <span className="ct-kpi__tag">Manage</span>
          </div>
          <span className="ct-kpi__label">Total Groups</span>
          <strong className="ct-kpi__value">{loading ? "—" : groups.length}</strong>
          <span className="ct-kpi__caption">
            {ungroupedCount > 0 ? `${ungroupedCount} ungrouped` : "All contacts organized"}
          </span>
        </button>
      </section>

      {/* Bulk Import Validation Summary Panel */}
      {importSummary && (
        <div className="ct-shell" style={{ marginTop: "0.9rem" }}>
          <section className="ct-import-summary" aria-label="CSV import summary">
            <div className="ct-import-summary__head">
              <div>
                <strong>CSV Import Summary</strong>
                <div className="ct-import-summary__stats">
                  <span className="ct-imp-stat">
                    Received: <strong>{importSummary.totalReceived}</strong>
                  </span>
                  <span className="ct-imp-stat ct-imp-stat--ok">
                    Imported: <strong>{importSummary.importedCount}</strong>
                  </span>
                  <span
                    className={`ct-imp-stat${
                      importSummary.rejectedCount > 0 ? " ct-imp-stat--bad" : ""
                    }`}
                  >
                    Skipped / Rejected: <strong>{importSummary.rejectedCount}</strong>
                  </span>
                </div>
              </div>
              <div style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                {importSummary.rejectedPreview.length > 0 && (
                  <button
                    type="button"
                    className="ec-btn ec-btn--ghost ec-btn--sm"
                    onClick={() => setShowRejectedDetails((prev) => !prev)}
                  >
                    {showRejectedDetails ? "Hide skipped list" : "Show skipped list"}
                  </button>
                )}
                <button
                  type="button"
                  className="ct-icon-btn"
                  onClick={() => setImportSummary(null)}
                  aria-label="Dismiss import summary"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            {showRejectedDetails && importSummary.rejectedPreview.length > 0 && (
              <div className="ct-import-summary__body">
                {importSummary.rejectedTruncated && (
                  <p className="ct-import-summary__note">
                    Showing first 200 of {importSummary.rejectedCount} skipped emails.
                  </p>
                )}
                <div className="ct-import-summary__table-wrap">
                  <table className="ct-import-summary__table">
                    <thead>
                      <tr>
                        <th>Email</th>
                        <th>Reason</th>
                        <th>Detail</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importSummary.rejectedPreview.map((rej, idx) => {
                        const badge = getRejectionBadge(rej.reason);
                        return (
                          <tr key={`${rej.email}-${idx}`}>
                            <td style={{ fontWeight: 600 }}>{rej.email}</td>
                            <td>
                              <span className={`ct-rej-pill ct-rej-pill--${badge.tone}`}>
                                {badge.label}
                              </span>
                            </td>
                            <td>
                              {rej.detail}
                              {rej.dnsCode && (
                                <span className="ct-dns-code">{rej.dnsCode}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* 2-Pane Scalable SaaS Workspace */}
      <div className="ct-shell">
        {/* Mobile Group Switcher */}
        <div className="ct-mobile-groups">
          <select
            value={activeGroup}
            onChange={(e) => {
              setActiveGroup(e.target.value);
              setSelectedIds([]);
            }}
            aria-label="Choose contact group"
          >
            <option value={ALL_GROUPS}>All Contacts ({leads.length})</option>
            {ungroupedCount > 0 && (
              <option value={UNGROUPED}>Ungrouped ({ungroupedCount})</option>
            )}
            {visibleGroups.map((g) => (
              <option key={g.id} value={g.name}>
                {g.name} ({groupCounts[g.name.toLowerCase()] || 0})
              </option>
            ))}
          </select>
          <button
            type="button"
            className="ec-btn ec-btn--secondary ec-btn--sm"
            onClick={() => setShowGroupsModal(true)}
            title="Create or manage groups"
          >
            <FolderPlus size={14} />
          </button>
        </div>

        <div className="ct-workspace">
          {/* LEFT PANE: Searchable Groups Directory */}
          <aside className="ct-sidebar" aria-label="Contact groups directory">
            <div className="ct-sidebar__head">
              <div className="ct-sidebar__title">
                <h2>Groups</h2>
                <span className="ct-sidebar__total">{groups.length}</span>
              </div>
              <button
                type="button"
                className="ct-sidebar__add"
                onClick={() => setShowGroupsModal(true)}
              >
                <Plus size={12} />
                <span>New</span>
              </button>
            </div>

            <div className="ct-sidebar__search-box">
              <div className="ct-sidebar__search">
                <Search size={13} />
                <input
                  type="search"
                  placeholder="Find any group..."
                  value={groupSearch}
                  onChange={(e) => setGroupSearch(e.target.value)}
                  aria-label="Search groups"
                />
                {groupSearch && (
                  <button
                    type="button"
                    onClick={() => setGroupSearch("")}
                    style={{
                      background: "transparent",
                      border: 0,
                      color: "#94a3b8",
                      cursor: "pointer",
                      display: "inline-flex",
                      padding: 0,
                    }}
                    aria-label="Clear group search"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
              <button
                type="button"
                className="ct-sort-btn"
                onClick={() => setGroupSort((s) => (s === "count" ? "alpha" : "count"))}
                title={groupSort === "count" ? "Sort A–Z" : "Sort by contact count"}
              >
                {groupSort === "count" ? "Most" : "A–Z"}
              </button>
            </div>

            <div className="ct-sidebar__pinned">
              <button
                type="button"
                className={`ct-grp-row${activeGroup === ALL_GROUPS ? " is-active" : ""}`}
                onClick={() => {
                  setActiveGroup(ALL_GROUPS);
                  setSelectedIds([]);
                }}
              >
                <Users size={14} style={{ flexShrink: 0, opacity: 0.78 }} />
                <span className="ct-grp-row__name">All Contacts</span>
                <span className="ct-grp-row__count">{leads.length}</span>
              </button>

              {ungroupedCount > 0 && (
                <button
                  type="button"
                  className={`ct-grp-row${activeGroup === UNGROUPED ? " is-active" : ""}`}
                  onClick={() => {
                    setActiveGroup(UNGROUPED);
                    setSelectedIds([]);
                  }}
                >
                  <span
                    className="ct-grp-row__dot"
                    style={{ background: "#94a3b8" }}
                  />
                  <span className="ct-grp-row__name">Ungrouped</span>
                  <span className="ct-grp-row__count">{ungroupedCount}</span>
                </button>
              )}
            </div>

            <div className="ct-sidebar__section-label">
              {groupSearch.trim()
                ? `Matching (${visibleGroups.length})`
                : "Your Groups"}
            </div>

            <div className="ct-sidebar__list">
              {visibleGroups.length === 0 ? (
                <div className="ct-sidebar__empty">
                  <span>
                    {groupSearch.trim()
                      ? `No group matches "${groupSearch.trim()}"`
                      : "No groups created yet."}
                  </span>
                  {groupSearch.trim() && (
                    <button
                      type="button"
                      className="ec-btn ec-btn--secondary ec-btn--sm"
                      onClick={() => void handleQuickCreateSearchedGroup()}
                    >
                      <Plus size={12} />
                      <span>Create &ldquo;{groupSearch.trim()}&rdquo;</span>
                    </button>
                  )}
                </div>
              ) : (
                visibleGroups.map((grp) => {
                  const count = groupCounts[grp.name.toLowerCase()] || 0;
                  const active =
                    activeGroup.toLowerCase() === grp.name.toLowerCase();
                  return (
                    <div
                      key={grp.id}
                      role="button"
                      tabIndex={0}
                      className={`ct-grp-row${active ? " is-active" : ""}`}
                      onClick={() => {
                        setActiveGroup(grp.name);
                        setSelectedIds([]);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setActiveGroup(grp.name);
                          setSelectedIds([]);
                        }
                      }}
                      title={grp.name}
                    >
                      <span
                        className="ct-grp-row__dot"
                        style={{ background: getGroupDotColor(grp.name) }}
                      />
                      <span className="ct-grp-row__name">{grp.name}</span>
                      <span className="ct-grp-row__right">
                        <button
                          type="button"
                          className="ct-grp-row__send"
                          title={`Send email to ${grp.name}`}
                          aria-label={`Send email to ${grp.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(
                              `/campaigns?tab=compose&group=${encodeURIComponent(grp.name)}`
                            );
                          }}
                        >
                          <Send size={10} />
                        </button>
                        <span className="ct-grp-row__count">{count}</span>
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* RIGHT PANE: Clean Structured Contacts Workspace */}
          <section className="ct-main">
            <div className="ct-main__head">
              <div className="ct-main__heading">
                <span className="ct-main__kicker">
                  {statusFilter === "bounced"
                    ? "Separated · Auto-Skipped On Send"
                    : statusFilter === "unsubscribed"
                      ? "Opted Out · Auto-Skipped On Send"
                      : activeGroup === ALL_GROUPS
                        ? "Full Audience"
                        : activeGroup === UNGROUPED
                          ? "Needs Group Assignment"
                          : "Selected Group"}
                </span>
                <h2>
                  <span>{activeGroupLabel}</span>
                  <span className="ct-main__count-pill">{filtered.length}</span>
                </h2>
              </div>

              <div className="ct-main__head-actions">
                {statusFilter === "bounced" && scopedBouncedLeads.length > 0 && (
                  <button
                    type="button"
                    className="ec-btn ec-btn--ghost ec-btn--sm"
                    onClick={() => exportBouncedContactsCsv(scopedBouncedLeads)}
                  >
                    <Download size={13} />
                    <span>Export Bounced CSV</span>
                  </button>
                )}

                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    className="ec-btn ec-btn--secondary ec-btn--sm"
                    onClick={() => setShowBulkAssignModal(true)}
                  >
                    <Tag size={13} />
                    <span>Assign Group ({selectedIds.length})</span>
                  </button>
                )}

                <button
                  type="button"
                  className="ec-btn ec-btn--primary ec-btn--sm"
                  onClick={handleSendCampaignToSelected}
                >
                  <Send size={13} />
                  <span>
                    {selectedIds.length > 0
                      ? `Email Selected (${selectedIds.length})`
                      : activeGroup !== ALL_GROUPS && activeGroup !== UNGROUPED
                        ? `Email "${activeGroup}" (${activeGroupSubscribedCount})`
                        : "Compose Campaign"}
                  </span>
                </button>
              </div>
            </div>

            <div className="ct-toolbar">
              <div
                className="ct-status-tabs"
                role="tablist"
                aria-label="Filter contacts by status"
              >
                <button
                  type="button"
                  className={`ct-status-tab${statusFilter === "active" ? " is-active" : ""}`}
                  onClick={() => {
                    setStatusFilter("active");
                    setSelectedIds([]);
                  }}
                >
                  <span>Active</span>
                  <span className="ct-status-tab__count">{scopedActiveCount}</span>
                </button>
                <button
                  type="button"
                  className={`ct-status-tab ct-status-tab--danger${
                    statusFilter === "bounced" ? " is-active" : ""
                  }`}
                  onClick={() => {
                    setStatusFilter("bounced");
                    setSelectedIds([]);
                  }}
                >
                  <span>Bounced</span>
                  <span className="ct-status-tab__count">{scopedBouncedLeads.length}</span>
                </button>
                <button
                  type="button"
                  className={`ct-status-tab${
                    statusFilter === "unsubscribed" ? " is-active" : ""
                  }`}
                  onClick={() => {
                    setStatusFilter("unsubscribed");
                    setSelectedIds([]);
                  }}
                >
                  <span>Unsubscribed</span>
                  <span className="ct-status-tab__count">{scopedUnsubscribedCount}</span>
                </button>
                <button
                  type="button"
                  className={`ct-status-tab${statusFilter === "all" ? " is-active" : ""}`}
                  onClick={() => setStatusFilter("all")}
                >
                  <span>All</span>
                  <span className="ct-status-tab__count">{scopedLeads.length}</span>
                </button>
              </div>

              <div className="ct-search-controls">
                {scopedRoleCount > 0 && (
                  <button
                    type="button"
                    className={`ct-role-filter${roleOnly ? " is-active" : ""}`}
                    onClick={() => setRoleOnly((prev) => !prev)}
                    title="Filter role-based inboxes (e.g. info@, care@, sales@)"
                  >
                    Role ({scopedRoleCount})
                  </button>
                )}
                <div className="ct-search-wrap">
                  <Search size={14} />
                  <input
                    type="search"
                    placeholder="Search name, email, business, phone..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    aria-label="Search contacts"
                  />
                </div>
                <button
                  type="button"
                  className="ct-icon-btn"
                  onClick={() => void loadContactsAndGroups()}
                  title="Refresh contacts"
                  aria-label="Refresh contacts"
                >
                  <RefreshCw size={14} />
                </button>
              </div>
            </div>

            {selectableFiltered.length > 0 && (
              <div className="ct-select-bar">
                <label className="ec-check-label">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} />
                  <span>
                    Select all active in view ({selectableFiltered.length})
                  </span>
                </label>
                {selectedIds.length > 0 && (
                  <div className="ct-select-bar__right">
                    <span style={{ fontSize: "0.75rem", color: "#0d8a78", fontWeight: 650 }}>
                      {selectedIds.length} selected
                    </span>
                    <button
                      type="button"
                      className="ec-text-btn"
                      onClick={() => setSelectedIds([])}
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>
            )}

            {loading ? (
              <div className="ct-skel-list" aria-busy="true">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div className="ct-skel" key={i} />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="ct-empty">
                <span className="ct-empty__icon">
                  <Users size={21} />
                </span>
                <h3>No contacts in this view</h3>
                <p>
                  {search.trim()
                    ? "Try clearing your search or switching groups."
                    : statusFilter === "bounced"
                      ? "Great news — no bounced or failed contacts here."
                      : statusFilter === "unsubscribed"
                        ? "No unsubscribed contacts in this group."
                        : "Add a contact or import a CSV to populate this group."}
                </p>
                {statusFilter === "active" && !search.trim() && (
                  <button
                    type="button"
                    className="ec-btn ec-btn--primary ec-btn--sm"
                    style={{ marginTop: "0.35rem" }}
                    onClick={() => setShowAddModal(true)}
                  >
                    <Plus size={13} />
                    <span>Add Contact</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="ct-table-wrap">
                <table className="ct-table">
                  <thead>
                    <tr>
                      <th className="ct-col-check" aria-label="Select" />
                      <th>Contact</th>
                      <th>Email</th>
                      <th>Business</th>
                      <th>Groups</th>
                      <th>Status</th>
                      <th>Added</th>
                      <th style={{ textAlign: "right" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((lead) => {
                      const sendable = isLeadSendable(lead);
                      const checked = sendable && selectedIds.includes(lead.id);
                      const leadGroups = lead.groups || [];
                      const shownGroups = leadGroups.slice(0, 2);
                      const extraGroupsCount = Math.max(0, leadGroups.length - 2);

                      return (
                        <tr
                          key={lead.id}
                          className={`${checked ? "is-selected" : ""}${
                            !sendable ? " is-suppressed" : ""
                          }`}
                          onClick={() => sendable && toggleOne(lead.id)}
                        >
                          <td
                            className="ct-col-check"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!sendable}
                              onChange={() => toggleOne(lead.id)}
                              aria-label={`Select ${lead.email}`}
                            />
                          </td>
                          <td>
                            <div className="ct-cell-stack">
                              <strong>{lead.name}</strong>
                              {lead.phone && <small>{lead.phone}</small>}
                            </div>
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <span>{lead.email}</span>
                            {lead.isRoleAddress && (
                              <span
                                className="ct-role-pill"
                                title="Role-based inbox (e.g. info@, care@, sales@) — higher bounce risk if unverified"
                              >
                                Role
                              </span>
                            )}
                          </td>
                          <td>
                            <div className="ct-cell-stack">
                              <strong>{lead.businessName}</strong>
                              {(lead.category || lead.location || lead.website) && (
                                <small>
                                  {[lead.category, lead.location].filter(Boolean).join(" · ")}
                                  {(lead.category || lead.location) && lead.website ? " · " : ""}
                                  {lead.website && (
                                    <a
                                      href={
                                        /^https?:\/\//i.test(lead.website)
                                          ? lead.website
                                          : `https://${lead.website}`
                                      }
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {lead.website.replace(/^https?:\/\//i, "").replace(/\/$/, "")}
                                    </a>
                                  )}
                                </small>
                              )}
                            </div>
                          </td>
                          <td onClick={(e) => e.stopPropagation()}>
                            <div className="ct-groups-inline">
                              {shownGroups.length > 0 ? (
                                <>
                                  {shownGroups.map((grpName) => (
                                    <span key={grpName} className="ec-group-tag">
                                      {grpName}
                                    </span>
                                  ))}
                                  {extraGroupsCount > 0 && (
                                    <span
                                      className="ct-group-more"
                                      title={leadGroups.slice(2).join(", ")}
                                    >
                                      +{extraGroupsCount}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="ec-group-tag ec-group-tag--muted">
                                  Ungrouped
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            {lead.bounced ? (
                              <div>
                                <span
                                  className="ct-status-dot-pill ct-status-dot-pill--bounced"
                                  title={lead.bounceReason || "Bounced / Failed email"}
                                >
                                  {lead.bounceStatus || "Bounced"}
                                </span>
                                {lead.bounceReason && (
                                  <span
                                    className="ct-bounce-reason"
                                    title={lead.bounceReason}
                                  >
                                    {lead.bounceReason}
                                  </span>
                                )}
                              </div>
                            ) : lead.unsubscribed ? (
                              <span className="ct-status-dot-pill ct-status-dot-pill--unsub">
                                Unsubscribed
                              </span>
                            ) : (
                              <span className="ct-status-dot-pill ct-status-dot-pill--active">
                                Active
                              </span>
                            )}
                          </td>
                          <td style={{ color: "#64748b", whiteSpace: "nowrap" }}>
                            {formatShortDate(
                              lead.bounced ? lead.bouncedAt || lead.createdAt : lead.createdAt
                            )}
                          </td>
                          <td
                            style={{ textAlign: "right" }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="ct-row-actions">
                              {lead.bounced ? (
                                <button
                                  type="button"
                                  className="ec-btn ec-btn--ghost ec-btn--sm"
                                  onClick={() => void handleToggleBounce(lead, false)}
                                  title="Restore contact to Active list"
                                >
                                  <RotateCcw size={12} />
                                  <span>Restore</span>
                                </button>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="ec-btn ec-btn--ghost ec-btn--icon"
                                    onClick={() => setEditingLead(lead)}
                                    title="Edit business details"
                                    aria-label={`Edit details for ${lead.email}`}
                                  >
                                    <Pencil size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    className="ec-btn ec-btn--ghost ec-btn--icon"
                                    onClick={() => setAssignTargetLead(lead)}
                                    title="Edit groups"
                                    aria-label={`Edit groups for ${lead.email}`}
                                  >
                                    <Tag size={13} />
                                  </button>
                                  {!lead.unsubscribed && (
                                    <button
                                      type="button"
                                      className="ec-btn ec-btn--ghost ec-btn--icon"
                                      onClick={() => void handleToggleBounce(lead, true)}
                                      title="Move to Bounced / Failed list"
                                      aria-label={`Mark ${lead.email} as bounced`}
                                    >
                                      <Ban size={13} />
                                    </button>
                                  )}
                                </>
                              )}
                              <button
                                type="button"
                                className="ec-btn ec-btn--danger ec-btn--icon"
                                disabled={deletingId === lead.id}
                                onClick={() => void handleDelete(lead)}
                                aria-label={`Delete ${lead.email}`}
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
      </div>

      {showAddModal && (
        <AddContactModal
          saving={saving}
          groups={groups}
          defaultGroups={defaultModalGroups}
          onClose={() => setShowAddModal(false)}
          onCreateGroupInline={ensureGroupExists}
          onConfirm={handleAddContact}
        />
      )}

      {showGroupsModal && (
        <ManageGroupsModal
          groups={groups}
          groupCounts={groupCounts}
          onClose={() => setShowGroupsModal(false)}
          onCreateGroups={handleCreateGroups}
          onDeleteGroup={handleDeleteGroup}
        />
      )}

      {editingLead && (
        <EditContactModal
          lead={editingLead}
          groups={groups}
          saving={saving}
          onClose={() => setEditingLead(null)}
          onCreateGroupInline={ensureGroupExists}
          onConfirm={handleSaveEditedLead}
        />
      )}

      {assignTargetLead && (
        <AssignGroupsModal
          title={`Groups for ${assignTargetLead.name}`}
          subtitle={`Choose which group(s) ${assignTargetLead.email} belongs to.`}
          groups={groups}
          initialGroups={assignTargetLead.groups || []}
          saving={saving}
          onClose={() => setAssignTargetLead(null)}
          onCreateGroupInline={ensureGroupExists}
          onConfirm={handleAssignSingleLead}
        />
      )}

      {showBulkAssignModal && (
        <AssignGroupsModal
          title={`Assign ${selectedIds.length} Selected Contact${selectedIds.length === 1 ? "" : "s"}`}
          subtitle="Select one or more groups to add to all checked contacts."
          groups={groups}
          initialGroups={defaultModalGroups}
          saving={saving}
          onClose={() => setShowBulkAssignModal(false)}
          onCreateGroupInline={ensureGroupExists}
          onConfirm={handleBulkAssignGroups}
        />
      )}

      {showImportModal && (
        <ImportCsvModal
          groups={groups}
          defaultGroups={defaultModalGroups}
          existingLeads={leads}
          importing={importing}
          onClose={() => setShowImportModal(false)}
          onCreateGroupInline={ensureGroupExists}
          onConfirm={handleImportCsv}
        />
      )}
    </main>
  );
}
