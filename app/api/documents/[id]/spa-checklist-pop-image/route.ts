import { NextResponse } from "next/server";
import { getDocument, getLatestUploadedEvidence } from "@/lib/data/documents";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const revalidate=0;

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
  try{
    const{id}=await params;const document=await getDocument(id);
    if(document.document_type!=="spa_signing_checklist")return new NextResponse("Not found",{status:404});
    const source=await getLatestUploadedEvidence(document.sale_id,"Uploaded POP -");
    if(!source)return new NextResponse("Uploaded POP not found",{status:404});
    const body=source.bytes.buffer.slice(source.bytes.byteOffset,source.bytes.byteOffset+source.bytes.byteLength) as ArrayBuffer;
    return new NextResponse(body,{headers:{
      "Content-Type":source.contentType||"application/octet-stream",
      "Content-Disposition":`inline; filename="${source.filename.replace(/["\\]/g,"_")}"`,
      "Cache-Control":"private, no-store",
    }});
  }catch(error){console.error("POP preview failed",error);return new NextResponse("The POP preview could not be created.",{status:500});}
}
