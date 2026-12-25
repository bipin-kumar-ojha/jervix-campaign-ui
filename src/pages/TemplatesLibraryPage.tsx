import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Clock,
  Copy,
  Eye,
  FileCode2,
  Globe2,
  Pencil,
  Plus,
  Send,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { isSuperAdminAccount } from "../services/authApi";
import {
  applyPreviewMergeTags,
  deleteTemplate,
  getTemplates,
  saveTemplate,
  type EmailTemplate,
} from "../services/emailCampaignApi";
import { TemplatePreviewModal } from "../components/Campaigns/CampaignModals";
import AssignTemplateModal from "../components/Campaigns/AssignTemplateModal";
import { formatShortDate } from "../utils/csvParser";
import "./TemplatesLibraryPage.scss";

type FilterMode = "all" | "assigned" | "unassigned" | "default";

const SAMPLE_PREVIEW_RECIPIENT = {
  name: "Rohan Verma",
  businessName: "FinScale Labs",
  email: "rohan@finscalelabs.in",
};

function detectMergeTags(template: EmailTemplate): string[] {
  const combined = `${template.subject} ${template.htmlContent}`;
  const tags: string[] = [];
  if (/\{\{\s*business_name\s*\}\}/i.test(combined)) tags.push("{{business_name}}");
  if (/\{\{\s*name\s*\}\}/i.test(combined)) tags.push("{{name}}");
  if (/\{\{\s*unsubscribe_url\s*\}\}/i.test(combined)) tags.push("{{unsubscribe_url}}");
  return tags;
}

function formatKbSize(html: string): string {
  const bytes = new Blob([html]).size;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function getAssignmentMeta(tpl: EmailTemplate): {
  label: string;
  tone: "global" | "assigned" | "unassigned";
} {
  if (tpl.isDefault || tpl.assignToAll) {
    return { label: "All Users", tone: "global" };
  }
  const count = tpl.assignedTo?.length || 0;
  if (count > 0) {
    return {
      label: `${count} ${count === 1 ? "User" : "Users"}`,
      tone: "assigned",
    };
  }
  return { label: "Unassigned", tone: "unassigned" };
}

export default function TemplatesLibraryPage() {
  const { user } = useAuth();
  const isSuperAdmin = isSuperAdminAccount(user);
  const navigate = useNavigate();

  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [previewing, setPreviewing] = useState<EmailTemplate | null>(null);
  const [assigning, setAssigning] = useState<EmailTemplate | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await getTemplates();
      setTemplates(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load templates.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      let matchesMode = true;
      if (filterMode === "default") {
        matchesMode = Boolean(tpl.isDefault);
      } else if (filterMode === "assigned") {
        matchesMode = Boolean(tpl.assignToAll) || (tpl.assignedTo?.length || 0) > 0;
      } else if (filterMode === "unassigned") {
        matchesMode =
          !tpl.isDefault && !tpl.assignToAll && (tpl.assignedTo?.length || 0) === 0;
      }

      const matchesSearch =
        !q ||
        tpl.name.toLowerCase().includes(q) ||
        tpl.subject.toLowerCase().includes(q);
      return matchesMode && matchesSearch;
    });
  }, [templates, search, filterMode]);

  const handleDelete = async (tpl: EmailTemplate) => {
    if (!isSuperAdmin) return;
    setDeletingId(tpl.id);
    try {
      await deleteTemplate(tpl.id);
      setTemplates((prev) => prev.filter((item) => item.id !== tpl.id));
      setToast(`Template "${tpl.name}" deleted.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete template.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleDuplicate = async (tpl: EmailTemplate) => {
    if (!isSuperAdmin) return;
    try {
      const copy = await saveTemplate({
        name: `${tpl.name} (Copy)`,
        subject: tpl.subject,
        htmlContent: tpl.htmlContent,
        assignedTo: [],
        assignToAll: false,
      });
      setTemplates((prev) => [copy, ...prev]);
      setToast(`Duplicated "${tpl.name}" (unassigned draft).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not duplicate template.");
    }
  };

  const handleLoadIntoComposer = (tpl: EmailTemplate) => {
    navigate(`/campaigns?templateId=${encodeURIComponent(tpl.id)}`);
  };

  const handleAssignmentSaved = (updated: EmailTemplate) => {
    setTemplates((prev) =>
      prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
    );
    const meta = getAssignmentMeta(updated);
    setAssigning(null);
    setToast(`Updated access for "${updated.name}" (${meta.label}).`);
  };

  const filterTabs: Array<{ id: FilterMode; label: string }> = isSuperAdmin
    ? [
        { id: "all", label: "All" },
        { id: "assigned", label: "Assigned" },
        { id: "unassigned", label: "Unassigned" },
        { id: "default", label: "Default" },
      ]
    : [
        { id: "all", label: "All" },
        { id: "assigned", label: "Assigned" },
        { id: "default", label: "Default" },
      ];

  return (
    <main className="ec-page">
      <section className="ec-hero">
        <div className="ec-shell">
          <div className="ec-hero__top">
            <div className="ec-hero__copy">
              <span className="ec-hero__pill">
                <span className="ec-hero__dot" />
                {isSuperAdmin ? "Template Management" : "Template Gallery"}
              </span>
              <h1>
                Email <span>Templates</span>
              </h1>
              <p>
                {isSuperAdmin
                  ? "Create bespoke HTML templates, preview Desktop & Mobile layouts, and assign each design to specific customer workspaces or everyone."
                  : "Browse responsive email designs thoughtfully prepared and assigned to your workspace by Team Jervix Technologies."}
              </p>
            </div>
            <div className="ec-hero__actions">
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={() => void loadTemplates()}
                disabled={loading}
              >
                {loading ? "Refreshing..." : "Refresh"}
              </button>
              {isSuperAdmin && (
                <Link to="/templates/new" className="ec-hero-btn ec-hero-btn--primary">
                  + Create Template
                </Link>
              )}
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

        <section className="ec-card" style={{ gap: "1.35rem" }}>
          <div className="tpl-toolbar">
            <div className="tpl-toolbar__left">
              <div className="ec-mode-pills" role="tablist" aria-label="Filter templates">
                {filterTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={filterMode === tab.id}
                    className={`ec-mode-pill${filterMode === tab.id ? " is-active" : ""}`}
                    onClick={() => setFilterMode(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="tpl-count">
                Showing <strong>{filtered.length}</strong> of {templates.length} templates
              </span>
            </div>

            <div className="ec-search-row">
              <input
                type="search"
                className="ec-search-input"
                placeholder="Search template name or subject..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {loading ? (
            <div className="ec-loading">Loading visual template previews...</div>
          ) : filtered.length === 0 ? (
            <div className="ec-preview-empty">
              <strong>
                {isSuperAdmin
                  ? "No matching email templates"
                  : "No templates assigned yet"}
              </strong>
              <p>
                {isSuperAdmin
                  ? "Create a custom HTML email design or clear your search filter."
                  : "Once Team Jervix Technologies assigns a custom email design to your workspace, it will appear right here."}
              </p>
              {isSuperAdmin && (
                <Link to="/templates/new" className="ec-btn ec-btn--primary">
                  + Create New Template
                </Link>
              )}
            </div>
          ) : (
            <div className="tpl-gallery">
              {filtered.map((tpl) => {
                const mergeTags = detectMergeTags(tpl);
                const assignment = getAssignmentMeta(tpl);
                const renderedThumb = applyPreviewMergeTags(
                  tpl.htmlContent,
                  SAMPLE_PREVIEW_RECIPIENT
                );

                return (
                  <article className="tpl-card" key={tpl.id}>
                    {/* Live Visual Email Thumbnail Preview */}
                    <div
                      className="tpl-card__preview"
                      onClick={() => setPreviewing(tpl)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setPreviewing(tpl);
                        }
                      }}
                      aria-label={`Preview ${tpl.name}`}
                    >
                      <span
                        className={`tpl-card__badge${
                          tpl.isDefault ? " tpl-card__badge--default" : ""
                        }`}
                      >
                        {tpl.isDefault ? "Default" : isSuperAdmin ? "Custom" : "Assigned"}
                      </span>

                      {isSuperAdmin && (
                        <span
                          className={`tpl-card__assign-badge is-${assignment.tone}`}
                          title="Template assignment scope"
                        >
                          {assignment.tone === "global" ? (
                            <Globe2 size={11} />
                          ) : (
                            <Users size={11} />
                          )}
                          <span>{assignment.label}</span>
                        </span>
                      )}

                      <div className="tpl-card__browser">
                        <div className="tpl-card__chrome" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </div>
                        <div className="tpl-card__viewport">
                          <div className="tpl-card__iframe-wrap">
                            <iframe
                              sandbox=""
                              loading="lazy"
                              tabIndex={-1}
                              title={`Thumbnail preview for ${tpl.name}`}
                              srcDoc={renderedThumb}
                            />
                          </div>
                          <div className="tpl-card__fade" />
                        </div>
                      </div>

                      <div className="tpl-card__overlay">
                        <button
                          type="button"
                          className="tpl-overlay-btn tpl-overlay-btn--primary"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleLoadIntoComposer(tpl);
                          }}
                        >
                          <Send size={14} />
                          <span>Use in Campaign</span>
                        </button>
                        <button
                          type="button"
                          className="tpl-overlay-btn tpl-overlay-btn--light"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewing(tpl);
                          }}
                        >
                          <Eye size={14} />
                          <span>Full Preview</span>
                        </button>
                      </div>
                    </div>

                    {/* Bottom Name, Subject & Metadata */}
                    <div className="tpl-card__body">
                      <h3 className="tpl-card__title">{tpl.name}</h3>
                      <p className="tpl-card__subject">
                        <strong>Subject:</strong> {tpl.subject}
                      </p>

                      <div className="tpl-card__meta">
                        <span>
                          <Clock size={12} />
                          {formatShortDate(tpl.updatedAt)}
                        </span>
                        <span>
                          <FileCode2 size={12} />
                          {formatKbSize(tpl.htmlContent)}
                        </span>
                      </div>

                      {mergeTags.length > 0 && (
                        <div className="tpl-card__tags">
                          {mergeTags.map((tag) => (
                            <code key={tag}>{tag}</code>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Crisp Action Footer */}
                    <div className="tpl-card__footer">
                      <button
                        type="button"
                        className="ec-btn ec-btn--primary ec-btn--sm"
                        onClick={() => handleLoadIntoComposer(tpl)}
                      >
                        <Send size={13} />
                        <span>Use Template</span>
                      </button>

                      <div className="tpl-card__icon-actions">
                        <button
                          type="button"
                          className="tpl-icon-btn"
                          title="Full preview"
                          aria-label={`Preview ${tpl.name}`}
                          onClick={() => setPreviewing(tpl)}
                        >
                          <Eye size={14} />
                        </button>

                        {isSuperAdmin && (
                          <>
                            <button
                              type="button"
                              className="tpl-icon-btn tpl-icon-btn--teal"
                              title="Assign to users"
                              aria-label={`Assign ${tpl.name} to users`}
                              onClick={() => setAssigning(tpl)}
                            >
                              <UserPlus size={14} />
                            </button>
                            <button
                              type="button"
                              className="tpl-icon-btn"
                              title="Edit template"
                              aria-label={`Edit ${tpl.name}`}
                              onClick={() =>
                                navigate(`/templates/${encodeURIComponent(tpl.id)}/edit`)
                              }
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              className="tpl-icon-btn"
                              title="Duplicate template"
                              aria-label={`Duplicate ${tpl.name}`}
                              onClick={() => void handleDuplicate(tpl)}
                            >
                              <Copy size={14} />
                            </button>
                            {!tpl.isDefault && (
                              <button
                                type="button"
                                className="tpl-icon-btn tpl-icon-btn--danger"
                                title="Delete template"
                                aria-label={`Delete ${tpl.name}`}
                                disabled={deletingId === tpl.id}
                                onClick={() => void handleDelete(tpl)}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}

              {isSuperAdmin && (
                <Link to="/templates/new" className="tpl-create-card">
                  <span className="tpl-create-card__icon">
                    <Plus size={24} />
                  </span>
                  <strong>Create New Template</strong>
                  <p>
                    Upload an HTML design, build from scratch, and assign it to any customer workspace.
                  </p>
                </Link>
              )}
            </div>
          )}
        </section>
      </div>

      {previewing && (
        <TemplatePreviewModal
          template={previewing}
          onClose={() => setPreviewing(null)}
          onLoadTemplate={handleLoadIntoComposer}
          onEditTemplate={
            isSuperAdmin
              ? (tpl) => navigate(`/templates/${encodeURIComponent(tpl.id)}/edit`)
              : undefined
          }
        />
      )}

      {isSuperAdmin && assigning && (
        <AssignTemplateModal
          template={assigning}
          onClose={() => setAssigning(null)}
          onSaved={handleAssignmentSaved}
        />
      )}
    </main>
  );
}
