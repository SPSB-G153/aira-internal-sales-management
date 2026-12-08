"use client";

import { canonicalUnitNumber, detailsForUnit } from "@/lib/unit-details";

type ReaderResult = { fields: Record<string, string>; warnings: string[]; cached: boolean };
type OcrWord = { text: string; x0: number; y0: number; x1: number; y1: number };
type OcrPage = { text: string; width: number; height: number; words: OcrWord[] };
type OcrDocument = { text: string; pages: OcrPage[] };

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
  const compact=candidate.replace(/[^a-z]/gi,"");
  if(kind==="nationality"&&(/malay(?:s|z)?i?a?n?/i.test(candidate)||/[mw][a-z]{0,3}ley[a-z]{0,4}(?:ian|ion)/i.test(candidate)||/^mala[a-z]{1,6}ian$/i.test(compact)))return "Malaysian";
  if(kind==="race"&&/(?:chin|cmin|chines|cines|nes)/i.test(candidate))return "Chinese";
  if(kind==="race"&&/malay/i.test(candidate))return "Malay";
  if(kind==="race"&&/indian/i.test(candidate))return "Indian";
  if(kind==="sex"&&!/^(?:m|male|f|female)$/i.test(candidate))return "";
  if(kind==="sex")return /^f/i.test(candidate)?"Female":"Male";
  // These fields use a controlled set in the approved booking form. Keeping
  // fuzzy OCR fragments such as "Nes" would be worse than leaving the field
  // for review.
  return "";
}

function approvedUnitFromText(text: string) {
  const labelled = after(text, ["Unit No", "Unit Number", "Unit"]);
  // Uploaded filenames commonly use underscores, e.g.
  // Approved POP_B-13-04_Name.pdf. An underscore is a regex "word"
  // character, so normalise separators before matching the unit.
  const source = `${labelled}\n${text.toUpperCase()}`.replace(/_/g, " ");
  const candidates = source.matchAll(/\b([AB8])(?:\s*[-–—]\s*|\s*)([0-9OIL]{1,2}A?|G)(?:\s*[-–—]\s*|\s+)([0-9OIL]{1,2}A?)\b/gi);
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
      const page=await pdfDocument.getPage(number);
      // The purchaser particulars are handwritten in narrow table cells on
      // the final page. Render that page more sharply so NRIC, TIN and the
      // second/third purchaser columns remain legible to the local reader.
      const scale=(number===1||(number===pdfDocument.numPages&&pdfDocument.numPages>=5))?2.25:1.65;
      const viewport=page.getViewport({scale});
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

function pageFromTsv(text: string, tsv: string | null): OcrPage {
  let width=0;let height=0;const words:OcrWord[]=[];
  // Tesseract v7 starts directly with the level-1 page row; older releases
  // sometimes included a textual header. Parse every row and ignore any
  // non-numeric header naturally so the page dimensions are never dropped.
  for(const line of (tsv||"").split(/\r?\n/)){
    const columns=line.split("\t");if(columns.length<12)continue;
    const level=Number(columns[0]);const left=Number(columns[6]);const top=Number(columns[7]);const wordWidth=Number(columns[8]);const wordHeight=Number(columns[9]);
    if(level===1){width=wordWidth;height=wordHeight;continue;}
    if(level!==5)continue;
    const value=clean(columns.slice(11).join(" "));if(!value)continue;
    words.push({text:value,x0:left,y0:top,x1:left+wordWidth,y1:top+wordHeight});
  }
  if(!width)width=Math.max(1,...words.map(word=>word.x1));
  if(!height)height=Math.max(1,...words.map(word=>word.y1));
  return{text,width,height,words};
}

function mergeCroppedWords(page:OcrPage,crop:OcrPage,left:number,top:number){
  // Tesseract may report crop coordinates either relative to the crop or to
  // the original image, depending on its browser build. Normalise both forms.
  const first=crop.words[0];
  const alreadyAbsolute=Boolean(first&&first.x0>=left*.75&&first.y0>=top*.75);
  const relative=!alreadyAbsolute&&(crop.width<page.width*.9||crop.height<page.height*.9);
  const right=left+crop.width;const bottom=top+crop.height;
  page.words=page.words.filter(word=>{const x=(word.x0+word.x1)/2;const y=(word.y0+word.y1)/2;return x<left||x>right||y<top||y>bottom;});
  for(const word of crop.words)page.words.push(relative?{...word,x0:word.x0+left,x1:word.x1+left,y0:word.y0+top,y1:word.y1+top}:word);
}

async function readText(file: File):Promise<OcrDocument> {
  const images=await imagesFrom(file);const {createWorker,OEM,PSM}=await import("tesseract.js");
  // Runs in the browser and caches its small OCR model there. No localhost
  // service, Vercel AI account, or laptop-specific setup is required.
  let appendixDetail:{page:OcrPage;left:number;top:number}|null=null;
  if(images.length>=5){
    const image=images[images.length-1];const bitmap=await createImageBitmap(image);
    const x0=.105,x1=.913,y0=.100,y1=.925;
    const left=Math.floor(bitmap.width*x0);const top=Math.floor(bitmap.height*y0);const width=Math.ceil(bitmap.width*(x1-x0));const height=Math.ceil(bitmap.height*(y1-y0));bitmap.close();
    // Run the ruled appendix crop before the general full-page pass. Current
    // Tesseract browser builds can discard rectangle coordinates when a crop
    // follows an earlier full-page recognition on the same page.
    const detailWorker=await createWorker("eng",OEM.LSTM_ONLY);
    try{
      await detailWorker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
      const result=await detailWorker.recognize(image,{rectangle:{left,top,width,height}},{text:true,tsv:true});
      appendixDetail={page:pageFromTsv(result.data.text,result.data.tsv),left,top};
    }finally{await detailWorker.terminate();}
  }
  const worker=await createWorker("eng",OEM.LSTM_ONLY);
  try {
    const pages:OcrPage[]=[];
    for(const image of images){const result=await worker.recognize(image,{}, {text:true,tsv:true});pages.push(pageFromTsv(result.data.text,result.data.tsv));}
    let appendixIndex=pages.findIndex(page=>/PURCHASER.?S\s+PARTICULARS/i.test(page.text)&&/TIN\s*NO/i.test(page.text));
    if(appendixIndex<0&&pages.length>=5)appendixIndex=pages.length-1;
    if(appendixIndex>=0&&appendixDetail)mergeCroppedWords(pages[appendixIndex],appendixDetail.page,appendixDetail.left,appendixDetail.top);
    return{text:pages.map(page=>page.text).join("\n\n--- PAGE ---\n\n"),pages};
  }
  finally { await worker.terminate(); }
}

function cellText(page:OcrPage,x0:number,x1:number,y0:number,y1:number){
  const words=page.words.filter(word=>{
    const x=(word.x0+word.x1)/2/page.width;const y=(word.y0+word.y1)/2/page.height;
    return x>=x0&&x<x1&&y>=y0&&y<y1;
  }).sort((a,b)=>Math.abs(a.y0-b.y0)>12?a.y0-b.y0:a.x0-b.x0);
  return clean(words.map(word=>word.text).join(" "));
}

function headingY(page:OcrPage,pattern:RegExp,x0:number,x1:number,y0:number,y1:number){
  const match=page.words.find(word=>{
    const x=(word.x0+word.x1)/2/page.width;const y=(word.y0+word.y1)/2/page.height;
    return x>=x0&&x<x1&&y>=y0&&y<y1&&pattern.test(word.text);
  });
  return match?(match.y0+match.y1)/2/page.height:0;
}

function cellRows(page:OcrPage,x0:number,x1:number,y0:number,y1:number){
  const words=page.words.filter(word=>{
    const x=(word.x0+word.x1)/2/page.width;const y=(word.y0+word.y1)/2/page.height;
    return x>=x0&&x<x1&&y>=y0&&y<y1;
  }).sort((a,b)=>((a.y0+a.y1)-(b.y0+b.y1))||a.x0-b.x0);
  const rows:{center:number;words:OcrWord[]}[]=[];
  for(const word of words){
    const center=(word.y0+word.y1)/2/page.height;
    const row=rows.find(candidate=>Math.abs(candidate.center-center)<.013);
    if(row){row.words.push(word);row.center=(row.center*(row.words.length-1)+center)/row.words.length;}
    else rows.push({center,words:[word]});
  }
  return rows.sort((a,b)=>a.center-b.center).map(row=>clean(row.words.sort((a,b)=>a.x0-b.x0).map(word=>word.text).join(" "))).filter(Boolean);
}

function normalizedIdentity(value:string){
  const compact=value.toUpperCase().replace(/[^A-Z0-9]/g,"");
  if(/(?:NRIC|PASSPORT|COMPANY|REGISTRA|BUMI|STATUS|OCCUPATION|SAMEAS|ASABOVE)/.test(compact))return "";
  if(/^\d{12}$/.test(compact))return `${compact.slice(0,6)}-${compact.slice(6,8)}-${compact.slice(8)}`;
  // A passport has a short alphabetic prefix followed by digits. Reject
  // arbitrary OCR fragments so a low or broken NRIC line never creates a
  // fictitious second purchaser.
  return /^[A-Z]{1,2}\d{6,12}$/.test(compact)?compact:"";
}

function normalizedSalutation(value:string){
  const candidate=clean(value).replace(/[.,:;]+$/g,"");
  const known=candidate.match(/^(Mr|Ms|Mrs|Mdm|Dr|Puan|Encik|Dato'?|Datuk|Datin|Tan Sri|Puan Sri)$/i);
  if(!known)return "";
  const canonical:Record<string,string>={mr:"Mr",ms:"Ms",mrs:"Mrs",mdm:"Mdm",dr:"Dr",puan:"Puan",encik:"Encik",dato:"Dato",datuk:"Datuk",datin:"Datin","tan sri":"Tan Sri","puan sri":"Puan Sri"};
  return canonical[known[1].toLowerCase().replace(/'$/g,"")]||known[1];
}

function normalizedTin(value:string){
  const compact=value.toUpperCase().replace(/[^A-Z0-9]/g,"").replace(/^1G(?=\d)/,"IG");
  // Malaysian individual/company TIN values have an alphabetic prefix and a
  // substantial numeric body. Reject headings and isolated OCR strokes.
  return /^[A-Z]{1,3}\d{8,13}$/.test(compact)?compact:"";
}

function assignOrdinalValues(f:Record<string,string>,key:string,values:string[],overwrite=false){
  const suffixes=["","_2","_3"];
  values.filter(Boolean).slice(0,3).forEach((value,index)=>{
    const field=`${key}${suffixes[index]}`;
    if(overwrite||!f[field])f[field]=value;
  });
}

function applyCoverParticulars(pages:OcrPage[],f:Record<string,string>){
  const page=pages[0];if(!page||page.words.length===0)return;
  // Section A on the approved form uses one handwritten line per purchaser;
  // it is not divided into three equal-height rows. Read the visible lines in
  // order so Purchaser 2 cannot be shifted or assembled from printed labels.
  const names=cellRows(page,.12,.52,.275,.350).map(purchaserNameFromCell).filter(Boolean);
  if(names.length)assignOrdinalValues(f,"customer_name",names,true);
  const identities=cellRows(page,.12,.52,.365,.440).map(normalizedIdentity).filter(Boolean);
  if(identities.length)assignOrdinalValues(f,"customer_ic",identities,true);
  const coverAddress=cellText(page,.10,.72,.465,.575).replace(/\bPage\s+\d+\s+of\s+\d+\b.*$/i,"").trim();
  if(coverAddress.length>=12)f.customer_address=coverAddress;
  const coverDate=date(cellText(page,.08,.40,.565,.650));if(coverDate)f.sale_date=coverDate;
}

function purchaserNameFromCell(value:string){
  const candidate=clean(value);
  if(!candidate)return "";
  if(/(?:as\s+per|nric|passport|incorporation|purchaser|salutation|tin\s*no|nationality|sex|race)/i.test(candidate))return "";
  return /[A-Z]{2}/i.test(candidate)?candidate:"";
}

function applyAppendixParticulars(pages:OcrPage[],f:Record<string,string>){
  // The completed booking-form particulars are always on the final page of
  // the approved five-page template. Handwriting can make the printed heading
  // unreadable even though the table cells were captured by the detail pass,
  // so use that final page as the safe template fallback.
  const page=pages.find(candidate=>/PURCHASER.?S\s+PARTICULARS/i.test(candidate.text)&&/TIN\s*NO/i.test(candidate.text))||(pages.length>=5?pages[pages.length-1]:undefined);
  if(!page||page.words.length===0)return;
  const parcelText=cellText(page,.313,.906,.128,.155);const parcel=approvedUnitFromText(parcelText)||canonicalUnitNumber(parcelText);if(parcel)f.unit_number=parcel;
  const storey=cellText(page,.313,.906,.155,.182);if(storey)f.storey_number=storey;
  const unitType=cellText(page,.313,.906,.182,.209);if(unitType)f.unit_type=unitType;
  const areaRow=cellText(page,.313,.906,.209,.236);const areas=[...areaRow.matchAll(/\b([\d,]{2,})\b/g)].map(hit=>hit[1].replace(/,/g,""));
  if(areas.length===1&&Number(areas[0])>500)f.floor_area=areas[0];
  else{if(areas[0])f.floor_area_sqm=areas[0];if(areas[1])f.floor_area=areas[1];}
  const price=amount(cellText(page,.313,.906,.236,.265));if(Number(price)>=100000)f.purchase_price=price;
  const parking=cellText(page,.313,.906,.265,.296);if(parking)f.car_parking_bay=parking;
  const suffixes=["","_2","_3"];
  const aHeading=headingY(page,/^Nationality$/i,.55,.78,.25,.45)||.34;
  const bHeading=headingY(page,/^Registration$/i,.08,.35,.45,.68)||.54;
  const contactHeading=headingY(page,/^Contact$/i,.07,.28,.62,.80)||.70;
  const addressHeading=headingY(page,/^Correspondence$/i,.07,.40,.72,.90)||.80;
  const aTop=aHeading+.025;const aBottom=bHeading-.018;
  const bTop=bHeading+.012;const bBottom=contactHeading-.018;
  const columns=[
    {key:"customer_name",values:cellRows(page,.10,.303,aTop,aBottom).map(purchaserNameFromCell)},
    {key:"customer_salutation",values:cellRows(page,.303,.432,aTop,aBottom).map(normalizedSalutation)},
    {key:"customer_tin",values:cellRows(page,.432,.598,aTop,aBottom).map(normalizedTin)},
    {key:"customer_nationality",values:cellRows(page,.598,.719,aTop,aBottom).map(value=>purchaserAttribute(value,"nationality"))},
    {key:"customer_sex",values:cellRows(page,.719,.811,aTop,aBottom).map(value=>purchaserAttribute(value,"sex"))},
    {key:"customer_race",values:cellRows(page,.811,.915,aTop,aBottom).map(value=>purchaserAttribute(value,"race"))},
    {key:"customer_ic",values:cellRows(page,.10,.303,bTop,bBottom).map(normalizedIdentity)},
    {key:"customer_occupation",values:cellRows(page,.598,.915,bTop,bBottom).filter(value=>!/occupation|same as|as above/i.test(value))},
  ];
  for(const column of columns){
    assignOrdinalValues(f,column.key,column.values,column.key!=="customer_name");
  }
  for(let index=0;index<suffixes.length;index+=1){
    const suffix=suffixes[index];const salutation=f[`customer_salutation${suffix}`]||"";
    if(!f[`customer_sex${suffix}`])f[`customer_sex${suffix}`]=/^(?:ms|mrs|mdm|puan|dati?n)/i.test(salutation)?"Female":/^(?:mr|dato|datuk|tan sri)/i.test(salutation)?"Male":"";
  }
  const contactTop=contactHeading+.022;const contactBottom=addressHeading-.018;
  const contacts=cellRows(page,.10,.303,contactTop,contactBottom).map(value=>/(?:contact|person|name)/i.test(value)?"":value).map(value=>{
    const compact=value.replace(/[^a-z]/gi,"").toLowerCase();const purchaser=(f.customer_name||"").replace(/[^a-z]/gi,"").toLowerCase();
    return compact.length>=5&&purchaser.includes(compact)?f.customer_name:value;
  });
  const phones=cellRows(page,.303,.598,contactTop,contactBottom).map(value=>value.replace(/[oO]/g,"0").replace(/[iIlL]/g,"1").replace(/[^0-9+]/g,"")).map(value=>value.replace(/\D/g,"").length>=9?value:"");
  const emails=cellRows(page,.70,.93,contactTop,contactBottom).map(value=>value.replace(/\s+/g,"")).map(value=>/^[^@\s]+@[^@\s]+\.[A-Z]{2,}$/i.test(value)?value:"");
  [contacts,phones,emails].forEach((values,columnIndex)=>values.slice(0,3).forEach((value,index)=>{
    if(!value)return;const key=["contact_person","customer_phone","customer_email"][columnIndex]+suffixes[index];f[key]=value;
  }));
  const address=cellText(page,.08,.93,addressHeading+.025,.91).replace(/\bPage\s+\d+\s+of\s+\d+\b.*$/i,"").trim();
  if(address)f.customer_address=address;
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
function parseBooking(text:string,f:Record<string,string>,pages:OcrPage[]){const names=people(after(text,["Purchaser(s)","Purchaser Name","Name of Purchaser"]));f.customer_name=names[0]||"";f.customer_name_2=names[1]||"";f.customer_name_3=names[2]||"";const ids=[...text.matchAll(/\b(\d{6}[\s-]?\d{2}[\s-]?\d{4}|[A-Z]\s*\d{8,13})\b/g)].map(x=>normalizedIdentity(x[1])).filter(Boolean);f.customer_ic=ids[0]||"";f.customer_ic_2=ids[1]||"";f.customer_ic_3=ids[2]||"";const tins=[...text.matchAll(/\b(?:TIN|Tax Identification(?: No)?)\s*[:.-]?\s*([A-Z0-9-]{8,16})/gi)].map(x=>normalizedTin(x[1])).filter(Boolean);f.customer_tin=tins[0]||"";f.customer_tin_2=tins[1]||"";f.customer_tin_3=tins[2]||"";f.unit_number=match(text,[/\b([AB]-\d{2}-(?:\d{2}|\dA|\d-?A))\b/i,/\b([AB]-\d{2}-\d{1,2})\b/i]);f.storey_number=after(text,["Storey","Floor"]);f.unit_type=after(text,["Unit Type","Type"]);f.floor_area=amount(after(text,["Floor Area","Built-up Area","Size"]));f.purchase_price=amount(after(text,["Purchase Price","Selling Price","SPA Price"]));f.car_parking_bay=after(text,["Car Parking Bay","Parking Bay","Car Park"]);f.sale_date=date(after(text,["Booking Date","Offer To Purchase Date","Date"]));f.customer_address=after(text,["Correspondence Address","Address"]);f.customer_nationality=purchaserAttribute(after(text,["Nationality"]),"nationality");f.customer_sex=purchaserAttribute(after(text,["Sex"]),"sex");f.customer_race=purchaserAttribute(after(text,["Race"]),"race");applyCoverParticulars(pages,f);applyAppendixParticulars(pages,f);for(const suffix of ["","_2","_3"]){if(/malay/i.test(f[`customer_race${suffix}`]||""))f[`bumi_status${suffix}`]="Yes";}const phone=match(text,[/(?:Mobile|Tel(?:ephone)?|Contact)\s*(?:No\.?)?\s*[:.-]?\s*(\+?6?0?1\d[\d -]{7,12})/i]);if(phone&&!f.customer_phone)f.customer_phone=phone;const email=match(text,[/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i]);if(email&&!f.customer_email)f.customer_email=email;f.salesperson_name=after(text,["Sales Personnel","Salesperson","Sales Consultant"]);f.agent_company=after(text,["Agency","Agent Company"]);f.purchaser_type=/sdn\.?\s*bhd|berhad|enterprise|company/i.test(f.customer_name)?"Company":"Individual";}
function parseFee(text:string,f:Record<string,string>){const amounts=[...text.matchAll(/\bRM\s*([0-9][0-9,]*(?:[.]\d{1,2})?)/gi)].map(x=>Number(x[1].replace(/,/g,""))).filter(x=>Number.isFinite(x)&&x>0);f.booking_fee=amounts.length?Math.max(...amounts).toFixed(2):"";f.sale_date=date(after(text,["Date","Tarikh"]))||date(text);f.payment_method=/cheque|cek|bayar/i.test(text)?"Cheque":/transfer|duitnow|ibg/i.test(text)?"Bank transfer":"";f.payment_reference=after(text,["Cheque No","Check No","Reference No","Transaction ID"])||match(text,[/\b(?:cheque|check)\s*(?:no\.?|number)?\s*[:.-]?\s*(\d{4,12})/i]);}
function parseNamecard(text:string,f:Record<string,string>){f.agent_email=match(text,[/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i]);f.agent_mobile=match(text,[/(\+?6?0?1\d[\d -]{7,12})/]);f.agent_company=after(text,["Company","Agency"]);f.agent_name=after(text,["Name"]);f.agent_designation=after(text,["Designation","Position"]);f.agent_address=after(text,["Address"]);}
function parseDirectors(text:string,f:Record<string,string>){const names=[...text.matchAll(/(?:Director|Name)\s*(?:1|2)?\s*[:.-]?\s*([A-Z][A-Z ,.'-]{3,80})/gi)].map(x=>clean(x[1]));f.director_1_name=names[0]||"";f.director_2_name=names[1]||"";const emails=[...text.matchAll(/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/gi)].map(x=>x[1]);f.director_1_email=emails[0]||"";f.director_2_email=emails[1]||"";const phones=[...text.matchAll(/(\+?6?0?1\d[\d -]{7,12})/g)].map(x=>clean(x[1]));f.director_1_mobile=phones[0]||"";f.director_2_mobile=phones[1]||"";}

export async function readDocumentInBrowser(file:File,operation:string):Promise<ReaderResult>{const names=fieldsByOperation[operation];if(!names)throw new Error("Unsupported document type.");const document=await readText(file);const sourceText=`${file.name}\n${document.text}`;const fields=Object.fromEntries(names.map(name=>[name,""]));if(operation==="extract-pop-admin")parsePop(sourceText,fields);else if(operation==="extract-namecard-admin")parseNamecard(sourceText,fields);else if(operation==="extract")parseBooking(sourceText,fields,document.pages);else if(operation==="extract-booking-fee")parseFee(sourceText,fields);else parseDirectors(sourceText,fields);return{fields,warnings:Object.values(fields).some(Boolean)?[]:["No labelled details could be read clearly. Please enter the details manually."],cached:false};}
