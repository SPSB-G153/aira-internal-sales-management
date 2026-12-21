import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import sharp from "sharp";
import { katSignaturePath } from "./spa-prepared-signature";
import { createPopPdf, type PopValues } from "./pop-pdf";
import type { UploadedEvidence } from "./data/documents";

const text=(content:Record<string,unknown>,key:string)=>content[key]==null?"":String(content[key]);
const money=(value:number)=>new Intl.NumberFormat("en-MY",{maximumFractionDigits:0}).format(value);
const shortDate=(value:unknown)=>typeof value==="string"&&value?`${value.slice(8,10)}.${value.slice(5,7)}.${value.slice(2,4)}`:"";
const longDate=(value:unknown)=>typeof value==="string"&&value?`${value.slice(8,10)}/${value.slice(5,7)}/${value.slice(0,4)}`:"";

const number=(content:Record<string,unknown>,key:string)=>typeof content[key]==="number"?content[key] as number:Number(content[key]||0)||0;
const SHOW_SIGNATURE_PAGE=false;

function popValues(content:Record<string,unknown>):PopValues{
  const purchasers=[text(content,"customer_name"),text(content,"customer_name_2"),text(content,"customer_name_3")].filter(Boolean);
  return{
    agent:text(content,"pop_introduction_agent")||"NOT APPLICABLE",
    spsb:text(content,"pop_introduction_spsb")||"DIRECT SALES",
    salesperson:text(content,"salesperson_name"),
    secondAssistant:text(content,"salesperson_name_2"),
    saleDate:text(content,"sale_date"),
    purchaser:purchasers.map((name,index)=>`${index+1}. ${name}`).join("\n"),
    unit:text(content,"unit_number"),unitType:text(content,"unit_type").toUpperCase(),size:number(content,"floor_area"),
    approvedPrice:number(content,"approved_selling_price")||number(content,"purchase_price"),
    proposedPrice:number(content,"purchase_price"),additionalRevenue:number(content,"additional_revenue"),
    discount:number(content,"repeat_buyer_discount"),rebate:number(content,"rebate_amount"),
    proposalNote:text(content,"proposal_note"),conditionsNote:text(content,"conditions_note"),commentsNote:text(content,"comments_note"),
  };
}

export async function createChecklistPopPdf(content:Record<string,unknown>,popSource?:UploadedEvidence|null){
  if(popSource?.contentType==="application/pdf")return popSource.bytes;
  if(popSource?.contentType.startsWith("image/")){
    const output=await PDFDocument.create();const png=await sharp(popSource.bytes).png().toBuffer();const image=await output.embedPng(png);
    const page=output.addPage([595.28,841.89]);const scale=Math.min(555.28/image.width,801.89/image.height);
    const width=image.width*scale,height=image.height*scale;
    page.drawImage(image,{x:(page.getWidth()-width)/2,y:(page.getHeight()-height)/2,width,height});return output.save();
  }
  const template=await readFile(path.join(process.cwd(),"public","templates","approved-pop.pdf"));
  return createPopPdf(template,popValues(content));
}

async function appendPop(pdf:PDFDocument,content:Record<string,unknown>,popSource?:UploadedEvidence|null){
  const popPdf=await createChecklistPopPdf(content,popSource);const source=await PDFDocument.load(popPdf,{ignoreEncryption:true});
  const pages=await pdf.copyPages(source,source.getPageIndices());pages.forEach(page=>pdf.addPage(page));
}

export async function createSpaSigningChecklistPdf(content:Record<string,unknown>,popSource?:UploadedEvidence|null){
  const template=await readFile(path.join(process.cwd(),"public","templates","SPA_Signing_Checklist.pdf"));
  const pdf=await PDFDocument.load(template);const page=pdf.getPage(0);const font=await pdf.embedFont(StandardFonts.Helvetica);const headingFont=await pdf.embedFont(StandardFonts.HelveticaBold);
  const price=typeof content.purchase_price==="number"?content.purchase_price:0;
  const inventory=typeof content.inventory_payment_amount==="number"&&!content.inventory_payment_not_required?content.inventory_payment_amount:0;
  const ink=rgb(0,0,0);
  const draw=(value:string,x:number,y:number,size=10)=>{if(value)page.drawText(value,{x,y,size,font,color:ink,maxWidth:250});};
  const companyHeading="SELANGOR PROPERTIES SDN BHD";
  const companyHeadingSize=13;
  page.drawRectangle({x:150,y:796,width:295,height:18,color:rgb(1,1,1)});
  page.drawText(companyHeading,{x:(page.getWidth()-headingFont.widthOfTextAtSize(companyHeading,companyHeadingSize))/2,y:800,size:companyHeadingSize,font:headingFont,color:ink});
  draw(text(content,"unit_number"),412,731);
  draw(money(price),153,710);
  draw(text(content,"customer_name").toUpperCase(),153,690);
  draw(text(content,"customer_name_2").toUpperCase(),153,669);
  draw(text(content,"customer_name_3").toUpperCase(),153,648);
  draw(money(price*.02),153,627);
  draw(shortDate(content.sale_date),412,627);
  draw(`${money(price*.08)}${inventory?` + ${money(inventory)}`:""}`,153,607);
  draw(shortDate(content.balance_deposit_received_at),412,607);
  draw(text(content,"purchase_proposal_approved_by")||text(content,"authorised_signatory_name"),153,584);
  draw(shortDate(content.purchase_proposal_approved_at),412,584);
  const datedLine=(labelDate:string,x:number,y:number,coverWidth:number)=>{
    if(!labelDate)return;
    page.drawRectangle({x:x-2,y:y-2,width:coverWidth,height:13,color:rgb(1,1,1)});
    draw(labelDate,x,y,9.5);
    page.drawLine({start:{x,y:y-1},end:{x:x+55,y:y-1},thickness:.55,color:ink});
  };
  const offerDate=longDate(content.offer_to_purchase_date||content.sale_date);
  datedLine(longDate(content.purchase_proposal_date||content.purchase_proposal_approved_at),212,500,118);
  datedLine(offerDate,176,440,154);
  datedLine(longDate(content.notice_issued_at),189,420,141);
  const checkedBySignature=(baseline:number,sharedWithMila=false)=>{
    page.drawRectangle({x:403,y:baseline-2,width:sharedWithMila?43:25,height:14,color:rgb(1,1,1)});
    page.drawSvgPath(katSignaturePath,{x:404,y:baseline+10.5,scale:.15,color:ink,borderColor:ink,borderWidth:1.1});
    if(sharedWithMila)page.drawText("/Mila",{x:426,y:baseline,size:9.96,font,color:ink});
  };
  checkedBySignature(463.15);
  checkedBySignature(443.11);
  checkedBySignature(423.19);
  checkedBySignature(400.51,true);
  const preparedDate = text(content,"prepared_signature_date");
  if (SHOW_SIGNATURE_PAGE&&preparedDate) {
    const signoffPage = pdf.getPage(1);
    signoffPage.drawSvgPath(katSignaturePath, {
      x:42, y:signoffPage.getHeight()-94, scale:0.30,
      color:ink, borderColor:ink, borderWidth:1.7,
    });
    signoffPage.drawText(preparedDate, {x:71,y:signoffPage.getHeight()-135,size:9.5,font,color:ink});
  }
  if(!SHOW_SIGNATURE_PAGE){pdf.removePage(1);await appendPop(pdf,content,popSource);}
  return pdf.save();
}
