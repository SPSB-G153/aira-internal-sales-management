import Link from "next/link";
import { notFound } from "next/navigation";
import { getDocument } from "@/lib/data/documents";
import { getSale } from "@/lib/data/sales";
import { markDocumentReviewed } from "@/lib/actions/documents";
import { documentNames } from "@/lib/types";
import { DocumentPreview } from "@/components/document-preview";
import { PrintButton } from "@/components/print-button";
import { WordDownloadLink } from "@/components/word-download-link";
import { BookingFormUpload } from "@/components/booking-form-upload";
import { getTeamContext } from "@/lib/tenancy";
import { solicitorForLetter } from "@/lib/unit-solicitor";
import { buildDocumentSnapshot } from "@/lib/templates";
import { mergeDocumentContent } from "@/lib/document-content";
import { downloadFilename } from "@/lib/download-filename";
import { ExactPdfPagePreview } from "@/components/exact-pop-preview";
import { SpaChecklistWordDownload } from "@/components/spa-checklist-word-download";

export const dynamic = "force-dynamic";

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let doc;
  try { doc = await getDocument(id); } catch { return notFound(); }
  if (doc.document_type === "hovp_letter") return notFound();
  const [sale, team] = await Promise.all([getSale(doc.sale_id), getTeamContext()]);
  const review = markDocumentReviewed.bind(null, id, doc.sale_id);
  const isPop = doc.document_type === "pre_booking_form";
  const isBooking = doc.document_type === "booking_form";
  const isSpaChecklist = doc.document_type === "spa_signing_checklist";
  const currentSaleContent = buildDocumentSnapshot(sale, doc.document_type);
  const letterContent = !isPop && !isBooking ? {
    ...mergeDocumentContent(doc.content, currentSaleContent),
    letter_issued_at: doc.generated_at || doc.created_at,
    solicitor_name: solicitorForLetter(sale.unit_number || "", sale.solicitor_name),
  } : doc.content;
  const bookingPdf = `/api/documents/${id}/booking-pdf`;
  const popPdf = `/api/documents/${id}/pop-pdf`;
  const spaPdf = `/api/documents/${id}/spa-checklist-pdf`;
  const spaPopSource = `/api/documents/${id}/spa-checklist-pop-image`;
  const wordUrl = `/api/documents/${id}/word?layout=2026-10-13-agent-acceptance-3&salesperson=${encodeURIComponent(sale.salesperson_name || "")}`;
  const wordFilename = downloadFilename(documentNames[doc.document_type], "docx", currentSaleContent);
  const canDownloadWord = team.role === "owner" || team.isDemo;

  if (isBooking) return <div className="page letter-wrap">
    <div className="page-header no-print booking-page-header"><div><p className="eyebrow">{sale.sale_reference}</p><h1>Booking Form</h1><p className="subtle">The print-ready PDF and editable Word file both use the approved Booking Form template.</p></div><div className="form-actions booking-actions"><Link href={`/sales/${sale.id}`} className="button secondary">Back to sale</Link><a href={bookingPdf} download className="button accent">Download PDF</a>{canDownloadWord && <WordDownloadLink href={wordUrl} filename={wordFilename}/>}<BookingFormUpload documentId={id} buttonLabel="Replace Booking Form"/></div></div>
    <div className="template-preview"><p className="template-preview-note">Print-ready Booking Form using the approved form layout.</p><iframe title="Booking Form" className="template-preview-frame" src={`${bookingPdf}?preview=1#zoom=100`}/></div>
  </div>;

  if (isSpaChecklist) return <div className="page letter-wrap">
    <div className="page-header no-print booking-page-header"><div><p className="eyebrow">{sale.sale_reference}</p><h1>SPA Signing Checklist</h1><p className="subtle">The preview, printable PDF and editable Word file all follow the uploaded checklist format.</p></div><div className="form-actions booking-actions"><Link href={`/sales/${sale.id}`} className="button secondary">Back to sale</Link><PrintButton label="Print / Save PDF"/>{canDownloadWord && <SpaChecklistWordDownload wordUrl={wordUrl} popUrl={spaPopSource} pdfUrl={`${spaPdf}?preview=1`} filename={wordFilename}/>} {doc.status !== "reviewed" && <form action={review}><button className="button accent">Mark reviewed</button></form>}</div></div>
    <div className="template-preview spa-app-preview"><p className="template-preview-note no-print">Page 1 is the approved checklist. Page 2 is the exact uploaded POP.</p><div className="spa-exact-pdf-preview"><article className="spa-checklist-page spa-exact-pdf-page"><ExactPdfPagePreview src={`${spaPdf}?preview=1`} pageNumber={1} label="Approved SPA Signing Checklist"/></article><article className="spa-checklist-page spa-exact-pdf-page"><ExactPdfPagePreview src={`${spaPdf}?preview=1`} pageNumber={2} label="Uploaded Prospect Offer Proposal Form"/></article></div></div>
  </div>;

  return <div className="page letter-wrap"><div className="page-header no-print"><div><p className="eyebrow">{sale.sale_reference}</p><h1>{documentNames[doc.document_type]}</h1><p className="subtle">Snapshot for {sale.customer_name} · <span className={`badge ${doc.status}`}>{doc.status}</span></p></div><div className="form-actions"><Link href={`/sales/${sale.id}`} className="button secondary">Back to sale</Link>{isPop ? <a href={popPdf} download className="button secondary">Download PDF</a> : <><PrintButton/>{canDownloadWord && (doc.document_type === "ccd_transmittal_letter" ? <a href={wordUrl} download={wordFilename} className="button secondary">Download Word</a> : <WordDownloadLink href={wordUrl} filename={wordFilename}/>)}</>}{doc.status !== "reviewed" && <form action={review}><button className="button accent">Mark reviewed</button></form>}</div></div>{isPop ? <div className="template-preview"><p className="template-preview-note">Print-ready POP using the approved form layout.</p><iframe title="Prospect Offer Proposal Form" className="template-preview-frame" src={`${popPdf}?preview=1#zoom=100`}/></div> : <DocumentPreview type={doc.document_type} content={letterContent}/>}</div>;
}
