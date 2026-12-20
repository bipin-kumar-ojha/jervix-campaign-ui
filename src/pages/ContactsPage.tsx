import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Trash2 } from "lucide-react";
import {
  createLead,
  deleteLead,
  getLeads,
  type CampaignLeadRecipient,
} from "../services/emailCampaignApi";
import { AddContactModal } from "../components/Campaigns/CampaignModals";
import {
  downloadSampleCsv,
  formatShortDate,
  parseRecipientsCsv,
} from "../utils/csvParser";

export default function ContactsPage() {
  const navigate = useNavigate();
  const [leads, setLeads] = useState<CampaignLeadRecipient[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await getLeads();
      setLeads(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load contacts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContacts();
  }, [loadContacts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return leads;
    return leads.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q) ||
        l.businessName.toLowerCase().includes(q) ||
        l.source.toLowerCase().includes(q)
    );
  }, [leads, search]);

  const selectableFiltered = useMemo(
    () => filtered.filter((l) => !l.unsubscribed),
    [filtered]
  );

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

  const handleAddContact = async (payload: {
    name: string;
    email: string;
    businessName: string;
    source: string;
  }) => {
    setSaving(true);
    try {
      const created = await createLead(payload);
      setLeads((prev) => [created, ...prev]);
      setShowAddModal(false);
      setToast(`Added "${created.name}" (${created.email}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add contact.");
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

  const handleCsvImport = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      const rows = parseRecipientsCsv(text).filter((r) => r.valid);
      if (rows.length === 0) {
        setError("No valid email rows found in the uploaded CSV file.");
        return;
      }

      let addedCount = 0;
      let skippedCount = 0;
      const newLeads: CampaignLeadRecipient[] = [];

      for (const row of rows) {
        try {
          const created = await createLead({
            name: row.name,
            email: row.email,
            businessName: row.businessName,
            source: `CSV (${file.name})`,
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
      setToast(
        `Imported ${addedCount} contact${addedCount === 1 ? "" : "s"}${
          skippedCount > 0 ? ` (${skippedCount} skipped/duplicate)` : ""
        }.`
      );
    };
    reader.readAsText(file);
  };

  const handleSendCampaignToSelected = () => {
    if (selectedIds.length === 0) {
      navigate("/campaigns?tab=compose");
      return;
    }
    navigate(`/campaigns?tab=compose&leads=${encodeURIComponent(selectedIds.join(","))}`);
  };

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
                Contacts &amp; <span>Leads</span>
              </h1>
              <p>
                Add, import via CSV, search, and select contacts to launch personalized email campaigns in one click.
              </p>
            </div>
            <div className="ec-hero__actions">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt"
                className="ec-sr-only"
                onChange={(e) => {
                  handleCsvImport(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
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
                onClick={() => fileInputRef.current?.click()}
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
          <div className="ec-card__head">
            <div>
              <span className="ec-step-kicker">Saved Audience</span>
              <h2>{filtered.length} Contact{filtered.length === 1 ? "" : "s"}</h2>
            </div>

            <div className="ec-inline-actions">
              <input
                type="search"
                className="ec-search-input"
                style={{ width: 260 }}
                placeholder="Search contacts..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <button
                type="button"
                className="ec-btn ec-btn--primary ec-btn--sm"
                onClick={handleSendCampaignToSelected}
              >
                {selectedIds.length > 0
                  ? `Email Selected (${selectedIds.length})`
                  : "Compose Campaign"}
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
                onClick={() => void loadContacts()}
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
                    <th>Source</th>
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
                        No contacts found. Add a contact manually or import a CSV file.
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
                          </td>
                          <td>{lead.email}</td>
                          <td>{lead.businessName}</td>
                          <td>
                            <span className="ec-source-pill">{lead.source}</span>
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
                            <button
                              type="button"
                              className="ec-btn ec-btn--danger ec-btn--icon"
                              disabled={deletingId === lead.id}
                              onClick={() => void handleDelete(lead)}
                              aria-label={`Delete ${lead.email}`}
                            >
                              <Trash2 size={14} />
                            </button>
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
          onClose={() => setShowAddModal(false)}
          onConfirm={handleAddContact}
        />
      )}
    </main>
  );
}
