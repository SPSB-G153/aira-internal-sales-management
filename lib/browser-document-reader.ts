"use client";

import { canonicalUnitNumber, detailsForUnit } from "@/lib/unit-details";

type ReaderResult = { fields: Record<string, string>; warnings: string[]; cached: boolean };

const fieldsByOperation: Record<string, string[]> = {
  "extract-pop-admin": ["customer_name","customer_name_2","customer_name_3","purchaser_type","project_name","unit_number","unit_type","floor_area","purchase_price","approved_selling_price","additional_revenue","repeat_buyer_discount","rebate_amount","sale_date","pop_approval_date","sale_reference","salesperson_name","salesperson_designation","salesperson_mobile","salesperson_email","pop_assisting_member_2","salesperson_2_designation","salesperson_2_mobile","salesperson_2_email","agent_company","agent_address","agent_name","agent_designation","agent_mobile","agent_email"],
  "extract-namecard-admin": ["agent_name","agent_designation","agent_mobile","agent_email","agent_company","agent_address"],
  extract: ["customer_name","customer_ic","customer_salutation","customer_tin","customer_nationality","customer_sex","customer_race","bumi_status","customer_occupation","contact_person","customer_phone","customer_email","customer_address","customer_name_2","customer_ic_2","customer_salutation_2","customer_tin_2","customer_nationality_2","customer_sex_2","customer_race_2","bumi_status_2","customer_occupation_2","contact_person_2","customer_phone_2","customer_email_2","customer_address_2","customer_name_3","customer_ic_3","customer_salutation_3","customer_tin_3","customer_nationality_3","customer_sex_3","customer_race_3","bumi_status_3","customer_occupation_3","contact_person_3","customer_phone_3","customer_email_3","customer_address_3","sale_date","unit_number","storey_number","unit_type","floor_area_sqm","floor_area","purchase_price","car_parking_bay","payment_method","payment_reference","purchaser_type","salesperson_name","salesperson_designation","salesperson_mobile","salesperson_email","agent_company","agent_name","agent_designation","agent_mobile","agent_email","agent_address"],
  "extract-booking-fee": ["booking_fee","sale_date","payment_method","payment_reference"],
  "extract-company-directors": ["director_1_name","director_1_designation","director_1_mobile","director_1_email","director_2_name","director_2_designation","director_2_mobile","director_2_email"],
};

function clean(value = "") { return value.replace(/^[\s:;|._-]+/, "").replace(/[|]+$/g, "").replace(/\s+/g, " ").trim(); }
function after(text: string, labels: string[]) {
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const hit = text.match(new RegExp(`${escaped}\\s*[:.-]?\\s*([^\\n\\r]{2,180})`, "i"));
    if (hit) return clean(hit[1]);
  }
  return "";
}
function match(text: string, patterns: RegExp[]) { for (const pattern of patterns) { const hit=text.match(pattern); if(hit)return clean(hit[1]||hit[0]); } return ""; }
function amount(value: string) { const hit=value.match(/(?:RM\s*)?([0-9][0-9,]*(?:\.\d{1,2})?)/i); return hit?hit[1].replace(/,/g,""):""; }
function date(value: string) { const hit=value.match(/\b([0-3]?\d)[\s./-]+([01]?\d)[\s./-]+((?:19|20)?\d{2})\b/); if(!hit)return "";const y=hit[3].length===2?`20${hit[3]}`:hit[3];return `${hit[1].padStart(2,"0")}/${hit[2].padStart(2,"0")}/${y}`; }
function people(value: string) { return value.replace(/\b(?:LOCAL|FOREIGNER|MALAYSIAN)\b/gi,"").split(/\s*(?:&|\band\b|\d+\s*[).:-])\s*/i).map(clean).filter(name=>name.length>2); }

// OCR sometimes returns the next printed column heading when a handwritten
// Booking Form value is blank. Headings are not purchaser data and must stay
// blank for manual review instead of being saved as nationality/race/sex.
function purchaserAttribute(value: string, kind: "nationality" | "race" | "sex") {
  const candidate=clean(value);
  if(!candidate)return "";
  const printedHeading=/^(?:sex\s*\/?\s*race|sex|race|nationality|as\s+per\s+nric|nric\s*\/?\s*passport|\(?f\s*\/\s*m\)?)/i;
  if(printedHeading.test(candidate)||/\bas\s+per\s+nric\b/i.test(candidate))return "";
  if(kind==="sex"&&!/^(?:m|male|f|female)$/i.test(candidate))return "";
  return candidate;
}

function approvedUnitFromText(text: string) {
  const labelled = after(text, ["Unit No", "Unit Number", "Unit"]);
  // Uploaded filenames commonly use underscores, e.g.
  // Approved POP_B-13-04_Name.pdf. An underscore is a regex "word"
  // character, so normalise separators before matching the unit.
  const source = `${labelled}\n${text.toUpperCase()}`.replace(/_/g, " ");
  const candidates = source.matchAll(/\b([AB8])(?:\s*[-–—]\s*|\s+)([0-9OIL]{1,2}A?|G)(?:\s*[-–—]\s*|\s+)([0-9OIL]{1,2}A?)\b/gi);
  for (const candidate of candidates) {
    const tower = candidate[1].toUpperCase() === "8" ? "B" : candidate[1].toUpperCase();
    const normalizePart = (value: string) => value.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/^0+(?=\d)/, value.length > 1 ? "0" : "");
    const raw = `${tower}-${normalizePart(candidate[2])}-${normalizePart(candidate[3])}`;
    const canonical = canonicalUnitNumber(raw);
    if (detailsForUnit(canonical)) return canonical;
  }
  return "";
}

async function imagesFrom(file: File) {
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) return [file];
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();
  const pdfDocument = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const images: Blob[] = [];
  try {
    for (let number=1; number<=Math.min(pdfDocument.numPages,10); number+=1) {
      const page=await pdfDocument.getPage(number);const viewport=page.getViewport({scale:1.65});
      const canvas=window.document.createElement("canvas");canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
      const context=canvas.getContext("2d");if(!context)continue;
      await page.render({canvas,canvasContext:context,viewport}).promise;
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/png"));if(blob)images.push(blob);
      page.cleanup();
    }
  } finally {
    // pdfjs-dist browser builds do not consistently expose destroy() on the
    // document proxy. cleanup() is supported and releases page resources
    // without turning a successful upload into an error.
    if (typeof pdfDocument.cleanup === "function") pdfDocument.cleanup();
  }
  return images;
}

async function readText(file: File) {
  const images=await imagesFrom(file);const {createWorker,OEM}=await import("tesseract.js");
  // Runs in the browser and caches its small OCR model there. No localhost
  // service, Vercel AI account, or laptop-specific setup is required.
  const worker=await createWorker("eng",OEM.LSTM_ONLY);
  try { const pages:string[]=[];for(const image of images){const result=await worker.recognize(image);pages.push(result.data.text);}return pages.join("\n\n--- PAGE ---\n\n"); }
  finally { await worker.terminate(); }
}

function parsePop(text:string,f:Record<string,string>){
  const names=people(after(text,["Purchaser's Name","Purchasers Name","Purchaser Name"]));
  f.customer_name=names[0]||"";f.customer_name_2=names[1]||"";f.customer_name_3=names[2]||"";
  f.project_name="Aira Residence";
  f.unit_number=approvedUnitFromText(text)||match(text,[/\b([AB]-\d{2}-(?:\d{2}|\dA|\d-?A))\b/i,/\b([AB]-\d{2}-\d{1,2})\b/i]);
  const approved=detailsForUnit(f.unit_number);
  f.unit_type=approved?.unitType.toUpperCase()||after(text,["Unit Type"]);
  f.floor_area=approved?String(approved.floorAreaSquareFeet):amount(after(text,["Size","Floor Area"]));
  f.purchase_price=amount(after(text,["SPA Price","Purchase Price","Approved Selling Price"]));
  f.approved_selling_price=amount(after(text,["Approved Selling Price"]));f.additional_revenue=amount(after(text,["Additional Revenue"]));f.repeat_buyer_discount=amount(after(text,["Repeat Buyer Discount"]));f.rebate_amount=amount(after(text,["Rebate Amount","Rebate"]));f.sale_date=date(after(text,["Proposal Date","Date"]));f.sale_reference=after(text,["POP Ref","Booking Reference","Reference"]);const staff=people(after(text,["Team Member Assisting"]));f.salesperson_name=staff[0]||"";f.pop_assisting_member_2=staff[1]||"";f.agent_company=after(text,["AGENT","Introduction By"]).replace(/^AGENT\s*/i,"");f.purchaser_type=/sdn\.?\s*bhd|berhad|enterprise|company/i.test(f.customer_name)?"Company":"Individual";f.pop_approval_date=date(text.match(/Comments?\s*\/\s*Approval[\s\S]{0,500}/i)?.[0]||"");
}
function parseBooking(text:string,f:Record<string,string>){const names=people(after(text,["Purchaser(s)","Purchaser Name","Name of Purchaser"]));f.customer_name=names[0]||"";f.customer_name_2=names[1]||"";f.customer_name_3=names[2]||"";const ids=[...text.matchAll(/\b(\d{6}-\d{2}-\d{4}|[A-Z]\d{8,13})\b/g)].map(x=>x[1]);f.customer_ic=ids[0]||"";f.customer_ic_2=ids[1]||"";f.customer_ic_3=ids[2]||"";const tins=[...text.matchAll(/\b(?:TIN|Tax Identification(?: No)?)\s*[:.-]?\s*([A-Z0-9-]{8,16})/gi)].map(x=>x[1]);f.customer_tin=tins[0]||"";f.customer_tin_2=tins[1]||"";f.customer_tin_3=tins[2]||"";f.unit_number=match(text,[/\b([AB]-\d{2}-(?:\d{2}|\dA|\d-?A))\b/i,/\b([AB]-\d{2}-\d{1,2})\b/i]);f.storey_number=after(text,["Storey","Floor"]);f.unit_type=after(text,["Unit Type","Type"]);f.floor_area=amount(after(text,["Floor Area","Built-up Area","Size"]));f.purchase_price=amount(after(text,["Purchase Price","Selling Price","SPA Price"]));f.car_parking_bay=after(text,["Car Parking Bay","Parking Bay","Car Park"]);f.sale_date=date(after(text,["Booking Date","Offer To Purchase Date","Date"]));f.customer_address=after(text,["Correspondence Address","Address"]);f.customer_nationality=purchaserAttribute(after(text,["Nationality"]),"nationality");f.customer_sex=purchaserAttribute(after(text,["Sex"]),"sex");f.customer_race=purchaserAttribute(after(text,["Race"]),"race");if(/malay/i.test(f.customer_race))f.bumi_status="Yes";f.customer_phone=match(text,[/(?:Mobile|Tel(?:ephone)?|Contact)\s*(?:No\.?)?\s*[:.-]?\s*(\+?6?0?1\d[\d -]{7,12})/i]);f.customer_email=match(text,[/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i]);f.salesperson_name=after(text,["Sales Personnel","Salesperson","Sales Consultant"]);f.agent_company=after(text,["Agency","Agent Company"]);f.purchaser_type=/sdn\.?\s*bhd|berhad|enterprise|company/i.test(f.customer_name)?"Company":"Individual";}
function parseFee(text:string,f:Record<string,string>){const amounts=[...text.matchAll(/\bRM\s*([0-9][0-9,]*(?:[.]\d{1,2})?)/gi)].map(x=>Number(x[1].replace(/,/g,""))).filter(x=>Number.isFinite(x)&&x>0);f.booking_fee=amounts.length?Math.max(...amounts).toFixed(2):"";f.sale_date=date(after(text,["Date","Tarikh"]))||date(text);f.payment_method=/cheque|cek|bayar/i.test(text)?"Cheque":/transfer|duitnow|ibg/i.test(text)?"Bank transfer":"";f.payment_reference=after(text,["Cheque No","Check No","Reference No","Transaction ID"])||match(text,[/\b(?:cheque|check)\s*(?:no\.?|number)?\s*[:.-]?\s*(\d{4,12})/i]);}
function parseNamecard(text:string,f:Record<string,string>){f.agent_email=match(text,[/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i]);f.agent_mobile=match(text,[/(\+?6?0?1\d[\d -]{7,12})/]);f.agent_company=after(text,["Company","Agency"]);f.agent_name=after(text,["Name"]);f.agent_designation=after(text,["Designation","Position"]);f.agent_address=after(text,["Address"]);}
function parseDirectors(text:string,f:Record<string,string>){const names=[...text.matchAll(/(?:Director|Name)\s*(?:1|2)?\s*[:.-]?\s*([A-Z][A-Z ,.'-]{3,80})/gi)].map(x=>clean(x[1]));f.director_1_name=names[0]||"";f.director_2_name=names[1]||"";const emails=[...text.matchAll(/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/gi)].map(x=>x[1]);f.director_1_email=emails[0]||"";f.director_2_email=emails[1]||"";const phones=[...text.matchAll(/(\+?6?0?1\d[\d -]{7,12})/g)].map(x=>clean(x[1]));f.director_1_mobile=phones[0]||"";f.director_2_mobile=phones[1]||"";}

export async function readDocumentInBrowser(file:File,operation:string):Promise<ReaderResult>{const names=fieldsByOperation[operation];if(!names)throw new Error("Unsupported document type.");const text=await readText(file);const sourceText=`${file.name}\n${text}`;const fields=Object.fromEntries(names.map(name=>[name,""]));if(operation==="extract-pop-admin")parsePop(sourceText,fields);else if(operation==="extract-namecard-admin")parseNamecard(sourceText,fields);else if(operation==="extract")parseBooking(sourceText,fields);else if(operation==="extract-booking-fee")parseFee(sourceText,fields);else parseDirectors(sourceText,fields);return{fields,warnings:Object.values(fields).some(Boolean)?[]:["No labelled details could be read clearly. Please enter the details manually."],cached:false};}
