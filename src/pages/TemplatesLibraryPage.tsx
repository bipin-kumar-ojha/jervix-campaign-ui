import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  deleteTemplate,
  getTemplates,
  saveTemplate,
  type EmailTemplate,
} from "../services/emailCampaignApi";
import { TemplatePreviewModal } from "../components/Campaigns/CampaignModals";
import { formatShortDate } from "../utils/csvParser";

export default function TemplatesLibraryPage() {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [previewing, setPreviewing] = useState<EmailTemplate | null>(null);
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
    if (!q) return templates;
    return templates.filter(
      (tpl) =>
        tpl.name.toLowerCase().includes(q) || tpl.subject.toLowerCase().includes(q)
    );
  }, [templates, search]);

  const handleDelete = async (tpl: EmailTemplate) => {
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
    try {
      const copy = await saveTemplate({
        name: `${tpl.name} (Copy)`,
        subject: tpl.subject,
        htmlContent: tpl.htmlContent,
      });
      setTemplates((prev) => [copy, ...prev]);
      setToast(`Duplicated "${tpl.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not duplicate template.");
    }
  };

  const handleLoadIntoComposer = (tpl: EmailTemplate) => {
    navigate(`/campaigns?templateId=${encodeURIComponent(tpl.id)}`);
  };

  return (
    <main className="ec-page">
      <section className="ec-hero">
        <div className="ec-shell">
          <div className="ec-hero__top">
            <div className="ec-hero__copy">
              <span className="ec-hero__pill">
                <span className="ec-hero__dot" />
                Reusable Layouts
              </span>
              <h1>
                Email <span>Templates</span>
              </h1>
              <p>
                Preview, edit, duplicate, or launch campaigns from your saved responsive HTML email templates.
              </p>
            </div>
            <div className="ec-hero__actions">
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={() => void loadTemplates()}
                disabled={loading}
              >
                Refresh
              </button>
              <Link to="/templates/new" className="ec-hero-btn ec-hero-btn--primary">
                + Create Template
              </Link>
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
              <span className="ec-step-kicker">Template Library</span>
              <h2>{filtered.length} Template{filtered.length === 1 ? "" : "s"}</h2>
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
            <div className="ec-loading">Loading templates...</div>
          ) : filtered.length === 0 ? (
            <div className="ec-preview-empty">
              <strong>No matching email templates</strong>
              <p>Create a custom HTML email layout or clear your search filter.</p>
              <Link to="/templates/new" className="ec-btn ec-btn--primary">
                + Create New Template
              </Link>
            </div>
          ) : (
            <div className="ec-templates-grid">
              {filtered.map((tpl) => (
                <article className="ec-template-card" key={tpl.id}>
                  <div className="ec-template-card__top">
                    <span className={`ec-source-pill${tpl.isDefault ? " is-gold" : ""}`}>
                      {tpl.isDefault ? "Default Promo" : "Saved Template"}
                    </span>
                    <small>{formatShortDate(tpl.updatedAt)}</small>
                  </div>
                  <h3>{tpl.name}</h3>
                  <p className="ec-template-card__subject">
                    <strong>Subject:</strong> {tpl.subject}
                  </p>
                  <div className="ec-template-card__actions">
                    <button
                      type="button"
                      className="ec-btn ec-btn--primary ec-btn--sm"
                      onClick={() => handleLoadIntoComposer(tpl)}
                    >
                      Use in Campaign
                    </button>
                    <button
                      type="button"
                      className="ec-btn ec-btn--ghost ec-btn--sm"
                      onClick={() => setPreviewing(tpl)}
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      className="ec-btn ec-btn--ghost ec-btn--sm"
                      onClick={() => navigate(`/templates/${encodeURIComponent(tpl.id)}/edit`)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="ec-btn ec-btn--ghost ec-btn--sm"
                      onClick={() => void handleDuplicate(tpl)}
                    >
                      Duplicate
                    </button>
                    {!tpl.isDefault && (
                      <button
                        type="button"
                        className="ec-btn ec-btn--danger ec-btn--sm"
                        disabled={deletingId === tpl.id}
                        onClick={() => void handleDelete(tpl)}
                      >
                        {deletingId === tpl.id ? "Deleting..." : "Delete"}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {previewing && (
        <TemplatePreviewModal
          template={previewing}
          onClose={() => setPreviewing(null)}
          onLoadTemplate={handleLoadIntoComposer}
        />
      )}
    </main>
  );
}
