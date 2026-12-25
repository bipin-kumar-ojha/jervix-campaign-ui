import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Eye,
  FileSpreadsheet,
  FolderKanban,
  Mail,
  Monitor,
  RefreshCw,
  Save,
  Search,
  Send,
  Smartphone,
  Sparkles,
  Upload,
  Users,
} from "lucide-react";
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
  buildRecipientsFromMapping,
  downloadSampleCsv,
  formatShortDate,
  inspectRawCsv,
  type CsvRecipientRow,
} from "../utils/csvParser";
import "./CampaignsPage.scss";

type WorkspaceTab = "compose" | "templates" | "history";
type ComposeStep = 1 | 2 | 3;
type RecipientMode = "groups" | "leads" | "csv";
type CanvasMode = "desktop" | "mobile" | "code";

const MERGE_TAGS = ["{{business_name}}", "{{name}}", "{{unsubscribe_url}}"] as const;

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
  const [composeStep, setComposeStep] = useState<ComposeStep>(1);

  const [leads, setLeads] = useState<CampaignLeadRecipient[]>([]);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [history, setHistory] = useState<CampaignHistoryRecord[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);

  // Audience state (starts with 0 selected unless passed via URL)
  const [recipientMode, setRecipientMode] = useState<RecipientMode>(
    requestedGroup ? "groups" : "leads"
  );
  const [selectedGroupNames, setSelectedGroupNames] = useState<string[]>(
    requestedGroup ? [requestedGroup] : []
  );
  const [groupSearch, setGroupSearch] = useState("");
  const [leadGroupFilter, setLeadGroupFilter] = useState<string>("__all__");
  const [leadSearch, setLeadSearch] = useState("");
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);

  // Smart CSV state
  const [csvRawText, setCsvRawText] = useState("");
  const [csvFileName, setCsvFileName] = useState("");
  const [csvRows, setCsvRows] = useState<CsvRecipientRow[]>([]);
  const [csvDuplicates, setCsvDuplicates] = useState(0);
  const [csvInvalid, setCsvInvalid] = useState(0);
  const [selectedCsvIds, setSelectedCsvIds] = useState<string[]>([]);
  const [isDraggingCsv, setIsDraggingCsv] = useState(false);

  // Design & details state
  const [campaignTitle, setCampaignTitle] = useState("");
  const [senderName, setSenderName] = useState(
    user?.defaultSenderName || user?.companyName || "Jervix Technologies"
  );
  const [senderEmail, setSenderEmail] = useState(
    user?.defaultSenderEmail || user?.email || "info@jervix.com"
  );
  const [showSenderEditor, setShowSenderEditor] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [subject, setSubject] = useState("");
  const [htmlContent, setHtmlContent] = useState("");
  const [canvasMode, setCanvasMode] = useState<CanvasMode>("desktop");

  // Modals & action states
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
  const activeEditorRef = useRef<"subject" | "html">("subject");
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
        setCampaignTitle((prev) => prev || initialTpl.name);
        if (matchedTemplate) {
          setActiveTab("compose");
          setComposeStep(2);
          showToast(`Loaded template "${matchedTemplate.name}".`);
        }
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Unable to load campaign studio."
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
    const q = groupSearch.trim().toLowerCase();
    return groups
      .map((grp) => {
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
      })
      .filter((g) => !q || g.name.toLowerCase().includes(q));
  }, [groups, leads, groupSearch]);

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
  const suppressedCsvCount = useMemo(
    () => csvRows.filter((r) => r.valid && suppressedEmails.has(r.email.toLowerCase())).length,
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

  // Readiness checks
  const hasAudience = selectedRecipients.length > 0;
  const hasTitle = Boolean(campaignTitle.trim());
  const hasSubject = Boolean(subject.trim());
  const hasHtml = Boolean(htmlContent.trim());
  const isReadyToLaunch = hasAudience && hasTitle && hasSubject && hasHtml;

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

  const processCsvInput = (raw: string, name = "pasted-list.csv") => {
    setCsvRawText(raw);
    setCsvFileName(raw.trim() ? name : "");
    if (!raw.trim()) {
      setCsvRows([]);
      setSelectedCsvIds([]);
      setCsvDuplicates(0);
      setCsvInvalid(0);
      return;
    }
    const inspected = inspectRawCsv(raw);
    if (!inspected) {
      setCsvRows([]);
      setSelectedCsvIds([]);
      setCsvDuplicates(0);
      setCsvInvalid(0);
      return;
    }
    const built = buildRecipientsFromMapping(inspected, inspected.suggestedMapping);
    setCsvRows(built.rows);
    setCsvDuplicates(built.duplicateCount);
    setCsvInvalid(built.invalidCount);
    const autoSelected = built.rows
      .filter((r) => r.valid && !suppressedEmails.has(r.email.toLowerCase()))
      .map((r) => r.id);
    setSelectedCsvIds(autoSelected);
  };

  const handleCsvFileUpload = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      processCsvInput(content, file.name);
      showToast(`Imported "${file.name}" automatically.`);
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
    setComposeStep(2);
    setCanvasMode("desktop");
    showToast(`Loaded "${template.name}".`);
  };

  const handleInsertMergeTag = (tag: string, forceTarget?: "subject" | "html") => {
    const target = forceTarget || activeEditorRef.current;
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
      // Keep summary record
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
      setErrorBanner(
        err instanceof Error ? err.message : "Unable to sync campaign status from Brevo."
      );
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
    if (!hasAudience) {
      setComposeStep(1);
      setErrorBanner("Select at least 1 recipient before launching.");
      return false;
    }
    if (!hasTitle) {
      setComposeStep(2);
      setErrorBanner("Add a Campaign Title before launching.");
      return false;
    }
    if (!hasSubject) {
      setComposeStep(2);
      setErrorBanner("Add a Subject Line before launching.");
      return false;
    }
    if (!hasHtml) {
      setComposeStep(2);
      setErrorBanner("Choose a template or add email HTML content.");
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

  const goNextStep = () => {
    setErrorBanner(null);
    setComposeStep((prev) => (prev < 3 ? ((prev + 1) as ComposeStep) : prev));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const goPrevStep = () => {
    setErrorBanner(null);
    setComposeStep((prev) => (prev > 1 ? ((prev - 1) as ComposeStep) : prev));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <main className="cs-page">
      {/* Open Ambient Header */}
      <header className="cs-hero">
        <div className="cs-hero__inner">
          <div>
            <span className="cs-hero__kicker">
              <span className="cs-hero__dot" aria-hidden="true" />
              Email Marketing &middot; Campaign Studio
            </span>
            <h1>
              Campaign <span>Studio</span>
            </h1>
            <p>
              Pick your audience, tailor your message, preview live, and launch in three calm steps.
            </p>
          </div>

          <div className="cs-hero__toolbar">
            <Link to="/templates/new" className="ec-hero-btn ec-hero-btn--primary">
              + New Template
            </Link>
            <Link to="/templates" className="ec-hero-btn ec-hero-btn--ghost">
              Library
            </Link>
            <button
              type="button"
              className="ec-hero-btn ec-hero-btn--ghost"
              onClick={() => void loadWorkspaceData()}
              disabled={loadingInitial}
            >
              <RefreshCw size={14} />
              {loadingInitial ? "Loading..." : "Refresh"}
            </button>
          </div>
        </div>

        <div className="cs-hero__tabs-row">
          <nav className="ec-tabs" aria-label="Campaign studio views">
            <button
              type="button"
              className={`ec-tab${activeTab === "compose" ? " is-active" : ""}`}
              onClick={() => handleTabChange("compose")}
            >
              <Mail size={15} />
              <span>Compose</span>
            </button>
            <button
              type="button"
              className={`ec-tab${activeTab === "templates" ? " is-active" : ""}`}
              onClick={() => handleTabChange("templates")}
            >
              <Sparkles size={15} />
              <span>Templates</span>
              <span className="ec-tab__badge">{templates.length}</span>
            </button>
            <button
              type="button"
              className={`ec-tab${activeTab === "history" ? " is-active" : ""}`}
              onClick={() => handleTabChange("history")}
            >
              <Send size={15} />
              <span>History</span>
              <span className="ec-tab__badge">{history.length}</span>
            </button>
          </nav>
        </div>
      </header>

      <div className="cs-shell cs-body">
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
          <div className="cs-skeleton-stack" aria-busy="true" aria-label="Loading Campaign Studio">
            <div className="cs-skel" style={{ height: 68 }} />
            <div className="cs-skel" style={{ height: 420 }} />
          </div>
        ) : activeTab === "compose" ? (
          <>
            {/* Clean Clickable 3-Step Stepper */}
            <nav className="cs-stepper" aria-label="Campaign builder steps">
              <button
                type="button"
                className={`cs-step-btn${composeStep === 1 ? " is-active" : ""}${hasAudience ? " is-done" : ""}`}
                onClick={() => setComposeStep(1)}
              >
                <span className="cs-step-btn__num">
                  {hasAudience && composeStep !== 1 ? <Check size={15} /> : "1"}
                </span>
                <span className="cs-step-btn__copy">
                  <span className="cs-step-btn__title">Choose Audience</span>
                  <span className="cs-step-btn__meta">
                    {hasAudience
                      ? `${selectedRecipients.length} sendable contact${selectedRecipients.length === 1 ? "" : "s"}`
                      : "Groups, contacts, or CSV"}
                  </span>
                </span>
                <span className={`cs-step-btn__badge${hasAudience ? " is-ok" : ""}`}>
                  {selectedRecipients.length}
                </span>
              </button>

              <button
                type="button"
                className={`cs-step-btn${composeStep === 2 ? " is-active" : ""}${hasTitle && hasSubject && hasHtml ? " is-done" : ""}`}
                onClick={() => setComposeStep(2)}
              >
                <span className="cs-step-btn__num">
                  {hasTitle && hasSubject && hasHtml && composeStep !== 2 ? <Check size={15} /> : "2"}
                </span>
                <span className="cs-step-btn__copy">
                  <span className="cs-step-btn__title">Design &amp; Copy</span>
                  <span className="cs-step-btn__meta">
                    {hasSubject ? subject : "Template, subject & preview"}
                  </span>
                </span>
                {hasSubject && hasHtml && (
                  <span className="cs-step-btn__badge is-ok">Ready</span>
                )}
              </button>

              <button
                type="button"
                className={`cs-step-btn${composeStep === 3 ? " is-active" : ""}${isReadyToLaunch ? " is-done" : ""}`}
                onClick={() => setComposeStep(3)}
              >
                <span className="cs-step-btn__num">3</span>
                <span className="cs-step-btn__copy">
                  <span className="cs-step-btn__title">Review &amp; Launch</span>
                  <span className="cs-step-btn__meta">
                    {isReadyToLaunch ? "All checks passed" : "Verify before sending"}
                  </span>
                </span>
                <span className={`cs-step-btn__badge${isReadyToLaunch ? " is-ok" : ""}`}>
                  {isReadyToLaunch ? "Ready" : "Check"}
                </span>
              </button>
            </nav>

            {/* ================= STEP 1: AUDIENCE ================= */}
            {composeStep === 1 && (
              <section className="cs-card" aria-labelledby="cs-audience-heading">
                <div className="cs-card__head">
                  <div>
                    <h2 id="cs-audience-heading">Who should receive this campaign?</h2>
                    <p>Bounced and unsubscribed contacts are automatically skipped for safer delivery.</p>
                  </div>
                  <span className="ec-selected-badge">
                    Selected: <strong>{selectedRecipients.length}</strong>
                  </span>
                </div>

                <div className="cs-audience-bar">
                  <div className="cs-seg" role="tablist" aria-label="Audience source">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={recipientMode === "groups"}
                      className={`cs-seg__btn${recipientMode === "groups" ? " is-active" : ""}`}
                      onClick={() => setRecipientMode("groups")}
                    >
                      <FolderKanban size={14} />
                      Groups ({groups.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={recipientMode === "leads"}
                      className={`cs-seg__btn${recipientMode === "leads" ? " is-active" : ""}`}
                      onClick={() => setRecipientMode("leads")}
                    >
                      <Users size={14} />
                      Contacts ({leads.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={recipientMode === "csv"}
                      className={`cs-seg__btn${recipientMode === "csv" ? " is-active" : ""}`}
                      onClick={() => setRecipientMode("csv")}
                    >
                      <FileSpreadsheet size={14} />
                      CSV ({validCsvRows.length})
                    </button>
                  </div>

                  {recipientMode === "groups" ? (
                    <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                      {groups.length > 4 && (
                        <div className="cs-search-wrap">
                          <Search size={14} />
                          <input
                            type="search"
                            placeholder="Find group..."
                            value={groupSearch}
                            onChange={(e) => setGroupSearch(e.target.value)}
                          />
                        </div>
                      )}
                      <Link to="/contacts" className="ec-btn ec-btn--ghost ec-btn--sm">
                        Manage Groups
                      </Link>
                    </div>
                  ) : recipientMode === "leads" ? (
                    <div className="cs-search-wrap">
                      <Search size={14} />
                      <input
                        type="search"
                        placeholder="Search name, email, business..."
                        value={leadSearch}
                        onChange={(e) => setLeadSearch(e.target.value)}
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="ec-btn ec-btn--ghost ec-btn--sm"
                      onClick={downloadSampleCsv}
                    >
                      Sample CSV
                    </button>
                  )}
                </div>

                {/* Groups Picker */}
                {recipientMode === "groups" && (
                  <>
                    {groupStats.length === 0 ? (
                      <div className="cs-empty">
                        <FolderKanban size={24} />
                        <strong>{groupSearch ? `No groups match "${groupSearch}"` : "No groups created yet"}</strong>
                        <p>
                          Organize your contacts into groups inside Contacts &amp; Groups to target them in one click.
                        </p>
                        <Link to="/contacts" className="ec-btn ec-btn--primary ec-btn--sm">
                          Open Contacts &amp; Groups
                        </Link>
                      </div>
                    ) : (
                      <div className="cs-group-grid">
                        {groupStats.map((grp) => {
                          const isSelected = selectedGroupNames.some(
                            (g) => g.toLowerCase() === grp.name.toLowerCase()
                          );
                          return (
                            <label
                              key={grp.id}
                              className={`cs-group-card${isSelected ? " is-selected" : ""}`}
                            >
                              <div className="cs-group-card__info">
                                <strong>{grp.name}</strong>
                                <span>
                                  {grp.subscribed} sendable contact{grp.subscribed === 1 ? "" : "s"}
                                </span>
                                {(grp.bounced > 0 || grp.unsubscribed > 0) && (
                                  <small>
                                    {[
                                      grp.bounced > 0 ? `${grp.bounced} bounced` : "",
                                      grp.unsubscribed > 0 ? `${grp.unsubscribed} unsub` : "",
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}{" "}
                                    skipped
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
                    )}

                    {selectedGroupNames.length > 0 && (
                      <div className="cs-selected-strip">
                        <div className="cs-selected-strip__chips">
                          <span>Selected ({groupRecipients.length} unique):</span>
                          {selectedGroupNames.map((g) => (
                            <span key={g} className="cs-chip-tag">
                              {g}
                            </span>
                          ))}
                        </div>
                        <button
                          type="button"
                          className="ec-text-btn"
                          onClick={() => setSelectedGroupNames([])}
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </>
                )}

                {/* Individual Contacts Picker */}
                {recipientMode === "leads" && (
                  <div style={{ display: "grid", gap: "0.75rem" }}>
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
                          <span>
                            Select all visible ({selectableFilteredLeads.length} sendable)
                          </span>
                        </label>
                        {selectedLeadIds.length > 0 && (
                          <button
                            type="button"
                            className="ec-text-btn"
                            onClick={() => setSelectedLeadIds([])}
                          >
                            Clear ({selectedLeadIds.length})
                          </button>
                        )}
                      </div>

                      <div className="ec-table-scroll">
                        <table className="ec-table ec-table--clickable">
                          <thead>
                            <tr>
                              <th className="ec-col-check" aria-label="Select" />
                              <th>Contact</th>
                              <th>Email</th>
                              <th>Business</th>
                              <th>Group / Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredLeads.length === 0 ? (
                              <tr>
                                <td colSpan={5} className="ec-empty-cell">
                                  {leads.length === 0
                                    ? "No contacts yet. Add contacts or switch to CSV."
                                    : `No contacts match "${leadSearch}".`}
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
                                    style={
                                      !sendable
                                        ? { opacity: 0.62, cursor: "not-allowed" }
                                        : undefined
                                    }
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
                                          title={lead.bounceReason || "Bounced (auto-skipped)"}
                                        >
                                          {lead.bounceStatus || "Bounced"}
                                        </span>
                                      ) : lead.unsubscribed ? (
                                        <span className="ec-status-pill ec-status-pill--failed">
                                          Unsubscribed
                                        </span>
                                      ) : lead.groups && lead.groups.length > 0 ? (
                                        <div className="ec-group-tags">
                                          {lead.groups.slice(0, 2).map((g) => (
                                            <span key={g} className="ec-group-tag">
                                              {g}
                                            </span>
                                          ))}
                                          {lead.groups.length > 2 && (
                                            <span className="ec-group-tag">
                                              +{lead.groups.length - 2}
                                            </span>
                                          )}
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
                )}

                {/* Smart Auto-Detect CSV Upload */}
                {recipientMode === "csv" && (
                  <div style={{ display: "grid", gap: "0.85rem" }}>
                    <div
                      className={`cs-csv-dropzone${isDraggingCsv ? " is-dragging" : ""}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingCsv(true);
                      }}
                      onDragLeave={() => setIsDraggingCsv(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setIsDraggingCsv(false);
                        handleCsvFileUpload(e.dataTransfer.files?.[0]);
                      }}
                    >
                      <div className="cs-csv-dropzone__lead">
                        <Upload size={20} />
                        <div>
                          <strong>
                            {csvFileName || "Drop any CSV, TSV, or TXT file here"}
                          </strong>
                          <span>
                            Any column order works &mdash; emails, names, and businesses are detected automatically.
                          </span>
                        </div>
                      </div>
                      <div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".csv,.tsv,.txt"
                          className="ec-sr-only"
                          onChange={(e) => {
                            handleCsvFileUpload(e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                        <button
                          type="button"
                          className="ec-btn ec-btn--secondary ec-btn--sm"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          {csvRawText.trim() ? "Replace File" : "Choose File"}
                        </button>
                      </div>
                    </div>

                    {!csvRawText.trim() && (
                      <textarea
                        className="ec-csv-textarea"
                        rows={4}
                        placeholder="Or simply paste rows / email addresses from Excel or Google Sheets..."
                        value={csvRawText}
                        onChange={(e) => processCsvInput(e.target.value)}
                      />
                    )}

                    {csvRows.length > 0 && (
                      <>
                        <div className="cs-csv-stats">
                          <span className="cs-csv-pill cs-csv-pill--ok">
                            <strong>{validCsvRows.length}</strong> ready to send
                          </span>
                          {csvDuplicates > 0 && (
                            <span className="cs-csv-pill">{csvDuplicates} duplicate skipped</span>
                          )}
                          {suppressedCsvCount > 0 && (
                            <span className="cs-csv-pill cs-csv-pill--warn">
                              {suppressedCsvCount} bounced/unsub skipped
                            </span>
                          )}
                          {csvInvalid > 0 && (
                            <span className="cs-csv-pill cs-csv-pill--warn">
                              {csvInvalid} invalid
                            </span>
                          )}
                          <button
                            type="button"
                            className="ec-text-btn"
                            style={{ marginLeft: "auto" }}
                            onClick={() => processCsvInput("")}
                          >
                            Clear CSV
                          </button>
                        </div>

                        <div className="ec-table-shell">
                          <div className="ec-table-toolbar">
                            <label className="ec-check-label">
                              <input
                                type="checkbox"
                                checked={allCsvSelected}
                                onChange={handleToggleAllCsv}
                              />
                              <span>Select all sendable ({validCsvRows.length})</span>
                            </label>
                          </div>
                          <div className="ec-table-scroll">
                            <table className="ec-table ec-table--clickable">
                              <thead>
                                <tr>
                                  <th className="ec-col-check" aria-label="Select" />
                                  <th>Name</th>
                                  <th>Email</th>
                                  <th>Business</th>
                                  <th>Status</th>
                                </tr>
                              </thead>
                              <tbody>
                                {csvRows.slice(0, 60).map((row) => {
                                  const isSuppressed =
                                    row.valid && suppressedEmails.has(row.email.toLowerCase());
                                  const sendable = row.valid && !isSuppressed;
                                  const checked = sendable && selectedCsvIds.includes(row.id);
                                  return (
                                    <tr
                                      key={row.id}
                                      className={checked ? "is-selected" : ""}
                                      onClick={() => sendable && handleToggleCsvRow(row.id)}
                                      style={!sendable ? { opacity: 0.62 } : undefined}
                                    >
                                      <td
                                        className="ec-col-check"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          disabled={!sendable}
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
                                            sendable
                                              ? "ec-status-pill--sent"
                                              : isSuppressed
                                                ? "ec-status-pill--bounced"
                                                : "ec-status-pill--failed"
                                          }`}
                                        >
                                          {sendable
                                            ? "Ready"
                                            : isSuppressed
                                              ? "Skipped"
                                              : "Invalid"}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </section>
            )}

            {/* ================= STEP 2: DESIGN & COPY ================= */}
            {composeStep === 2 && (
              <div className="cs-composer">
                {/* Left Clean Details Panel */}
                <aside className="cs-card cs-sidebar">
                  <div className="cs-field">
                    <div className="cs-field__label-row">
                      <label htmlFor="cs-tpl-select">Template</label>
                      <Link to="/templates" className="ec-text-btn" style={{ fontSize: "0.73rem" }}>
                        Browse Library →
                      </Link>
                    </div>
                    <select
                      id="cs-tpl-select"
                      value={selectedTemplateId}
                      onChange={(e) => {
                        const found = templates.find((t) => t.id === e.target.value);
                        if (found) handleLoadTemplate(found);
                      }}
                    >
                      {templates.length === 0 ? (
                        <option value="">No saved templates</option>
                      ) : (
                        templates.map((tpl) => (
                          <option key={tpl.id} value={tpl.id}>
                            {tpl.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div className="cs-field">
                    <label htmlFor="cs-campaign-title">Campaign Name</label>
                    <input
                      id="cs-campaign-title"
                      type="text"
                      value={campaignTitle}
                      onChange={(e) => setCampaignTitle(e.target.value)}
                      placeholder="e.g., Apparel Brands — Dec Preview"
                    />
                    <small>Internal label for your delivery history.</small>
                  </div>

                  <div className="cs-field">
                    <label htmlFor="cs-subject">Subject Line</label>
                    <input
                      id="cs-subject"
                      ref={subjectInputRef}
                      type="text"
                      value={subject}
                      onFocus={() => {
                        activeEditorRef.current = "subject";
                      }}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Write a clear, catchy subject line..."
                    />
                    <div className="cs-merge-row">
                      {MERGE_TAGS.slice(0, 2).map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          className="cs-merge-chip"
                          onClick={() => handleInsertMergeTag(tag, "subject")}
                        >
                          + {tag}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Collapsible Sender Settings */}
                  <div className="cs-sender-box">
                    <div className="cs-sender-box__summary">
                      <div style={{ minWidth: 0 }}>
                        <strong>{senderName || "Sender Name"}</strong>
                        <span>{senderEmail || "info@jervix.com"}</span>
                      </div>
                      <button
                        type="button"
                        className="ec-btn ec-btn--ghost ec-btn--sm"
                        onClick={() => setShowSenderEditor((prev) => !prev)}
                      >
                        {showSenderEditor ? (
                          <>
                            Done <ChevronUp size={13} />
                          </>
                        ) : (
                          <>
                            Edit <ChevronDown size={13} />
                          </>
                        )}
                      </button>
                    </div>

                    {showSenderEditor && (
                      <div className="cs-sender-box__fields">
                        <div className="cs-field">
                          <label htmlFor="cs-sender-name">Sender Name</label>
                          <input
                            id="cs-sender-name"
                            type="text"
                            value={senderName}
                            onChange={(e) => setSenderName(e.target.value)}
                            placeholder="Jervix Technologies"
                          />
                        </div>
                        <div className="cs-field">
                          <label htmlFor="cs-sender-email">Sender Email</label>
                          <input
                            id="cs-sender-email"
                            type="email"
                            value={senderEmail}
                            onChange={(e) => setSenderEmail(e.target.value)}
                            placeholder="info@jervix.com"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="cs-sidebar-actions">
                    <button
                      type="button"
                      className="ec-btn ec-btn--ghost ec-btn--sm"
                      onClick={() => setShowSaveModal(true)}
                    >
                      <Save size={14} /> Save Template
                    </button>
                    <button
                      type="button"
                      className="ec-btn ec-btn--secondary ec-btn--sm"
                      onClick={() => setShowTestModal(true)}
                    >
                      <Send size={14} /> Send Test
                    </button>
                  </div>
                </aside>

                {/* Right Spacious Live Preview / Code Toggle */}
                <section className="cs-canvas" aria-label="Email preview and editor">
                  <div className="cs-canvas__bar">
                    <div className="cs-seg" role="group" aria-label="View mode">
                      <button
                        type="button"
                        className={`cs-seg__btn${canvasMode === "desktop" ? " is-active" : ""}`}
                        onClick={() => setCanvasMode("desktop")}
                      >
                        <Monitor size={14} /> Desktop
                      </button>
                      <button
                        type="button"
                        className={`cs-seg__btn${canvasMode === "mobile" ? " is-active" : ""}`}
                        onClick={() => setCanvasMode("mobile")}
                      >
                        <Smartphone size={14} /> Mobile
                      </button>
                      <button
                        type="button"
                        className={`cs-seg__btn${canvasMode === "code" ? " is-active" : ""}`}
                        onClick={() => setCanvasMode("code")}
                      >
                        <Code2 size={14} /> Edit HTML
                      </button>
                    </div>

                    <span className="cs-canvas__sample">
                      Previewing: <strong>{previewSample.businessName}</strong>
                    </span>
                  </div>

                  {canvasMode === "code" ? (
                    <div className="cs-code-wrap">
                      <div className="cs-code-wrap__bar">
                        <div className="cs-merge-row" style={{ marginTop: 0 }}>
                          <span>Insert:</span>
                          {MERGE_TAGS.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              className="cs-merge-chip"
                              onClick={() => handleInsertMergeTag(tag, "html")}
                            >
                              + {tag}
                            </button>
                          ))}
                        </div>
                        <span>{htmlContent.length.toLocaleString()} chars</span>
                      </div>
                      <textarea
                        ref={htmlTextareaRef}
                        value={htmlContent}
                        onFocus={() => {
                          activeEditorRef.current = "html";
                        }}
                        onChange={(e) => setHtmlContent(e.target.value)}
                        spellCheck={false}
                        aria-label="HTML email body"
                      />
                    </div>
                  ) : (
                    <>
                      <div className="cs-envelope">
                        <div>
                          From: <strong>{senderName || "Campaign Team"}</strong> &lt;
                          {senderEmail || "info@jervix.com"}&gt;
                        </div>
                        <div>
                          Subject: <strong>{renderedPreviewSubject}</strong>
                        </div>
                      </div>

                      <div
                        className={`cs-stage${canvasMode === "mobile" ? " cs-stage--mobile" : ""}`}
                      >
                        {htmlContent.trim() ? (
                          <iframe
                            sandbox=""
                            title="Live Email Preview"
                            srcDoc={renderedPreviewHtml}
                          />
                        ) : (
                          <div className="cs-empty" style={{ width: "100%", margin: "auto" }}>
                            <Eye size={24} />
                            <strong>No email design loaded yet</strong>
                            <p>Pick a saved template on the left or switch to Edit HTML to paste your layout.</p>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </section>
              </div>
            )}

            {/* ================= STEP 3: REVIEW & LAUNCH ================= */}
            {composeStep === 3 && (
              <div className="cs-review">
                <section className="cs-card">
                  <div className="cs-card__head">
                    <div>
                      <h2>Pre-Flight Checklist</h2>
                      <p>Quickly verify everything before sending to your recipients.</p>
                    </div>
                  </div>

                  <div className="cs-checklist">
                    <button
                      type="button"
                      className={`cs-check-item${hasAudience ? " is-ok" : " is-missing"}`}
                      onClick={() => setComposeStep(1)}
                    >
                      <span className="cs-check-item__left">
                        <span className={`cs-check-item__icon${hasAudience ? " is-ok" : " is-missing"}`}>
                          {hasAudience ? <Check size={15} /> : <AlertCircle size={15} />}
                        </span>
                        <span>
                          <strong>Audience</strong>
                          <span>
                            {hasAudience
                              ? `${selectedRecipients.length} sendable recipient${selectedRecipients.length === 1 ? "" : "s"} (${recipientMode === "groups" ? selectedGroupNames.join(", ") : recipientMode.toUpperCase()})`
                              : "No recipients selected yet"}
                          </span>
                        </span>
                      </span>
                      <em>{hasAudience ? "Edit" : "Select →"}</em>
                    </button>

                    <button
                      type="button"
                      className={`cs-check-item${hasTitle ? " is-ok" : " is-missing"}`}
                      onClick={() => setComposeStep(2)}
                    >
                      <span className="cs-check-item__left">
                        <span className={`cs-check-item__icon${hasTitle ? " is-ok" : " is-missing"}`}>
                          {hasTitle ? <Check size={15} /> : <AlertCircle size={15} />}
                        </span>
                        <span>
                          <strong>Campaign Name</strong>
                          <span>{hasTitle ? campaignTitle : "Missing internal campaign name"}</span>
                        </span>
                      </span>
                      <em>Edit</em>
                    </button>

                    <button
                      type="button"
                      className={`cs-check-item${hasSubject ? " is-ok" : " is-missing"}`}
                      onClick={() => setComposeStep(2)}
                    >
                      <span className="cs-check-item__left">
                        <span className={`cs-check-item__icon${hasSubject ? " is-ok" : " is-missing"}`}>
                          {hasSubject ? <Check size={15} /> : <AlertCircle size={15} />}
                        </span>
                        <span>
                          <strong>Subject Line</strong>
                          <span>{hasSubject ? renderedPreviewSubject : "Missing email subject line"}</span>
                        </span>
                      </span>
                      <em>Edit</em>
                    </button>

                    <button
                      type="button"
                      className={`cs-check-item${hasHtml ? " is-ok" : " is-missing"}`}
                      onClick={() => {
                        setComposeStep(2);
                        setCanvasMode("desktop");
                      }}
                    >
                      <span className="cs-check-item__left">
                        <span className={`cs-check-item__icon${hasHtml ? " is-ok" : " is-missing"}`}>
                          {hasHtml ? <Check size={15} /> : <AlertCircle size={15} />}
                        </span>
                        <span>
                          <strong>Sender &amp; Design</strong>
                          <span>
                            From {senderName} &lt;{senderEmail}&gt;
                          </span>
                        </span>
                      </span>
                      <em>Preview</em>
                    </button>
                  </div>

                  {selectedRecipients.length > 0 && (
                    <div style={{ marginTop: "1.1rem" }}>
                      <span className="cs-field__label">Sample recipients ({selectedRecipients.length} total)</span>
                      <div className="cs-recipient-preview">
                        {selectedRecipients.slice(0, 8).map((r) => (
                          <span key={r.email} className="cs-recipient-chip">
                            {r.businessName || r.name} &middot; {r.email}
                          </span>
                        ))}
                        {selectedRecipients.length > 8 && (
                          <span className="cs-recipient-chip">
                            +{selectedRecipients.length - 8} more
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </section>

                <aside className="cs-card cs-launch-card">
                  <div>
                    <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 750 }}>Email Snapshot</h2>
                    <p style={{ margin: "0.2rem 0 0", fontSize: "0.78rem", color: "#64748b" }}>
                      Rendered for {previewSample.businessName}
                    </p>
                  </div>

                  <div className="cs-launch-card__preview">
                    {htmlContent.trim() ? (
                      <iframe
                        sandbox=""
                        title="Campaign Snapshot Preview"
                        srcDoc={renderedPreviewHtml}
                      />
                    ) : null}
                  </div>

                  <button
                    type="button"
                    className="ec-btn ec-btn--primary"
                    style={{ width: "100%", justifyContent: "center", minHeight: 44 }}
                    onClick={handleOpenLaunchConfirm}
                  >
                    <Send size={15} />
                    {hasAudience
                      ? `Launch to ${selectedRecipients.length} Recipient${selectedRecipients.length === 1 ? "" : "s"}`
                      : "Launch Campaign"}
                  </button>

                  <div className="cs-sidebar-actions">
                    <button
                      type="button"
                      className="ec-btn ec-btn--secondary ec-btn--sm"
                      onClick={() => setShowTestModal(true)}
                    >
                      Send Test First
                    </button>
                    <button
                      type="button"
                      className="ec-btn ec-btn--ghost ec-btn--sm"
                      onClick={() => setShowSaveModal(true)}
                    >
                      Save Template
                    </button>
                  </div>
                </aside>
              </div>
            )}
          </>
        ) : activeTab === "templates" ? (
          <section className="cs-card" aria-labelledby="ec-templates-heading">
            <div className="cs-card__head">
              <div>
                <h2 id="ec-templates-heading">Saved Templates</h2>
                <p>Click any template to load it directly into Step 2 of Campaign Studio.</p>
              </div>
              <div className="ec-template-tools">
                <Link to="/templates/new" className="ec-btn ec-btn--primary ec-btn--sm">
                  + New Template
                </Link>
                <button
                  type="button"
                  className="ec-btn ec-btn--ghost ec-btn--sm"
                  onClick={() => handleTabChange("compose")}
                >
                  Back to Composer
                </button>
              </div>
            </div>

            {templates.length === 0 ? (
              <div className="cs-empty">
                <Sparkles size={24} />
                <strong>No saved email templates yet</strong>
                <p>Create your first reusable template to load it into campaigns in one click.</p>
                <Link to="/templates/new" className="ec-btn ec-btn--primary ec-btn--sm">
                  + Create Template
                </Link>
              </div>
            ) : (
              <div className="ec-templates-grid">
                {templates.map((tpl) => (
                  <article className="ec-template-card" key={tpl.id}>
                    <div className="ec-template-card__top">
                      <span className={`ec-source-pill${tpl.isDefault ? " is-gold" : ""}`}>
                        {tpl.isDefault ? "Default" : "Template"}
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
                        Use Template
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
                          {deletingTemplateId === tpl.id ? "..." : "Delete"}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section className="cs-card" aria-labelledby="ec-history-heading">
            <div className="cs-card__head">
              <div>
                <h2 id="ec-history-heading">Campaign History</h2>
                <p>Click any campaign row to inspect recipient-level Brevo delivery statuses.</p>
              </div>
              <div className="ec-inline-actions">
                <button
                  type="button"
                  className="ec-btn ec-btn--ghost ec-btn--sm"
                  onClick={() => void handleSyncAllHistory()}
                  disabled={syncingHistoryAll}
                >
                  {syncingHistoryAll ? "Syncing..." : "Sync Brevo Status"}
                </button>
                <Link to="/history" className="ec-btn ec-btn--secondary ec-btn--sm">
                  Full Analytics →
                </Link>
              </div>
            </div>

            <div className="ec-table-scroll ec-table-scroll--tall">
              <table className="ec-table ec-table--clickable">
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Subject</th>
                    <th>Total</th>
                    <th>Delivered</th>
                    <th>Opened</th>
                    <th>Clicked</th>
                    <th>Bounced</th>
                    <th>Status</th>
                    <th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="ec-empty-cell">
                        No campaigns sent yet. Launch your first campaign in Compose.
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

      {/* Persistent Sticky Bottom Action Dock while Composing */}
      {!loadingInitial && activeTab === "compose" && (
        <div className="cs-dock" role="region" aria-label="Campaign navigation">
          <div className="cs-dock__inner">
            <div className="cs-dock__status">
              <span>Step {composeStep} of 3</span>
              <span>&middot;</span>
              <strong>
                {selectedRecipients.length} recipient
                {selectedRecipients.length === 1 ? "" : "s"}
              </strong>
              {isReadyToLaunch && (
                <>
                  <span>&middot;</span>
                  <span style={{ color: "#0d8a78", fontWeight: 650 }}>Ready to launch</span>
                </>
              )}
            </div>

            <div className="cs-dock__actions">
              {composeStep > 1 && (
                <button
                  type="button"
                  className="ec-btn ec-btn--ghost ec-btn--sm"
                  onClick={goPrevStep}
                >
                  <ArrowLeft size={14} /> Back
                </button>
              )}

              {composeStep < 3 ? (
                <button
                  type="button"
                  className="ec-btn ec-btn--primary ec-btn--sm"
                  onClick={goNextStep}
                >
                  {composeStep === 1 ? "Next: Design & Copy" : "Next: Review & Launch"}
                  <ArrowRight size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  className="ec-btn ec-btn--primary ec-btn--sm"
                  onClick={handleOpenLaunchConfirm}
                >
                  <Send size={14} />
                  {hasAudience
                    ? `Launch to ${selectedRecipients.length}`
                    : "Launch Campaign"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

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
