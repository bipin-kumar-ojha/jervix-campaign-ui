import { useEffect, useRef, useState } from "react";
import {
  Bold,
  Italic,
  Link2,
  List,
  ListOrdered,
  RemoveFormatting,
  Underline,
  X,
} from "lucide-react";
import "./SimpleTextComposer.scss";

interface SimpleTextComposerProps {
  value: string;
  onChange: (html: string) => void;
  includeUnsubscribe: boolean;
  onToggleUnsubscribe: (next: boolean) => void;
}

export default function SimpleTextComposer({
  value,
  onChange,
  includeUnsubscribe,
  onToggleUnsubscribe,
}: SimpleTextComposerProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("https://");

  // Sync external clears/resets into the contentEditable element
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (el.innerHTML !== value) {
      el.innerHTML = value;
    }
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    onChange(el.innerHTML);
  };

  const exec = (command: string, arg?: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand(command, false, arg);
    emitChange();
  };

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    if (!sel || !savedRangeRef.current) return;
    sel.removeAllRanges();
    sel.addRange(savedRangeRef.current);
  };

  const handleOpenLink = () => {
    saveSelection();
    setLinkUrl("https://");
    setLinkOpen((prev) => !prev);
  };

  const handleApplyLink = () => {
    const clean = linkUrl.trim();
    if (
      !clean ||
      (!clean.startsWith("https://") &&
        !clean.startsWith("http://") &&
        !clean.startsWith("mailto:"))
    ) {
      return;
    }
    editorRef.current?.focus();
    restoreSelection();
    const sel = window.getSelection();
    if (sel && sel.toString().length === 0) {
      document.execCommand(
        "insertHTML",
        false,
        `<a href="${clean}" target="_blank" rel="noopener noreferrer">${clean}</a>`
      );
    } else {
      document.execCommand("createLink", false, clean);
    }
    emitChange();
    setLinkOpen(false);
  };

  const handleInsertTag = (tag: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    document.execCommand("insertText", false, tag);
    emitChange();
  };

  const plainLength = value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .trim().length;

  return (
    <div className="stc-wrap">
      <div className="stc-toolbar" role="toolbar" aria-label="Text formatting">
        <div className="stc-group">
          <button
            type="button"
            className="stc-btn"
            title="Bold"
            aria-label="Bold"
            onMouseDown={(e) => {
              e.preventDefault();
              exec("bold");
            }}
          >
            <Bold size={15} />
          </button>
          <button
            type="button"
            className="stc-btn"
            title="Italic"
            aria-label="Italic"
            onMouseDown={(e) => {
              e.preventDefault();
              exec("italic");
            }}
          >
            <Italic size={15} />
          </button>
          <button
            type="button"
            className="stc-btn"
            title="Underline"
            aria-label="Underline"
            onMouseDown={(e) => {
              e.preventDefault();
              exec("underline");
            }}
          >
            <Underline size={15} />
          </button>
        </div>

        <span className="stc-sep" aria-hidden="true" />

        <div className="stc-group">
          <button
            type="button"
            className="stc-btn"
            title="Bulleted list"
            aria-label="Bulleted list"
            onMouseDown={(e) => {
              e.preventDefault();
              exec("insertUnorderedList");
            }}
          >
            <List size={15} />
          </button>
          <button
            type="button"
            className="stc-btn"
            title="Numbered list"
            aria-label="Numbered list"
            onMouseDown={(e) => {
              e.preventDefault();
              exec("insertOrderedList");
            }}
          >
            <ListOrdered size={15} />
          </button>
        </div>

        <span className="stc-sep" aria-hidden="true" />

        <div className="stc-group">
          <button
            type="button"
            className={`stc-btn${linkOpen ? " is-active" : ""}`}
            title="Insert link"
            aria-label="Insert link"
            onMouseDown={(e) => {
              e.preventDefault();
              handleOpenLink();
            }}
          >
            <Link2 size={15} />
          </button>
          <button
            type="button"
            className="stc-btn"
            title="Clear formatting"
            aria-label="Clear formatting"
            onMouseDown={(e) => {
              e.preventDefault();
              exec("removeFormat");
            }}
          >
            <RemoveFormatting size={15} />
          </button>
        </div>

        <span className="stc-sep" aria-hidden="true" />

        <div className="stc-tags">
          <span className="stc-tags__label">Insert:</span>
          <button
            type="button"
            className="stc-chip"
            onMouseDown={(e) => {
              e.preventDefault();
              handleInsertTag("{{name}}");
            }}
          >
            + First Name
          </button>
          <button
            type="button"
            className="stc-chip"
            onMouseDown={(e) => {
              e.preventDefault();
              handleInsertTag("{{business_name}}");
            }}
          >
            + Business Name
          </button>
        </div>
      </div>

      {linkOpen && (
        <div className="stc-link-bar">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.com"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleApplyLink();
              } else if (e.key === "Escape") {
                setLinkOpen(false);
              }
            }}
          />
          <button type="button" className="stc-link-apply" onClick={handleApplyLink}>
            Add Link
          </button>
          <button
            type="button"
            className="stc-btn"
            aria-label="Cancel link"
            onClick={() => setLinkOpen(false)}
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div
        ref={editorRef}
        className="stc-editor"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label="Simple email message body"
        data-placeholder={"Write your message just like Gmail...\n\nHi {{name}},\n\nHope you are doing well! I wanted to share a quick update with you..."}
        onInput={emitChange}
        onBlur={emitChange}
      />

      <div className="stc-footer">
        <label className="stc-unsub-toggle">
          <input
            type="checkbox"
            checked={includeUnsubscribe}
            onChange={(e) => onToggleUnsubscribe(e.target.checked)}
          />
          <span>Add a clean unsubscribe link at the bottom</span>
        </label>

        <span className="stc-count">
          {plainLength} {plainLength === 1 ? "char" : "chars"}
        </span>
      </div>
    </div>
  );
}
