import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, Globe2, Loader2, Lock, Search, UserCheck, Users } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  getRegisteredUsers,
  isProtectedSuperAdmin,
  isSuperAdminAccount,
  type AuthUser,
} from "../services/authApi";
import {
  applyPreviewMergeTags,
  getTemplateById,
  saveTemplate,
  STARTER_STUDIO_HTML,
  STUDIO_PASS_HTML,
  updateTemplate,
} from "../services/emailCampaignApi";
import "../components/Campaigns/AssignTemplateModal.scss";

const MERGE_TAGS = ["{{name}}", "{{business_name}}", "{{unsubscribe_url}}"] as const;

function getInitials(name?: string, email?: string): string {
  const src = (name || email || "U").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export default function TemplateStudioPage() {
  const { id } = useParams<{ id?: string }>();
  const isEditing = Boolean(id);
  const { user } = useAuth();
  const isSuperAdmin = isSuperAdminAccount(user);
  const navigate = useNavigate();

  const [loading, setLoading] = useState(isEditing && isSuperAdmin);
  const [templateName, setTemplateName] = useState("");
  const [subject, setSubject] = useState("");
  const [htmlContent, setHtmlContent] = useState("");
  const [previewViewport, setPreviewViewport] = useState<"desktop" | "mobile">("desktop");

  // Super Admin workspace assignment state
  const [assignToAll, setAssignToAll] = useState(false);
  const [assignedTo, setAssignedTo] = useState<string[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState("");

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
    if (!isSuperAdmin) return;
    let active = true;
    setUsersLoading(true);
    getRegisteredUsers()
      .then((res) => {
        if (!active) return;
        setUsers(res.users.filter((u) => !isProtectedSuperAdmin(u)));
      })
      .catch(() => {
        if (active) setUsers([]);
      })
      .finally(() => {
        if (active) setUsersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isSuperAdmin]);

  useEffect(() => {
    if (!isSuperAdmin || !id) return;
    let active = true;
    setLoading(true);
    getTemplateById(id)
      .then((tpl) => {
        if (!active) return;
        setTemplateName(tpl.name);
        setSubject(tpl.subject);
        setHtmlContent(tpl.htmlContent);
        setAssignToAll(Boolean(tpl.assignToAll));
        setAssignedTo(tpl.assignedTo || []);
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
  }, [id, isSuperAdmin]);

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

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.companyName || "").toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const toggleUserAssignment = (userId: string) => {
    setAssignedTo((prev) =>
      prev.includes(userId) ? prev.filter((item) => item !== userId) : [...prev, userId]
    );
  };

  const handleSelectVisibleUsers = () => {
    const visibleIds = filteredUsers.map((u) => u.id);
    setAssignedTo((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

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
      const payload = {
        name: templateName.trim(),
        subject: subject.trim(),
        htmlContent,
        assignedTo: assignToAll ? [] : assignedTo,
        assignToAll,
      };
      const saved =
        isEditing && id
          ? await updateTemplate(id, payload)
          : await saveTemplate(payload);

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
    setAssignToAll(false);
    setAssignedTo([]);
    setSavedBanner(null);
    setErrorBanner(null);
    if (isEditing) navigate("/templates/new");
  };

  if (!isSuperAdmin) {
    return (
      <main className="ec-page">
        <div className="ec-shell ec-body" style={{ paddingTop: "3.5rem" }}>
          <section
            className="ec-card"
            style={{
              maxWidth: 560,
              margin: "0 auto",
              textAlign: "center",
              alignItems: "center",
              padding: "2.75rem 2rem",
              gap: "0.9rem",
            }}
          >
            <span
              style={{
                width: 56,
                height: 56,
                borderRadius: 16,
                background: "#f0fdfa",
                border: "1px solid #99f6e4",
                color: "#0d8a78",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Lock size={24} />
            </span>
            <h1 style={{ margin: 0, fontSize: "1.35rem", color: "#0a2540" }}>
              Templates are managed by Jervix
            </h1>
            <p
              style={{
                margin: 0,
                fontSize: "0.92rem",
                lineHeight: 1.6,
                color: "#475569",
                maxWidth: 440,
              }}
            >
              Only the Jervix Super Admin can create or edit HTML email templates.
              Any design prepared and assigned to your workspace is ready to preview
              and launch inside your Template Library.
            </p>
            <div style={{ display: "flex", gap: "0.65rem", marginTop: "0.5rem", flexWrap: "wrap", justifyContent: "center" }}>
              <Link to="/templates" className="ec-btn ec-btn--primary">
                Open Template Library
              </Link>
              <Link to="/campaigns" className="ec-btn ec-btn--ghost">
                Go to Campaign Studio
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="ec-page">
      <section className="ec-hero">
        <div className="ec-shell">
          <div className="ec-hero__top">
            <div className="ec-hero__copy">
              <span className="ec-hero__pill">
                <span className="ec-hero__dot" aria-hidden="true" />
                Super Admin · Template Studio
              </span>
              <h1>
                {isEditing ? "Edit" : "Create New"} <span>Email Template</span>
              </h1>
              <p>
                Craft custom HTML email designs, preview Desktop &amp; Mobile layouts live, and assign each template to specific customer workspaces or everyone.
              </p>
            </div>

            <div className="ec-hero__actions">
              <Link to="/templates" className="ec-hero-btn ec-hero-btn--ghost">
                ← Template Library
              </Link>
              <Link to="/campaigns" className="ec-hero-btn ec-hero-btn--primary">
                Campaign Studio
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
                  Open in Campaign Studio →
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
                  placeholder="e.g., {{business_name}} — Exclusive campaign preview"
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
                    "Paste or write your complete HTML email template code here...\n\nExample:\n<!DOCTYPE html>\n<html>\n  <body>\n    <h1>Hello {{business_name}} Team</h1>\n  </body>\n</html>"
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
                      {user?.defaultSenderName || user?.companyName || "Jervix Technologies"} &lt;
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

            {/* Assign to Customer Workspaces */}
            <section
              className="atm-studio-section"
              aria-label="Assign template to customer workspaces"
            >
              <div className="atm-studio-section__head">
                <div>
                  <span
                    className="ec-step-kicker"
                    style={{ display: "inline-flex", alignItems: "center", gap: "0.32rem" }}
                  >
                    <UserCheck size={13} /> Workspace Assignment
                  </span>
                  <h3>Who can see &amp; use this template?</h3>
                </div>
                <span
                  className={`atm-scope-badge${
                    assignToAll || assignedTo.length > 0 ? " is-active" : ""
                  }`}
                >
                  {assignToAll ? (
                    <>
                      <Globe2 size={13} /> All Workspaces
                    </>
                  ) : assignedTo.length > 0 ? (
                    <>
                      <Users size={13} /> {assignedTo.length} Selected
                    </>
                  ) : (
                    "Unassigned"
                  )}
                </span>
              </div>

              <div className="atm-mode-grid" role="radiogroup" aria-label="Assignment scope">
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
                    <small>Only the workspaces you pick below can see &amp; send this template.</small>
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
                    <small>Make this design available to every approved workspace automatically.</small>
                  </div>
                  <div className="atm-mode-card__radio" aria-hidden="true">
                    {assignToAll && <Check size={12} strokeWidth={3} />}
                  </div>
                </button>
              </div>

              {!assignToAll && (
                <div className="atm-picker">
                  <div className="atm-picker__toolbar">
                    <div className="atm-search">
                      <Search size={14} />
                      <input
                        type="search"
                        placeholder="Search user, company, or email..."
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                      />
                    </div>
                    <div className="atm-picker__actions">
                      <button
                        type="button"
                        className="atm-link-btn"
                        onClick={handleSelectVisibleUsers}
                        disabled={usersLoading || filteredUsers.length === 0}
                      >
                        Select Visible
                      </button>
                      <button
                        type="button"
                        className="atm-link-btn"
                        onClick={() => setAssignedTo([])}
                        disabled={assignedTo.length === 0}
                      >
                        Clear ({assignedTo.length})
                      </button>
                    </div>
                  </div>

                  {usersLoading ? (
                    <div className="atm-state">
                      <Loader2 size={18} className="atm-spin" />
                      <span>Loading registered customer workspaces...</span>
                    </div>
                  ) : filteredUsers.length === 0 ? (
                    <div className="atm-state">
                      <div className="atm-state__icon">
                        <Users size={18} />
                      </div>
                      <strong>
                        {users.length === 0
                          ? "No registered customer accounts yet"
                          : "No matching workspaces"}
                      </strong>
                      <span>
                        {users.length === 0
                          ? "You can still save this template now and assign it to customers later."
                          : "Try clearing or changing your search keyword."}
                      </span>
                    </div>
                  ) : (
                    <div className="atm-user-list">
                      {filteredUsers.map((u) => {
                        const checked = assignedTo.includes(u.id);
                        const approval = (u.approvalStatus || "approved").toLowerCase();
                        return (
                          <button
                            key={u.id}
                            type="button"
                            className={`atm-user-row${checked ? " is-selected" : ""}`}
                            onClick={() => toggleUserAssignment(u.id)}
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
            </section>

            <div className="ec-action-bar">
              <div className="ec-action-bar__summary">
                {errorBanner ? (
                  <span style={{ color: "#b91c1c", fontWeight: 700 }}>{errorBanner}</span>
                ) : savedBanner ? (
                  <span style={{ color: "#047857", fontWeight: 700 }}>
                    Saved &ldquo;{savedBanner.name}&rdquo; cleanly!
                  </span>
                ) : (
                  <>
                    <span>Visibility:</span>
                    <strong>
                      {assignToAll
                        ? "All Customer Workspaces"
                        : assignedTo.length === 0
                          ? "Unassigned (Super Admin only)"
                          : `${assignedTo.length} ${assignedTo.length === 1 ? "Workspace" : "Workspaces"}`}
                    </strong>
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
