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

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function findHeaderIndex(headers: string[], candidates: string[]): number {
  for (const candidate of candidates) {
    const idx = headers.indexOf(candidate);
    if (idx >= 0) return idx;
  }
  return -1;
}

export function parseRecipientsCsv(rawText: string): CsvRecipientRow[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const firstCells = parseCsvLine(lines[0]).map((c) => c.toLowerCase().replace(/\s+/g, "_"));
  const hasHeader =
    firstCells.includes("email") ||
    firstCells.includes("name") ||
    firstCells.includes("business_name") ||
    firstCells.includes("businessname") ||
    firstCells.includes("company") ||
    firstCells.includes("group") ||
    firstCells.includes("groups") ||
    firstCells.includes("category") ||
    firstCells.includes("website") ||
    firstCells.includes("phone") ||
    firstCells.includes("location");

  const startIndex = hasHeader ? 1 : 0;
  const emailIdx = hasHeader ? findHeaderIndex(firstCells, ["email", "email_address"]) : -1;
  const nameIdx = hasHeader ? findHeaderIndex(firstCells, ["name", "full_name", "contact_name"]) : -1;
  const bizIdx = hasHeader
    ? findHeaderIndex(firstCells, ["business_name", "businessname", "company", "organization"])
    : -1;
  const groupIdx = hasHeader
    ? findHeaderIndex(firstCells, ["group", "groups", "tag", "tags"])
    : -1;
  const websiteIdx = hasHeader
    ? findHeaderIndex(firstCells, ["website", "website_url", "url", "site"])
    : -1;
  const phoneIdx = hasHeader
    ? findHeaderIndex(firstCells, ["phone", "phone_number", "mobile", "contact", "whatsapp"])
    : -1;
  const locationIdx = hasHeader
    ? findHeaderIndex(firstCells, ["location", "city", "address", "area"])
    : -1;
  const categoryIdx = hasHeader
    ? findHeaderIndex(firstCells, ["category", "business_category", "industry", "type"])
    : -1;

  const seenEmails = new Set<string>();
  const rows: CsvRecipientRow[] = [];

  for (let i = startIndex; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i]);
    if (cells.length === 0) continue;

    let name = "";
    let email = "";
    let businessName = "";
    let groupCell = "";
    let website = "";
    let phone = "";
    let location = "";
    let category = "";

    if (hasHeader && emailIdx >= 0) {
      email = (cells[emailIdx] || "").trim().toLowerCase();
      name = nameIdx >= 0 ? (cells[nameIdx] || "").trim() : "";
      businessName = bizIdx >= 0 ? (cells[bizIdx] || "").trim() : "";
      groupCell = groupIdx >= 0 ? (cells[groupIdx] || "").trim() : "";
      website = websiteIdx >= 0 ? (cells[websiteIdx] || "").trim() : "";
      phone = phoneIdx >= 0 ? (cells[phoneIdx] || "").trim() : "";
      location = locationIdx >= 0 ? (cells[locationIdx] || "").trim() : "";
      category = categoryIdx >= 0 ? (cells[categoryIdx] || "").trim() : "";
    } else if (cells.length === 1) {
      const bracketMatch = cells[0].match(/^(.*?)<([^>]+)>$/);
      if (bracketMatch) {
        name = bracketMatch[1].trim();
        email = bracketMatch[2].trim().toLowerCase();
      } else {
        email = cells[0].trim().toLowerCase();
      }
    } else if (cells.length === 2) {
      const firstIsEmail = EMAIL_PATTERN.test(cells[0]);
      email = (firstIsEmail ? cells[0] : cells[1]).trim().toLowerCase();
      name = (firstIsEmail ? cells[1] : cells[0]).trim();
    } else {
      const detectedEmailIdx = cells.findIndex((c) => EMAIL_PATTERN.test(c));
      if (detectedEmailIdx === 0) {
        email = cells[0].trim().toLowerCase();
        name = (cells[1] || "").trim();
        businessName = (cells[2] || "").trim();
        groupCell = (cells[3] || "").trim();
      } else {
        name = (cells[0] || "").trim();
        email = (cells[1] || "").trim().toLowerCase();
        businessName = (cells[2] || "").trim();
        groupCell = (cells[3] || "").trim();
      }
    }

    if (!email || seenEmails.has(email)) continue;
    seenEmails.add(email);

    const parsedGroups = groupCell
      ? groupCell
          .split(/[;|]/)
          .map((g) => g.trim())
          .filter(Boolean)
      : [];

    const valid = EMAIL_PATTERN.test(email);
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

  return rows;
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
