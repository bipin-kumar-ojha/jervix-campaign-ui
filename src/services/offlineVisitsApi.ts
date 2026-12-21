import { apiRequest, USE_MOCK, waitMock } from "./httpClient";

export type CommunicationChannel =
  | "In-Person Visit"
  | "Phone Call"
  | "WhatsApp"
  | "Email"
  | "Instagram"
  | "LinkedIn"
  | "Other";

export const COMMUNICATION_CHANNELS: CommunicationChannel[] = [
  "Phone Call",
  "WhatsApp",
  "Email",
  "Instagram",
  "LinkedIn",
  "In-Person Visit",
  "Other",
];

export type VisitOutcome =
  | "Interested"
  | "Follow-Up Needed"
  | "Proposal Sent"
  | "Converted"
  | "Not Interested";

export const VISIT_OUTCOMES: VisitOutcome[] = [
  "Interested",
  "Follow-Up Needed",
  "Proposal Sent",
  "Converted",
  "Not Interested",
];

export interface VisitLogEntry {
  id: string;
  date: string;
  note: string;
  channel?: CommunicationChannel;
  outcome?: VisitOutcome;
  nextFollowUpDate?: string;
  addedBy?: string;
}

export interface OfflineVisit {
  id: string;
  businessName: string;
  contactPerson: string;
  channel: CommunicationChannel;
  socialLink: string;
  phone: string;
  email: string;
  location: string;
  category: string;
  website: string;
  visitDate: string; // YYYY-MM-DD (Last/initial contact date)
  visitedBy: string;
  outcome: VisitOutcome;
  remarks: string;
  followUpDate: string; // YYYY-MM-DD or ""
  followUpNote: string;
  followUpCompleted: boolean;
  movedToContacts: boolean;
  movedAt?: string;
  movedLeadId?: string;
  logs: VisitLogEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateVisitPayload {
  businessName: string;
  contactPerson: string;
  channel?: CommunicationChannel;
  socialLink?: string;
  phone?: string;
  email?: string;
  location?: string;
  category?: string;
  website?: string;
  visitDate: string;
  visitedBy?: string;
  outcome: VisitOutcome;
  remarks: string;
  followUpDate?: string;
  followUpNote?: string;
  followUpCompleted?: boolean;
}

export interface UpdateVisitPayload extends Partial<CreateVisitPayload> {
  movedToContacts?: boolean;
  movedAt?: string;
  movedLeadId?: string;
  logs?: VisitLogEntry[];
}

export interface AddVisitLogPayload {
  note: string;
  channel?: CommunicationChannel;
  outcome?: VisitOutcome;
  nextFollowUpDate?: string;
  followUpCompleted?: boolean;
  addedBy?: string;
}

const VISITS_STORAGE_KEY = "jervix_offline_visits_v1";
const CANDIDATE_PREFIXES = ["/api/v1/follow-ups", "/api/follow-ups", "/api/v1/visits", "/api/visits"];
let cachedPrefix: string | null = null;

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysISO(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function readLocalVisits(): OfflineVisit[] {
  try {
    const raw = window.localStorage.getItem(VISITS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineVisit[]) : [];
  } catch {
    return [];
  }
}

function writeLocalVisits(list: OfflineVisit[]): void {
  try {
    window.localStorage.setItem(VISITS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

function pickString(
  obj: Record<string, unknown>,
  keys: string[],
  fallback = ""
): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  return fallback;
}

function normalizeChannel(raw: unknown): CommunicationChannel {
  if (typeof raw === "string") {
    const clean = raw.trim().toLowerCase();
    const matched = COMMUNICATION_CHANNELS.find(
      (item) => item.toLowerCase() === clean
    );
    if (matched) return matched;
    if (clean.includes("insta")) return "Instagram";
    if (clean.includes("linked")) return "LinkedIn";
    if (clean.includes("whats")) return "WhatsApp";
    if (clean.includes("call") || clean.includes("phone")) return "Phone Call";
    if (clean.includes("mail")) return "Email";
    if (clean.includes("visit") || clean.includes("person") || clean.includes("meet")) {
      return "In-Person Visit";
    }
  }
  return "Phone Call";
}

function normalizeOutcome(raw: unknown): VisitOutcome {
  if (typeof raw === "string") {
    const matched = VISIT_OUTCOMES.find(
      (item) => item.toLowerCase() === raw.trim().toLowerCase()
    );
    if (matched) return matched;
  }
  return "Follow-Up Needed";
}

function normalizeVisit(raw: unknown, idx: number): OfflineVisit | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const businessName = pickString(obj, ["businessName", "business_name", "company"]);
  const contactPerson = pickString(obj, ["contactPerson", "contact_person", "name"]);
  if (!businessName && !contactPerson) return null;

  const logs: VisitLogEntry[] = Array.isArray(obj.logs)
    ? obj.logs
        .map((entry, lIdx) => {
          if (!entry || typeof entry !== "object") return null;
          const e = entry as Record<string, unknown>;
          const note = pickString(e, ["note", "remark", "remarks", "comment"]);
          if (!note) return null;
          const log: VisitLogEntry = {
            id: pickString(e, ["id", "_id"], `log-${idx}-${lIdx}`),
            date: pickString(e, ["date", "createdAt"], new Date().toISOString()),
            note,
            channel: e.channel ? normalizeChannel(e.channel) : undefined,
            outcome: e.outcome ? normalizeOutcome(e.outcome) : undefined,
            nextFollowUpDate: pickString(e, ["nextFollowUpDate", "followUpDate"]) || undefined,
            addedBy: pickString(e, ["addedBy", "author"]) || undefined,
          };
          return log;
        })
        .filter((item): item is VisitLogEntry => item !== null)
    : [];

  const visitDateRaw = pickString(obj, ["visitDate", "visit_date"], todayISO());
  const followUpRaw = pickString(obj, ["followUpDate", "follow_up_date"], "");

  return {
    id: pickString(obj, ["_id", "id"], `visit-${idx}-${Date.now()}`),
    businessName: businessName || contactPerson,
    contactPerson: contactPerson || "—",
    channel: normalizeChannel(obj.channel ?? obj.source),
    socialLink: pickString(obj, ["socialLink", "social_link", "socialHandle", "profileUrl"]),
    phone: pickString(obj, ["phone", "mobile"]),
    email: pickString(obj, ["email"]),
    location: pickString(obj, ["location", "address", "city"]),
    category: pickString(obj, ["category", "industry"]),
    website: pickString(obj, ["website", "url"]),
    visitDate: visitDateRaw.slice(0, 10),
    visitedBy: pickString(obj, ["visitedBy", "visited_by"]),
    outcome: normalizeOutcome(obj.outcome),
    remarks: pickString(obj, ["remarks", "notes"]),
    followUpDate: followUpRaw ? followUpRaw.slice(0, 10) : "",
    followUpNote: pickString(obj, ["followUpNote", "follow_up_note"]),
    followUpCompleted: Boolean(obj.followUpCompleted ?? obj.follow_up_completed ?? false),
    movedToContacts: Boolean(obj.movedToContacts ?? obj.moved_to_contacts ?? false),
    movedAt: pickString(obj, ["movedAt", "moved_at"]) || undefined,
    movedLeadId: pickString(obj, ["movedLeadId", "moved_lead_id"]) || undefined,
    logs,
    createdAt: pickString(obj, ["createdAt"], new Date().toISOString()),
    updatedAt: pickString(obj, ["updatedAt"], new Date().toISOString()),
  };
}

function extractVisitsArray(data: Record<string, unknown>): unknown[] {
  for (const key of ["visits", "data", "items", "records"]) {
    const candidate = data[key];
    if (Array.isArray(candidate)) return candidate;
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
      const nested = candidate as Record<string, unknown>;
      for (const innerKey of ["visits", "items", "records", "data"]) {
        if (Array.isArray(nested[innerKey])) return nested[innerKey] as unknown[];
      }
    }
  }
  return [];
}

function extractVisitObject(data: Record<string, unknown>): unknown {
  for (const key of ["visit", "data", "record"]) {
    const val = data[key];
    if (val && typeof val === "object" && !Array.isArray(val)) return val;
  }
  return data;
}

const DEFAULT_MOCK_VISITS: OfflineVisit[] = [
  {
    id: "visit-seed-1",
    businessName: "Sankalp NEET Academy",
    contactPerson: "Dr. Rakesh Kumar",
    channel: "Phone Call",
    socialLink: "",
    phone: "+91-9835011223",
    email: "info@sankalpneet.in",
    location: "Boring Road, Patna",
    category: "Coaching Institute",
    website: "",
    visitDate: addDaysISO(-2),
    visitedBy: "Outreach Team",
    outcome: "Interested",
    remarks: "Spoke with the director after evening batch. Liked the free homepage concept and asked for a sample layout showing batch timings and top rankers.",
    followUpDate: todayISO(),
    followUpNote: "Call at 4:30 PM to share homepage preview link.",
    followUpCompleted: false,
    movedToContacts: false,
    logs: [
      {
        id: "log-seed-1a",
        date: new Date(Date.now() - 2 * 86400000).toISOString(),
        note: "Initial call & brochure shared on WhatsApp.",
        channel: "Phone Call",
        outcome: "Interested",
        nextFollowUpDate: todayISO(),
        addedBy: "Outreach Team",
      },
    ],
    createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
  },
  {
    id: "visit-seed-2",
    businessName: "Kalinga Realty Homes",
    contactPerson: "Amitabh Singh",
    channel: "LinkedIn",
    socialLink: "https://linkedin.com/company/kalingarealty",
    phone: "+91-9431077889",
    email: "",
    location: "Kankarbagh, Patna",
    category: "Real Estate",
    website: "https://kalingarealty.example.com",
    visitDate: addDaysISO(-5),
    visitedBy: "Outreach Team",
    outcome: "Follow-Up Needed",
    remarks: "Connected on LinkedIn. Currently has an old WordPress site and wants better mobile layout plus project brochure download.",
    followUpDate: addDaysISO(-1),
    followUpNote: "Follow up on LinkedIn / call to collect official email.",
    followUpCompleted: false,
    movedToContacts: false,
    logs: [
      {
        id: "log-seed-2a",
        date: new Date(Date.now() - 5 * 86400000).toISOString(),
        note: "Sent LinkedIn message with website upgrade ideas.",
        channel: "LinkedIn",
        outcome: "Follow-Up Needed",
        nextFollowUpDate: addDaysISO(-1),
        addedBy: "Outreach Team",
      },
    ],
    createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 5 * 86400000).toISOString(),
  },
];

function ensureLocalSeeded(): OfflineVisit[] {
  const existing = readLocalVisits();
  if (existing.length > 0) return existing;
  // Seed only if key has never been written before (allows user to delete all records)
  if (window.localStorage.getItem(VISITS_STORAGE_KEY) === null) {
    if (USE_MOCK) {
      writeLocalVisits(DEFAULT_MOCK_VISITS);
      return DEFAULT_MOCK_VISITS;
    }
    writeLocalVisits([]);
  }
  return [];
}

async function tryRemote(
  suffix: string,
  init: RequestInit = {}
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; unavailable: boolean; message: string }> {
  if (USE_MOCK) {
    await waitMock(180);
    return { ok: false, unavailable: true, message: "Mock mode active" };
  }

  const ordered = cachedPrefix
    ? [cachedPrefix, ...CANDIDATE_PREFIXES.filter((p) => p !== cachedPrefix)]
    : CANDIDATE_PREFIXES;

  let lastMsg = "Client follow-ups API unavailable.";
  for (const prefix of ordered) {
    const res = await apiRequest(`${prefix}${suffix}`, init);
    if (res.ok) {
      cachedPrefix = prefix;
      return { ok: true, data: res.data };
    }
    if (res.status === 404 || res.status === 405) {
      lastMsg = res.errorMessage || `Endpoint ${prefix}${suffix} not available.`;
      continue;
    }
    return { ok: false, unavailable: false, message: res.errorMessage || "Request failed." };
  }

  return { ok: false, unavailable: true, message: lastMsg };
}

export interface GetVisitsResult {
  visits: OfflineVisit[];
  storageMode: "api" | "local";
}

export async function getOfflineVisits(): Promise<GetVisitsResult> {
  const remote = await tryRemote("", { method: "GET" });
  if (remote.ok) {
    const visits = extractVisitsArray(remote.data)
      .map(normalizeVisit)
      .filter((item): item is OfflineVisit => item !== null)
      .sort((a, b) => (b.visitDate || b.createdAt).localeCompare(a.visitDate || a.createdAt));
    return { visits, storageMode: "api" };
  }
  if (!remote.unavailable) {
    throw new Error(remote.message);
  }
  const local = ensureLocalSeeded()
    .map((v) => ({
      ...v,
      channel: normalizeChannel(v.channel),
      socialLink: v.socialLink || "",
    }))
    .sort((a, b) =>
      (b.visitDate || b.createdAt).localeCompare(a.visitDate || a.createdAt)
    );
  return { visits: local, storageMode: "local" };
}

export async function createOfflineVisit(
  payload: CreateVisitPayload
): Promise<{ visit: OfflineVisit; storageMode: "api" | "local" }> {
  const remote = await tryRemote("", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (remote.ok) {
    const normalized = normalizeVisit(extractVisitObject(remote.data), 0);
    if (normalized) return { visit: normalized, storageMode: "api" };
  } else if (!remote.unavailable) {
    throw new Error(remote.message);
  }

  const now = new Date().toISOString();
  const initialLogs: VisitLogEntry[] = payload.remarks.trim()
    ? [
        {
          id: `log-${Date.now()}`,
          date: now,
          note: payload.remarks.trim(),
          channel: payload.channel || "Phone Call",
          outcome: payload.outcome,
          nextFollowUpDate: payload.followUpDate || undefined,
          addedBy: payload.visitedBy?.trim() || undefined,
        },
      ]
    : [];

  const newVisit: OfflineVisit = {
    id: `visit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    businessName: payload.businessName.trim(),
    contactPerson: payload.contactPerson.trim(),
    channel: payload.channel || "Phone Call",
    socialLink: (payload.socialLink || "").trim(),
    phone: (payload.phone || "").trim(),
    email: (payload.email || "").trim(),
    location: (payload.location || "").trim(),
    category: (payload.category || "").trim(),
    website: (payload.website || "").trim(),
    visitDate: payload.visitDate || todayISO(),
    visitedBy: (payload.visitedBy || "").trim(),
    outcome: payload.outcome,
    remarks: payload.remarks.trim(),
    followUpDate: (payload.followUpDate || "").trim(),
    followUpNote: (payload.followUpNote || "").trim(),
    followUpCompleted: Boolean(payload.followUpCompleted ?? false),
    movedToContacts: false,
    logs: initialLogs,
    createdAt: now,
    updatedAt: now,
  };

  const existing = readLocalVisits();
  writeLocalVisits([newVisit, ...existing]);
  return { visit: newVisit, storageMode: "local" };
}

export async function updateOfflineVisit(
  id: string,
  payload: UpdateVisitPayload
): Promise<{ visit: OfflineVisit; storageMode: "api" | "local" }> {
  const remote = await tryRemote(`/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  if (remote.ok) {
    const normalized = normalizeVisit(extractVisitObject(remote.data), 0);
    if (normalized) return { visit: normalized, storageMode: "api" };
  } else if (!remote.unavailable) {
    throw new Error(remote.message);
  }

  const existing = readLocalVisits();
  let updated: OfflineVisit | null = null;
  const nextList = existing.map((item) => {
    if (item.id !== id) return item;
    updated = {
      ...item,
      ...payload,
      businessName:
        payload.businessName !== undefined ? payload.businessName.trim() : item.businessName,
      contactPerson:
        payload.contactPerson !== undefined ? payload.contactPerson.trim() : item.contactPerson,
      channel: payload.channel !== undefined ? payload.channel : item.channel || "Phone Call",
      socialLink:
        payload.socialLink !== undefined ? payload.socialLink.trim() : item.socialLink || "",
      phone: payload.phone !== undefined ? payload.phone.trim() : item.phone,
      email: payload.email !== undefined ? payload.email.trim() : item.email,
      location: payload.location !== undefined ? payload.location.trim() : item.location,
      category: payload.category !== undefined ? payload.category.trim() : item.category,
      website: payload.website !== undefined ? payload.website.trim() : item.website,
      visitedBy: payload.visitedBy !== undefined ? payload.visitedBy.trim() : item.visitedBy,
      remarks: payload.remarks !== undefined ? payload.remarks.trim() : item.remarks,
      followUpDate:
        payload.followUpDate !== undefined ? payload.followUpDate.trim() : item.followUpDate,
      followUpNote:
        payload.followUpNote !== undefined ? payload.followUpNote.trim() : item.followUpNote,
      logs: payload.logs !== undefined ? payload.logs : item.logs,
      updatedAt: new Date().toISOString(),
    };
    return updated;
  });

  if (!updated) throw new Error("Client follow-up record not found.");
  writeLocalVisits(nextList);
  return { visit: updated, storageMode: "local" };
}

export async function addVisitFollowUpLog(
  id: string,
  payload: AddVisitLogPayload
): Promise<{ visit: OfflineVisit; storageMode: "api" | "local" }> {
  const remote = await tryRemote(`/${encodeURIComponent(id)}/logs`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (remote.ok) {
    const normalized = normalizeVisit(extractVisitObject(remote.data), 0);
    if (normalized) return { visit: normalized, storageMode: "api" };
  } else if (!remote.unavailable) {
    throw new Error(remote.message);
  }

  const existing = readLocalVisits();
  const target = existing.find((item) => item.id === id);
  if (!target) throw new Error("Client follow-up record not found.");

  const entry: VisitLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    date: new Date().toISOString(),
    note: payload.note.trim(),
    channel: payload.channel || target.channel || "Phone Call",
    outcome: payload.outcome,
    nextFollowUpDate: payload.nextFollowUpDate || undefined,
    addedBy: payload.addedBy?.trim() || undefined,
  };

  const nextFollowUp =
    payload.nextFollowUpDate !== undefined
      ? payload.nextFollowUpDate.trim()
      : target.followUpDate;

  return updateOfflineVisit(id, {
    channel: payload.channel || target.channel || "Phone Call",
    outcome: payload.outcome || target.outcome,
    followUpDate: nextFollowUp,
    followUpNote: payload.note.trim(),
    followUpCompleted:
      payload.followUpCompleted !== undefined
        ? payload.followUpCompleted
        : payload.nextFollowUpDate
          ? false
          : target.followUpCompleted,
    logs: [entry, ...(target.logs || [])],
  });
}

export async function deleteOfflineVisit(id: string): Promise<"api" | "local"> {
  const remote = await tryRemote(`/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (remote.ok) return "api";
  if (!remote.unavailable) throw new Error(remote.message);

  const existing = readLocalVisits();
  writeLocalVisits(existing.filter((item) => item.id !== id));
  return "local";
}

export function getFollowUpBucket(
  visit: OfflineVisit
): "overdue" | "today" | "upcoming" | "completed" | "none" {
  if (!visit.followUpDate) return "none";
  if (visit.followUpCompleted) return "completed";
  const today = todayISO();
  if (visit.followUpDate < today) return "overdue";
  if (visit.followUpDate === today) return "today";
  return "upcoming";
}

export function exportVisitsCsv(visits: OfflineVisit[]): void {
  const headers = [
    "Business Name",
    "Contact Person",
    "Channel",
    "Social / Profile Link",
    "Phone",
    "Email",
    "Location",
    "Category",
    "Website",
    "Last Contact Date",
    "Handled By",
    "Outcome",
    "Follow-Up Date",
    "Follow-Up Completed",
    "Follow-Up Note",
    "Remarks",
    "Moved To Contacts",
  ];

  const escapeCell = (value: string) => {
    const str = String(value ?? "");
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = visits.map((v) =>
    [
      v.businessName,
      v.contactPerson,
      v.channel || "Phone Call",
      v.socialLink || "",
      v.phone,
      v.email,
      v.location,
      v.category,
      v.website,
      v.visitDate,
      v.visitedBy,
      v.outcome,
      v.followUpDate,
      v.followUpCompleted ? "Yes" : "No",
      v.followUpNote,
      v.remarks,
      v.movedToContacts ? "Yes" : "No",
    ]
      .map(escapeCell)
      .join(",")
  );

  const csv = [headers.join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `jervix-client-followups-${todayISO()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
