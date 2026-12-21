import Link from "next/link";
import { notFound } from "next/navigation";
import { getSale } from "@/lib/data/sales";
import { ensureAgentCommissionDocument, getDocuments } from "@/lib/data/documents";
import { documentNames } from "@/lib/types";
import { ConfirmSaleForm } from "@/components/confirm-sale-form";
import { getTeamContext } from "@/lib/tenancy";
import { DeleteSaleForm } from "@/components/delete-sale-form";
import { ClearanceLetterUpload } from "@/components/clearance-letter-upload";
import { agencyCompanyForSale, agencyDetailsForSale, hasExternalAgent } from "@/lib/agency-details";
import { hasRecordedBalanceDeposit, hasRecordedBookingPayment, requiresForeignConsent, saleDisplayStatus } from "@/lib/sale-state";
import { SpaProgressTracker } from "@/components/spa-progress-tracker";
import { detailsForUnit } from "@/lib/unit-details";
import { profileForSalesPersonnel } from "@/lib/sales-personnel";

export const dynamic = "force-dynamic";
const money = (value: number | null) => value == null ? "—" : new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(value);

export default async function SaleDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ confirmed?: string }> }) {
  const { id } = await params;
  let sale;
  try { sale = await getSale(id); } catch { return notFound(); }
  const query = await searchParams;
  sale.unit_type = sale.unit_type?.toUpperCase() ?? null;
  const { role, isDemo } = await getTeamContext();
  const canAccessAgentLetter = role === "owner" || isDemo;
  const paymentRecorded = hasRecordedBookingPayment(sale);
  const foreignConsentRequired = requiresForeignConsent(sale);
  await ensureAgentCommissionDocument(sale);
  const allDocs = await getDocuments(id);
  const acceptanceDocument = allDocs.find((document) => document.document_type === "acceptance_letter");
  const inventoryDocument = allDocs.find((document) => document.document_type === "inventory_confirmation_letter");
  const transmittalDocument = allDocs.find((document) => document.document_type === "ccd_transmittal_letter");
  const transmittalContent = (transmittalDocument?.content ?? {}) as Record<string, unknown>;
  const balanceUploads = hasRecordedBalanceDeposit(sale) && Array.isArray(transmittalContent.ccd_uploaded_items)
    ? transmittalContent.ccd_uploaded_items.filter((item): item is string => typeof item === "string" && /^SPA Balance 8 Percent\b/i.test(item))
    : [];
  const docs = allDocs.filter((document) =>
    document.document_type !== "pre_booking_form" &&
    document.document_type !== "booking_form" &&
    (document.document_type !== "acceptance_letter" || paymentRecorded) &&
    (document.document_type !== "hovp_letter" || sale.status === "hovp_ready")
  );
  const isPop = sale.status === "draft";
  const isBookingDraft = sale.status === "booking_draft";
  const hasAgent = hasExternalAgent(sale);
  const agentCompany = agencyCompanyForSale(sale);
  const agentDetails = agencyDetailsForSale(sale);
  const primarySalesperson = profileForSalesPersonnel(sale.salesperson_name || "");
  const secondSalesperson = profileForSalesPersonnel(sale.pop_assisting_member_2 || "");
  const companySale = sale.purchaser_type === "company" || /\b(?:sdn\.?\s*bhd\.?|berhad|enterprise|plt|llp|limited|ltd\.?)\b/i.test(sale.customer_name || "");
  const expectedDocuments = Math.max(docs.length, (!isPop && paymentRecorded ? 1 : 0) + (canAccessAgentLetter && hasAgent ? 2 : 0) + (sale.status === "hovp_ready" ? 1 : 0) + (sale.rebate_amount && sale.rebate_amount > 0 ? 1 : 0) + (sale.inventory_required ? 1 : 0));
  const missing = [!sale.customer_ic && (companySale ? "company registration number" : "IC / Passport"), !sale.customer_phone && !sale.customer_email && "phone or email", !sale.unit_number && "unit number", !sale.salesperson_name && "salesperson", !sale.sale_date && "proposal date"].filter(Boolean) as string[];
  const heading = isPop ? "POP details" : "Booking details";
  const purchaserHeading = (companySale ? [sale.customer_name] : [sale.customer_name, sale.customer_name_2, sale.customer_name_3]).filter(Boolean).join(" & ");
  const displayStatus = saleDisplayStatus(sale);
  const letterSummary = [...(paymentRecorded ? ["Notice of Acceptance"] : []), ...(canAccessAgentLetter && hasAgent ? ["Agency Appointment Letter", "Agent's Fee Arrangement"] : []), ...(sale.rebate_amount && sale.rebate_amount > 0 ? ["Rebate Letter"] : []), ...(sale.quoted_id_net_selling_price && sale.quoted_id_net_selling_price > 0 ? ["Confirmation of Inventories"] : [])].join(", ");
  const noticeIssuedAt = sale.notice_issued_at || acceptanceDocument?.generated_at?.slice(0, 10) || acceptanceDocument?.created_at?.slice(0, 10) || null;
  const unitDetails = detailsForUnit(sale.unit_number || "");
  const showUnit = unitDetails?.showUnitName && unitDetails.inventoryValue ? { name: unitDetails.showUnitName, value: unitDetails.inventoryValue } : undefined;

  return <div className="page">
    <div className="page-header"><div><p className="eyebrow">{sale.sale_reference}</p><h1>{purchaserHeading}</h1><p className="subtle">{sale.project_name} · {sale.unit_number || "Unit pending"}</p></div><div className="form-actions"><Link href={`/sales/${id}/edit`} className="button secondary">{isPop ? "Edit POP" : "Edit booking"}</Link>{(isPop || isBookingDraft) && <ConfirmSaleForm saleId={id} />}{paymentRecorded && sale.status === "spa_signed" && sale.balance_purchase_price_received_at && (!foreignConsentRequired || sale.foreign_consent_received_at) && <ClearanceLetterUpload saleId={id} unitNumber={sale.unit_number || sale.sale_reference} />}</div></div>
    {query.confirmed && <div className="alert success" role="status">{paymentRecorded ? `Booking confirmed. ${letterSummary} is ready to print.` : "Booking saved — 2% payment is pending. The Notice of Acceptance will be available after payment is recorded."}</div>}
    {sale.status === "draft" && <div className="readiness"><div><strong>{hasAgent ? "POP saved — agent letters are available below" : "POP saved"}</strong><p>{missing.length ? `Complete ${missing.join(", ")} when the Booking Form is received.` : "Upload the Booking Form next; it will update this same unit record."}</p></div><div className="form-actions"><Link href={`/sales/${id}/edit`} className="button secondary">Edit POP</Link><Link href={`/sales/new?continue=${id}`} className="button accent">Upload Booking Form</Link></div></div>}
    {isBookingDraft && <div className="readiness"><div><strong>Booking saved as draft</strong><p>Review and edit any uploaded details, then confirm the booking when everything is correct.</p></div><Link href={`/sales/${id}/edit`} className="button secondary">Edit booking</Link></div>}
    {sale.status === "confirmed" && <div className="readiness"><div><strong>{paymentRecorded ? "Notice of Acceptance issued — SPA signing follow-up started" : "Booking received — 2% payment pending"}</strong><p>{paymentRecorded ? "Record the actual SPA signing date below. The signing target is 14 days from the Notice issue date." : "Upload the cheque, bank-transfer receipt or cash receipt to confirm the booking and prepare the Notice of Acceptance."}</p></div></div>}
    {sale.status === "spa_signed" && <div className="readiness"><div><strong>SPA signed — complete the separate payment follow-ups</strong><p>Record the 8% deposit, foreign consent where required, completed SPA/MOT and remaining balance below. The clearance-letter upload appears only after the remaining balance is paid.</p></div></div>}
    {sale.status === "hovp_ready" && <div className="alert success">HOVP letter issued after SPA completion requirements were confirmed.</div>}
    <div className="detail-grid"><div className="stack"><section className="card detail-card"><div className="page-header" style={{ marginBottom: 0 }}><h2>{heading}</h2><span className={`badge ${displayStatus.className}`}>{displayStatus.label}</span></div><dl className="kv"><div><dt>{companySale ? "Company registration no." : "IC / Passport"}</dt><dd>{sale.customer_ic || "—"}</dd></div><div><dt>Contact</dt><dd>{sale.customer_phone || sale.customer_email || "—"}</dd></div><div><dt>Unit type</dt><dd>{sale.unit_type || "—"}</dd></div><div><dt>Floor area</dt><dd>{sale.floor_area ? `${sale.floor_area} sq ft` : "—"}</dd></div><div><dt>Sales personnel 1</dt><dd>{sale.salesperson_name || "—"}{primarySalesperson&&<><br/><span className="subtle">{primarySalesperson.designation}<br/>{primarySalesperson.mobile}<br/>{primarySalesperson.email}</span></>}</dd></div>{sale.pop_assisting_member_2&&<div><dt>Sales personnel 2</dt><dd>{sale.pop_assisting_member_2}{secondSalesperson&&<><br/><span className="subtle">{secondSalesperson.designation}<br/>{secondSalesperson.mobile}<br/>{secondSalesperson.email}</span></>}</dd></div>}<div><dt>{isPop ? "Proposal date" : "Booking date"}</dt><dd>{sale.sale_date || "—"}</dd></div></dl></section>
      {hasAgent && <section className="card detail-card"><div className="page-header" style={{ marginBottom: 0 }}><h2>Agent details</h2><span className="badge generated">Saved</span></div><dl className="kv"><div><dt>Agency / company</dt><dd>{agentCompany}</dd></div><div><dt>Agent name</dt><dd>{agentDetails.agent_name}</dd></div><div><dt>Designation</dt><dd>{agentDetails.agent_designation || "—"}</dd></div><div><dt>Mobile number</dt><dd>{agentDetails.agent_mobile || "—"}</dd></div><div><dt>Email</dt><dd>{agentDetails.agent_email || "—"}</dd></div><div><dt>Agency address</dt><dd>{agentDetails.address || "—"}</dd></div></dl></section>}
      {paymentRecorded&&acceptanceDocument&&noticeIssuedAt&&<SpaProgressTracker sale={sale} noticeIssuedAt={noticeIssuedAt} inventoryLetterId={inventoryDocument?.id} showUnit={showUnit} balanceUploads={balanceUploads}/>}
      <section id="generated-letters"><div className="page-header"><div><p className="eyebrow">Generated letters</p><h2>{docs.length}/{expectedDocuments} generated</h2></div><div className="form-actions">{docs.length > 0 && <span className="completion-label">{docs.filter(d => d.status === "reviewed").length}/{expectedDocuments} reviewed</span>}</div></div>{docs.length ? <div className="doc-grid">{docs.map(d => <Link className="card doc-card" href={`/documents/${d.id}`} key={d.id}><span className="doc-icon">▤</span><div><h3>{documentNames[d.document_type]}</h3><p className="subtle" style={{ margin: "6px 0" }}>Ready to print</p><span className={`badge ${d.status}`}>{d.status}</span></div></Link>)}</div> : <div className="card empty"><h3>No letters generated yet</h3><p className="subtle">Agent letters are generated only when agent details are included in the POP or Booking Form.</p></div>}</section></div>
<aside className="stack"><section className="card detail-card"><p className="eyebrow">Offer summary</p><dl className="kv" style={{ gridTemplateColumns: "1fr" }}><div><dt>Purchase price</dt><dd>{money(sale.purchase_price)}</dd></div><div><dt>Earnest deposit</dt><dd>{money(sale.booking_fee)}</dd></div><div><dt>Rebate</dt><dd>{money(sale.rebate_amount)}</dd></div></dl></section>{role === "owner" && <section className="card detail-card danger-zone"><p className="eyebrow">Owner controls</p><h3>Delete this booking</h3><p className="subtle">Use only when a booking was uploaded by mistake.</p><DeleteSaleForm saleId={sale.id} saleReference={sale.sale_reference} /></section>}</aside>
    </div>
  </div>;
}
