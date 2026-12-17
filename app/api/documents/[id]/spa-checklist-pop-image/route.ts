import { NextResponse } from "next/server";
import { pdf as renderPdf } from "pdf-to-img";
import { getDocument, getLatestUploadedEvidence } from "@/lib/data/documents";
import { createChecklistPopPdf } from "@/lib/spa-signing-checklist-pdf";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const revalidate=0;

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
  try{
    const{id}=await params;const document=await getDocument(id);
    if(document.document_type!=="spa_signing_checklist")return new NextResponse("Not found",{status:404});
    const source=await getLatestUploadedEvidence(document.sale_id,"Uploaded POP -");
    const popPdf=await createChecklistPopPdf(document.content,source);
    const rendered=await renderPdf(Buffer.from(popPdf),{scale:1.65,format:"png"});
    try{
      const png=await rendered.getPage(1);const body=png.buffer.slice(png.byteOffset,png.byteOffset+png.byteLength) as ArrayBuffer;
      return new NextResponse(body,{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store"}});
    }finally{await rendered.destroy();}
  }catch(error){console.error("POP preview failed",error);return new NextResponse("The POP preview could not be created.",{status:500});}
}
