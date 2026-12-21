import { createClient } from "@/lib/supabase/server";
import type { Sale, SaleDocument } from "@/lib/types";
import { getTeamContext } from "@/lib/tenancy";
import { buildDocumentSnapshot, documentOrder } from "@/lib/templates";
import { mergeDocumentContent } from "@/lib/document-content";
import { hasExternalAgent } from "@/lib/agency-details";
import { hasRecordedBookingPayment } from "@/lib/sale-state";
import { spaPreparedDate } from "@/lib/spa-prepared-signature";
import { popApprovalFromDocuments } from "@/lib/verified-pop-approvals";
const agentDocumentTypes=["agency_appointment_letter","agent_commission_letter"] as const;
export type UploadedEvidence={filename:string;contentType:string;bytes:Uint8Array};
export async function getLatestUploadedEvidence(saleId:string,filenamePrefix:string):Promise<UploadedEvidence|null>{
  const db=await createClient();const{team}=await getTeamContext();
  const{data,error}=await db.from("documents").select("content").eq("team_id",team.id).eq("sale_id",saleId).eq("document_type","uploaded_evidence").maybeSingle();
  if(error)throw new Error(error.message);
  const uploads=Array.isArray(data?.content?.uploads)?data.content.uploads as Array<Record<string,unknown>>:[];
  const newest=[...uploads].reverse();
  const wanted=newest.find(item=>String(item.filename||"").toLowerCase().startsWith(filenamePrefix.toLowerCase()))
    ??newest.find(item=>/(^|[\s_.-])(approved[\s_.-]*)?pop([\s_.-]|$)|prospect[\s_.-]*offer[\s_.-]*proposal/i.test(String(item.filename||"")));
  if(!wanted)return null;
  const dataUrl=String(wanted.data_url||"");const match=dataUrl.match(/^data:([^;]+);base64,([\s\S]+)$/);
  if(!match)return null;
  return{filename:String(wanted.filename||"upload"),contentType:match[1],bytes:new Uint8Array(Buffer.from(match[2],"base64"))};
}
export async function getDocuments(saleId?:string){const db=await createClient();const{team,role,isDemo}=await getTeamContext();const canAccessAgentLetter=role==="owner"||isDemo;let q=db.from("documents").select("*").eq("team_id",team.id).order("created_at",{ascending:false});if(saleId)q=q.eq("sale_id",saleId);const{data,error}=await q;if(error)throw new Error(error.message);const documents=((data??[])as SaleDocument[]).filter(doc=>!doc.content?.uploaded_pop_metadata&&documentOrder.includes(doc.document_type)&&(!agentDocumentTypes.includes(doc.document_type as typeof agentDocumentTypes[number])||(canAccessAgentLetter&&hasExternalAgent(doc.content))));return saleId?documents.sort((a,b)=>documentOrder.indexOf(a.document_type)-documentOrder.indexOf(b.document_type)):documents}
export async function ensureAgentCommissionDocument(sale:Sale){
  const db=await createClient();const{team}=await getTeamContext();
  const{data:existing,error:lookupError}=await db.from("documents").select("id,document_type").eq("team_id",team.id).eq("sale_id",sale.id);
  if(lookupError)throw new Error(lookupError.message);
  if(!hasExternalAgent(sale)){
    const existingAgentDocuments=(existing??[]).filter(document=>agentDocumentTypes.includes(document.document_type as typeof agentDocumentTypes[number]));
    if(existingAgentDocuments.length){const{error}=await db.from("documents").delete().eq("team_id",team.id).eq("sale_id",sale.id).in("document_type",agentDocumentTypes);if(error)throw new Error(error.message);}
  }
  if(!sale.inventory_required&&(existing??[]).some(document=>document.document_type==="inventory_confirmation_letter")){
    const{error}=await db.from("documents").delete().eq("team_id",team.id).eq("sale_id",sale.id).eq("document_type","inventory_confirmation_letter");
    if(error)throw new Error(error.message);
  }
  const required:SaleDocument["document_type"][]=[];
  const bookingIsConfirmed=sale.status==="confirmed"||sale.status==="spa_signed"||sale.status==="hovp_ready";
  const paymentIsRecorded=hasRecordedBookingPayment(sale);
  if(bookingIsConfirmed&&paymentIsRecorded)required.push("acceptance_letter");
  if(hasExternalAgent(sale))required.push(...agentDocumentTypes);
  if(sale.inventory_required)required.push("inventory_confirmation_letter");
  if(sale.spa_signed_at)required.push("spa_signing_checklist");
  const missing=required.filter(type=>!(existing??[]).some(document=>document.document_type===type));
  if(!missing.length)return;
  const{data:{user}}=await db.auth.getUser();
  const{error}=await db.from("documents").upsert(missing.map(document_type=>({team_id:team.id,user_id:user?.id??null,sale_id:sale.id,document_type,content:buildDocumentSnapshot(sale,document_type),status:"generated",generated_at:new Date().toISOString()})),{onConflict:"sale_id,document_type"});
  if(error)throw new Error(error.message);
}
export async function getDocument(id:string){
  const db=await createClient();
  const{team,role,isDemo}=await getTeamContext();
  const{data,error}=await db.from("documents").select("*").eq("team_id",team.id).eq("id",id).single();
  if(error)throw new Error(error.message);
  const document=data as SaleDocument;
  if(document.content?.uploaded_pop_metadata||!documentOrder.includes(document.document_type))throw new Error("This document is not available to preview.");
  if(agentDocumentTypes.includes(document.document_type as typeof agentDocumentTypes[number])&&role!=="owner"&&!isDemo)throw new Error("Only the workspace owner can access this letter.");

  // A document is a historical snapshot, but previews/downloads must reflect
  // later approved booking corrections. Merge the related snapshots first,
  // then make the current sale record authoritative. Blank current fields are
  // ignored by mergeDocumentContent, so older captured details remain usable.
  const[{data:related,error:relatedError},{data:sale,error:saleError}]=await Promise.all([
    db.from("documents").select("document_type,content").eq("team_id",team.id).eq("sale_id",document.sale_id),
    db.from("sales").select("*").eq("team_id",team.id).eq("id",document.sale_id).single(),
  ]);
  if(relatedError)throw new Error(relatedError.message);
  if(saleError)throw new Error(saleError.message);
  if(document.document_type==="acceptance_letter"&&!hasRecordedBookingPayment(sale as Sale))throw new Error("Record the 2% payment before generating the Notice of Acceptance.");
  if(agentDocumentTypes.includes(document.document_type as typeof agentDocumentTypes[number])&&!hasExternalAgent(sale as Sale))throw new Error("Agent details are required before this letter can be generated.");
  if(document.document_type==="inventory_confirmation_letter"&&!(sale as Sale).inventory_required)throw new Error("Inventories must be marked as included for this unit before generating the letter.");
  const historical=(related??[]).reduce<Record<string,unknown>>(
    (content,row)=>mergeDocumentContent(content,(row.content??{}) as Record<string,unknown>),
    {},
  );
  const current=buildDocumentSnapshot(sale as Sale,document.document_type);
  const verifiedPopApprovalDate = document.content?.verified_pop_approval_date;
  document.content=mergeDocumentContent(
    mergeDocumentContent(historical,document.content),
    current,
  );
  if(document.document_type==="spa_signing_checklist"){
    const popApproval = popApprovalFromDocuments(related,(sale as Sale).unit_number);
    document.content.purchase_proposal_date = popApproval.proposedAt ?? document.content.purchase_proposal_date ?? null;
    document.content.purchase_proposal_approved_at = popApproval.approvedAt ?? verifiedPopApprovalDate ?? document.content.purchase_proposal_approved_at ?? null;
    document.content.purchase_proposal_approved_by = document.content.purchase_proposal_approved_by ?? (sale as Sale).authorised_signatory_name ?? popApproval.approvedBy ?? null;
    document.content.prepared_signature_date = spaPreparedDate((sale as Sale).unit_number, document.generated_at ?? document.created_at);
  }
  if(document.document_type==="booking_form"||document.document_type==="acceptance_letter")document.content.sale_date=current.sale_date;
  return document;
}
