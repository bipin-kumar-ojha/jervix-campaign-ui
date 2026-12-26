const ALLOWED_TAGS = new Set([
  "B",
  "STRONG",
  "I",
  "EM",
  "U",
  "BR",
  "P",
  "DIV",
  "UL",
  "OL",
  "LI",
  "A",
  "BLOCKQUOTE",
  "SPAN",
]);

function isSafeHref(href: string): boolean {
  const trimmed = href.trim().toLowerCase();
  return (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("mailto:") ||
    trimmed === "{{unsubscribe_url}}"
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return doc.createTextNode(node.textContent || "");
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();

  // Drop dangerous container tags completely
  if (tag === "SCRIPT" || tag === "STYLE" || tag === "IFRAME" || tag === "OBJECT" || tag === "EMBED") {
    return null;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    const frag = doc.createDocumentFragment();
    for (const child of Array.from(el.childNodes)) {
      const clean = sanitizeNode(child, doc);
      if (clean) frag.appendChild(clean);
    }
    return frag;
  }

  const cleanEl = doc.createElement(tag.toLowerCase());

  if (tag === "A") {
    const rawHref = el.getAttribute("href") || "";
    if (isSafeHref(rawHref)) {
      cleanEl.setAttribute("href", rawHref.trim());
      cleanEl.setAttribute("style", "color:#0d8a78;text-decoration:underline;");
      if (!rawHref.toLowerCase().startsWith("mailto:")) {
        cleanEl.setAttribute("target", "_blank");
        cleanEl.setAttribute("rel", "noopener noreferrer");
      }
    }
  } else if (tag === "BLOCKQUOTE") {
    cleanEl.setAttribute(
      "style",
      "margin:8px 0;padding-left:12px;border-left:3px solid #cbd5e1;color:#475569;"
    );
  } else if (tag === "P") {
    cleanEl.setAttribute("style", "margin:0 0 12px 0;");
  } else if (tag === "UL" || tag === "OL") {
    cleanEl.setAttribute("style", "margin:6px 0 12px 0;padding-left:22px;");
  } else if (tag === "LI") {
    cleanEl.setAttribute("style", "margin:0 0 4px 0;");
  }

  for (const child of Array.from(el.childNodes)) {
    const clean = sanitizeNode(child, doc);
    if (clean) cleanEl.appendChild(clean);
  }
  return cleanEl;
}

export function sanitizeRichTextHtml(rawHtml: string): string {
  if (!rawHtml || !rawHtml.trim()) return "";
  if (typeof window === "undefined" || typeof DOMParser === "undefined") {
    return escapeHtml(rawHtml).replace(/\n/g, "<br />");
  }

  const parser = new DOMParser();
  const parsed = parser.parseFromString(rawHtml, "text/html");
  const outDoc = document.implementation.createHTMLDocument("");
  const container = outDoc.createElement("div");

  for (const child of Array.from(parsed.body.childNodes)) {
    const clean = sanitizeNode(child, outDoc);
    if (clean) container.appendChild(clean);
  }

  return container.innerHTML;
}

export function hasMeaningfulTextContent(rawHtml: string): boolean {
  if (!rawHtml) return false;
  const plain = rawHtml
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .trim();
  return plain.length > 0;
}

export function buildSimpleTextEmailHtml(options: {
  bodyHtml: string;
  includeUnsubscribe?: boolean;
  senderName?: string;
}): string {
  const sanitized = sanitizeRichTextHtml(options.bodyHtml);
  const safeSender = escapeHtml((options.senderName || "").trim());

  const unsubBlock = options.includeUnsubscribe
    ? `<div style="margin-top:28px;padding-top:14px;border-top:1px solid #e5e7eb;font-size:11.5px;color:#6b7280;line-height:1.5;">
        ${safeSender ? `Sent by ${safeSender}. ` : ""}If you don&rsquo;t want to receive future emails, you can
        <a href="{{unsubscribe_url}}" style="color:#4b5563;text-decoration:underline;">unsubscribe here</a>.
      </div>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background-color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937;">
  <div style="max-width:640px;margin:0;padding:18px 20px;font-size:14.5px;line-height:1.68;color:#1f2937;">
    ${sanitized}
    ${unsubBlock}
  </div>
</body>
</html>`;
}
