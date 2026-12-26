import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Check,
  Code2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Gauge,
  LayoutGrid,
  Mail,
  Monitor,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Upload,
  Users,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { isSuperAdminAccount } from "../services/authApi";
import {
  isSubscriptionRequiredError,
} from "../services/httpClient";
import {
  applyBounceSuppression,
  applyPreviewMergeTags,
  DEFAULT_DAILY_EMAIL_LIMIT,
  deleteTemplate,
  getCampaignHistory,
  getCampaignHistoryById,
  getCampaignQuota,
  getGroups,
  getLeads,
  getTemplates,
  isDailyLimitExceededError,
  isLeadSendable,
  saveTemplate,
  sendCampaign,
  sendTestEmail,
  syncAllCampaignStatuses,
  syncCampaignStatus,
  validateEmails,
  type CampaignHistoryRecord,
  type CampaignLeadRecipient,
  type CampaignQuota,
  type ContactGroup,
  type EmailTemplate,
  type ValidateEmailsResponse,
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
import SimpleTextComposer from "../components/Campaigns/SimpleTextComposer";
import {
  buildSimpleTextEmailHtml,
  hasMeaningfulTextContent,
} from "../utils/simpleTextEmail";
import "./CampaignsPage.scss";

type ComposeMode = "template" | "text";
type AudienceTab = "groups" | "contacts" | "csv" | "single";
type PreviewMode = "desktop" | "mobile" | "code";

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function CampaignsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const requestedTemplateId = searchParams.get("templateId");
  const requestedLeadIds = searchParams.get("leads");
  const requestedGroup = searchParams.get("group");

  const [leads, setLeads] = useState<CampaignLeadRecipient[]>([]);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [history, setHistory] = useState<CampaignHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // 1. Compose mode & template selection
  const [composeMode, setComposeMode] = useState<ComposeMode>("template");
  const [textBodyHtml, setTextBodyHtml] = useState("");
  const [includeTextUnsubscribe, setIncludeTextUnsubscribe] = useState(true);
  const [templateSearch, setTemplateSearch] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [subject, setSubject] = useState("");
  const [htmlContent, setHtmlContent] = useState("");
  const [campaignTitle, setCampaignTitle] = useState("");

  // 2. Audience selection (starts empty unless URL asks for specific group/leads)
  const [audienceTab, setAudienceTab] = useState<AudienceTab>(
    requestedGroup ? "groups" : "groups"
  );
  const [selectedGroupNames, setSelectedGroupNames] = useState<string[]>(
    requestedGroup ? [requestedGroup] : []
  );
  const [leadGroupFilter, setLeadGroupFilter] = useState("__all__");
  const [leadSearch, setLeadSearch] = useState("");
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);

  // Single email recipient (email only required)
  const [singleEmail, setSingleEmail] = useState("");
  const [singleName, setSingleName] = useState("");
  const [singleBusinessName, setSingleBusinessName] = useState("");

  // CSV smart import
  const [csvRawText, setCsvRawText] = useState("");
  const [csvFileName, setCsvFileName] = useState("");
  const [csvRows, setCsvRows] = useState<CsvRecipientRow[]>([]);
  const [selectedCsvIds, setSelectedCsvIds] = useState<string[]>([]);
  const [isDraggingCsv, setIsDraggingCsv] = useState(false);

  // 3. Sender & preview
  const [senderName, setSenderName] = useState(
    user?.defaultSenderName || user?.companyName || "Jervix Technologies"
  );
  const [senderEmail, setSenderEmail] = useState(
    user?.defaultSenderEmail || user?.email || "info@jervix.com"
  );
  const [editingSender, setEditingSender] = useState(false);
  const [previewMode, setPreviewMode] = useState<PreviewMode>("desktop");

  // Modals & status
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

  // Optional pre-send free MX validator
  const [validatingEmails, setValidatingEmails] = useState(false);
  const [validationResult, setValidationResult] = useState<ValidateEmailsResponse | null>(null);
  const [excludedEmails, setExcludedEmails] = useState<Set<string>>(() => new Set());

  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quota, setQuota] = useState<CampaignQuota | null>(null);

  const isSuperAdmin = isSuperAdminAccount(user);

  const subjectInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sendSectionRef = useRef<HTMLElement>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setErrorMsg(null);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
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
      void getCampaignQuota(fetchedHistory, DEFAULT_DAILY_EMAIL_LIMIT, {
        isSuperAdmin,
      }).then(setQuota);

      const merged = new Map<string, ContactGroup>();
      fetchedGroups.forEach((g) => merged.set(g.name.toLowerCase(), g));
      processedLeads.forEach((l) => {
        (l.groups || []).forEach((name) => {
          const k = name.toLowerCase();
          if (!merged.has(k)) {
            merged.set(k, { id: `grp-${k.replace(/\s+/g, "-")}`, name });
          }
        });
      });
      const finalGroups = Array.from(merged.values());
      setGroups(finalGroups);

      if (requestedGroup) {
        const match = finalGroups.find(
          (g) => g.name.toLowerCase() === requestedGroup.toLowerCase()
        );
        setAudienceTab("groups");
        setSelectedGroupNames([match ? match.name : requestedGroup]);
      } else if (requestedLeadIds) {
        const ids = requestedLeadIds.split(",").map((s) => s.trim()).filter(Boolean);
        setAudienceTab("contacts");
        setSelectedLeadIds(
          processedLeads.filter((l) => isLeadSendable(l) && ids.includes(l.id)).map((l) => l.id)
        );
      } else {
        setSelectedLeadIds([]);
      }

      if (fetchedTemplates.length > 0) {
        const matched = requestedTemplateId
          ? fetchedTemplates.find((t) => t.id === requestedTemplateId)
          : undefined;
        const initial = matched || fetchedTemplates[0];
        setSelectedTemplateId(initial.id);
        setSubject(initial.subject);
        setHtmlContent(initial.htmlContent);
        setCampaignTitle(initial.name);
        if (matched) {
          notify(`Selected "${matched.name}".`);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load your campaign workspace.");
    } finally {
      setLoading(false);
    }
  }, [requestedGroup, requestedLeadIds, requestedTemplateId, notify, isSuperAdmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const visibleTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    return q
      ? templates.filter(
          (t) => t.name.toLowerCase().includes(q) || t.subject.toLowerCase().includes(q)
        )
      : templates;
  }, [templates, templateSearch]);

  const groupStats = useMemo(() => {
    return groups.map((grp) => {
      const members = leads.filter((l) =>
        (l.groups || []).some((g) => g.toLowerCase() === grp.name.toLowerCase())
      );
      const sendable = members.filter((l) => isLeadSendable(l)).length;
      const skipped = members.length - sendable;
      return { ...grp, sendable, skipped, total: members.length };
    });
  }, [groups, leads]);

  const filteredLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    return leads.filter((l) => {
      const inGroup =
        leadGroupFilter === "__all__"
          ? true
          : (l.groups || []).some((g) => g.toLowerCase() === leadGroupFilter.toLowerCase());
      const matches =
        !q ||
        l.name.toLowerCase().includes(q) ||
        l.email.toLowerCase().includes(q) ||
        l.businessName.toLowerCase().includes(q);
      return inGroup && matches;
    });
  }, [leads, leadGroupFilter, leadSearch]);

  const sendableFilteredLeads = useMemo(
    () => filteredLeads.filter((l) => isLeadSendable(l)),
    [filteredLeads]
  );

  const allFilteredSelected =
    sendableFilteredLeads.length > 0 &&
    sendableFilteredLeads.every((l) => selectedLeadIds.includes(l.id));

  const suppressedEmails = useMemo(
    () => new Set(leads.filter((l) => !isLeadSendable(l)).map((l) => l.email.toLowerCase())),
    [leads]
  );

  const validCsvRows = useMemo(
    () => csvRows.filter((r) => r.valid && !suppressedEmails.has(r.email.toLowerCase())),
    [csvRows, suppressedEmails]
  );

  const groupRecipients = useMemo(() => {
    if (selectedGroupNames.length === 0) return [];
    const set = new Set(selectedGroupNames.map((n) => n.toLowerCase()));
    const seen = new Set<string>();
    return leads.filter((l) => {
      if (!isLeadSendable(l)) return false;
      if (!(l.groups || []).some((g) => set.has(g.toLowerCase()))) return false;
      const email = l.email.toLowerCase();
      if (seen.has(email)) return false;
      seen.add(email);
      return true;
    });
  }, [leads, selectedGroupNames]);

  const normalizedSingleEmail = singleEmail.trim().toLowerCase();
  const isSingleEmailValid = SIMPLE_EMAIL_REGEX.test(normalizedSingleEmail);
  const isSingleEmailSuppressed =
    isSingleEmailValid && suppressedEmails.has(normalizedSingleEmail);

  const recipients = useMemo(() => {
    const raw =
      audienceTab === "single"
        ? isSingleEmailValid && !isSingleEmailSuppressed
          ? [
              {
                name: singleName.trim() || singleEmail.trim().split("@")[0] || "There",
                email: singleEmail.trim(),
                businessName: singleBusinessName.trim() || "",
              },
            ]
          : []
        : audienceTab === "groups"
          ? groupRecipients.map((l) => ({
              name: l.name,
              email: l.email,
              businessName: l.businessName,
            }))
          : audienceTab === "contacts"
            ? leads
                .filter((l) => isLeadSendable(l) && selectedLeadIds.includes(l.id))
                .map((l) => ({ name: l.name, email: l.email, businessName: l.businessName }))
            : validCsvRows
                .filter((r) => selectedCsvIds.includes(r.id))
                .map((r) => ({ name: r.name, email: r.email, businessName: r.businessName }));

    if (excludedEmails.size === 0) return raw;
    return raw.filter((r) => !excludedEmails.has(r.email.toLowerCase()));
  }, [
    audienceTab,
    excludedEmails,
    groupRecipients,
    isSingleEmailSuppressed,
    isSingleEmailValid,
    leads,
    selectedCsvIds,
    selectedLeadIds,
    singleBusinessName,
    singleEmail,
    singleName,
    validCsvRows,
  ]);

  const handleValidateRecipients = async () => {
    if (recipients.length === 0) {
      setErrorMsg("Pick at least 1 recipient in Section 2 before validating.");
      return;
    }
    setValidatingEmails(true);
    setErrorMsg(null);
    try {
      const res = await validateEmails(recipients.map((r) => r.email));
      setValidationResult(res);
      notify(
        `Checked ${res.summary.total} email${res.summary.total === 1 ? "" : "s"}: ${res.summary.valid} valid, ${res.invalid.length} invalid.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not validate emails right now.");
    } finally {
      setValidatingEmails(false);
    }
  };

  const handleRemoveInvalidRecipients = () => {
    if (!validationResult || validationResult.invalid.length === 0) return;
    const badEmails = new Set(
      validationResult.invalid.map((item) => item.email.trim().toLowerCase())
    );
    setExcludedEmails((prev) => {
      const next = new Set(prev);
      badEmails.forEach((email) => next.add(email));
      return next;
    });
    setSelectedLeadIds((prev) =>
      prev.filter((id) => {
        const match = leads.find((l) => l.id === id);
        return !match || !badEmails.has(match.email.toLowerCase());
      })
    );
    setSelectedCsvIds((prev) =>
      prev.filter((id) => {
        const match = csvRows.find((r) => r.id === id);
        return !match || !badEmails.has(match.email.toLowerCase());
      })
    );
    notify(`Removed ${badEmails.size} invalid email${badEmails.size === 1 ? "" : "s"} from this send.`);
    setValidationResult(null);
  };

  const previewSample = useMemo(() => {
    if (recipients.length > 0) return recipients[0];
    return { name: "Rohan Verma", businessName: "Your Brand", email: "hello@yourbrand.com" };
  }, [recipients]);

  const previewSubject = useMemo(
    () => applyPreviewMergeTags(subject || "Your email subject appears here", previewSample),
    [subject, previewSample]
  );

  const hasTextContent = useMemo(
    () => hasMeaningfulTextContent(textBodyHtml),
    [textBodyHtml]
  );

  const activeHtmlContent = useMemo(() => {
    if (composeMode === "text") {
      return hasTextContent
        ? buildSimpleTextEmailHtml({
            bodyHtml: textBodyHtml,
            includeUnsubscribe: includeTextUnsubscribe,
            senderName,
          })
        : "";
    }
    return htmlContent;
  }, [composeMode, hasTextContent, htmlContent, includeTextUnsubscribe, senderName, textBodyHtml]);

  const previewHtml = useMemo(
    () => applyPreviewMergeTags(activeHtmlContent, previewSample),
    [activeHtmlContent, previewSample]
  );

  const section1Done = composeMode === "text" ? hasTextContent : Boolean(selectedTemplateId);
  const canSend = recipients.length > 0 && Boolean(subject.trim()) && Boolean(activeHtmlContent.trim());

  const handleSelectTemplate = (tpl: EmailTemplate) => {
    setComposeMode("template");
    setSelectedTemplateId(tpl.id);
    setSubject(tpl.subject);
    setHtmlContent(tpl.htmlContent);
    setCampaignTitle(tpl.name);
    setPreviewMode("desktop");
    setErrorMsg(null);
    notify(`Design selected: "${tpl.name}"`);
  };

  const toggleGroup = (name: string) => {
    setSelectedGroupNames((prev) =>
      prev.some((g) => g.toLowerCase() === name.toLowerCase())
        ? prev.filter((g) => g.toLowerCase() !== name.toLowerCase())
        : [...prev, name]
    );
  };

  const toggleLead = (id: string) => {
    const target = leads.find((l) => l.id === id);
    if (!target || !isLeadSendable(target)) return;
    setSelectedLeadIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAllVisibleLeads = () => {
    const ids = sendableFilteredLeads.map((l) => l.id);
    if (allFilteredSelected) {
      setSelectedLeadIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedLeadIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const handleCsvText = (raw: string, name = "pasted-list.csv") => {
    setCsvRawText(raw);
    setCsvFileName(raw.trim() ? name : "");
    if (!raw.trim()) {
      setCsvRows([]);
      setSelectedCsvIds([]);
      return;
    }
    const inspected = inspectRawCsv(raw);
    if (!inspected) {
      setCsvRows([]);
      setSelectedCsvIds([]);
      return;
    }
    const built = buildRecipientsFromMapping(inspected, inspected.suggestedMapping);
    setCsvRows(built.rows);
    setSelectedCsvIds(
      built.rows
        .filter((r) => r.valid && !suppressedEmails.has(r.email.toLowerCase()))
        .map((r) => r.id)
    );
  };

  const handleCsvFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      handleCsvText(content, file.name);
      notify(`Loaded "${file.name}".`);
    };
    reader.readAsText(file);
  };

  const insertSubjectTag = (tag: string) => {
    const el = subjectInputRef.current;
    if (!el) {
      setSubject((s) => `${s}${tag}`);
      return;
    }
    const start = el.selectionStart ?? subject.length;
    const end = el.selectionEnd ?? subject.length;
    const next = `${subject.slice(0, start)}${tag}${subject.slice(end)}`;
    setSubject(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + tag.length, start + tag.length);
    });
  };

  const handleSaveTemplate = async (name: string) => {
    setSavingTemplate(true);
    try {
      const saved = await saveTemplate({ name, subject, htmlContent });
      setTemplates((prev) => [saved, ...prev]);
      setSelectedTemplateId(saved.id);
      setShowSaveModal(false);
      notify(`Saved "${saved.name}" to your designs.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save template.");
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (tpl: EmailTemplate) => {
    setDeletingTemplateId(tpl.id);
    try {
      await deleteTemplate(tpl.id);
      setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
      if (selectedTemplateId === tpl.id) setSelectedTemplateId("");
      notify(`Deleted "${tpl.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not delete template.");
    } finally {
      setDeletingTemplateId(null);
    }
  };

  const refreshQuota = useCallback(
    async (latestHistory?: CampaignHistoryRecord[]) => {
      const updated = await getCampaignQuota(
        latestHistory || history,
        DEFAULT_DAILY_EMAIL_LIMIT,
        { isSuperAdmin }
      );
      setQuota(updated);
      return updated;
    },
    [history, isSuperAdmin]
  );

  const handleSendTest = async (testEmail: string) => {
    setSendingTest(true);
    try {
      const res = await sendTestEmail({
        testEmail,
        senderName: senderName.trim() || "Jervix Technologies",
        senderEmail: senderEmail.trim() || "info@jervix.com",
        subject,
        htmlContent: activeHtmlContent,
      });
      setShowTestModal(false);
      notify(res.message);
      void refreshQuota();
    } catch (err) {
      if (isSubscriptionRequiredError(err)) {
        setShowTestModal(false);
        setErrorMsg(err.message);
        navigate("/billing", { replace: true, state: { notice: err.message } });
        return;
      }
      if (isDailyLimitExceededError(err)) {
        setShowTestModal(false);
        setErrorMsg(err instanceof Error ? err.message : "Daily sending limit reached.");
        void refreshQuota();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : "Could not send test email.");
    } finally {
      setSendingTest(false);
    }
  };

  const handleOpenSend = () => {
    if (recipients.length === 0) {
      setErrorMsg(
        audienceTab === "single"
          ? isSingleEmailSuppressed
            ? "This email address is bounced or unsubscribed in your Contacts."
            : "Please enter a valid recipient email address in Section 2."
          : "Pick at least 1 recipient in Section 2 before sending."
      );
      return;
    }
    if (!subject.trim()) {
      setErrorMsg("Please enter a subject line before sending.");
      return;
    }
    if (!activeHtmlContent.trim()) {
      setErrorMsg(
        composeMode === "text"
          ? "Please write your message in Section 1 before sending."
          : "Please pick an email design above first."
      );
      return;
    }
    setErrorMsg(null);
    setShowLaunchModal(true);
  };

  const handleConfirmSend = async () => {
    setLaunchingCampaign(true);
    try {
      const created = await sendCampaign({
        campaignTitle: campaignTitle.trim() || subject.trim(),
        senderName: senderName.trim() || "Jervix Technologies",
        senderEmail: senderEmail.trim() || "info@jervix.com",
        subject: subject.trim(),
        htmlContent: activeHtmlContent,
        recipients,
      });
      const nextHistory = [created, ...history];
      setHistory(nextHistory);
      setShowLaunchModal(false);
      setActiveHistoryRecord(created);
      notify(`Sent "${created.campaignTitle}" to ${created.total} contacts!`);
      void refreshQuota(nextHistory);
    } catch (err) {
      if (isSubscriptionRequiredError(err)) {
        setShowLaunchModal(false);
        setErrorMsg(err.message);
        navigate("/billing", { replace: true, state: { notice: err.message } });
        return;
      }
      if (isDailyLimitExceededError(err)) {
        setShowLaunchModal(false);
        setErrorMsg(err instanceof Error ? err.message : "Daily sending limit reached.");
        void refreshQuota();
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : "Failed to send campaign.");
    } finally {
      setLaunchingCampaign(false);
    }
  };

  const handleOpenHistory = async (rec: CampaignHistoryRecord) => {
    setActiveHistoryRecord(rec);
    try {
      const full = await getCampaignHistoryById(rec.id);
      setActiveHistoryRecord((cur) => (cur?.id === full.id ? full : cur));
    } catch {
      // keep summary
    }
  };

  const handleSyncAll = async () => {
    setSyncingHistoryAll(true);
    try {
      const res = await syncAllCampaignStatuses();
      setHistory(res.records);
      notify(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setSyncingHistoryAll(false);
    }
  };

  const handleSyncOne = async (id: string) => {
    setSyncingHistoryId(id);
    try {
      const res = await syncCampaignStatus(id);
      setActiveHistoryRecord((cur) => (cur?.id === res.record.id ? res.record : cur));
      setHistory((prev) => prev.map((x) => (x.id === res.record.id ? res.record : x)));
      notify(res.message);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setSyncingHistoryId(null);
    }
  };

  // Optional legacy tab views (?tab=templates or ?tab=history)
  if (requestedTab === "templates" || requestedTab === "history") {
    return (
      <main className="vs-page">
        <div className="vs-wrap">
          <header className="vs-header">
            <div>
              <h1>{requestedTab === "templates" ? "Saved Templates" : "Sent History"}</h1>
              <p>
                {requestedTab === "templates"
                  ? "Pick any design to send it right away."
                  : "Track real Brevo delivery, opens, and clicks."}
              </p>
            </div>
            <div className="vs-header__actions">
              <button
                type="button"
                className="vs-btn vs-btn--soft"
                onClick={() => setSearchParams({}, { replace: true })}
              >
                ← Back to Send Email
              </button>
              {requestedTab === "templates" ? (
                isSuperAdmin && (
                  <Link to="/templates/new" className="vs-btn vs-btn--primary">
                    <Plus size={15} /> Create Template
                  </Link>
                )
              ) : (
                <button
                  type="button"
                  className="vs-btn vs-btn--primary"
                  onClick={() => void handleSyncAll()}
                  disabled={syncingHistoryAll}
                >
                  {syncingHistoryAll ? "Syncing..." : "Sync Brevo Status"}
                </button>
              )}
            </div>
          </header>

          {toast && (
            <div className="vs-alert vs-alert--ok">
              <span>{toast}</span>
              <button type="button" onClick={() => setToast(null)}>✕</button>
            </div>
          )}
          {errorMsg && (
            <div className="vs-alert vs-alert--err">
              <span>{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg(null)}>✕</button>
            </div>
          )}

          {requestedTab === "templates" ? (
            <section className="vs-section">
              <div className="vs-tpl-grid">
                {templates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className={`vs-tpl-card${selectedTemplateId === tpl.id ? " is-selected" : ""}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      handleSelectTemplate(tpl);
                      setSearchParams({}, { replace: true });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        handleSelectTemplate(tpl);
                        setSearchParams({}, { replace: true });
                      }
                    }}
                  >
                    <div className="vs-tpl-thumb">
                      <iframe
                        sandbox=""
                        title={tpl.name}
                        srcDoc={applyPreviewMergeTags(tpl.htmlContent, previewSample)}
                      />
                    </div>
                    <div className="vs-tpl-info">
                      <strong>{tpl.name}</strong>
                      <span>{tpl.subject}</span>
                      <div style={{ display: "flex", gap: "0.4rem", marginTop: "0.45rem" }}>
                        <button
                          type="button"
                          className="vs-btn vs-btn--soft vs-btn--sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewingTemplate(tpl);
                          }}
                        >
                          Preview
                        </button>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            className="vs-btn vs-btn--soft vs-btn--sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/templates/${encodeURIComponent(tpl.id)}/edit`);
                            }}
                          >
                            Edit
                          </button>
                        )}
                        {isSuperAdmin && !tpl.isDefault && (
                          <button
                            type="button"
                            className="vs-btn vs-btn--quiet vs-btn--sm"
                            style={{ color: "#b91c1c" }}
                            disabled={deletingTemplateId === tpl.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteTemplate(tpl);
                            }}
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <section className="vs-section">
              <div className="vs-table-wrap" style={{ marginTop: 0 }}>
                <div className="vs-table-scroll" style={{ maxHeight: 540 }}>
                  <table className="vs-table">
                    <thead>
                      <tr>
                        <th>Campaign</th>
                        <th>Total</th>
                        <th>Delivered</th>
                        <th>Opened</th>
                        <th>Clicked</th>
                        <th>Bounced</th>
                        <th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((item) => (
                        <tr key={item.id} onClick={() => void handleOpenHistory(item)}>
                          <td>
                            <strong>{item.campaignTitle}</strong>
                            <div style={{ fontSize: "0.74rem", color: "#64748b" }}>{item.subject}</div>
                          </td>
                          <td>{item.total}</td>
                          <td>{item.delivered}</td>
                          <td>{item.opened}</td>
                          <td>{item.clicked}</td>
                          <td>{item.failed}</td>
                          <td>{formatShortDate(item.date)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}
        </div>

        {previewingTemplate && (
          <TemplatePreviewModal
            template={previewingTemplate}
            onClose={() => setPreviewingTemplate(null)}
            onLoadTemplate={(tpl) => {
              handleSelectTemplate(tpl);
              setPreviewingTemplate(null);
              setSearchParams({}, { replace: true });
            }}
          />
        )}
        {activeHistoryRecord && (
          <HistoryDetailModal
            record={activeHistoryRecord}
            syncing={syncingHistoryId === activeHistoryRecord.id}
            onSync={() => void handleSyncOne(activeHistoryRecord.id)}
            onClose={() => setActiveHistoryRecord(null)}
          />
        )}
      </main>
    );
  }

  return (
    <main className="vs-page">
      <div className="vs-wrap">
        {/* Clean Minimal Top Bar */}
        <header className="vs-header">
          <div>
            <h1>Send an Email Campaign</h1>
            <p>Pick a design, choose who gets it, and hit send — all on one simple screen.</p>
          </div>
          <div className="vs-header__actions">
            <Link to="/history" className="vs-btn vs-btn--quiet">
              Sent History
            </Link>
            <Link to="/templates" className="vs-btn vs-btn--soft">
              All Templates
            </Link>
            {isSuperAdmin && (
              <Link to="/templates/new" className="vs-btn vs-btn--primary">
                <Plus size={15} /> Create Design
              </Link>
            )}
            <button
              type="button"
              className="vs-btn vs-btn--soft vs-btn--icon"
              onClick={() => void loadData()}
              disabled={loading}
              aria-label="Refresh"
              title="Refresh"
            >
              <RefreshCw size={15} />
            </button>
          </div>
        </header>

        {toast && (
          <div className="vs-alert vs-alert--ok" role="status">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">✕</button>
          </div>
        )}
        {errorMsg && (
          <div className="vs-alert vs-alert--err" role="alert">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} aria-label="Dismiss">✕</button>
          </div>
        )}

        {loading ? (
          <div className="vs-stack">
            <div className="vs-skel" style={{ height: 270 }} />
            <div className="vs-skel" style={{ height: 210 }} />
            <div className="vs-skel" style={{ height: 420 }} />
          </div>
        ) : (
          <div className="vs-stack">
            {/* ==================== 1. DESIGN OR SIMPLE TEXT EMAIL ==================== */}
            <section className="vs-section" aria-labelledby="vs-step-1">
              <div className="vs-section__head">
                <div className="vs-step-title">
                  <span className={`vs-num${section1Done ? " is-done" : ""}`}>
                    {section1Done ? <Check size={17} /> : "1"}
                  </span>
                  <div>
                    <h2 id="vs-step-1">
                      {composeMode === "text"
                        ? "Write a simple email"
                        : "Pick an email design"}
                    </h2>
                    <p>
                      {composeMode === "text"
                        ? "Type a clean, friendly message just like Gmail — with bold, bullets, and links."
                        : "Click any design below, or switch to Simple Text Email to write your own message."}
                    </p>
                  </div>
                </div>

                <div className="vs-head-tools">
                  <div className="vs-tabs" role="tablist" aria-label="Email format">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={composeMode === "template"}
                      className={`vs-tab${composeMode === "template" ? " is-active" : ""}`}
                      onClick={() => setComposeMode("template")}
                    >
                      <LayoutGrid size={14} /> Template Design
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={composeMode === "text"}
                      className={`vs-tab${composeMode === "text" ? " is-active" : ""}`}
                      onClick={() => {
                        setComposeMode("text");
                        if (previewMode === "code") setPreviewMode("desktop");
                      }}
                    >
                      <FileText size={14} /> Simple Text Email
                    </button>
                  </div>

                  {composeMode === "template" && templates.length > 5 && (
                    <div className="vs-search">
                      <Search size={14} />
                      <input
                        type="search"
                        placeholder="Search designs..."
                        value={templateSearch}
                        onChange={(e) => setTemplateSearch(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              </div>

              {composeMode === "text" ? (
                <SimpleTextComposer
                  value={textBodyHtml}
                  onChange={setTextBodyHtml}
                  includeUnsubscribe={includeTextUnsubscribe}
                  onToggleUnsubscribe={setIncludeTextUnsubscribe}
                />
              ) : (
                <div className="vs-tpl-grid">
                  {visibleTemplates.map((tpl) => {
                    const isSelected = selectedTemplateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        className={`vs-tpl-card${isSelected ? " is-selected" : ""}`}
                        onClick={() => handleSelectTemplate(tpl)}
                      >
                        {isSelected && (
                          <span className="vs-tpl-check">
                            <Check size={12} /> Selected
                          </span>
                        )}
                        <div className="vs-tpl-thumb">
                          <iframe
                            sandbox=""
                            tabIndex={-1}
                            title={tpl.name}
                            srcDoc={applyPreviewMergeTags(tpl.htmlContent, previewSample)}
                          />
                        </div>
                        <div className="vs-tpl-info">
                          <strong>{tpl.name}</strong>
                          <span>{tpl.subject}</span>
                        </div>
                      </button>
                    );
                  })}

                  {isSuperAdmin && (
                    <Link to="/templates/new" className="vs-tpl-new">
                      <Plus size={22} />
                      <strong>New Design</strong>
                      <span>Upload or create HTML</span>
                    </Link>
                  )}
                </div>
              )}
            </section>

            {/* ==================== 2. SIMPLE AUDIENCE PICKER ==================== */}
            <section className="vs-section" aria-labelledby="vs-step-2">
              <div className="vs-section__head">
                <div className="vs-step-title">
                  <span className={`vs-num${recipients.length > 0 ? " is-done" : ""}`}>
                    {recipients.length > 0 ? <Check size={17} /> : "2"}
                  </span>
                  <div>
                    <h2 id="vs-step-2">Choose who gets this email</h2>
                    <p>Bounced and unsubscribed contacts are skipped automatically.</p>
                  </div>
                </div>

                <span className={`vs-count-badge${recipients.length > 0 ? " is-ready" : ""}`}>
                  {recipients.length} selected
                </span>
              </div>

              <div className="vs-mode-row">
                <div className="vs-tabs" role="tablist" aria-label="Choose audience method">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={audienceTab === "groups"}
                    className={`vs-tab${audienceTab === "groups" ? " is-active" : ""}`}
                    onClick={() => setAudienceTab("groups")}
                  >
                    <FolderKanban size={15} /> By Group
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={audienceTab === "contacts"}
                    className={`vs-tab${audienceTab === "contacts" ? " is-active" : ""}`}
                    onClick={() => setAudienceTab("contacts")}
                  >
                    <Users size={15} /> Pick Contacts
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={audienceTab === "csv"}
                    className={`vs-tab${audienceTab === "csv" ? " is-active" : ""}`}
                    onClick={() => setAudienceTab("csv")}
                  >
                    <FileSpreadsheet size={15} /> Upload CSV
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={audienceTab === "single"}
                    className={`vs-tab${audienceTab === "single" ? " is-active" : ""}`}
                    onClick={() => setAudienceTab("single")}
                  >
                    <Mail size={15} /> Single Email
                  </button>
                </div>

                {audienceTab === "contacts" && (
                  <div className="vs-search">
                    <Search size={14} />
                    <input
                      type="search"
                      placeholder="Search contacts..."
                      value={leadSearch}
                      onChange={(e) => setLeadSearch(e.target.value)}
                    />
                  </div>
                )}
                {audienceTab === "groups" && (
                  <Link to="/contacts" className="vs-btn vs-btn--soft vs-btn--sm">
                    Manage Groups
                  </Link>
                )}
                {audienceTab === "csv" && (
                  <button
                    type="button"
                    className="vs-btn vs-btn--soft vs-btn--sm"
                    onClick={downloadSampleCsv}
                  >
                    Sample CSV
                  </button>
                )}
              </div>

              {/* By Group */}
              {audienceTab === "groups" && (
                groupStats.length === 0 ? (
                  <div className="vs-empty">
                    <FolderKanban size={22} />
                    <strong>No groups yet</strong>
                    <p>Switch to Pick Contacts or Upload CSV, or create groups in Contacts.</p>
                  </div>
                ) : (
                  <div className="vs-group-pills">
                    {groupStats.map((g) => {
                      const active = selectedGroupNames.some(
                        (x) => x.toLowerCase() === g.name.toLowerCase()
                      );
                      return (
                        <button
                          key={g.id}
                          type="button"
                          className={`vs-group-chip${active ? " is-selected" : ""}`}
                          onClick={() => toggleGroup(g.name)}
                        >
                          <span className="vs-group-chip__check">
                            {active && <Check size={12} />}
                          </span>
                          <span>
                            <strong>{g.name}</strong>
                            <small>
                              {g.sendable} email{g.sendable === 1 ? "" : "s"}
                              {g.skipped > 0 ? ` · ${g.skipped} skipped` : ""}
                            </small>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )
              )}

              {/* Pick Individual Contacts */}
              {audienceTab === "contacts" && (
                <>
                  {groups.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginBottom: "0.6rem" }}>
                      <button
                        type="button"
                        className={`vs-btn vs-btn--sm ${leadGroupFilter === "__all__" ? "vs-btn--primary" : "vs-btn--soft"}`}
                        onClick={() => setLeadGroupFilter("__all__")}
                      >
                        All
                      </button>
                      {groups.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          className={`vs-btn vs-btn--sm ${
                            leadGroupFilter.toLowerCase() === g.name.toLowerCase()
                              ? "vs-btn--primary"
                              : "vs-btn--soft"
                          }`}
                          onClick={() => setLeadGroupFilter(g.name)}
                        >
                          {g.name}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="vs-table-wrap">
                    <div className="vs-table-bar">
                      <label style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", fontWeight: 600 }}>
                        <input
                          type="checkbox"
                          checked={allFilteredSelected}
                          onChange={toggleAllVisibleLeads}
                        />
                        Select all ({sendableFilteredLeads.length} active)
                      </label>
                      {selectedLeadIds.length > 0 && (
                        <button
                          type="button"
                          className="vs-btn vs-btn--quiet vs-btn--sm"
                          onClick={() => setSelectedLeadIds([])}
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <div className="vs-table-scroll">
                      <table className="vs-table">
                        <thead>
                          <tr>
                            <th style={{ width: 40 }} />
                            <th>Name</th>
                            <th>Email</th>
                            <th>Business</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredLeads.length === 0 ? (
                            <tr>
                              <td colSpan={5} style={{ textAlign: "center", padding: "1.5rem", color: "#64748b" }}>
                                No contacts found.
                              </td>
                            </tr>
                          ) : (
                            filteredLeads.map((lead) => {
                              const ok = isLeadSendable(lead);
                              const checked = ok && selectedLeadIds.includes(lead.id);
                              return (
                                <tr
                                  key={lead.id}
                                  className={`${checked ? "is-selected" : ""}${!ok ? " is-disabled" : ""}`}
                                  onClick={() => ok && toggleLead(lead.id)}
                                >
                                  <td onClick={(e) => e.stopPropagation()}>
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={!ok}
                                      onChange={() => toggleLead(lead.id)}
                                    />
                                  </td>
                                  <td><strong>{lead.name}</strong></td>
                                  <td>{lead.email}</td>
                                  <td>{lead.businessName}</td>
                                  <td>
                                    {lead.bounced ? (
                                      <span className="vs-pill vs-pill--bad">Bounced</span>
                                    ) : lead.unsubscribed ? (
                                      <span className="vs-pill vs-pill--warn">Unsubscribed</span>
                                    ) : (
                                      <span className="vs-pill vs-pill--ok">Active</span>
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
                </>
              )}

              {/* Upload CSV */}
              {audienceTab === "csv" && (
                <div style={{ display: "grid", gap: "0.75rem" }}>
                  <div
                    className={`vs-dropzone${isDraggingCsv ? " is-dragging" : ""}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingCsv(true);
                    }}
                    onDragLeave={() => setIsDraggingCsv(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingCsv(false);
                      handleCsvFile(e.dataTransfer.files?.[0]);
                    }}
                  >
                    <div className="vs-dropzone__info">
                      <Upload size={22} />
                      <div>
                        <strong>{csvFileName || "Drop any CSV, Excel-exported, or TXT file here"}</strong>
                        <span>Any column order works automatically.</span>
                      </div>
                    </div>
                    <div>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,.tsv,.txt"
                        className="ec-sr-only"
                        onChange={(e) => {
                          handleCsvFile(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        className="vs-btn vs-btn--soft vs-btn--sm"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        {csvRawText.trim() ? "Replace File" : "Choose File"}
                      </button>
                    </div>
                  </div>

                  {!csvRawText.trim() && (
                    <textarea
                      className="ec-csv-textarea"
                      rows={3}
                      placeholder="Or paste email rows directly from Excel / Google Sheets..."
                      value={csvRawText}
                      onChange={(e) => handleCsvText(e.target.value)}
                    />
                  )}

                  {validCsvRows.length > 0 && (
                    <div className="vs-table-bar" style={{ borderRadius: 10, border: "1px solid #e2e8f0" }}>
                      <span>
                        <strong>{selectedCsvIds.length}</strong> valid contact{selectedCsvIds.length === 1 ? "" : "s"} ready to send
                      </span>
                      <button
                        type="button"
                        className="vs-btn vs-btn--quiet vs-btn--sm"
                        onClick={() => handleCsvText("")}
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
              )}

              {audienceTab === "single" && (
                <div className="vs-single-box">
                  <div className="vs-single-grid">
                    <div className="vs-field vs-single-email-field">
                      <label htmlFor="vs-single-email">Recipient email address *</label>
                      <input
                        id="vs-single-email"
                        type="email"
                        placeholder="e.g., customer@example.com"
                        value={singleEmail}
                        onChange={(e) => {
                          setSingleEmail(e.target.value);
                          setExcludedEmails((prev) => {
                            if (prev.size === 0) return prev;
                            const next = new Set(prev);
                            next.delete(e.target.value.trim().toLowerCase());
                            return next;
                          });
                        }}
                      />
                    </div>

                    <div className="vs-field">
                      <label htmlFor="vs-single-name">First name (optional)</label>
                      <input
                        id="vs-single-name"
                        type="text"
                        placeholder="e.g., Rohan"
                        value={singleName}
                        onChange={(e) => setSingleName(e.target.value)}
                      />
                    </div>

                    <div className="vs-field">
                      <label htmlFor="vs-single-biz">Business name (optional)</label>
                      <input
                        id="vs-single-biz"
                        type="text"
                        placeholder="e.g., Vimal Innovative"
                        value={singleBusinessName}
                        onChange={(e) => setSingleBusinessName(e.target.value)}
                      />
                    </div>
                  </div>

                  {singleEmail.trim() && (
                    <div
                      className={`vs-single-status${
                        isSingleEmailSuppressed
                          ? " is-bad"
                          : isSingleEmailValid
                            ? " is-ok"
                            : " is-warn"
                      }`}
                    >
                      {isSingleEmailSuppressed ? (
                        <span>
                          <strong>{singleEmail.trim()}</strong> is marked bounced or unsubscribed in your Contacts, so it cannot be sent.
                        </span>
                      ) : isSingleEmailValid ? (
                        <span>
                          <Check size={14} /> Ready to send directly to{" "}
                          <strong>{singleEmail.trim()}</strong> (no contact saved required).
                        </span>
                      ) : (
                        <span>Please enter a valid email address (for example: name@company.com).</span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* ==================== 3. PREVIEW & SEND ==================== */}
            <section className="vs-section" ref={sendSectionRef} aria-labelledby="vs-step-3">
              <div className="vs-section__head">
                <div className="vs-step-title">
                  <span className={`vs-num${canSend ? " is-done" : ""}`}>
                    {canSend ? <Check size={17} /> : "3"}
                  </span>
                  <div>
                    <h2 id="vs-step-3">Check &amp; send your email</h2>
                    <p>Preview how it looks, send a quick test if you like, then launch.</p>
                  </div>
                </div>
              </div>

              <div className="vs-send-grid">
                {/* Simple Left Form */}
                <div className="vs-form">
                  <div className="vs-field">
                    <label htmlFor="vs-subject">Subject line</label>
                    <input
                      id="vs-subject"
                      ref={subjectInputRef}
                      type="text"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Write a short, friendly subject line..."
                    />
                    <div className="vs-merge-btns">
                      <span>Add:</span>
                      <button type="button" onClick={() => insertSubjectTag("{{business_name}}")}>
                        + Business Name
                      </button>
                      <button type="button" onClick={() => insertSubjectTag("{{name}}")}>
                        + First Name
                      </button>
                    </div>
                  </div>

                  <div className="vs-field">
                    <label htmlFor="vs-title">Campaign name (only you see this)</label>
                    <input
                      id="vs-title"
                      type="text"
                      value={campaignTitle}
                      onChange={(e) => setCampaignTitle(e.target.value)}
                      placeholder="e.g., Festive Promo Dec 2026"
                    />
                  </div>

                  <div className="vs-from-row">
                    <div className="vs-from-row__top">
                      <div>
                        <small>Sending from</small>
                        <strong>
                          {senderName} &middot; {senderEmail}
                        </strong>
                      </div>
                      <button
                        type="button"
                        className="vs-btn vs-btn--quiet vs-btn--sm"
                        onClick={() => setEditingSender((x) => !x)}
                      >
                        {editingSender ? "Done" : "Change"}
                      </button>
                    </div>

                    {editingSender && (
                      <div className="vs-from-row__edit">
                        <div className="vs-field">
                          <label htmlFor="vs-sname">Sender name</label>
                          <input
                            id="vs-sname"
                            type="text"
                            value={senderName}
                            onChange={(e) => setSenderName(e.target.value)}
                          />
                        </div>
                        <div className="vs-field">
                          <label htmlFor="vs-semail">Sender email</label>
                          <input
                            id="vs-semail"
                            type="email"
                            value={senderEmail}
                            onChange={(e) => setSenderEmail(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="vs-send-box">
                    {quota && (() => {
                      const showBrevo =
                        isSuperAdmin &&
                        (quota.source === "brevo" || quota.source === "history");
                      const isWarmup = !isSuperAdmin && Boolean(quota.isWarmup);
                      const overWarmup =
                        isWarmup && recipients.length > quota.remainingToday;
                      const warmupEndStr = quota.warmupEndsAt
                        ? new Date(quota.warmupEndsAt).toLocaleString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : null;

                      return (
                        <>
                          <div
                            className={`vs-quota-pill${
                              isWarmup ? " is-warmup" : showBrevo ? " is-admin" : ""
                            }`}
                          >
                            <Gauge size={14} />
                            <span>
                              {showBrevo ? (
                                <>
                                  <strong>Brevo Credits Left:</strong>{" "}
                                  {quota.remainingToday} / {quota.dailyLimit}
                                  {quota.planType ? ` (${quota.planType})` : ""}
                                </>
                              ) : isWarmup ? (
                                <>
                                  <strong>New Account Daily Limit:</strong>{" "}
                                  {quota.usedToday} / {quota.dailyLimit} sent today (
                                  {quota.remainingToday} remaining)
                                  {warmupEndStr ? ` · lifts ${warmupEndStr}` : ""}
                                </>
                              ) : (
                                <>
                                  <strong>Today&rsquo;s Sending Usage:</strong>{" "}
                                  {quota.usedToday} / {quota.dailyLimit} sent today (
                                  {quota.remainingToday} remaining)
                                </>
                              )}
                            </span>
                          </div>

                          {overWarmup && (
                            <div className="vs-warmup-alert" role="alert">
                              <AlertTriangle size={15} />
                              <span>
                                You can send only{" "}
                                <strong>{quota.remainingToday}</strong> more email(s)
                                today during your 2-day new account warm-up (max{" "}
                                {quota.dailyLimit}/day). Reduce your selection or send
                                in smaller batches.
                              </span>
                            </div>
                          )}
                        </>
                      );
                    })()}

                    <button
                      type="button"
                      className="vs-btn vs-btn--primary vs-btn--lg"
                      onClick={handleOpenSend}
                    >
                      <Send size={17} />
                      {recipients.length > 0
                        ? `Send to ${recipients.length} Contact${recipients.length === 1 ? "" : "s"}`
                        : "Send Email Campaign"}
                    </button>

                    <p className={`vs-send-hint${canSend ? " is-ready" : ""}`}>
                      {canSend
                        ? `Ready! ${recipients.length} active contact${recipients.length === 1 ? "" : "s"} will receive this email.`
                        : recipients.length === 0
                          ? "Choose at least 1 group, contact, or CSV in Section 2."
                          : "Add a subject line and pick a design above."}
                    </p>

                    <div className="vs-send-subrow">
                      <button
                        type="button"
                        className="vs-btn vs-btn--soft vs-btn--sm"
                        style={isSuperAdmin && composeMode === "template" ? undefined : { gridColumn: "1 / -1" }}
                        onClick={() => setShowTestModal(true)}
                      >
                        <Send size={13} /> Send Test
                      </button>
                      {isSuperAdmin && composeMode === "template" && (
                        <button
                          type="button"
                          className="vs-btn vs-btn--soft vs-btn--sm"
                          onClick={() => setShowSaveModal(true)}
                        >
                          <Save size={13} /> Save Design
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      className="vs-btn vs-btn--soft vs-btn--sm"
                      style={{ width: "100%" }}
                      disabled={validatingEmails || recipients.length === 0}
                      onClick={() => void handleValidateRecipients()}
                    >
                      <ShieldCheck size={14} />
                      {validatingEmails
                        ? "Checking MX records..."
                        : "Validate Recipients (Free MX Check)"}
                    </button>

                    {validationResult && (
                      <div className="vs-val-panel" role="status">
                        <div className="vs-val-pills">
                          <span className="vs-pill vs-pill--ok">
                            Valid: {validationResult.summary.valid}
                          </span>
                          {validationResult.summary.noMx > 0 && (
                            <span className="vs-pill vs-pill--bad">
                              No MX / Dead: {validationResult.summary.noMx}
                            </span>
                          )}
                          {validationResult.disposableCount > 0 && (
                            <span className="vs-pill vs-pill--bad">
                              Disposable: {validationResult.disposableCount}
                            </span>
                          )}
                          {validationResult.summary.invalidSyntax > 0 && (
                            <span className="vs-pill vs-pill--bad">
                              Invalid Syntax: {validationResult.summary.invalidSyntax}
                            </span>
                          )}
                          {validationResult.roleAddresses.length > 0 && (
                            <span
                              className="vs-pill vs-pill--warn"
                              title="Role-based inboxes (e.g. info@, care@, sales@) — higher bounce risk if unverified"
                            >
                              Role: {validationResult.roleAddresses.length}
                            </span>
                          )}
                        </div>
                        {validationResult.invalid.length > 0 && (
                          <button
                            type="button"
                            className="vs-val-remove"
                            onClick={handleRemoveInvalidRecipients}
                          >
                            Remove {validationResult.invalid.length} invalid recipient
                            {validationResult.invalid.length === 1 ? "" : "s"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Spacious Live Preview */}
                <div className="vs-preview">
                  <div className="vs-preview__bar">
                    <div className="vs-tabs" style={{ padding: "0.2rem" }}>
                      <button
                        type="button"
                        className={`vs-tab${previewMode === "desktop" ? " is-active" : ""}`}
                        onClick={() => setPreviewMode("desktop")}
                      >
                        <Monitor size={14} /> Desktop
                      </button>
                      <button
                        type="button"
                        className={`vs-tab${previewMode === "mobile" ? " is-active" : ""}`}
                        onClick={() => setPreviewMode("mobile")}
                      >
                        <Smartphone size={14} /> Mobile
                      </button>
                      {isSuperAdmin && composeMode === "template" && (
                        <button
                          type="button"
                          className={`vs-tab${previewMode === "code" ? " is-active" : ""}`}
                          onClick={() => setPreviewMode("code")}
                        >
                          <Code2 size={14} /> Edit HTML
                        </button>
                      )}
                    </div>
                    <span style={{ fontSize: "0.75rem", color: "#64748b" }}>
                      Sample: <strong>{previewSample.businessName || previewSample.email}</strong>
                    </span>
                  </div>

                  {isSuperAdmin && composeMode === "template" && previewMode === "code" ? (
                    <textarea
                      className="vs-code"
                      value={htmlContent}
                      onChange={(e) => setHtmlContent(e.target.value)}
                      spellCheck={false}
                      aria-label="Edit email HTML"
                    />
                  ) : (
                    <>
                      <div className="vs-preview__subject">
                        Subject: <strong>{previewSubject}</strong>
                      </div>
                      <div
                        className={`vs-preview__stage${
                          previewMode === "mobile" ? " vs-preview__stage--mobile" : ""
                        }`}
                      >
                        {activeHtmlContent.trim() ? (
                          <iframe
                            sandbox=""
                            title="Email live preview"
                            srcDoc={previewHtml}
                          />
                        ) : (
                          <div className="vs-empty" style={{ width: "100%", margin: "auto" }}>
                            <strong>
                              {composeMode === "text"
                                ? "Write your message in Section 1"
                                : "Pick a design in Section 1"}
                            </strong>
                            <p>Your live email preview will appear right here.</p>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}
      </div>

      {isSuperAdmin && showSaveModal && (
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
          campaignTitle={campaignTitle || subject}
          senderName={senderName}
          senderEmail={senderEmail}
          subject={subject}
          recipientCount={recipients.length}
          launching={launchingCampaign}
          onClose={() => setShowLaunchModal(false)}
          onConfirm={handleConfirmSend}
        />
      )}
      {previewingTemplate && (
        <TemplatePreviewModal
          template={previewingTemplate}
          onClose={() => setPreviewingTemplate(null)}
          onLoadTemplate={(tpl) => {
            handleSelectTemplate(tpl);
            setPreviewingTemplate(null);
          }}
        />
      )}
      {activeHistoryRecord && (
        <HistoryDetailModal
          record={activeHistoryRecord}
          syncing={syncingHistoryId === activeHistoryRecord.id}
          onSync={() => void handleSyncOne(activeHistoryRecord.id)}
          onClose={() => setActiveHistoryRecord(null)}
        />
      )}
    </main>
  );
}
