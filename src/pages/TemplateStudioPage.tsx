import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  applyPreviewMergeTags,
  getTemplateById,
  saveTemplate,
  STARTER_STUDIO_HTML,
  STUDIO_PASS_HTML,
  updateTemplate,
} from "../services/emailCampaignApi";

const MERGE_TAGS = ["{{name}}", "{{business_name}}", "{{unsubscribe_url}}"] as const;

export default function TemplateStudioPage() {
  const { id } = useParams<{ id?: string }>();
  const isEditing = Boolean(id);
  const { user } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(isEditing);
  const [templateName, setTemplateName] = useState("");
  const [subject, setSubject] = useState("");
  const [htmlContent, setHtmlContent] = useState("");
  const [previewViewport, setPreviewViewport] = useState<"desktop" | "mobile">("desktop");

  const [savingMode, setSavingMode] = useState<"stay" | "use" | null>(null);
  const [savedBanner, setSavedBanner] = useState<{ id: string; name: string } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const subjectInputRef = useRef<HTMLInputElement>(null);
  const htmlTextareaRef = useRef<HTMLTextAreaElement>(null);
  const activeEditorRef = useRef<"subject" | "html">("html");
  const htmlFileInputRef = useRef<HTMLInputElement>(null);
  const statusBannerRef = useRef<HTMLDivElement>(null);

  const scrollToBanner = () => {
    window.requestAnimationFrame(() => {
      if (statusBannerRef.current) {
        statusBannerRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  };

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    getTemplateById(id)
      .then((tpl) => {
        if (!active) return;
        setTemplateName(tpl.name);
        setSubject(tpl.subject);
        setHtmlContent(tpl.htmlContent);
      })
      .catch((err) => {
        if (!active) return;
        setErrorBanner(
          err instanceof Error ? err.message : "Could not load template for editing."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const previewSample = useMemo(
    () => ({ name: "Rohan Verma", businessName: "FinScale Labs" }),
    []
  );

  const renderedPreviewSubject = useMemo(
    () => applyPreviewMergeTags(subject || "(No subject entered yet)", previewSample),
    [previewSample, subject]
  );

  const renderedPreviewHtml = useMemo(
    () => applyPreviewMergeTags(htmlContent, previewSample),
    [htmlContent, previewSample]
  );

  const handleInsertMergeTag = useCallback(
    (tag: string) => {
      const target = activeEditorRef.current;
      const input = target === "subject" ? subjectInputRef.current : htmlTextareaRef.current;
      const currentValue = target === "subject" ? subject : htmlContent;
      const setter = target === "subject" ? setSubject : setHtmlContent;

      if (!input) {
        setter(`${currentValue}${tag}`);
        return;
      }

      const start = input.selectionStart ?? currentValue.length;
      const end = input.selectionEnd ?? currentValue.length;
      const nextValue = `${currentValue.slice(0, start)}${tag}${currentValue.slice(end)}`;
      setter(nextValue);

      window.requestAnimationFrame(() => {
        input.focus();
        const caretPos = start + tag.length;
        input.setSelectionRange(caretPos, caretPos);
      });
    },
    [htmlContent, subject]
  );

  const handleHtmlFileUpload = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setHtmlContent(content);
      if (!templateName.trim()) {
        setTemplateName(file.name.replace(/\.(html|htm|txt)$/i, ""));
      }
      if (!subject.trim()) {
        const titleMatch = content.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        if (titleMatch?.[1]) {
          const decodedTitle = titleMatch[1]
            .replace(/&amp;/gi, "&")
            .replace(/&rsquo;/gi, "’")
            .replace(/&mdash;/gi, "—")
            .replace(/\s*\|\s*Jervix Technologies\s*$/i, "")
            .trim();
          if (decodedTitle) {
            setSubject(decodedTitle);
          }
        }
      }
      setErrorBanner(null);
      setSavedBanner(null);
    };
    reader.readAsText(file);
  };

  const handleSave = async (mode: "stay" | "use") => {
    if (!templateName.trim()) {
      setSavedBanner(null);
      setErrorBanner("Please enter a Template Name before saving.");
      nameInputRef.current?.focus();
      scrollToBanner();
      return;
    }
    if (!subject.trim()) {
      setSavedBanner(null);
      setErrorBanner("Please enter a Default Subject Line before saving.");
      subjectInputRef.current?.focus();
      scrollToBanner();
      return;
    }
    if (!htmlContent.trim()) {
      setSavedBanner(null);
      setErrorBanner("Please paste or write your HTML template code before saving.");
      htmlTextareaRef.current?.focus();
      scrollToBanner();
      return;
    }

    setErrorBanner(null);
    setSavedBanner(null);
    setSavingMode(mode);
    try {
      const saved =
        isEditing && id
          ? await updateTemplate(id, {
              name: templateName.trim(),
              subject: subject.trim(),
              htmlContent,
            })
          : await saveTemplate({
              name: templateName.trim(),
              subject: subject.trim(),
              htmlContent,
            });

      if (mode === "use") {
        navigate(`/campaigns?templateId=${encodeURIComponent(saved.id)}`);
        return;
      }

      setSavedBanner({ id: saved.id, name: saved.name });
      scrollToBanner();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Could not save template.");
      scrollToBanner();
    } finally {
      setSavingMode(null);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void handleSave("stay");
  };

  const handleResetForm = () => {
    setTemplateName("");
    setSubject("");
    setHtmlContent("");
    setSavedBanner(null);
    setErrorBanner(null);
    if (isEditing) navigate("/templates/new");
  };

  return (
    <main className="ec-page">
      <section className="ec-hero">
        <div className="ec-shell">
          <div className="ec-hero__top">
            <div className="ec-hero__copy">
              <span className="ec-hero__pill">
                <span className="ec-hero__dot" aria-hidden="true" />
                Template Studio
              </span>
              <h1>
                {isEditing ? "Edit" : "Create New"} <span>Email Template</span>
              </h1>
              <p>
                Add custom HTML email template code, personalize with merge tags, inspect Desktop &amp; Mobile rendering live, and save directly into your campaign library.
              </p>
            </div>

            <div className="ec-hero__actions">
              <Link to="/templates" className="ec-hero-btn ec-hero-btn--ghost">
                ← Template Library
              </Link>
              <Link to="/campaigns" className="ec-hero-btn ec-hero-btn--primary">
                Campaign Composer
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="ec-shell ec-body">
        <div ref={statusBannerRef}>
          {savedBanner && (
            <div className="ec-banner ec-banner--success" role="status">
              <span>
                Template <strong>&ldquo;{savedBanner.name}&rdquo;</strong>{" "}
                {isEditing ? "updated" : "saved"} cleanly!{" "}
                <Link
                  to={`/campaigns?templateId=${encodeURIComponent(savedBanner.id)}`}
                  className="ec-banner__link"
                >
                  Open in Campaign Composer →
                </Link>{" "}
                or{" "}
                <Link to="/templates" className="ec-banner__link">
                  View Library
                </Link>
              </span>
              <button type="button" onClick={handleResetForm} className="ec-banner__action">
                + Create Another
              </button>
            </div>
          )}

          {errorBanner && (
            <div className="ec-banner ec-banner--error" role="alert">
              <span>{errorBanner}</span>
              <button type="button" onClick={() => setErrorBanner(null)} aria-label="Dismiss error">
                ✕
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="ec-card ec-loading">Loading template...</div>
        ) : (
          <form className="ec-card" onSubmit={handleSubmit} noValidate>
            <div className="ec-card__head">
              <div>
                <span className="ec-step-kicker">HTML Template Builder</span>
                <h2>Template Details &amp; Code Editor</h2>
              </div>

              <div className="ec-template-tools">
                <input
                  ref={htmlFileInputRef}
                  type="file"
                  accept=".html,.htm,.txt"
                  className="ec-sr-only"
                  onChange={(e) => handleHtmlFileUpload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  className="ec-btn ec-btn--ghost ec-btn--sm"
                  onClick={() => htmlFileInputRef.current?.click()}
                >
                  Upload .html File
                </button>
                <button
                  type="button"
                  className="ec-btn ec-btn--ghost ec-btn--sm"
                  onClick={() => setHtmlContent(STARTER_STUDIO_HTML)}
                >
                  Load Clean Starter
                </button>
                <button
                  type="button"
                  className="ec-btn ec-btn--ghost ec-btn--sm"
                  onClick={() => setHtmlContent(STUDIO_PASS_HTML)}
                >
                  Load Studio Pass HTML
                </button>
                {htmlContent && (
                  <button
                    type="button"
                    className="ec-btn ec-btn--ghost ec-btn--sm"
                    onClick={() => setHtmlContent("")}
                  >
                    Clear Code
                  </button>
                )}
              </div>
            </div>

            <div className="ec-meta-grid ec-meta-grid--two">
              <label className="ec-field">
                <span>Template Name *</span>
                <input
                  ref={nameInputRef}
                  type="text"
                  value={templateName}
                  onChange={(e) => {
                    setTemplateName(e.target.value);
                    if (errorBanner) setErrorBanner(null);
                  }}
                  placeholder="e.g., Q1 2027 SaaS Audit Offer"
                  required
                />
              </label>

              <label className="ec-field">
                <span>Default Subject Line *</span>
                <input
                  ref={subjectInputRef}
                  type="text"
                  value={subject}
                  onFocus={() => {
                    activeEditorRef.current = "subject";
                  }}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g., {{name}}, unlock a free architecture review for {{business_name}}"
                  required
                />
              </label>
            </div>

            <div className="ec-merge-bar">
              <div className="ec-merge-bar__chips">
                <span className="ec-merge-bar__label">Merge Tags:</span>
                {MERGE_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className="ec-merge-chip"
                    onClick={() => handleInsertMergeTag(tag)}
                  >
                    + {tag}
                  </button>
                ))}
              </div>
              <span className="ec-muted-note">
                Click a tag to insert at cursor in Subject Line or HTML Editor
              </span>
            </div>

            <div className="ec-split-editor">
              <div className="ec-editor-pane">
                <div className="ec-pane-header">
                  <strong>HTML Template Code *</strong>
                  <span>{htmlContent.length.toLocaleString()} chars</span>
                </div>
                <textarea
                  ref={htmlTextareaRef}
                  className="ec-html-textarea"
                  value={htmlContent}
                  onFocus={() => {
                    activeEditorRef.current = "html";
                  }}
                  onChange={(e) => setHtmlContent(e.target.value)}
                  placeholder={
                    "Paste or write your complete HTML email template code here...\n\nExample:\n<!DOCTYPE html>\n<html>\n  <body>\n    <h1>Hello {{name}} from {{business_name}}</h1>\n  </body>\n</html>"
                  }
                  spellCheck={false}
                  aria-label="HTML Template Code Editor"
                  required
                />
              </div>

              <div className="ec-preview-pane">
                <div className="ec-pane-header">
                  <div>
                    <strong>Live HTML Preview</strong>
                    <small>
                      Sample: {previewSample.name} · {previewSample.businessName}
                    </small>
                  </div>
                  <div className="ec-viewport-toggle" role="group" aria-label="Preview width">
                    <button
                      type="button"
                      className={previewViewport === "desktop" ? "is-active" : ""}
                      onClick={() => setPreviewViewport("desktop")}
                    >
                      Desktop
                    </button>
                    <button
                      type="button"
                      className={previewViewport === "mobile" ? "is-active" : ""}
                      onClick={() => setPreviewViewport("mobile")}
                    >
                      Mobile
                    </button>
                  </div>
                </div>

                <div className="ec-envelope-strip">
                  <div>
                    <span>From:</span>{" "}
                    <strong>
                      {user?.defaultSenderName || user?.companyName || "Campaign Team"} &lt;
                      {user?.defaultSenderEmail || user?.email || "info@jervix.com"}&gt;
                    </strong>
                  </div>
                  <div>
                    <span>Subject:</span> <strong>{renderedPreviewSubject}</strong>
                  </div>
                </div>

                <div className={`ec-preview-stage ec-preview-stage--${previewViewport}`}>
                  {htmlContent.trim() ? (
                    <iframe
                      sandbox=""
                      title="Template Live HTML Preview"
                      srcDoc={renderedPreviewHtml}
                    />
                  ) : (
                    <div className="ec-preview-empty">
                      <strong>Live preview waiting for HTML code</strong>
                      <p>
                        Paste your custom HTML on the left or click{" "}
                        <em>Load Clean Starter</em> / <em>Load Studio Pass HTML</em> above to see rendering instantly.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="ec-action-bar">
              <div className="ec-action-bar__summary">
                {errorBanner ? (
                  <span style={{ color: "#b91c1c", fontWeight: 700 }}>{errorBanner}</span>
                ) : savedBanner ? (
                  <span style={{ color: "#047857", fontWeight: 700 }}>
                    Saved &ldquo;{savedBanner.name}&rdquo; to Saved Templates!
                  </span>
                ) : (
                  <>
                    <span>Target Library:</span>
                    <strong>Saved Templates</strong>
                  </>
                )}
              </div>

              <div className="ec-action-bar__buttons">
                <Link to="/templates" className="ec-btn ec-btn--ghost">
                  Cancel
                </Link>
                <button
                  type="button"
                  className="ec-btn ec-btn--secondary"
                  disabled={savingMode !== null}
                  onClick={() => void handleSave("use")}
                >
                  {savingMode === "use" ? "Saving..." : "Save & Use in Campaign"}
                </button>
                <button
                  type="submit"
                  className="ec-btn ec-btn--primary"
                  disabled={savingMode !== null}
                >
                  {savingMode === "stay"
                    ? "Saving..."
                    : isEditing
                      ? "Save Changes"
                      : "Save New Template"}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
