export interface CsvRecipientRow {
  id: string;
  name: string;
  email: string;
  businessName: string;
  groups: string[];
  website?: string;
  phone?: string;
  location?: string;
  category?: string;
  valid: boolean;
}

export type CsvFieldKey =
  | "email"
  | "name"
  | "businessName"
  | "groups"
  | "phone"
  | "website"
  | "location"
  | "category";

export type CsvColumnMapping = Record<CsvFieldKey, number>;

export interface CsvFieldDefinition {
  key: CsvFieldKey;
  label: string;
  required?: boolean;
  hint: string;
}

export const CSV_FIELD_DEFINITIONS: CsvFieldDefinition[] = [
  { key: "email", label: "Email Address", required: true, hint: "Required for sending" },
  { key: "name", label: "Contact Name", hint: "Used for {{name}}" },
  { key: "businessName", label: "Business / Company", hint: "Used for {{business_name}}" },
  { key: "groups", label: "Group(s) / Tag(s)", hint: "Separate multiple with ; or |" },
  { key: "phone", label: "Phone / WhatsApp", hint: "Optional record" },
  { key: "website", label: "Website URL", hint: "Optional record" },
  { key: "location", label: "Location / City", hint: "Optional record" },
  { key: "category", label: "Category / Industry", hint: "Optional record" },
];

export interface ParsedCsvTable {
  delimiter: string;
  rawRows: string[][];
  hasHeader: boolean;
  headers: string[];
  dataRows: string[][];
  columnCount: number;
  samples: string[];
  suggestedMapping: CsvColumnMapping;
}

export interface BuildCsvResult {
  rows: CsvRecipientRow[];
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  emptyEmailCount: number;
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMBEDDED_EMAIL_PATTERN = /[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+/;
const URL_PATTERN = /^(https?:\/\/|www\.)[^\s]+$/i;
const DOMAIN_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+\/?$/i;

function normalizeHeaderToken(value: string): string {
  return value
    .replace(/^\uFEFF/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function detectDelimiter(sampleText: string): string {
  const candidates = [",", ";", "\t", "|"];
  const lines = sampleText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 8);
  if (lines.length === 0) return ",";

  let bestDelimiter = ",";
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = lines.map((line) => {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') i += 1;
          else inQuotes = !inQuotes;
        } else if (ch === delim && !inQuotes) {
          count += 1;
        }
      }
      return count;
    });
    const nonZero = counts.filter((c) => c > 0);
    if (nonZero.length === 0) continue;
    const avg = nonZero.reduce((a, b) => a + b, 0) / lines.length;
    const consistent = nonZero.every((c) => c === nonZero[0]) ? 1.5 : 1;
    const score = avg * consistent;
    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

/**
 * Full RFC-4180 aware CSV/TSV parser supporting quoted multiline cells,
 * escaped quotes, UTF-8 BOM, and arbitrary delimiters.
 */
function parseDelimitedRows(rawText: string, delimiter: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i += 1;
      }
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((c) => c.length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

const FIELD_HEADER_RULES: Record<CsvFieldKey, { exact: string[]; contains: string[] }> = {
  email: {
    exact: [
      "email",
      "email_address",
      "email_id",
      "emailid",
      "e_mail",
      "mail",
      "mail_id",
      "work_email",
      "official_email",
      "client_email",
      "contact_email",
      "business_email",
    ],
    contains: ["email", "e_mail", "mail_id", "mail_addr"],
  },
  name: {
    exact: [
      "name",
      "full_name",
      "fullname",
      "contact_name",
      "person_name",
      "first_name",
      "owner",
      "owner_name",
      "founder",
      "founder_name",
      "client_name",
      "contact_person",
      "lead_name",
      "representative",
    ],
    contains: ["full_name", "contact_name", "contact_person", "owner", "founder", "first_name", "person"],
  },
  businessName: {
    exact: [
      "business_name",
      "businessname",
      "business",
      "company",
      "company_name",
      "organization",
      "organisation",
      "org",
      "org_name",
      "firm",
      "firm_name",
      "institute",
      "institute_name",
      "brand",
      "brand_name",
      "store",
      "store_name",
      "shop",
      "shop_name",
      "salon",
      "clinic",
      "studio",
      "account",
    ],
    contains: ["business", "company", "organiz", "organis", "firm", "institute", "brand", "clinic", "salon", "college", "school", "academy"],
  },
  groups: {
    exact: ["group", "groups", "tag", "tags", "segment", "segments", "list", "lists", "label", "labels", "audience", "bucket"],
    contains: ["group", "segment", "tag"],
  },
  phone: {
    exact: ["phone", "phone_number", "phone_no", "mobile", "mobile_no", "mobile_number", "mob", "tel", "telephone", "whatsapp", "wa", "contact_no", "contact_number", "number", "cell"],
    contains: ["phone", "mobile", "whatsapp", "tel_", "contact_no", "contact_num", "cell"],
  },
  website: {
    exact: ["website", "website_url", "web", "url", "site", "site_url", "domain", "link", "webpage", "homepage"],
    contains: ["website", "domain", "webpage", "site_url", "homepage", "_url"],
  },
  location: {
    exact: ["location", "city", "town", "address", "addr", "area", "locality", "state", "region", "country", "place", "pincode", "pin", "zip", "branch"],
    contains: ["location", "city", "address", "locality", "state", "region", "area", "country", "branch", "pincode"],
  },
  category: {
    exact: ["category", "business_category", "industry", "niche", "sector", "type", "business_type", "vertical", "department", "specialization"],
    contains: ["category", "industry", "niche", "sector", "vertical", "business_type"],
  },
};

function matchesHeaderHint(token: string, key: CsvFieldKey): number {
  if (!token) return 0;
  const rules = FIELD_HEADER_RULES[key];
  if (rules.exact.includes(token)) return 3;
  if (rules.contains.some((part) => token.includes(part))) return 2;
  // Special fallback: bare "name" belongs to contact name (already exact above)
  return 0;
}

function sniffColumnSamples(dataRows: string[][], colIdx: number): string[] {
  const vals: string[] = [];
  for (let i = 0; i < dataRows.length && vals.length < 15; i += 1) {
    const cell = (dataRows[i]?.[colIdx] || "").trim();
    if (cell) vals.push(cell);
  }
  return vals;
}

function detectFirstRowIsHeader(firstRow: string[], restRows: string[][]): boolean {
  if (firstRow.length === 0) return false;
  // If row 1 literally contains an email address, it is almost certainly data, not headers
  if (firstRow.some((cell) => EMBEDDED_EMAIL_PATTERN.test(cell))) {
    return false;
  }
  let matchCount = 0;
  const fieldKeys = Object.keys(FIELD_HEADER_RULES) as CsvFieldKey[];
  for (const cell of firstRow) {
    const token = normalizeHeaderToken(cell);
    if (!token) continue;
    if (fieldKeys.some((key) => matchesHeaderHint(token, key) > 0)) {
      matchCount += 1;
    }
  }
  if (matchCount >= 1) return true;
  // Also treat as header if row 1 has no digits while row 2+ do
  if (restRows.length > 0 && firstRow.every((c) => !/\d{5,}/.test(c))) {
    const firstLooksShortText = firstRow.every((c) => c.length > 0 && c.length <= 32);
    const secondHasEmail = restRows[0]?.some((c) => EMBEDDED_EMAIL_PATTERN.test(c));
    if (firstLooksShortText && secondHasEmail) return true;
  }
  return false;
}

function computeSuggestedMapping(
  headers: string[],
  dataRows: string[][],
  hasHeader: boolean
): CsvColumnMapping {
  const mapping: CsvColumnMapping = {
    email: -1,
    name: -1,
    businessName: -1,
    groups: -1,
    phone: -1,
    website: -1,
    location: -1,
    category: -1,
  };
  const usedCols = new Set<number>();
  const colCount = headers.length;
  const normalizedHeaders = headers.map((h) => normalizeHeaderToken(h));

  // 1. Header-name fuzzy matching (exact > contains)
  if (hasHeader) {
    const priorityOrder: CsvFieldKey[] = [
      "email",
      "businessName",
      "name",
      "groups",
      "phone",
      "website",
      "location",
      "category",
    ];
    for (const key of priorityOrder) {
      let bestCol = -1;
      let bestScore = 0;
      for (let c = 0; c < colCount; c += 1) {
        if (usedCols.has(c)) continue;
        const score = matchesHeaderHint(normalizedHeaders[c], key);
        if (score > bestScore) {
          bestScore = score;
          bestCol = c;
        }
      }
      if (bestCol >= 0) {
        mapping[key] = bestCol;
        usedCols.add(bestCol);
      }
    }
  }

  // 2. Content sniffing fallback for any unmapped essential fields
  const colSamples = Array.from({ length: colCount }, (_, c) => sniffColumnSamples(dataRows, c));

  if (mapping.email === -1) {
    let bestCol = -1;
    let bestHits = 0;
    for (let c = 0; c < colCount; c += 1) {
      if (usedCols.has(c)) continue;
      const hits = colSamples[c].filter((v) => EMBEDDED_EMAIL_PATTERN.test(v)).length;
      if (hits > bestHits) {
        bestHits = hits;
        bestCol = c;
      }
    }
    if (bestCol >= 0) {
      mapping.email = bestCol;
      usedCols.add(bestCol);
    }
  }

  if (mapping.website === -1) {
    for (let c = 0; c < colCount; c += 1) {
      if (usedCols.has(c)) continue;
      const samples = colSamples[c];
      if (samples.length === 0) continue;
      const hits = samples.filter(
        (v) => !v.includes("@") && (URL_PATTERN.test(v) || DOMAIN_PATTERN.test(v))
      ).length;
      if (hits / samples.length >= 0.5) {
        mapping.website = c;
        usedCols.add(c);
        break;
      }
    }
  }

  if (mapping.phone === -1) {
    for (let c = 0; c < colCount; c += 1) {
      if (usedCols.has(c)) continue;
      const samples = colSamples[c];
      if (samples.length === 0) continue;
      const hits = samples.filter((v) => {
        const digits = v.replace(/\D/g, "");
        return digits.length >= 8 && digits.length <= 15 && /^[+\d\s\-().]+$/.test(v);
      }).length;
      if (hits / samples.length >= 0.5) {
        mapping.phone = c;
        usedCols.add(c);
        break;
      }
    }
  }

  // Fallback for headerless multi-column sheets: first unused text column -> name, second -> businessName
  if (!hasHeader) {
    if (mapping.name === -1) {
      for (let c = 0; c < colCount; c += 1) {
        if (!usedCols.has(c)) {
          mapping.name = c;
          usedCols.add(c);
          break;
        }
      }
    }
    if (mapping.businessName === -1) {
      for (let c = 0; c < colCount; c += 1) {
        if (!usedCols.has(c)) {
          mapping.businessName = c;
          usedCols.add(c);
          break;
        }
      }
    }
  }

  return mapping;
}

export function inspectRawCsv(
  rawText: string,
  hasHeaderOverride?: boolean
): ParsedCsvTable | null {
  if (!rawText || !rawText.trim()) return null;
  const delimiter = detectDelimiter(rawText);
  const rawRows = parseDelimitedRows(rawText, delimiter);
  if (rawRows.length === 0) return null;

  const columnCount = Math.max(...rawRows.map((r) => r.length), 1);
  const normalizedRows = rawRows.map((r) => {
    const padded = [...r];
    while (padded.length < columnCount) padded.push("");
    return padded;
  });

  const autoHeader = detectFirstRowIsHeader(normalizedRows[0], normalizedRows.slice(1));
  const hasHeader = hasHeaderOverride !== undefined ? hasHeaderOverride : autoHeader;
  const headers = hasHeader
    ? normalizedRows[0].map((h, i) => h || `Column ${i + 1}`)
    : Array.from({ length: columnCount }, (_, i) => `Column ${i + 1}`);
  const dataRows = hasHeader ? normalizedRows.slice(1) : normalizedRows;

  const samples = Array.from({ length: columnCount }, (_, c) => {
    const firstNonEmpty = dataRows.find((r) => (r[c] || "").trim().length > 0)?.[c] || "";
    return firstNonEmpty.length > 36 ? `${firstNonEmpty.slice(0, 35)}…` : firstNonEmpty;
  });

  return {
    delimiter,
    rawRows: normalizedRows,
    hasHeader,
    headers,
    dataRows,
    columnCount,
    samples,
    suggestedMapping: computeSuggestedMapping(headers, dataRows, hasHeader),
  };
}

function cleanEmailCell(rawCell: string): string {
  const trimmed = rawCell.trim().replace(/^["']+|["']+$/g, "");
  if (!trimmed) return "";
  const bracketMatch = trimmed.match(/<([^>]+)>/);
  if (bracketMatch) return bracketMatch[1].trim().toLowerCase();
  const embedded = trimmed.match(EMBEDDED_EMAIL_PATTERN);
  if (embedded) return embedded[0].trim().toLowerCase();
  return trimmed.toLowerCase();
}

export function buildRecipientsFromMapping(
  table: ParsedCsvTable,
  mapping: CsvColumnMapping
): BuildCsvResult {
  const seenEmails = new Set<string>();
  const rows: CsvRecipientRow[] = [];
  let validCount = 0;
  let invalidCount = 0;
  let duplicateCount = 0;
  let emptyEmailCount = 0;

  for (let i = 0; i < table.dataRows.length; i += 1) {
    const cells = table.dataRows[i];
    const pick = (key: CsvFieldKey): string => {
      const idx = mapping[key];
      return idx >= 0 && idx < cells.length ? (cells[idx] || "").trim() : "";
    };

    const rawEmail = pick("email");
    if (!rawEmail) {
      emptyEmailCount += 1;
      continue;
    }

    const email = cleanEmailCell(rawEmail);
    if (!email) {
      emptyEmailCount += 1;
      continue;
    }

    if (seenEmails.has(email)) {
      duplicateCount += 1;
      continue;
    }
    seenEmails.add(email);

    let name = pick("name");
    if (!name && rawEmail.includes("<")) {
      name = rawEmail.split("<")[0].replace(/^["']+|["']+$/g, "").trim();
    }
    const businessName = pick("businessName");
    const groupCell = pick("groups");
    const website = pick("website");
    const phone = pick("phone");
    const location = pick("location");
    const category = pick("category");

    const parsedGroups = groupCell
      ? groupCell
          .split(/[;|,]/)
          .map((g) => g.trim())
          .filter(Boolean)
      : [];

    const valid = EMAIL_PATTERN.test(email);
    if (valid) validCount += 1;
    else invalidCount += 1;

    rows.push({
      id: `csv-${i}-${email}`,
      name: name || email.split("@")[0] || "Founder",
      email,
      businessName: businessName || "Your Business",
      groups: parsedGroups,
      website: website || undefined,
      phone: phone || undefined,
      location: location || undefined,
      category: category || undefined,
      valid,
    });
  }

  return {
    rows,
    validCount,
    invalidCount,
    duplicateCount,
    emptyEmailCount,
  };
}

export function parseRecipientsCsv(rawText: string): CsvRecipientRow[] {
  const table = inspectRawCsv(rawText);
  if (!table) return [];
  if (table.suggestedMapping.email === -1) {
    // Single-column fallback (email-only pasted list)
    const fallbackMapping: CsvColumnMapping = { ...table.suggestedMapping, email: 0 };
    return buildRecipientsFromMapping(table, fallbackMapping).rows;
  }
  return buildRecipientsFromMapping(table, table.suggestedMapping).rows;
}

export function downloadSampleCsv() {
  const sample = [
    "name,email,business_name,group,website,phone,location,category",
    "Rohan Verma,rohan@spicecourtbistro.in,Spice Court Bistro,Restaurant,https://spicecourtbistro.in,+91-9811012345,New Delhi,Fine Dining",
    "Vikramaditya Nair,vikram@apexcoaching.in,Apex Career Institute,Institute,https://apexcoaching.in,+91-9833045678,Patna,Coaching Institute",
    "Priya Deshmukh,priya@eduspark.org,EduSpark College,College,https://eduspark.org,+91-9844056789,Pune,Higher Education",
  ].join("\n");
  const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "jervix-sample-recipients.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function formatShortDate(iso?: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
