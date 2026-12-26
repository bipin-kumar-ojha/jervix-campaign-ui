import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Globe2,
  Loader2,
  Search,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import {
  getRegisteredUsers,
  isProtectedSuperAdmin,
  type AuthUser,
} from "../../services/authApi";
import {
  assignTemplateUsers,
  type EmailTemplate,
} from "../../services/emailCampaignApi";
import "./AssignTemplateModal.scss";

interface AssignTemplateModalProps {
  template: EmailTemplate;
  onClose: () => void;
  onSaved: (updated: EmailTemplate) => void;
}

function getInitials(name?: string, email?: string): string {
  const src = (name || email || "U").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export default function AssignTemplateModal({
  template,
  onClose,
  onSaved,
}: AssignTemplateModalProps) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [assignToAll, setAssignToAll] = useState(Boolean(template.assignToAll));
  const [selectedIds, setSelectedIds] = useState<string[]>(
    () => template.assignedTo || []
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getRegisteredUsers()
      .then((res) => {
        if (!active) return;
        const assignable = res.users.filter((u) => !isProtectedSuperAdmin(u));
        setUsers(assignable);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Could not load registered users."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.companyName || "").toLowerCase().includes(q)
    );
  }, [users, search]);

  const toggleUser = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectVisible = () => {
    const visibleIds = filteredUsers.map((u) => u.id);
    setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const handleClear = () => {
    setSelectedIds([]);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const updated = await assignTemplateUsers(template.id, {
        assignedTo: assignToAll ? [] : selectedIds,
        assignToAll,
      });
      onSaved({
        ...template,
        ...updated,
        assignedTo: updated.assignedTo ?? (assignToAll ? [] : selectedIds),
        assignToAll: updated.assignToAll ?? assignToAll,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save template assignment."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="atm-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="atm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="atm-dialog">
        <header className="atm-header">
          <div>
            <span className="atm-kicker">
              <UserCheck size={13} /> Super Admin Assignment
            </span>
            <h2 id="atm-title">Assign Template</h2>
            <p className="atm-subtitle">
              <strong>{template.name}</strong>
              {template.subject ? ` — ${template.subject}` : ""}
            </p>
          </div>
          <button
            type="button"
            className="atm-close"
            onClick={onClose}
            disabled={saving}
            aria-label="Close assignment dialog"
          >
            <X size={18} />
          </button>
        </header>

        <div className="atm-body">
          <div className="atm-mode-grid" role="radiogroup" aria-label="Visibility scope">
            <button
              type="button"
              role="radio"
              aria-checked={!assignToAll}
              className={`atm-mode-card${!assignToAll ? " is-active" : ""}`}
              onClick={() => setAssignToAll(false)}
            >
              <div className="atm-mode-card__icon">
                <Users size={18} />
              </div>
              <div className="atm-mode-card__copy">
                <strong>Selected Users Only</strong>
                <small>Only chosen customer workspaces can see &amp; use this design.</small>
              </div>
              <div className="atm-mode-card__radio" aria-hidden="true">
                {!assignToAll && <Check size={12} strokeWidth={3} />}
              </div>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={assignToAll}
              className={`atm-mode-card${assignToAll ? " is-active" : ""}`}
              onClick={() => setAssignToAll(true)}
            >
              <div className="atm-mode-card__icon">
                <Globe2 size={18} />
              </div>
              <div className="atm-mode-card__copy">
                <strong>All Users (Global)</strong>
                <small>Every approved workspace can view &amp; launch campaigns with it.</small>
              </div>
              <div className="atm-mode-card__radio" aria-hidden="true">
                {assignToAll && <Check size={12} strokeWidth={3} />}
              </div>
            </button>
          </div>

          {error && (
            <div className="atm-error" role="alert">
              {error}
            </div>
          )}

          {!assignToAll && (
            <div className="atm-picker">
              <div className="atm-picker__toolbar">
                <div className="atm-search">
                  <Search size={14} />
                  <input
                    type="search"
                    placeholder="Search user, company, or email..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>

                <div className="atm-picker__actions">
                  <button
                    type="button"
                    className="atm-link-btn"
                    onClick={handleSelectVisible}
                    disabled={loading || filteredUsers.length === 0}
                  >
                    Select Visible
                  </button>
                  <button
                    type="button"
                    className="atm-link-btn"
                    onClick={handleClear}
                    disabled={selectedIds.length === 0}
                  >
                    Clear ({selectedIds.length})
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="atm-state">
                  <Loader2 size={18} className="atm-spin" />
                  <span>Loading customer workspaces...</span>
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="atm-state">
                  <div className="atm-state__icon">
                    <Users size={18} />
                  </div>
                  <strong>
                    {users.length === 0
                      ? "No customer accounts yet"
                      : "No matching workspaces"}
                  </strong>
                  <span>
                    {users.length === 0
                      ? "Registered customer accounts will appear here automatically."
                      : "Try clearing or changing your search keyword."}
                  </span>
                </div>
              ) : (
                <div className="atm-user-list">
                  {filteredUsers.map((u) => {
                    const checked = selectedIds.includes(u.id);
                    const approval = (u.approvalStatus || "approved").toLowerCase();
                    return (
                      <button
                        key={u.id}
                        type="button"
                        className={`atm-user-row${checked ? " is-selected" : ""}`}
                        onClick={() => toggleUser(u.id)}
                      >
                        <span className="atm-checkbox" aria-hidden="true">
                          {checked && <Check size={12} strokeWidth={3} />}
                        </span>
                        <span className="atm-avatar">
                          {getInitials(u.name, u.email)}
                        </span>
                        <span className="atm-user-meta">
                          <strong>{u.companyName || u.name}</strong>
                          <small>
                            {u.name} · {u.email}
                          </small>
                        </span>
                        <span
                          className={`atm-pill${
                            approval === "approved"
                              ? " is-ok"
                              : approval === "rejected"
                                ? " is-danger"
                                : " is-warn"
                          }`}
                        >
                          {approval === "approved"
                            ? u.hasActiveSubscription
                              ? "Pro Active"
                              : "Approved"
                            : approval.charAt(0).toUpperCase() + approval.slice(1)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="atm-footer">
          <span className="atm-footer__summary">
            {assignToAll ? (
              <>Visible to <strong>all customer workspaces</strong></>
            ) : selectedIds.length === 0 ? (
              <>Currently <strong>unassigned</strong> (visible only to Super Admin)</>
            ) : (
              <>
                Assigned to <strong>{selectedIds.length}</strong>{" "}
                {selectedIds.length === 1 ? "workspace" : "workspaces"}
              </>
            )}
          </span>

          <div className="atm-footer__btns">
            <button
              type="button"
              className="atm-btn atm-btn--ghost"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="button"
              className="atm-btn atm-btn--primary"
              onClick={() => void handleSave()}
              disabled={saving}
            >
              {saving ? (
                <>
                  <Loader2 size={14} className="atm-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                "Save Assignment"
              )}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
