import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { katSignaturePath } from "./spa-prepared-signature";

const text=(content:Record<string,unknown>,key:string)=>content[key]==null?"":String(content[key]);
const money=(value:number)=>new Intl.NumberFormat("en-MY",{maximumFractionDigits:0}).format(value);
const shortDate=(value:unknown)=>typeof value==="string"&&value?`${value.slice(8,10)}.${value.slice(5,7)}.${value.slice(2,4)}`:"";
const longDate=(value:unknown)=>typeof value==="string"&&value?`${value.slice(8,10)}/${value.slice(5,7)}/${value.slice(0,4)}`:"";

export async function createSpaSigningChecklistPdf(content:Record<string,unknown>){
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
  datedLine(longDate(content.purchase_proposal_approved_at),212,500,118);
  datedLine(offerDate,176,440,154);
  datedLine(longDate(content.notice_issued_at),189,420,141);
  const preparedDate = text(content,"prepared_signature_date");
  if (preparedDate) {
    const signoffPage = pdf.getPage(1);
    signoffPage.drawSvgPath(katSignaturePath, {
      x:42, y:signoffPage.getHeight()-94, scale:0.30,
      color:ink, borderColor:ink, borderWidth:1.7,
    });
    signoffPage.drawText(preparedDate, {x:71,y:signoffPage.getHeight()-135,size:9.5,font,color:ink});
  }
  return pdf.save();
}
