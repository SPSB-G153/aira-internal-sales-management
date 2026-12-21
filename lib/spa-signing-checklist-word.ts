import { readFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import sharp from "sharp";
import type { UploadedEvidence } from "./data/documents";
import { katSignaturePath } from "./spa-prepared-signature";

const text=(content:Record<string,unknown>,key:string,fallback="")=>content[key]==null||content[key]===""?fallback:String(content[key]);
const amount=(value:unknown)=>typeof value==="number"?new Intl.NumberFormat("en-MY",{maximumFractionDigits:0}).format(value):"";
const displayDate=(value:unknown)=>{
  if(typeof value!=="string"||!value)return"";
  const parsed=new Date(`${value.slice(0,10)}T00:00:00Z`);
  return Number.isNaN(parsed.getTime())?value:new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"UTC"}).format(parsed);
};
const displayDateShort=(value:unknown)=>{
  if(typeof value!=="string"||!value)return"";
  const parsed=new Date(`${value.slice(0,10)}T00:00:00Z`);
  return Number.isNaN(parsed.getTime())?value:`${String(parsed.getUTCDate()).padStart(2,"0")}.${String(parsed.getUTCMonth()+1).padStart(2,"0")}.${String(parsed.getUTCFullYear()).slice(-2)}`;
};
const escapeXml=(value:string)=>value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
const plain=(value:string)=>value.replace(/<[^>]+>/g,"");

function setCellText(row:string,index:number,value:string){
  const cells=[...row.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)];
  const match=cells[index];if(!match)return row;
  const cell=match[0];
  const lines=value.split("\n");
  const runProperties='<w:rPr><w:rFonts w:ascii="Arial" w:eastAsia="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr>';
  const run=`<w:r>${runProperties}${lines.map((line,index)=>`${index?"<w:br/>":""}<w:t xml:space="preserve">${escapeXml(line)}</w:t>`).join("")}</w:r>`;
  let replacement=cell.replace(/<w:p\b([^>]*)>([\s\S]*?)<\/w:p>/,(_paragraph,attributes:string,body:string)=>{
    const properties=body.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0]??"";
    return `<w:p${attributes}>${properties}${run}</w:p>`;
  });
  if(replacement===cell)replacement=cell.replace(/<w:p\b([^>]*)\/>/,`<w:p$1>${run}</w:p>`);
  return row.slice(0,match.index)+replacement+row.slice((match.index??0)+cell.length);
}

function setCellLabeledDate(row:string,index:number,label:string,date:string){
  const cells=[...row.matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)];
  const match=cells[index];if(!match)return row;
  const cell=match[0];
  const base='<w:rPr><w:rFonts w:ascii="Arial" w:eastAsia="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="19"/><w:szCs w:val="19"/></w:rPr>';
  const underlined=`<w:r><w:rPr><w:rFonts w:ascii="Arial" w:eastAsia="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="19"/><w:szCs w:val="19"/><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">${escapeXml(date||"____________")}</w:t></w:r>`;
  const runs=`<w:r>${base}<w:t xml:space="preserve">${escapeXml(label)} </w:t></w:r>${underlined}`;
  let replacement=cell.replace(/<w:p\b([^>]*)>([\s\S]*?)<\/w:p>/,(_paragraph,attributes:string,body:string)=>{
    const properties=body.match(/<w:pPr>[\s\S]*?<\/w:pPr>/)?.[0]??"";
    return `<w:p${attributes}>${properties}${runs}</w:p>`;
  });
  if(replacement===cell)replacement=cell.replace(/<w:p\b([^>]*)\/>/,`<w:p$1>${runs}</w:p>`);
  return row.slice(0,match.index)+replacement+row.slice((match.index??0)+cell.length);
}

function updateRow(xml:string,label:string,updates:Array<[number,string]>){
  let updated=false;
  return xml.replace(/<w:tr\b[\s\S]*?<\/w:tr>/g,row=>{
    if(updated||!plain(row).replace(/\s+/g," ").includes(label))return row;
    updated=true;
    return updates.reduce((current,[index,value])=>setCellText(current,index,value),row);
  });
}

function updateDatedRow(xml:string,rowLabel:string,displayLabel:string,date:string){
  let updated=false;
  return xml.replace(/<w:tr\b[\s\S]*?<\/w:tr>/g,row=>{
    if(updated||!plain(row).replace(/\s+/g," ").includes(rowLabel))return row;
    updated=true;
    return setCellLabeledDate(row,1,displayLabel,date);
  });
}

function preserveApprovedSideIndent(xml:string){
  // Keep every checklist table centred inside the approved 0.5-inch page margins.
  // Word can otherwise left-align fixed-width tables after their cells are edited.
  xml=xml.replace(/<w:tblPr>([\s\S]*?)<\/w:tblPr>/g,(tableProperties,body:string)=>{
    const withoutAlignment=body.replace(/<w:jc\b[^>]*\/>/g,"");
    return `<w:tblPr><w:jc w:val="center"/>${withoutAlignment}</w:tblPr>`;
  });
  return xml.replace(/<w:pgMar\b[^>]*\/>/g,margin=>margin
    .replace(/w:left="\d+"/, 'w:left="720"')
    .replace(/w:right="\d+"/, 'w:right="720"'));
}

function katSignatureRun(index:number){
  const cx=270000,cy=132000;
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${8800+index}" name="Kat signature ${index}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="Kat signature"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdKatSignature"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

async function embedKatSignatures(zip:JSZip,xml:string){
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 139 68"><path d="${katSignaturePath}" fill="#000"/></svg>`;
  zip.file("word/media/kat-signature.png",await sharp(Buffer.from(svg)).png().toBuffer());
  const relFile=zip.file("word/_rels/document.xml.rels");if(!relFile)throw new Error("SPA checklist relationships are incomplete.");
  let relationships=await relFile.async("string");
  if(!relationships.includes('Id="rIdKatSignature"'))relationships=relationships.replace("</Relationships>",'<Relationship Id="rIdKatSignature" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/kat-signature.png"/></Relationships>');
  zip.file("word/_rels/document.xml.rels",relationships);
  const typesFile=zip.file("[Content_Types].xml");if(typesFile){let types=await typesFile.async("string");if(!types.includes('Extension="png"'))types=types.replace("</Types>",'<Default Extension="png" ContentType="image/png"/></Types>');zip.file("[Content_Types].xml",types);}
  let signatureIndex=0;
  return xml.replace(/<w:r>(<w:rPr>(?:(?!<\/w:rPr>)[\s\S])*<\/w:rPr>)<w:t>Kat(\/Mila)?<\/w:t><\/w:r>/g,
    (_run,properties:string,suffix?:string)=>katSignatureRun(++signatureIndex)+(suffix?`<w:r>${properties}<w:t>${suffix}</w:t></w:r>`:""));
}

function fillPreparedSignature(xml: string, date: string) {
  if (!date) return xml;
  let nextRowIsPreparedBox = false;
  return xml.replace(/<w:tr\b[\s\S]*?<\/w:tr>/g, row => {
    if (plain(row).includes("Prepared by : Sales Admin")) {
      nextRowIsPreparedBox = true;
      return row;
    }
    if (!nextRowIsPreparedBox) return row;
    nextRowIsPreparedBox = false;
    const signature = '<w:r><w:rPr><w:rFonts w:ascii="Brush Script MT" w:hAnsi="Brush Script MT" w:cs="Brush Script MT"/><w:b/><w:bCs/><w:sz w:val="44"/><w:szCs w:val="44"/></w:rPr><w:t>Kat</w:t></w:r>';
    const dateRun = '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="19"/></w:rPr><w:t xml:space="preserve"> ' + escapeXml(date) + '</w:t></w:r>';
    return row.replace(/<w:tc\b[\s\S]*?<\/w:tc>/, cell => {
      let paragraph = 0;
      return cell.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, original => {
        paragraph++;
        if (paragraph === 1) return "";
        if (paragraph === 2) return original.replace("<w:pPr>","<w:pPr><w:spacing w:line=\"460\" w:lineRule=\"exact\"/>").replace("</w:p>",signature+"</w:p>");
        if (original.includes("<w:t>Date :</w:t>")) return original.replace("</w:p>",dateRun+"</w:p>");
        return original;
      });
    });
  });
}

const SHOW_SIGNATURE_PAGE=false;

function popImageParagraph(relationshipId:string,width:number,height:number,index:number){
  const maxWidth=6649000,maxHeight=8950000;const scale=Math.min(maxWidth/width,maxHeight/height);
  const cx=Math.round(width*scale),cy=Math.round(height*scale);
  return `<w:p><w:pPr><w:pageBreakBefore/><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${9000+index}" name="Uploaded POP page ${index}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="Uploaded POP page ${index}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relationshipId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

async function replaceSignaturePageWithPop(zip:JSZip,xml:string,content:Record<string,unknown>,popSource?:UploadedEvidence|null){
  const pageBreak=xml.indexOf('<w:br w:type="page"/>');const section=xml.lastIndexOf("<w:sectPr");
  if(pageBreak<0||section<0)return xml;
  const paragraphMatches=[...xml.slice(0,pageBreak).matchAll(/<w:p(?:\s[^>]*)?>/g)];
  const pageBreakParagraph=paragraphMatches.at(-1)?.index??-1;if(pageBreakParagraph<0)return xml;
  const paragraphs:string[]=[];
  const addPage=async(png:Uint8Array,page:number)=>{
      const metadata=await sharp(png).metadata();const relationshipId=`rIdUploadedPop${page}`;
      zip.file(`word/media/uploaded-pop-${page}.png`,png);
      paragraphs.push(popImageParagraph(relationshipId,metadata.width||1200,metadata.height||1697,page));
  };
  if(popSource?.contentType.startsWith("image/")){
    const png=new Uint8Array(await sharp(popSource.bytes).png().toBuffer());
    await addPage(png,1);
  }else{
    throw new Error("A rendered image of the uploaded POP is required for the Word checklist.");
  }
  const relFile=zip.file("word/_rels/document.xml.rels");if(!relFile)throw new Error("SPA checklist relationships are incomplete.");
  let relationships=await relFile.async("string");
  relationships=relationships.replace("</Relationships>",paragraphs.map((_item,index)=>`<Relationship Id="rIdUploadedPop${index+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/uploaded-pop-${index+1}.png"/>`).join("")+"</Relationships>");
  zip.file("word/_rels/document.xml.rels",relationships);
  const typesFile=zip.file("[Content_Types].xml");if(typesFile){let types=await typesFile.async("string");if(!types.includes('Extension="png"'))types=types.replace("</Types>",'<Default Extension="png" ContentType="image/png"/></Types>');zip.file("[Content_Types].xml",types);}
  return xml.slice(0,pageBreakParagraph)+paragraphs.join("")+xml.slice(section);
}

export async function createSpaSigningChecklistWord(content:Record<string,unknown>,popSource?:UploadedEvidence|null){
  const template=await readFile(path.join(process.cwd(),"public","templates","SPA_Signing_Checklist.docx"));
  const zip=await JSZip.loadAsync(template);const file=zip.file("word/document.xml");if(!file)throw new Error("SPA checklist template is incomplete.");
  let xml=await file.async("string");
  xml=xml.replace("SELANGOR PROPERTIES BERHAD","SELANGOR PROPERTIES SDN BHD");
  const price=typeof content.purchase_price==="number"?content.purchase_price:0;
  const booking=price*.02;
  const balance=price*.08;
  const inventory=typeof content.inventory_payment_amount==="number"&&!content.inventory_payment_not_required?content.inventory_payment_amount:0;
  const offerDate=displayDate(content.offer_to_purchase_date||content.sale_date);
  const noticeDate=displayDate(content.notice_issued_at);
  const bookingDate=displayDateShort(content.sale_date);
  const balanceDate=displayDateShort(content.balance_deposit_received_at);
  const approvedDate=displayDateShort(content.purchase_proposal_approved_at);
  xml=updateRow(xml,"Project Name",[[1,"AIRA RESIDENCE DAMANSARA"],[3,text(content,"unit_number")]]);
  xml=updateRow(xml,"Purchase Price (RM)",[[1,amount(price)]]);
  xml=updateRow(xml,"Purchaser (1)",[[1,text(content,"customer_name").toUpperCase()]]);
  xml=updateRow(xml,"Purchaser (2)",[[1,text(content,"customer_name_2").toUpperCase()]]);
  xml=updateRow(xml,"Purchaser (3)",[[1,text(content,"customer_name_3").toUpperCase()]]);
  xml=updateRow(xml,"Booking (Deposit 2%)",[[1,amount(booking)],[3,bookingDate]]);
  xml=updateRow(xml,"Deposit (Balance 8%)",[[1,`${amount(balance)}${inventory?` + ${amount(inventory)}`:""}`],[3,balanceDate]]);
  xml=updateRow(xml,"Purchase proposal approved by",[[1,text(content,"purchase_proposal_approved_by",text(content,"authorised_signatory_name"))],[3,approvedDate]]);
  xml=updateDatedRow(xml,"Prospect Offer Proposal Form","Prospect Offer Proposal Form DD",displayDate(content.purchase_proposal_date||content.purchase_proposal_approved_at));
  xml=updateDatedRow(xml,"Offer To Purchase issued","Offer To Purchase issued",offerDate);
  xml=updateDatedRow(xml,"Notice of Acceptance issued","Notice of Acceptance issued",noticeDate);
  // Keep Mila in the approved font and replace only Kat with the saved signature artwork.
  xml=await embedKatSignatures(zip,xml);
  xml=preserveApprovedSideIndent(xml);
  if(SHOW_SIGNATURE_PAGE)xml=fillPreparedSignature(xml,text(content,"prepared_signature_date"));
  else xml=await replaceSignaturePageWithPop(zip,xml,content,popSource);
  zip.file("word/document.xml",xml);
  return new Uint8Array(await zip.generateAsync({type:"uint8array",compression:"DEFLATE"}));
}
