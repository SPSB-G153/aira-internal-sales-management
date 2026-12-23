import { NextResponse } from "next/server";
import { getDocument, getLatestUploadedEvidence } from "@/lib/data/documents";
import { getSale } from "@/lib/data/sales";
import { getTeamContext } from "@/lib/tenancy";
import { createWordLetter } from "@/lib/word-document";
import { createBookingFormWord } from "@/lib/booking-form-word";
import { downloadFilename } from "@/lib/download-filename";
import { documentNames } from "@/lib/types";
import { solicitorForLetter } from "@/lib/unit-solicitor";
import { buildDocumentSnapshot } from "@/lib/templates";
import { mergeDocumentContent } from "@/lib/document-content";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const revalidate=0;
export const fetchCache="force-no-store";

type RouteContext={params:Promise<{id:string}>};

async function createWordResponse({params}:RouteContext,popPreview?:Uint8Array){
  const context=await getTeamContext();
  // The public demo contains only test data, so it can demonstrate the owner
  // export. Real workspaces retain the owner-only Word restriction.
  if(context.role!=="owner"&&!context.isDemo)return new NextResponse("Only the workspace owner can download Microsoft Word files.",{status:403});
  try{
    const {id}=await params;const document=await getDocument(id);if(document.document_type==="hovp_letter")return new NextResponse("HOVP letter generation has been removed.",{status:404});const isLetter=document.document_type!=="booking_form"&&document.document_type!=="pre_booking_form";const isAgentLetter=document.document_type==="agency_appointment_letter"||document.document_type==="agent_commission_letter";const sale=isLetter?await getSale(document.sale_id):null;const openedToday=new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kuala_Lumpur"});const content=sale?{...mergeDocumentContent(document.content,buildDocumentSnapshot(sale,document.document_type)),letter_issued_at:isAgentLetter?openedToday:document.generated_at||document.created_at,solicitor_name:solicitorForLetter(sale.unit_number||"",sale.solicitor_name)}:document.content;const popSource=document.document_type==="spa_signing_checklist"?(popPreview?{filename:"uploaded-pop-preview.png",contentType:"image/png",bytes:popPreview}:await getLatestUploadedEvidence(document.sale_id,"Uploaded POP -")):null;const file=document.document_type==="booking_form"?await createBookingFormWord(content):await createWordLetter(document.document_type,content,popSource);
    const filename=downloadFilename(documentNames[document.document_type],"docx",content);
    const body=file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength) as ArrayBuffer;
    return new NextResponse(body,{headers:{"Content-Type":"application/vnd.openxmlformats-officedocument.wordprocessingml.document","Content-Disposition":`attachment; filename="${filename}"`,"Cache-Control":"private, no-store, no-cache, must-revalidate, max-age=0","Pragma":"no-cache","Expires":"0","X-Content-Type-Options":"nosniff"}});
  }catch{return new NextResponse("The Word document could not be created.",{status:500});}
}

export async function GET(_request:Request,context:RouteContext){return createWordResponse(context);}
export async function POST(request:Request,context:RouteContext){
  if(request.headers.get("content-type")!=="image/png")return new NextResponse("A PNG preview of the uploaded POP is required.",{status:415});
  const bytes=new Uint8Array(await request.arrayBuffer());
  if(!bytes.length)return new NextResponse("The uploaded POP preview is empty.",{status:400});
  return createWordResponse(context,bytes);
}
