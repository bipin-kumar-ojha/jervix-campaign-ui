export interface CsvRecipientRow {
  id: string;
  name: string;
  email: string;
  businessName: string;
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
    firstCells.includes("company");

  const startIndex = hasHeader ? 1 : 0;
  const emailIdx = hasHeader ? Math.max(0, firstCells.indexOf("email")) : -1;
  const nameIdx = hasHeader ? firstCells.indexOf("name") : -1;
  const bizIdx = hasHeader
    ? Math.max(
        firstCells.indexOf("business_name"),
        firstCells.indexOf("businessname"),
        firstCells.indexOf("company")
      )
    : -1;

  const seenEmails = new Set<string>();
  const rows: CsvRecipientRow[] = [];

  for (let i = startIndex; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i]);
    if (cells.length === 0) continue;

    let name = "";
    let email = "";
    let businessName = "";

    if (hasHeader && emailIdx >= 0) {
      email = (cells[emailIdx] || "").trim().toLowerCase();
      name = nameIdx >= 0 ? (cells[nameIdx] || "").trim() : "";
      businessName = bizIdx >= 0 ? (cells[bizIdx] || "").trim() : "";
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
      } else {
        name = (cells[0] || "").trim();
        email = (cells[1] || "").trim().toLowerCase();
        businessName = (cells[2] || "").trim();
      }
    }

    if (!email || seenEmails.has(email)) continue;
    seenEmails.add(email);

    const valid = EMAIL_PATTERN.test(email);
    rows.push({
      id: `csv-${i}-${email}`,
      name: name || email.split("@")[0] || "Founder",
      email,
      businessName: businessName || "Your Business",
      valid,
    });
  }

  return rows;
}

export function downloadSampleCsv() {
  const sample = [
    "name,email,business_name",
    "Rohan Verma,rohan@finscalelabs.in,FinScale Labs",
    "Ananya Sharma,ananya@medbridgecare.com,MedBridge Care",
    "Vikramaditya Nair,vikram@nexalogistics.co.in,Nexa Freight & Logistics",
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
