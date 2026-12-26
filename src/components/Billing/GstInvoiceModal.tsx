import { useEffect, useMemo, useState } from "react";
import { Download, Printer, X } from "lucide-react";
import {
  downloadGstInvoiceHtml,
  printGstInvoice,
  resolveInvoiceMeta,
  type GstInvoiceData,
} from "../../utils/gstInvoice";
import "./GstInvoiceModal.scss";

function formatINR(paise: number): string {
  return `₹${((Number.isFinite(paise) ? paise : 0) / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function GstInvoiceModal({
  invoice,
  onClose,
  onConfirmDownload,
}: {
  invoice: GstInvoiceData;
  onClose: () => void;
  onConfirmDownload?: (format: "pdf" | "html") => Promise<boolean>;
}) {
  const meta = useMemo(() => resolveInvoiceMeta(invoice), [invoice]);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [downloadingFormat, setDownloadingFormat] = useState<"pdf" | "html" | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const handlePrintPdf = async () => {
    if (downloadingFormat) return;
    setDownloadError(null);
    if (onConfirmDownload) {
      setDownloadingFormat("pdf");
      try {
        const ok = await onConfirmDownload("pdf");
        if (!ok) {
          setDownloadError("Invoice download could not be confirmed by the server.");
          return;
        }
      } catch (err) {
        setDownloadError(
          err instanceof Error
            ? err.message
            : "Invoice download could not be confirmed by the server."
        );
        return;
      } finally {
        setDownloadingFormat(null);
      }
    }
    const opened = printGstInvoice(invoice);
    if (!opened) {
      setPopupBlocked(true);
      downloadGstInvoiceHtml(invoice);
    }
  };

  const handleDownloadHtml = async () => {
    if (downloadingFormat) return;
    setDownloadError(null);
    if (onConfirmDownload) {
      setDownloadingFormat("html");
      try {
        const ok = await onConfirmDownload("html");
        if (!ok) {
          setDownloadError("Invoice download could not be confirmed by the server.");
          return;
        }
      } catch (err) {
        setDownloadError(
          err instanceof Error
            ? err.message
            : "Invoice download could not be confirmed by the server."
        );
        return;
      } finally {
        setDownloadingFormat(null);
      }
    }
    downloadGstInvoiceHtml(invoice);
  };

  return (
    <div className="ginv-backdrop" role="presentation" onClick={onClose}>
      <div
        className="ginv-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ginv-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ginv-bar">
          <div>
            <span className="ginv-kicker">{meta.documentTitle}</span>
            <h2 id="ginv-title">Invoice #{meta.invoiceNumber}</h2>
          </div>

          <div className="ginv-bar__actions">
            <button
              type="button"
              className="ginv-btn ginv-btn--ghost"
              disabled={downloadingFormat !== null}
              onClick={() => void handleDownloadHtml()}
            >
              <Download size={14} />
              <span>
                {downloadingFormat === "html" ? "Confirming..." : "Download HTML"}
              </span>
            </button>
            <button
              type="button"
              className="ginv-btn ginv-btn--primary"
              disabled={downloadingFormat !== null}
              onClick={() => void handlePrintPdf()}
            >
              <Printer size={14} />
              <span>
                {downloadingFormat === "pdf" ? "Confirming..." : "Download / Print PDF"}
              </span>
            </button>
            <button
              type="button"
              className="ginv-close"
              onClick={onClose}
              aria-label="Close invoice preview"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="ginv-body">
          {downloadError && (
            <div
              className="ginv-note"
              role="alert"
              style={{
                background: "#fef2f2",
                borderColor: "#fecaca",
                color: "#b91c1c",
              }}
            >
              {downloadError}
            </div>
          )}
          {popupBlocked && (
            <div className="ginv-note">
              Your browser blocked the print popup, so we downloaded the invoice file
              instead. Open it and press Ctrl/Cmd + P to save as PDF.
            </div>
          )}

          <div className="ginv-sheet">
            <div className="ginv-top">
              <div>
                <img src="/assets/jervixMail-logo.png" alt="JervixMail" />
                <p>
                  <strong>Jervix Technologies</strong>
                </p>
                <p>info@jervix.com · www.jervix.com</p>
                {meta.sellerAddress && <p>{meta.sellerAddress}</p>}
                {meta.sellerGstin && (
                  <p>
                    <strong>GSTIN:</strong> {meta.sellerGstin}
                  </p>
                )}
              </div>

              <div className="ginv-top__right">
                <h3>{meta.documentTitle}</h3>
                <p>#{meta.invoiceNumber}</p>
                <span className="ginv-paid">{invoice.status || "PAID"}</span>
              </div>
            </div>

            <div className="ginv-strip">
              <div>
                <small>Invoice Date</small>
                <strong>{meta.invoiceDate}</strong>
              </div>
              <div>
                <small>Order ID</small>
                <strong>{invoice.orderId}</strong>
              </div>
              <div>
                <small>Payment ID</small>
                <strong>{invoice.paymentId || "—"}</strong>
              </div>
              <div>
                <small>Method</small>
                <strong>{(invoice.method || "Razorpay").toUpperCase()}</strong>
              </div>
            </div>

            <div className="ginv-parties">
              <div className="ginv-box">
                <span>Billed To</span>
                <strong>{invoice.customerName}</strong>
                {invoice.customerCompany && <p>{invoice.customerCompany}</p>}
                <p>{invoice.customerEmail}</p>
                {invoice.customerAddress && <p>{invoice.customerAddress}</p>}
                {invoice.customerGstin && (
                  <p>
                    <strong>GSTIN:</strong> {invoice.customerGstin}
                  </p>
                )}
              </div>
              <div className="ginv-box">
                <span>Service Period</span>
                <strong>{meta.planLabel}</strong>
                <p>Validity: {meta.validity}</p>
                <p>Paid On: {meta.paidOn}</p>
                <p>Currency: {invoice.currency || "INR"}</p>
              </div>
            </div>

            <div className="ginv-table-wrap">
              <table className="ginv-table">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>SAC</th>
                    <th className="r">Taxable</th>
                    {meta.hasGst && <th className="r">GST ({meta.gstRate}%)</th>}
                    <th className="r">Total</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>{meta.planLabel}</strong>
                      <small>Monthly SaaS subscription ({meta.validity})</small>
                    </td>
                    <td>{meta.sacCode}</td>
                    <td className="r">{formatINR(meta.basePaise)}</td>
                    {meta.hasGst && <td className="r">{formatINR(meta.gstPaise)}</td>}
                    <td className="r">
                      <strong>{formatINR(meta.totalPaise)}</strong>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="ginv-totals-row">
              <div className="ginv-words">
                <small>Amount in words</small>
                <strong>{meta.amountInWords}</strong>
                {meta.hasGst ? (
                  <p>
                    GST Breakup: CGST ({meta.gstRate / 2}%) {formatINR(meta.cgstPaise)} +{" "}
                    SGST ({meta.gstRate / 2}%) {formatINR(meta.sgstPaise)} (or IGST{" "}
                    {meta.gstRate}% {formatINR(meta.gstPaise)} for inter-state supply).
                  </p>
                ) : (
                  <p>Pre-GST legacy order — no GST charged.</p>
                )}
              </div>

              <div className="ginv-totals">
                <div>
                  <span>Taxable Amount</span>
                  <strong>{formatINR(meta.basePaise)}</strong>
                </div>
                {meta.hasGst && (
                  <div>
                    <span>GST ({meta.gstRate}%)</span>
                    <strong>{formatINR(meta.gstPaise)}</strong>
                  </div>
                )}
                <div className="ginv-totals__grand">
                  <span>Total Paid</span>
                  <strong>{formatINR(meta.totalPaise)}</strong>
                </div>
              </div>
            </div>

            <footer className="ginv-foot">
              <span>
                Computer-generated {meta.hasGst ? "tax invoice" : "payment receipt"} for
                JervixMail subscription services.
              </span>
              <strong>Jervix Technologies</strong>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}
