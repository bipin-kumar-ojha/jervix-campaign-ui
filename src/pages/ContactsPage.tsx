import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FolderPlus, Pencil, Send, Tag, Trash2 } from "lucide-react";
import {
  createGroup,
  createLead,
  deleteGroup,
  deleteLead,
  getGroups,
  getLeads,
  updateLead,
  updateLeadGroups,
  type CampaignLeadRecipient,
  type ContactGroup,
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
} from "../utils/csvParser";

const ALL_GROUPS = "__all__";
const UNGROUPED = "__ungrouped__";

export default function ContactsPage() {
  const navigate = useNavigate();
  const [leads, setLeads] = useState<CampaignLeadRecipient[]>([]);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [activeGroup, setActiveGroup] = useState<string>(ALL_GROUPS);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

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

  const loadContactsAndGroups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [leadList, groupList] = await Promise.all([getLeads(), getGroups()]);
      setLeads(leadList);

      // Merge explicit groups with any group names discovered on loaded contacts
      const mergedMap = new Map<string, ContactGroup>();
      groupList.forEach((g) => mergedMap.set(g.name.toLowerCase(), g));
      leadList.forEach((lead) => {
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

  const ungroupedCount = useMemo(
    () => leads.filter((l) => !l.groups || l.groups.length === 0).length,
    [leads]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      const matchesGroup =
        activeGroup === ALL_GROUPS
          ? true
          : activeGroup === UNGROUPED
            ? !l.groups || l.groups.length === 0
            : (l.groups || []).some(
                (g) => g.toLowerCase() === activeGroup.toLowerCase()
              );
      const matchesSearch =
        !q ||
        l.name.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q) ||
        l.businessName.toLowerCase().includes(q) ||
        l.source.toLowerCase().includes(q) ||
        (l.website || "").toLowerCase().includes(q) ||
        (l.phone || "").toLowerCase().includes(q) ||
        (l.location || "").toLowerCase().includes(q) ||
        (l.category || "").toLowerCase().includes(q) ||
        (l.groups || []).some((g) => g.toLowerCase().includes(q));
      return matchesGroup && matchesSearch;
    });
  }, [leads, activeGroup, search]);

  const selectableFiltered = useMemo(
    () => filtered.filter((l) => !l.unsubscribed),
    [filtered]
  );

  const activeGroupSubscribedCount = useMemo(() => {
    if (activeGroup === ALL_GROUPS || activeGroup === UNGROUPED) return 0;
    return leads.filter(
      (l) =>
        !l.unsubscribed &&
        (l.groups || []).some((g) => g.toLowerCase() === activeGroup.toLowerCase())
    ).length;
  }, [leads, activeGroup]);

  const unsubscribedCount = useMemo(
    () => leads.filter((l) => l.unsubscribed).length,
    [leads]
  );

  const allSelected =
    selectableFiltered.length > 0 &&
    selectableFiltered.every((l) => selectedIds.includes(l.id));

  const toggleOne = (id: string) => {
    const target = leads.find((l) => l.id === id);
    if (target?.unsubscribed) return;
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
      setToast(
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
    setToast(`Deleted group "${group.name}".`);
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
      setToast(
        `Added "${created.name}"${
          created.groups.length > 0 ? ` to ${created.groups.join(", ")}` : ""
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add contact.");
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
      setToast(`Updated details for "${updated.name}".`);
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
      setToast(`Updated groups for "${updated.name}".`);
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
      setToast(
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
      setToast(`Removed "${lead.email}".`);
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
  }) => {
    const rows = parseRecipientsCsv(payload.csvText).filter((r) => r.valid);
    if (rows.length === 0) {
      setError("No valid email rows found in the CSV.");
      return;
    }

    setImporting(true);
    try {
      // Auto-register any new group names discovered in the CSV
      const allGroupNames = new Set<string>(payload.assignedGroups);
      rows.forEach((r) => r.groups.forEach((g) => allGroupNames.add(g)));
      for (const groupName of allGroupNames) {
        await ensureGroupExists(groupName);
      }

      let addedCount = 0;
      let skippedCount = 0;
      const newLeads: CampaignLeadRecipient[] = [];

      for (const row of rows) {
        const mergedGroups = Array.from(
          new Set([...payload.assignedGroups, ...row.groups])
        );
        try {
          const created = await createLead({
            name: row.name,
            email: row.email,
            businessName: row.businessName,
            source: `CSV (${payload.fileName})`,
            groups: mergedGroups,
            website: row.website,
            phone: row.phone,
            location: row.location,
            category: row.category,
          });
          newLeads.push(created);
          addedCount += 1;
        } catch {
          skippedCount += 1;
        }
      }

      if (newLeads.length > 0) {
        setLeads((prev) => [...newLeads, ...prev]);
      }
      setShowImportModal(false);
      setToast(
        `Imported ${addedCount} contact${addedCount === 1 ? "" : "s"}${
          payload.assignedGroups.length > 0
            ? ` into ${payload.assignedGroups.join(", ")}`
            : ""
        }${skippedCount > 0 ? ` (${skippedCount} skipped/duplicate)` : ""}.`
      );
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

  return (
    <main className="ec-page">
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
                Organize contacts into groups like Restaurant, Institute, College, and more — then select any group once to send targeted email campaigns.
              </p>
            </div>
            <div className="ec-hero__actions">
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={downloadSampleCsv}
              >
                Sample CSV
              </button>
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={() => setShowGroupsModal(true)}
              >
                <FolderPlus size={15} />
                <span>Manage Groups</span>
              </button>
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={() => setShowImportModal(true)}
              >
                Import CSV
              </button>
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--primary"
                onClick={() => setShowAddModal(true)}
              >
                + Add Contact
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="ec-shell ec-body">
        {toast && (
          <div className="ec-banner ec-banner--success" role="status">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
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

        <section className="ec-card">
          {/* Group Filter Bar */}
          <div className="ec-group-bar" aria-label="Filter contacts by group">
            <button
              type="button"
              className={`ec-group-pill${activeGroup === ALL_GROUPS ? " is-active" : ""}`}
              onClick={() => setActiveGroup(ALL_GROUPS)}
            >
              <span>All Contacts</span>
              <span className="ec-group-pill__count">{leads.length}</span>
            </button>

            {groups.map((grp) => (
              <button
                key={grp.id}
                type="button"
                className={`ec-group-pill${
                  activeGroup.toLowerCase() === grp.name.toLowerCase() ? " is-active" : ""
                }`}
                onClick={() => setActiveGroup(grp.name)}
              >
                <span>{grp.name}</span>
                <span className="ec-group-pill__count">
                  {groupCounts[grp.name.toLowerCase()] || 0}
                </span>
              </button>
            ))}

            {ungroupedCount > 0 && (
              <button
                type="button"
                className={`ec-group-pill${activeGroup === UNGROUPED ? " is-active" : ""}`}
                onClick={() => setActiveGroup(UNGROUPED)}
              >
                <span>Ungrouped</span>
                <span className="ec-group-pill__count">{ungroupedCount}</span>
              </button>
            )}

            <button
              type="button"
              className="ec-btn ec-btn--ghost ec-btn--sm"
              onClick={() => setShowGroupsModal(true)}
            >
              + New Group
            </button>
          </div>

          <div className="ec-card__head">
            <div>
              <span className="ec-step-kicker">
                {activeGroup === ALL_GROUPS
                  ? "All Groups"
                  : activeGroup === UNGROUPED
                    ? "Ungrouped Contacts"
                    : `Group · ${activeGroup}`}
              </span>
              <h2>
                {filtered.length} Contact{filtered.length === 1 ? "" : "s"}
              </h2>
            </div>

            <div className="ec-inline-actions">
              <input
                type="search"
                className="ec-search-input"
                style={{ width: 230 }}
                placeholder="Search contacts or groups..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              {selectedIds.length > 0 && (
                <button
                  type="button"
                  className="ec-btn ec-btn--secondary ec-btn--sm"
                  onClick={() => setShowBulkAssignModal(true)}
                >
                  <Tag size={14} />
                  <span>Assign Group ({selectedIds.length})</span>
                </button>
              )}

              <button
                type="button"
                className="ec-btn ec-btn--primary ec-btn--sm"
                onClick={handleSendCampaignToSelected}
              >
                <Send size={14} />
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

          <div className="ec-table-shell">
            <div className="ec-table-toolbar">
              <label className="ec-check-label">
                <input type="checkbox" checked={allSelected} onChange={toggleAll} />
                <span>
                  Select All Subscribed ({selectableFiltered.length} showing
                  {unsubscribedCount > 0 ? ` · ${unsubscribedCount} unsubscribed` : ""})
                </span>
              </label>
              <button
                type="button"
                className="ec-text-btn"
                onClick={() => void loadContactsAndGroups()}
              >
                Refresh list
              </button>
            </div>

            <div className="ec-table-scroll ec-table-scroll--tall">
              <table className="ec-table ec-table--clickable">
                <thead>
                  <tr>
                    <th className="ec-col-check" aria-label="Select" />
                    <th>Name</th>
                    <th>Email</th>
                    <th>Business Name</th>
                    <th>Group(s)</th>
                    <th>Status</th>
                    <th>Added</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="ec-empty-cell">
                        Loading contacts...
                      </td>
                    </tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="ec-empty-cell">
                        No contacts in this view. Add a contact or import a CSV into this group.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((lead) => {
                      const checked = !lead.unsubscribed && selectedIds.includes(lead.id);
                      return (
                        <tr
                          key={lead.id}
                          className={checked ? "is-selected" : ""}
                          onClick={() => !lead.unsubscribed && toggleOne(lead.id)}
                          style={lead.unsubscribed ? { opacity: 0.72 } : undefined}
                        >
                          <td
                            className="ec-col-check"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={lead.unsubscribed}
                              onChange={() => toggleOne(lead.id)}
                              aria-label={`Select ${lead.email}`}
                            />
                          </td>
                          <td>
                            <strong>{lead.name}</strong>
                            {lead.phone && <small>{lead.phone}</small>}
                          </td>
                          <td>{lead.email}</td>
                          <td>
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
                                    style={{ color: "#0f766e", textDecoration: "none", fontWeight: 600 }}
                                  >
                                    {lead.website.replace(/^https?:\/\//i, "").replace(/\/$/, "")}
                                  </a>
                                )}
                              </small>
                            )}
                          </td>
                          <td onClick={(e) => e.stopPropagation()}>
                            <div className="ec-group-tags">
                              {lead.groups && lead.groups.length > 0 ? (
                                lead.groups.map((grpName) => (
                                  <span key={grpName} className="ec-group-tag">
                                    {grpName}
                                  </span>
                                ))
                              ) : (
                                <span className="ec-group-tag ec-group-tag--muted">
                                  Ungrouped
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <span
                              className={`ec-status-pill ${
                                lead.unsubscribed
                                  ? "ec-status-pill--failed"
                                  : "ec-status-pill--sent"
                              }`}
                            >
                              {lead.unsubscribed ? "Unsubscribed" : "Subscribed"}
                            </span>
                          </td>
                          <td>{formatShortDate(lead.createdAt)}</td>
                          <td onClick={(e) => e.stopPropagation()}>
                            <div style={{ display: "flex", gap: "0.35rem" }}>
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
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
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
          importing={importing}
          onClose={() => setShowImportModal(false)}
          onCreateGroupInline={ensureGroupExists}
          onConfirm={handleImportCsv}
        />
      )}
    </main>
  );
}
