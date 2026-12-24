import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Mail } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  applyBounceSuppression,
  applyPreviewMergeTags,
  deleteTemplate,
  getCampaignHistory,
  getCampaignHistoryById,
  getGroups,
  getLeads,
  getTemplates,
  isLeadSendable,
  saveTemplate,
  sendCampaign,
  sendTestEmail,
  syncAllCampaignStatuses,
  syncCampaignStatus,
  type CampaignHistoryRecord,
  type CampaignLeadRecipient,
  type ContactGroup,
  type EmailTemplate,
} from "../services/emailCampaignApi";
import {
  HistoryDetailModal,
  LaunchConfirmModal,
  SaveTemplateModal,
  SendTestModal,
  TemplatePreviewModal,
} from "../components/Campaigns/CampaignModals";
import {
  downloadSampleCsv,
  formatShortDate,
  parseRecipientsCsv,
  type CsvRecipientRow,
} from "../utils/csvParser";

type WorkspaceTab = "compose" | "templates" | "history";
type RecipientMode = "leads" | "groups" | "csv";

const MERGE_TAGS = ["{{name}}", "{{business_name}}", "{{unsubscribe_url}}"] as const;

export default function CampaignsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const requestedTemplateId = searchParams.get("templateId");
  const requestedLeadIds = searchParams.get("leads");
  const requestedGroup = searchParams.get("group");

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    requestedTab === "templates"
      ? "templates"
      : requestedTab === "history"
        ? "history"
        : "compose"
  );

  const [leads, setLeads] = useState<CampaignLeadRecipient[]>([]);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [history, setHistory] = useState<CampaignHistoryRecord[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);

  const [recipientMode, setRecipientMode] = useState<RecipientMode>(
    requestedGroup ? "groups" : "leads"
  );
  const [selectedGroupNames, setSelectedGroupNames] = useState<string[]>(
    requestedGroup ? [requestedGroup] : []
  );
  const [leadGroupFilter, setLeadGroupFilter] = useState<string>("__all__");
  const [leadSearch, setLeadSearch] = useState("");
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);

  const [csvRawText, setCsvRawText] = useState("");
  const [csvRows, setCsvRows] = useState<CsvRecipientRow[]>([]);
  const [selectedCsvIds, setSelectedCsvIds] = useState<string[]>([]);

  const [campaignTitle, setCampaignTitle] = useState(
    "Dec 2026 Free Single-Page Website Promo"
  );
  const [senderName, setSenderName] = useState(
    user?.defaultSenderName || user?.companyName || "Jervix Technologies"
  );
  const [senderEmail, setSenderEmail] = useState(
    user?.defaultSenderEmail || user?.email || "info@jervix.com"
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [subject, setSubject] = useState("");
  const [htmlContent, setHtmlContent] = useState("");
  const [previewViewport, setPreviewViewport] = useState<"desktop" | "mobile">("desktop");

  const [showSaveModal, setShowSaveModal] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [showTestModal, setShowTestModal] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [showLaunchModal, setShowLaunchModal] = useState(false);
  const [launchingCampaign, setLaunchingCampaign] = useState(false);
  const [previewingTemplate, setPreviewingTemplate] = useState<EmailTemplate | null>(null);
  const [activeHistoryRecord, setActiveHistoryRecord] = useState<CampaignHistoryRecord | null>(null);
  const [syncingHistoryAll, setSyncingHistoryAll] = useState(false);
  const [syncingHistoryId, setSyncingHistoryId] = useState<string | null>(null);
  const [deletingTemplateId, setDeletingTemplateId] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const subjectInputRef = useRef<HTMLInputElement>(null);
  const htmlTextareaRef = useRef<HTMLTextAreaElement>(null);
  const activeEditorRef = useRef<"subject" | "html">("html");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setErrorBanner(null);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingInitial(true);
    try {
      const [fetchedLeads, fetchedGroups, fetchedTemplates, fetchedHistory] = await Promise.all([
        getLeads(),
        getGroups(),
        getTemplates(),
        getCampaignHistory(),
      ]);
      const processedLeads = applyBounceSuppression(fetchedLeads, fetchedHistory);
      setLeads(processedLeads);
      setTemplates(fetchedTemplates);
      setHistory(fetchedHistory);

      const mergedGroups = new Map<string, ContactGroup>();
      fetchedGroups.forEach((g) => mergedGroups.set(g.name.toLowerCase(), g));
      processedLeads.forEach((l) => {
        (l.groups || []).forEach((name) => {
          const key = name.toLowerCase();
          if (!mergedGroups.has(key)) {
            mergedGroups.set(key, {
              id: `grp-derived-${key.replace(/\s+/g, "-")}`,
              name,
            });
          }
        });
      });
      const finalGroups = Array.from(mergedGroups.values());
      setGroups(finalGroups);

      if (requestedGroup) {
        const matched = finalGroups.find(
          (g) => g.name.toLowerCase() === requestedGroup.toLowerCase()
        );
        setRecipientMode("groups");
        setSelectedGroupNames([matched ? matched.name : requestedGroup]);
      } else if (requestedLeadIds) {
        const ids = requestedLeadIds
          .split(",")
          .map((id) => id.trim())
          .filter(Boolean);
        const validIds = processedLeads
          .filter((l) => isLeadSendable(l) && ids.includes(l.id))
          .map((l) => l.id);
        setSelectedLeadIds(validIds);
      } else {
        setSelectedLeadIds([]);
      }

      if (fetchedTemplates.length > 0) {
        const matchedTemplate = requestedTemplateId
          ? fetchedTemplates.find((tpl) => tpl.id === requestedTemplateId)
          : undefined;
        const initialTpl = matchedTemplate || fetchedTemplates[0];
        setSelectedTemplateId(initialTpl.id);
        setSubject(initialTpl.subject);
        setHtmlContent(initialTpl.htmlContent);
        if (matchedTemplate) {
          setActiveTab("compose");
          showToast(`Loaded template "${matchedTemplate.name}".`);
        }
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Unable to load email campaign workspace."
      );
    } finally {
      setLoadingInitial(false);
    }
  }, [requestedGroup, requestedLeadIds, requestedTemplateId, showToast]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleTabChange = (nextTab: WorkspaceTab) => {
    setActiveTab(nextTab);
    setSearchParams(nextTab === "compose" ? {} : { tab: nextTab }, { replace: true });
  };

  const filteredLeads = useMemo(() => {
    const query = leadSearch.trim().toLowerCase();
    return leads.filter((lead) => {
      const matchesGroup =
        leadGroupFilter === "__all__"
          ? true
          : (lead.groups || []).some(
              (g) => g.toLowerCase() === leadGroupFilter.toLowerCase()
            );
      const matchesQuery =
        !query ||
        lead.name.toLowerCase().includes(query) ||
        lead.email.toLowerCase().includes(query) ||
        lead.businessName.toLowerCase().includes(query) ||
        lead.source.toLowerCase().includes(query) ||
        (lead.groups || []).some((g) => g.toLowerCase().includes(query));
      return matchesGroup && matchesQuery;
    });
  }, [leads, leadSearch, leadGroupFilter]);

  const groupStats = useMemo(() => {
    return groups.map((grp) => {
      const members = leads.filter((l) =>
        (l.groups || []).some((g) => g.toLowerCase() === grp.name.toLowerCase())
      );
      const subscribed = members.filter((l) => isLeadSendable(l)).length;
      const bounced = members.filter((l) => Boolean(l.bounced)).length;
      const unsubscribed = members.filter((l) => Boolean(l.unsubscribed) && !l.bounced).length;
      return {
        ...grp,
        total: members.length,
        subscribed,
        bounced,
        unsubscribed,
      };
    });
  }, [groups, leads]);

  const groupRecipients = useMemo(() => {
    if (selectedGroupNames.length === 0) return [];
    const lowerSet = new Set(selectedGroupNames.map((n) => n.toLowerCase()));
    const seen = new Set<string>();
    return leads.filter((l) => {
      if (!isLeadSendable(l)) return false;
      const inGroup = (l.groups || []).some((g) => lowerSet.has(g.toLowerCase()));
      if (!inGroup) return false;
      const key = l.email.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [leads, selectedGroupNames]);

  const selectableFilteredLeads = useMemo(
    () => filteredLeads.filter((l) => isLeadSendable(l)),
    [filteredLeads]
  );

  const allFilteredLeadsSelected =
    selectableFilteredLeads.length > 0 &&
    selectableFilteredLeads.every((l) => selectedLeadIds.includes(l.id));

  const suppressedEmails = useMemo(
    () =>
      new Set(
        leads
          .filter((l) => !isLeadSendable(l))
          .map((l) => l.email.toLowerCase())
      ),
    [leads]
  );

  const validCsvRows = useMemo(
    () => csvRows.filter((r) => r.valid && !suppressedEmails.has(r.email.toLowerCase())),
    [csvRows, suppressedEmails]
  );
  const invalidCsvCount = useMemo(
    () => csvRows.filter((r) => !r.valid || suppressedEmails.has(r.email.toLowerCase())).length,
    [csvRows, suppressedEmails]
  );
  const allCsvSelected =
    validCsvRows.length > 0 && validCsvRows.every((r) => selectedCsvIds.includes(r.id));

  const selectedRecipients = useMemo(() => {
    if (recipientMode === "leads") {
      return leads
        .filter((l) => isLeadSendable(l) && selectedLeadIds.includes(l.id))
        .map((l) => ({ name: l.name, email: l.email, businessName: l.businessName }));
    }
    if (recipientMode === "groups") {
      return groupRecipients.map((l) => ({
        name: l.name,
        email: l.email,
        businessName: l.businessName,
      }));
    }
    return validCsvRows
      .filter((r) => selectedCsvIds.includes(r.id))
      .map((r) => ({ name: r.name, email: r.email, businessName: r.businessName }));
  }, [groupRecipients, leads, recipientMode, selectedCsvIds, selectedLeadIds, validCsvRows]);

  const previewSample = useMemo(() => {
    if (selectedRecipients.length > 0) {
      return {
        name: selectedRecipients[0].name,
        businessName: selectedRecipients[0].businessName,
        email: selectedRecipients[0].email,
      };
    }
    return {
      name: "Rohan Verma",
      businessName: "FinScale Labs",
      email: "rohan@finscalelabs.in",
    };
  }, [selectedRecipients]);

  const renderedPreviewSubject = useMemo(
    () => applyPreviewMergeTags(subject || "(No subject entered yet)", previewSample),
    [previewSample, subject]
  );

  const renderedPreviewHtml = useMemo(
    () => applyPreviewMergeTags(htmlContent, previewSample),
    [htmlContent, previewSample]
  );

  const toggleGroupSelection = (groupName: string) => {
    setSelectedGroupNames((prev) =>
      prev.some((g) => g.toLowerCase() === groupName.toLowerCase())
        ? prev.filter((g) => g.toLowerCase() !== groupName.toLowerCase())
        : [...prev, groupName]
    );
  };

  const handleToggleLead = (id: string) => {
    const target = leads.find((l) => l.id === id);
    if (!target || !isLeadSendable(target)) return;
    setSelectedLeadIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleAllFilteredLeads = () => {
    const visibleIds = selectableFilteredLeads.map((l) => l.id);
    if (allFilteredLeadsSelected) {
      setSelectedLeadIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedLeadIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const processCsvInput = (raw: string) => {
    setCsvRawText(raw);
    const parsed = parseRecipientsCsv(raw);
    setCsvRows(parsed);
    setSelectedCsvIds(parsed.filter((r) => r.valid).map((r) => r.id));
  };

  const handleCsvFileUpload = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      processCsvInput(content);
      showToast(`Imported CSV "${file.name}".`);
    };
    reader.readAsText(file);
  };

  const handleToggleCsvRow = (id: string) => {
    setSelectedCsvIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleAllCsv = () => {
    if (allCsvSelected) {
      setSelectedCsvIds([]);
    } else {
      setSelectedCsvIds(validCsvRows.map((r) => r.id));
    }
  };

  const handleLoadTemplate = (template: EmailTemplate) => {
    setSelectedTemplateId(template.id);
    setSubject(template.subject);
    setHtmlContent(template.htmlContent);
    if (!campaignTitle.trim()) {
      setCampaignTitle(template.name);
    }
    setActiveTab("compose");
    showToast(`Loaded template "${template.name}".`);
  };

  const handleInsertMergeTag = (tag: string) => {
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
  };

  const handleSaveTemplate = async (templateName: string) => {
    setSavingTemplate(true);
    try {
      const saved = await saveTemplate({
        name: templateName,
        subject,
        htmlContent,
      });
      setTemplates((prev) => [saved, ...prev]);
      setSelectedTemplateId(saved.id);
      setShowSaveModal(false);
      showToast(`Template "${saved.name}" saved.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Could not save template.");
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (template: EmailTemplate) => {
    setDeletingTemplateId(template.id);
    try {
      await deleteTemplate(template.id);
      setTemplates((prev) => prev.filter((t) => t.id !== template.id));
      if (selectedTemplateId === template.id) {
        setSelectedTemplateId("");
      }
      showToast(`Template "${template.name}" deleted.`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Could not delete template.");
    } finally {
      setDeletingTemplateId(null);
    }
  };

  const handleOpenHistoryDetail = async (record: CampaignHistoryRecord) => {
    setActiveHistoryRecord(record);
    try {
      const detailed = await getCampaignHistoryById(record.id);
      setActiveHistoryRecord((current) => (current?.id === detailed.id ? detailed : current));
    } catch {
      // Keep summary record already displayed
    }
  };

  const handleSyncAllHistory = async () => {
    setSyncingHistoryAll(true);
    setErrorBanner(null);
    try {
      const result = await syncAllCampaignStatuses();
      setHistory(result.records);
      showToast(result.message);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Unable to sync statuses from Brevo.");
    } finally {
      setSyncingHistoryAll(false);
    }
  };

  const handleSyncHistoryRecord = async (id: string) => {
    setSyncingHistoryId(id);
    setErrorBanner(null);
    try {
      const result = await syncCampaignStatus(id);
      setActiveHistoryRecord((current) =>
        current?.id === result.record.id ? result.record : current
      );
      setHistory((prev) =>
        prev.map((item) => (item.id === result.record.id ? result.record : item))
      );
      showToast(result.message);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Unable to sync campaign status from Brevo.");
    } finally {
      setSyncingHistoryId(null);
    }
  };

  const handleSendTest = async (testEmail: string) => {
    setSendingTest(true);
    try {
      const result = await sendTestEmail({
        testEmail,
        senderName: senderName.trim() || "Jervix Technologies",
        senderEmail: senderEmail.trim() || "info@jervix.com",
        subject,
        htmlContent,
      });
      setShowTestModal(false);
      showToast(result.message);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Could not send test email.");
    } finally {
      setSendingTest(false);
    }
  };

  const validateBeforeLaunch = (): boolean => {
    if (selectedRecipients.length === 0) {
      setErrorBanner("Select at least 1 recipient in Step 1 before launching.");
      return false;
    }
    if (!campaignTitle.trim()) {
      setErrorBanner("Enter an internal Campaign Title in Step 2.");
      return false;
    }
    if (!subject.trim()) {
      setErrorBanner("Enter an email Subject Line before launching.");
      return false;
    }
    if (!htmlContent.trim()) {
      setErrorBanner("HTML email body cannot be empty.");
      return false;
    }
    setErrorBanner(null);
    return true;
  };

  const handleOpenLaunchConfirm = () => {
    if (validateBeforeLaunch()) {
      setShowLaunchModal(true);
    }
  };

  const handleConfirmLaunch = async () => {
    setLaunchingCampaign(true);
    try {
      const created = await sendCampaign({
        campaignTitle: campaignTitle.trim(),
        senderName: senderName.trim() || "Jervix Technologies",
        senderEmail: senderEmail.trim() || "info@jervix.com",
        subject: subject.trim(),
        htmlContent,
        recipients: selectedRecipients,
      });
      setHistory((prev) => [created, ...prev]);
      setShowLaunchModal(false);
      setActiveTab("history");
      setActiveHistoryRecord(created);
      showToast(
        `Campaign "${created.campaignTitle}" launched to ${created.total} recipients.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Campaign dispatch failed.");
    } finally {
      setLaunchingCampaign(false);
    }
  };

  return (
    <main className="ec-page">
      <section className="ec-hero">
        <div className="ec-shell">
          <div className="ec-hero__top ec-hero__top--with-tabs">
            <div className="ec-hero__copy">
              <span className="ec-hero__pill">
                <span className="ec-hero__dot" aria-hidden="true" />
                Email Marketing · Campaign Studio
              </span>
              <h1>
                Bulk Promotional <span>Email Campaigns</span>
              </h1>
              <p>
                Select leads or import CSV contacts, craft branded HTML campaigns with merge tags, preview Desktop &amp; Mobile layouts, and monitor delivery history.
              </p>
            </div>

            <div className="ec-hero__actions">
              <Link to="/templates/new" className="ec-hero-btn ec-hero-btn--primary">
                + Create Template
              </Link>
              <button
                type="button"
                className="ec-hero-btn ec-hero-btn--ghost"
                onClick={() => void loadWorkspaceData()}
                disabled={loadingInitial}
              >
                {loadingInitial ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>

          <nav className="ec-tabs" aria-label="Email campaign sections">
            <button
              type="button"
              className={`ec-tab${activeTab === "compose" ? " is-active" : ""}`}
              onClick={() => handleTabChange("compose")}
            >
              <Mail size={16} />
              <span>Compose Campaign</span>
              <span className="ec-tab__badge">{selectedRecipients.length}</span>
            </button>
            <button
              type="button"
              className={`ec-tab${activeTab === "templates" ? " is-active" : ""}`}
              onClick={() => handleTabChange("templates")}
            >
              <span>Saved Templates</span>
              <span className="ec-tab__badge">{templates.length}</span>
            </button>
            <button
              type="button"
              className={`ec-tab${activeTab === "history" ? " is-active" : ""}`}
              onClick={() => handleTabChange("history")}
            >
              <span>Campaign History</span>
              <span className="ec-tab__badge">{history.length}</span>
            </button>
          </nav>
        </div>
      </section>

      <div className="ec-shell ec-body">
        {toastMessage && (
          <div className="ec-banner ec-banner--success" role="status">
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label="Dismiss notification"
            >
              ✕
            </button>
          </div>
        )}

        {errorBanner && (
          <div className="ec-banner ec-banner--error" role="alert">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              aria-label="Dismiss error"
            >
              ✕
            </button>
          </div>
        )}

        {loadingInitial ? (
          <div className="ec-card ec-loading">Loading campaign workspace...</div>
        ) : activeTab === "compose" ? (
          <div className="ec-compose-flow">
            {/* STEP 1: RECIPIENTS SELECTION */}
            <section className="ec-card" aria-labelledby="ec-step-1">
              <div className="ec-card__head">
                <div>
                  <span className="ec-step-kicker">Step 1 · Audience</span>
                  <h2 id="ec-step-1">Recipients Selection</h2>
                </div>
                <span className="ec-selected-badge">
                  Selected Recipients: <strong>{selectedRecipients.length}</strong>
                </span>
              </div>

              <div className="ec-mode-bar">
                <div className="ec-mode-pills" role="tablist" aria-label="Recipient source">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={recipientMode === "groups"}
                    className={`ec-mode-pill${recipientMode === "groups" ? " is-active" : ""}`}
                    onClick={() => setRecipientMode("groups")}
                  >
                    Send by Group ({groups.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={recipientMode === "leads"}
                    className={`ec-mode-pill${recipientMode === "leads" ? " is-active" : ""}`}
                    onClick={() => setRecipientMode("leads")}
                  >
                    Individual Contacts ({leads.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={recipientMode === "csv"}
                    className={`ec-mode-pill${recipientMode === "csv" ? " is-active" : ""}`}
                    onClick={() => setRecipientMode("csv")}
                  >
                    Upload CSV / Paste Emails ({validCsvRows.length})
                  </button>
                </div>

                {recipientMode === "leads" ? (
                  <div className="ec-search-row">
                    <input
                      type="search"
                      className="ec-search-input"
                      placeholder="Search name, email, business, or group..."
                      value={leadSearch}
                      onChange={(e) => setLeadSearch(e.target.value)}
                    />
                  </div>
                ) : recipientMode === "groups" ? (
                  <Link to="/contacts" className="ec-btn ec-btn--ghost ec-btn--sm">
                    + Manage Groups
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="ec-btn ec-btn--ghost ec-btn--sm"
                    onClick={downloadSampleCsv}
                  >
                    Download Sample CSV
                  </button>
                )}
              </div>

              {recipientMode === "groups" ? (
                <div style={{ display: "grid", gap: "1rem" }}>
                  {groupStats.length === 0 ? (
                    <div className="ec-preview-empty" style={{ minHeight: 160 }}>
                      <strong>No contact groups created yet</strong>
                      <p>
                        Create groups like Restaurant, Institute, or College inside Contacts &amp; Groups to target them in one click.
                      </p>
                      <Link to="/contacts" className="ec-btn ec-btn--primary ec-btn--sm">
                        Go to Contacts &amp; Groups
                      </Link>
                    </div>
                  ) : (
                    <>
                      <div className="ec-group-select-grid">
                        {groupStats.map((grp) => {
                          const isSelected = selectedGroupNames.some(
                            (g) => g.toLowerCase() === grp.name.toLowerCase()
                          );
                          return (
                            <label
                              key={grp.id}
                              className={`ec-group-select-card${isSelected ? " is-selected" : ""}`}
                            >
                              <div>
                                <strong>{grp.name}</strong>
                                <span>
                                  {grp.subscribed} sendable contact
                                  {grp.subscribed === 1 ? "" : "s"}
                                </span>
                                {(grp.bounced > 0 || grp.unsubscribed > 0) && (
                                  <small>
                                    {[
                                      grp.bounced > 0 ? `${grp.bounced} bounced` : "",
                                      grp.unsubscribed > 0 ? `${grp.unsubscribed} unsubscribed` : "",
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}{" "}
                                    (auto-skipped)
                                  </small>
                                )}
                              </div>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleGroupSelection(grp.name)}
                                aria-label={`Select group ${grp.name}`}
                              />
                            </label>
                          );
                        })}
                      </div>

                      {selectedGroupNames.length > 0 && (
                        <div className="ec-table-shell">
                          <div className="ec-table-toolbar">
                            <span className="ec-check-label">
                              Selected group{selectedGroupNames.length === 1 ? "" : "s"}:{" "}
                              {selectedGroupNames.join(", ")} ({groupRecipients.length} subscribed)
                            </span>
                            <button
                              type="button"
                              className="ec-text-btn"
                              onClick={() => setSelectedGroupNames([])}
                            >
                              Clear selection
                            </button>
                          </div>
                          <div className="ec-table-scroll">
                            <table className="ec-table">
                              <thead>
                                <tr>
                                  <th>Name</th>
                                  <th>Email</th>
                                  <th>Business</th>
                                  <th>Group(s)</th>
                                </tr>
                              </thead>
                              <tbody>
                                {groupRecipients.length === 0 ? (
                                  <tr>
                                    <td colSpan={4} className="ec-empty-cell">
                                      No subscribed contacts in the selected group(s).
                                    </td>
                                  </tr>
                                ) : (
                                  groupRecipients.map((lead) => (
                                    <tr key={lead.id}>
                                      <td>
                                        <strong>{lead.name}</strong>
                                      </td>
                                      <td>{lead.email}</td>
                                      <td>{lead.businessName}</td>
                                      <td>
                                        <div className="ec-group-tags">
                                          {(lead.groups || []).map((g) => (
                                            <span key={g} className="ec-group-tag">
                                              {g}
                                            </span>
                                          ))}
                                        </div>
                                      </td>
                                    </tr>
                                  ))
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              ) : recipientMode === "leads" ? (
                <div style={{ display: "grid", gap: "0.85rem" }}>
                  {groups.length > 0 && (
                    <div className="ec-group-bar">
                      <button
                        type="button"
                        className={`ec-group-pill${leadGroupFilter === "__all__" ? " is-active" : ""}`}
                        onClick={() => setLeadGroupFilter("__all__")}
                      >
                        All Groups
                      </button>
                      {groups.map((grp) => (
                        <button
                          key={grp.id}
                          type="button"
                          className={`ec-group-pill${
                            leadGroupFilter.toLowerCase() === grp.name.toLowerCase()
                              ? " is-active"
                              : ""
                          }`}
                          onClick={() => setLeadGroupFilter(grp.name)}
                        >
                          {grp.name}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="ec-table-shell">
                    <div className="ec-table-toolbar">
                      <label className="ec-check-label">
                        <input
                          type="checkbox"
                          checked={allFilteredLeadsSelected}
                          onChange={handleToggleAllFilteredLeads}
                        />
                        <span>Select All ({selectableFilteredLeads.length} subscribed showing)</span>
                      </label>
                      <Link to="/contacts" className="ec-text-btn">
                        Manage Contacts →
                      </Link>
                    </div>

                    <div className="ec-table-scroll">
                      <table className="ec-table ec-table--clickable">
                        <thead>
                          <tr>
                            <th className="ec-col-check" aria-label="Select" />
                            <th>Lead Name</th>
                            <th>Email</th>
                            <th>Business Name</th>
                            <th>Group / Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredLeads.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="ec-empty-cell">
                                {leads.length === 0
                                  ? "No contacts yet. Add contacts or switch to CSV upload."
                                  : `No leads match "${leadSearch}".`}
                              </td>
                            </tr>
                          ) : (
                            filteredLeads.map((lead) => {
                              const sendable = isLeadSendable(lead);
                              const checked = sendable && selectedLeadIds.includes(lead.id);
                              return (
                                <tr
                                  key={lead.id}
                                  className={checked ? "is-selected" : ""}
                                  onClick={() => sendable && handleToggleLead(lead.id)}
                                  style={!sendable ? { opacity: 0.65, cursor: "not-allowed" } : undefined}
                                >
                                  <td
                                    className="ec-col-check"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={!sendable}
                                      onChange={() => handleToggleLead(lead.id)}
                                      aria-label={`Select ${lead.name}`}
                                    />
                                  </td>
                                  <td>
                                    <strong>{lead.name}</strong>
                                  </td>
                                  <td>{lead.email}</td>
                                  <td>{lead.businessName}</td>
                                  <td>
                                    {lead.bounced ? (
                                      <span
                                        className="ec-status-pill ec-status-pill--bounced"
                                        title={lead.bounceReason || "Bounced / Failed email (auto-skipped)"}
                                      >
                                        {lead.bounceStatus || "Bounced"}
                                      </span>
                                    ) : lead.unsubscribed ? (
                                      <span className="ec-status-pill ec-status-pill--failed">
                                        Unsubscribed
                                      </span>
                                    ) : lead.groups && lead.groups.length > 0 ? (
                                      <div className="ec-group-tags">
                                        {lead.groups.map((g) => (
                                          <span key={g} className="ec-group-tag">
                                            {g}
                                          </span>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="ec-source-pill">{lead.source}</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="ec-csv-panel">
                  <div className="ec-csv-inputs">
                    <div className="ec-csv-drop">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,.txt"
                        className="ec-sr-only"
                        onChange={(e) => handleCsvFileUpload(e.target.files?.[0])}
                      />
                      <button
                        type="button"
                        className="ec-btn ec-btn--ghost"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        Choose CSV File
                      </button>
                      <span>
                        Supports columns: <code>name</code>, <code>email</code>,{" "}
                        <code>business_name</code>
                      </span>
                    </div>

                    <textarea
                      className="ec-csv-textarea"
                      rows={5}
                      placeholder={
                        "name,email,business_name\nRohan Verma,rohan@finscalelabs.in,FinScale Labs\nAnanya Sharma,ananya@medbridgecare.com,MedBridge Care"
                      }
                      value={csvRawText}
                      onChange={(e) => processCsvInput(e.target.value)}
                    />
                  </div>

                  {csvRows.length > 0 && (
                    <div className="ec-table-shell">
                      <div className="ec-table-toolbar">
                        <label className="ec-check-label">
                          <input
                            type="checkbox"
                            checked={allCsvSelected}
                            onChange={handleToggleAllCsv}
                          />
                          <span>
                            Select All Valid ({validCsvRows.length} valid
                            {invalidCsvCount > 0
                              ? `, ${invalidCsvCount} invalid skipped`
                              : ""}
                            )
                          </span>
                        </label>
                        <button
                          type="button"
                          className="ec-text-btn"
                          onClick={() => processCsvInput("")}
                        >
                          Clear CSV
                        </button>
                      </div>
                      <div className="ec-table-scroll">
                        <table className="ec-table ec-table--clickable">
                          <thead>
                            <tr>
                              <th className="ec-col-check" aria-label="Select" />
                              <th>Name</th>
                              <th>Email</th>
                              <th>Business Name</th>
                              <th>Validation</th>
                            </tr>
                          </thead>
                          <tbody>
                            {csvRows.map((row) => {
                              const checked = row.valid && selectedCsvIds.includes(row.id);
                              return (
                                <tr
                                  key={row.id}
                                  className={checked ? "is-selected" : ""}
                                  onClick={() => row.valid && handleToggleCsvRow(row.id)}
                                >
                                  <td
                                    className="ec-col-check"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={!row.valid}
                                      onChange={() => handleToggleCsvRow(row.id)}
                                      aria-label={`Select ${row.email}`}
                                    />
                                  </td>
                                  <td>
                                    <strong>{row.name}</strong>
                                  </td>
                                  <td>{row.email}</td>
                                  <td>{row.businessName}</td>
                                  <td>
                                    <span
                                      className={`ec-status-pill ${
                                        row.valid
                                          ? "ec-status-pill--sent"
                                          : "ec-status-pill--failed"
                                      }`}
                                    >
                                      {row.valid ? "Valid" : "Invalid Email"}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* STEP 2: EMAIL COMPOSER & LIVE PREVIEW */}
            <section className="ec-card" aria-labelledby="ec-step-2">
              <div className="ec-card__head">
                <div>
                  <span className="ec-step-kicker">Step 2 · Design &amp; Content</span>
                  <h2 id="ec-step-2">Email Composer &amp; Live Preview</h2>
                </div>

                <div className="ec-template-loader">
                  <label htmlFor="ec-template-select">Saved Template</label>
                  <select
                    id="ec-template-select"
                    value={selectedTemplateId}
                    onChange={(e) => {
                      const found = templates.find((t) => t.id === e.target.value);
                      if (found) handleLoadTemplate(found);
                    }}
                  >
                    {templates.length === 0 ? (
                      <option value="">No saved templates yet</option>
                    ) : (
                      templates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div className="ec-meta-grid">
                <label className="ec-field">
                  <span>Campaign Title (Internal)</span>
                  <input
                    type="text"
                    value={campaignTitle}
                    onChange={(e) => setCampaignTitle(e.target.value)}
                    placeholder="e.g., Dec 2026 Free Single-Page Website Promo"
                  />
                </label>

                <label className="ec-field">
                  <span>Sender Name</span>
                  <input
                    type="text"
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder="Your Company Name"
                  />
                </label>

                <label className="ec-field">
                  <span>Sender Email</span>
                  <input
                    type="email"
                    value={senderEmail}
                    onChange={(e) => setSenderEmail(e.target.value)}
                    placeholder="info@company.com"
                  />
                </label>

                <label className="ec-field ec-field--full">
                  <span>Subject Line</span>
                  <input
                    ref={subjectInputRef}
                    type="text"
                    value={subject}
                    onFocus={() => {
                      activeEditorRef.current = "subject";
                    }}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Enter compelling email subject line..."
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
                  Inserts at cursor in Subject or HTML editor
                </span>
              </div>

              <div className="ec-split-editor">
                <div className="ec-editor-pane">
                  <div className="ec-pane-header">
                    <strong>HTML Code / Content Editor</strong>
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
                    spellCheck={false}
                    aria-label="HTML Email Code Editor"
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
                        {senderName || "Campaign Team"} &lt;
                        {senderEmail || "info@jervix.com"}&gt;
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
                        title="Live HTML Email Preview"
                        srcDoc={renderedPreviewHtml}
                      />
                    ) : (
                      <div className="ec-preview-empty">
                        <strong>Preview waiting for HTML</strong>
                        <p>
                          Write or paste HTML on the left, or load a saved template above.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* STEP 3: ACTION BAR */}
              <div className="ec-action-bar">
                <div className="ec-action-bar__summary">
                  <span>Ready summary:</span>
                  <strong>
                    {selectedRecipients.length} recipient
                    {selectedRecipients.length === 1 ? "" : "s"}
                  </strong>
                  <span>·</span>
                  <span>From {senderEmail || "info@jervix.com"}</span>
                </div>

                <div className="ec-action-bar__buttons">
                  <button
                    type="button"
                    className="ec-btn ec-btn--ghost"
                    onClick={() => setShowSaveModal(true)}
                  >
                    Save as Template
                  </button>
                  <button
                    type="button"
                    className="ec-btn ec-btn--secondary"
                    onClick={() => setShowTestModal(true)}
                  >
                    Send Test Email
                  </button>
                  <button
                    type="button"
                    className="ec-btn ec-btn--primary"
                    onClick={handleOpenLaunchConfirm}
                  >
                    Launch Campaign
                  </button>
                </div>
              </div>
            </section>
          </div>
        ) : activeTab === "templates" ? (
          <section className="ec-card" aria-labelledby="ec-templates-heading">
            <div className="ec-card__head">
              <div>
                <span className="ec-step-kicker">Reusable Layouts</span>
                <h2 id="ec-templates-heading">Saved Email Templates</h2>
              </div>
              <div className="ec-template-tools">
                <Link to="/templates/new" className="ec-btn ec-btn--primary">
                  + Create New Template
                </Link>
                <button
                  type="button"
                  className="ec-btn ec-btn--ghost"
                  onClick={() => handleTabChange("compose")}
                >
                  Back to Composer
                </button>
              </div>
            </div>

            {templates.length === 0 ? (
              <div className="ec-preview-empty">
                <strong>No saved email templates yet</strong>
                <p>
                  Create your first reusable HTML promotional template to load it into campaigns in one click.
                </p>
                <Link to="/templates/new" className="ec-btn ec-btn--primary">
                  + Create New Template
                </Link>
              </div>
            ) : (
              <div className="ec-templates-grid">
                {templates.map((tpl) => (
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
                        onClick={() => handleLoadTemplate(tpl)}
                      >
                        Load in Composer
                      </button>
                      <button
                        type="button"
                        className="ec-btn ec-btn--ghost ec-btn--sm"
                        onClick={() => setPreviewingTemplate(tpl)}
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
                      {!tpl.isDefault && (
                        <button
                          type="button"
                          className="ec-btn ec-btn--danger ec-btn--sm"
                          disabled={deletingTemplateId === tpl.id}
                          onClick={() => void handleDeleteTemplate(tpl)}
                        >
                          {deletingTemplateId === tpl.id ? "Deleting..." : "Delete"}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section className="ec-card" aria-labelledby="ec-history-heading">
            <div className="ec-card__head">
              <div>
                <span className="ec-step-kicker">Dispatch Logs</span>
                <h2 id="ec-history-heading">Campaign History</h2>
              </div>
              <div className="ec-inline-actions">
                <button
                  type="button"
                  className="ec-btn ec-btn--ghost ec-btn--sm"
                  onClick={() => void handleSyncAllHistory()}
                  disabled={syncingHistoryAll}
                >
                  {syncingHistoryAll ? "Syncing Brevo..." : "Sync Brevo Status"}
                </button>
                <span className="ec-muted-note">
                  Click any row to inspect real Brevo statuses
                </span>
              </div>
            </div>

            <div className="ec-table-scroll ec-table-scroll--tall">
              <table className="ec-table ec-table--clickable">
                <thead>
                  <tr>
                    <th>Campaign Title</th>
                    <th>Subject</th>
                    <th>Total</th>
                    <th>Delivered</th>
                    <th>Opened</th>
                    <th>Clicked</th>
                    <th>Bounced / Failed</th>
                    <th>Status</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="ec-empty-cell">
                        No campaigns dispatched yet. Compose and launch your first campaign in Step 1–3.
                      </td>
                    </tr>
                  ) : (
                    history.map((item) => (
                      <tr key={item.id} onClick={() => void handleOpenHistoryDetail(item)}>
                        <td>
                          <strong>{item.campaignTitle}</strong>
                          <small>{item.senderEmail}</small>
                        </td>
                        <td className="ec-subject-cell">{item.subject}</td>
                        <td>{item.total}</td>
                        <td className="is-num-green">{item.delivered}</td>
                        <td>{item.opened}</td>
                        <td>{item.clicked}</td>
                        <td className={item.failed > 0 ? "is-num-red" : ""}>{item.failed}</td>
                        <td>
                          <span
                            className={`ec-status-pill ec-status-pill--${item.status.toLowerCase()}`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td>{formatShortDate(item.date)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>

      {showSaveModal && (
        <SaveTemplateModal
          initialName={campaignTitle || ""}
          subject={subject}
          saving={savingTemplate}
          onClose={() => setShowSaveModal(false)}
          onConfirm={handleSaveTemplate}
        />
      )}

      {showTestModal && (
        <SendTestModal
          senderEmail={senderEmail}
          subject={subject}
          sending={sendingTest}
          onClose={() => setShowTestModal(false)}
          onConfirm={handleSendTest}
        />
      )}

      {showLaunchModal && (
        <LaunchConfirmModal
          campaignTitle={campaignTitle}
          senderName={senderName}
          senderEmail={senderEmail}
          subject={subject}
          recipientCount={selectedRecipients.length}
          launching={launchingCampaign}
          onClose={() => setShowLaunchModal(false)}
          onConfirm={handleConfirmLaunch}
        />
      )}

      {previewingTemplate && (
        <TemplatePreviewModal
          template={previewingTemplate}
          onClose={() => setPreviewingTemplate(null)}
          onLoadTemplate={handleLoadTemplate}
        />
      )}

      {activeHistoryRecord && (
        <HistoryDetailModal
          record={activeHistoryRecord}
          syncing={syncingHistoryId === activeHistoryRecord.id}
          onSync={() => void handleSyncHistoryRecord(activeHistoryRecord.id)}
          onClose={() => setActiveHistoryRecord(null)}
        />
      )}
    </main>
  );
}
