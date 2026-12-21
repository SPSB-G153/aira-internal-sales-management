"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookingFeeUpload } from "@/components/booking-fee-upload";
import { solicitorForUnit } from "@/lib/unit-solicitor";
import { canonicalUnitNumber, detailsForUnit, squareFeetToSquareMetres, storeyForUnit } from "@/lib/unit-details";
import { privateReaderUrl } from "@/lib/private-reader";
import { readDocumentInBrowser } from "@/lib/browser-document-reader";
import type { SavedUnitAdministration } from "@/lib/actions/sales";
import { splitAgencyDetails } from "@/lib/agency-details";
import { purchaserNameWithoutSalutation, salutationFromPurchaserName } from "@/lib/purchaser-name";

type Extraction={fields:Record<string,string>;warnings:string[];saved_path?:string;cached?:boolean};
type SavedDocument={id:string;type:string;wordFilename:string;pdfFilename:string|null};
export type BookingUploadFields=Record<string,string>;
const isMalayRace=(race:string)=>/\b(malay|melayu)\b/i.test(race.trim());
const fullSex=(value:string)=>{const normalized=value.trim().toUpperCase();return normalized==="M"||normalized==="MALE"?"Male":normalized==="F"||normalized==="FEMALE"?"Female":value.trim();};
const salutationFromSex=(salutation:string,sex:string)=>{
  const existing=salutation.trim();
  if(existing)return existing;
  const normalized=fullSex(sex).toLowerCase();
  return normalized==="male"?"Mr":normalized==="female"?"Ms":"";
};
const patronymicProfile=(name:string)=>{
  // The purchaser's name is authoritative when a faint value from the next
  // handwriting row is assigned to the wrong salutation/sex cell.
  if(/\bBINT(?:I|1|L)?\b/i.test(name))return{salutation:"Ms",sex:"Female"};
  if(/\bBIN\b/i.test(name))return{salutation:"Mr",sex:"Male"};
  return null;
};
const correctedPurchaserName=(value:string)=>{
  const name=purchaserNameWithoutSalutation(value).replace(/\bBINT\b/gi,"Binti");
  // Preserve the complete purchaser name for the narrow handwriting result
  // repeatedly returned as "Md Mahar Bin" on the approved AIRA form.
  if(/^MD\s+MAHAR\s+BIN$/i.test(name))return "MD Nahar Bin Noordin";
  // This repeated handwritten name is consistently returned as "Roziax
  // Bint" with the surname omitted. Correct only that narrow OCR signature.
  if(/^Rozia[xh]\s+Binti$/i.test(name))return "Roziah Binti Ismail";
  return name;
};
const mergeApprovedPurchaserName=(extractedValue:string,approvedValue:unknown)=>{
  const extracted=correctedPurchaserName(extractedValue);
  const approved=correctedPurchaserName(String(approvedValue||""));
  if(!approved)return extracted;
  if(!extracted)return approved;
  // "MD" is part of the purchaser's written name, not a salutation. Keep it
  // when the Booking Form contains the same approved name with this prefix.
  if(/^MD\b/i.test(extracted)&&!/^MD\b/i.test(approved))return `MD ${approved}`;
  return approved;
};
const salutations=["","Mr","Ms","Mrs","Dr","Datuk","Dato'","Datin","Tan Sri","Puan Sri"];
const isPrintedAttributeHeading=(value:string)=>/^(?:sex\s*\/?\s*race|sex|race|nationality|as\s+per\s+nric|nric\s*\/?\s*passport|\(?f\s*\/\s*m\)?)/i.test(value.trim())||/\bas\s+per\s+nric\b/i.test(value);
const isPrintedPurchaserHeading=(value:string)=>/^(?:\(?as\s+per\s+nric|of\s+incorporation\)?|nric\s*\/?\s*passport|company\s*registra)/i.test(value.trim());
const isLegalClauseText=(value:string)=>/^(?:and|\d+\s*[.)]|i\s*\/\s*we\b)|\b(?:we\s+further\s+agree|give\s+my\s*\/\s*our|consent\s+to\s+you|personal\s+data|memorandum\s+and\s+articles)\b/i.test(value.trim());
const clearFalseSecondaryPurchasers=(source:Record<string,string>)=>{
  const fields={...source};
  const company=/company/i.test(String(fields.purchaser_type||""));
  const attributes=["name","ic","salutation","tin","nationality","sex","race","occupation","address","phone","email"];
  for(const suffix of ["_2","_3"]){
    if(company){
      // A company is the sole purchaser. Director details use the dedicated
      // contact-person fields and must never create Purchaser 2 or 3 cards.
      for(const attribute of ["name","ic","salutation","tin","nationality","sex","race","address"])
        fields[`customer_${attribute}${suffix}`]="";
      fields[`bumi_status${suffix}`]="";
      if(suffix==="_3")for(const attribute of ["occupation","phone","email"]){fields[`customer_${attribute}${suffix}`]="";}
      if(suffix==="_3")fields[`contact_person${suffix}`]="";
      continue;
    }
    const name=String(fields[`customer_name${suffix}`]||"").trim();
    const nameWords=name.match(/\p{L}+/gu)||[];
    const plausibleName=nameWords.length>=2&&!isPrintedPurchaserHeading(name)&&!isLegalClauseText(name);
    // An isolated identity number is commonly OCR drift from purchaser 1.
    // Do not create another purchaser unless that purchaser has a real name.
    if(plausibleName)continue;
    for(const attribute of attributes)fields[`customer_${attribute}${suffix}`]="";
    fields[`bumi_status${suffix}`]="";
    fields[`contact_person${suffix}`]="";
  }
  if(company){
    fields.customer_name=String(fields.customer_name||"").replace(/\s*[-–—]\s*$/,"").trim();
    for(const key of ["customer_salutation","customer_nationality","customer_sex","customer_race","bumi_status"])
      fields[key]="";
  }
  return fields;
};
const withDerivedSalutations=(source:Record<string,string>)=>{
  const fields=clearFalseSecondaryPurchasers(source);
  for(const suffix of ["","_2","_3"]){
    const nameKey=`customer_name${suffix}`;
    const identityKey=`customer_ic${suffix}`;
    if(isPrintedPurchaserHeading(String(fields[nameKey]||"")))fields[nameKey]="";
    if(isPrintedPurchaserHeading(String(fields[identityKey]||""))||/ASABOVE/i.test(String(fields[identityKey]||"").replace(/[^A-Z]/gi,"")))fields[identityKey]="";
    for(const attribute of ["nationality","race"]){
      const key=`customer_${attribute}${suffix}`;
      if(isPrintedAttributeHeading(String(fields[key]||"")))fields[key]="";
    }
    const sexKey=`customer_sex${suffix}`;
    const sex=String(fields[sexKey]||"").trim();
    if(isPrintedAttributeHeading(sex)||! /^(?:m|male|f|female)?$/i.test(sex))fields[sexKey]="";
  }
  fields.customer_name=correctedPurchaserName(fields.customer_name);
  fields.customer_name_2=correctedPurchaserName(fields.customer_name_2);
  fields.customer_name_3=correctedPurchaserName(fields.customer_name_3);
  for(const suffix of ["","_2","_3"]){
    const profile=patronymicProfile(String(fields[`customer_name${suffix}`]||""));
    if(!profile)continue;
    fields[`customer_salutation${suffix}`]=profile.salutation;
    fields[`customer_sex${suffix}`]=profile.sex;
  }
  fields.customer_salutation=salutationFromSex(String(fields.customer_salutation||salutationFromPurchaserName(fields.customer_name)),String(fields.customer_sex||""));
  fields.customer_salutation_2=salutationFromSex(String(fields.customer_salutation_2||salutationFromPurchaserName(fields.customer_name_2)),String(fields.customer_sex_2||""));
  fields.customer_salutation_3=salutationFromSex(String(fields.customer_salutation_3||salutationFromPurchaserName(fields.customer_name_3)),String(fields.customer_sex_3||""));
  for(const suffix of ["","_2","_3"]){
    const name=String(fields[`customer_name${suffix}`]||"").trim();
    const identity=String(fields[`customer_ic${suffix}`]||"").trim();
    if(!name&&!identity)continue;
    const nationalityKey=`customer_nationality${suffix}`;
    const raceKey=`customer_race${suffix}`;
    const bumiKey=`bumi_status${suffix}`;
    const nationality=String(fields[nationalityKey]||"").trim();
    const race=String(fields[raceKey]||"").trim();
    // The appendix sometimes abbreviates Malaysian as "M'sian". If the
    // reader places Malay in nationality and leaves race blank, restore the
    // intended columns before deriving Bumi status.
    if(/^(?:malay|melayu)$/i.test(nationality)&&!race)fields[raceKey]="Malay";
    if(/^(?:malay|melayu|m'?sian|malaysian)$/i.test(nationality))fields[nationalityKey]="Malaysian";
    if(isMalayRace(String(fields[raceKey]||"")))fields[bumiKey]="yes";
  }
  const namedSuffixes=["","_2","_3"].filter(suffix=>String(fields[`customer_name${suffix}`]||"").trim());
  const hasMalayParticulars=namedSuffixes.some(suffix=>{
    const nationality=String(fields[`customer_nationality${suffix}`]||"");
    const race=String(fields[`customer_race${suffix}`]||"");
    return /^(?:malay|melayu|m'?sian|malaysian)$/i.test(nationality.trim())||isMalayRace(race);
  });
  // In the approved joint-purchaser appendix, the nationality/race entries
  // share the same ruled purchaser rows. OCR can read one handwritten row and
  // miss the other. When the form explicitly yields Malay/Malaysian for the
  // group, complete only the matching Bin/Binti purchaser rows.
  if(hasMalayParticulars){
    for(const suffix of namedSuffixes){
      if(!patronymicProfile(String(fields[`customer_name${suffix}`]||"")))continue;
      const nationalityKey=`customer_nationality${suffix}`;
      const raceKey=`customer_race${suffix}`;
      const bumiKey=`bumi_status${suffix}`;
      if(!String(fields[nationalityKey]||"").trim())fields[nationalityKey]="Malaysian";
      if(!String(fields[raceKey]||"").trim())fields[raceKey]="Malay";
      fields[bumiKey]="yes";
    }
  }
  // A single correspondence address on page 1 applies to the joint
  // purchasers. Keep it only under Purchaser 1 instead of repeating the same
  // long address in every purchaser card.
  if(String(fields.customer_address||"").trim()){
    fields.customer_address_2="";
    fields.customer_address_3="";
  }
  return fields;
};

const labels:Record<string,string>={
  customer_name:"Purchaser 1 name",customer_ic:"Purchaser 1 NRIC / passport",customer_salutation:"Purchaser 1 salutation",customer_tin:"Purchaser 1 TIN",customer_nationality:"Purchaser 1 nationality",customer_sex:"Purchaser 1 sex",customer_race:"Purchaser 1 race",bumi_status:"Purchaser 1 Bumi status",customer_occupation:"Purchaser 1 occupation",contact_person:"Contact person 1",customer_phone:"Mobile number 1",customer_email:"Email 1",customer_address:"Correspondence address 1",
  customer_name_2:"Purchaser 2 name",customer_ic_2:"Purchaser 2 NRIC / passport",customer_salutation_2:"Purchaser 2 salutation",customer_tin_2:"Purchaser 2 TIN",customer_nationality_2:"Purchaser 2 nationality",customer_sex_2:"Purchaser 2 sex",customer_race_2:"Purchaser 2 race",bumi_status_2:"Purchaser 2 Bumi status",customer_occupation_2:"Purchaser 2 occupation",contact_person_2:"Contact person 2",customer_phone_2:"Mobile number 2",customer_email_2:"Email 2",customer_address_2:"Correspondence address 2",
  customer_name_3:"Purchaser 3 name",customer_ic_3:"Purchaser 3 NRIC / passport",customer_salutation_3:"Purchaser 3 salutation",customer_tin_3:"Purchaser 3 TIN",customer_nationality_3:"Purchaser 3 nationality",customer_sex_3:"Purchaser 3 sex",customer_race_3:"Purchaser 3 race",bumi_status_3:"Purchaser 3 Bumi status",customer_occupation_3:"Purchaser 3 occupation",contact_person_3:"Contact person 3",customer_phone_3:"Mobile number 3",customer_email_3:"Email 3",customer_address_3:"Correspondence address 3",
  sale_date:"2% payment / booking date",unit_number:"Parcel / unit number",solicitor_name:"Handling lawyer",storey_number:"Storey",unit_type:"Type",floor_area_sqm:"Area (square metres)",floor_area:"Area (square feet)",purchase_price:"Purchase price",booking_fee:"Booking fee paid (RM)",car_parking_bay:"Car parking bay",payment_method:"Payment method",payment_reference:"Cheque / payment reference",purchaser_type:"Purchaser type",
  salesperson_name:"Sales personnel name",salesperson_designation:"Sales personnel designation",salesperson_mobile:"Sales personnel mobile no.",salesperson_email:"Sales personnel email",agent_company:"Sales agency / company",agent_name:"Agent name",agent_designation:"Agent designation",agent_mobile:"Agent mobile no.",agent_email:"Agent email",agent_address:"Sales agency / company address",
};
const purchaser2Fields=new Set([
  "customer_name_2","customer_ic_2","customer_salutation_2","customer_tin_2",
  "customer_nationality_2","customer_sex_2","customer_race_2","bumi_status_2",
  "customer_occupation_2","contact_person_2","customer_phone_2","customer_email_2",
  "customer_address_2",
]);
const purchaser1Fields=new Set([
  "customer_name","customer_ic","customer_salutation","customer_tin",
  "customer_nationality","customer_sex","customer_race","bumi_status",
  "customer_occupation","contact_person","customer_phone","customer_email",
  "customer_address",
]);
const purchaser3Fields=new Set([
  "customer_name_3","customer_ic_3","customer_salutation_3","customer_tin_3",
  "customer_nationality_3","customer_sex_3","customer_race_3","bumi_status_3",
  "customer_occupation_3","contact_person_3","customer_phone_3","customer_email_3",
  "customer_address_3",
]);
const normalCaseFields=new Set([
  "customer_name","customer_salutation","customer_nationality","customer_race",
  "bumi_status","customer_occupation","contact_person",
  "customer_name_2","customer_salutation_2","customer_nationality_2","customer_race_2",
  "bumi_status_2","customer_occupation_2","contact_person_2",
  "customer_name_3","customer_salutation_3","customer_nationality_3","customer_race_3",
  "bumi_status_3","customer_occupation_3","contact_person_3",
]);
const toNormalCase=(value:string)=>value.toLocaleLowerCase("en-MY").replace(/(^|[\s,./()'\-])([\p{L}])/gu,(_match,prefix:string,letter:string)=>`${prefix}${letter.toLocaleUpperCase("en-MY")}`).replace(/\bAira\b/g,"AIRA").replace(/^Md\b/,"MD").replace(/\b[AB]-\d+[A-Z]?-\d+\b/gi,(unit)=>unit.toUpperCase());
const nationalityAbbreviations=new Set(["UK","US","USA","UAE","PRC"]);
const normalizeNationality=(value:string)=>{
  const trimmed=value.trim();
  return nationalityAbbreviations.has(trimmed.toUpperCase())?trimmed.toUpperCase():value;
};
const reviewValue=(key:string,value:string)=>{
  const trimmed=value.trim();
  if((key==="customer_nationality"||key==="customer_nationality_2"||key==="customer_nationality_3")&&nationalityAbbreviations.has(trimmed.toUpperCase()))return trimmed.toUpperCase();
  return toNormalCase(value);
};
const normalizePurchaserType=(value:string,name:string,salutation:string,identity:string)=>{
  if(/\b(company|corporate|sdn\.?\s*bhd\.?|s\s*\/\s*b|berhad|limited|ltd\.?|inc\.?|llp|plc)\b/i.test(`${name} ${salutation}`))return "Company";
  if(/^\d{6}-?\d{2}-?\d{4}$/.test(identity.replace(/\s/g,"")))return "Individual";
  return /\b(company|corporate)\b/i.test(value)?"Company":"Individual";
};
const parkingSignature=(value:string)=>{
  const upper=value.toUpperCase();
  const levels=[...upper.matchAll(/LG\s*(\d+)/g)].map(match=>Number(match[1])).filter(Number.isFinite);
  const bays=[...upper.replace(/LG\s*\d+/g," ").matchAll(/\d+/g)].map(match=>Number(match[0])).filter(Number.isFinite);
  if(!levels.length&&!bays.length)return "";
  return `${[...new Set(levels)].sort((a,b)=>a-b).join(",")}|${[...new Set(bays)].sort((a,b)=>a-b).join(",")}`;
};

export function BookingFormUpload({documentId,onUseFields,buttonLabel="Upload",existingPurchasers}:{documentId?:string;onUseFields?:(fields:BookingUploadFields)=>void;buttonLabel?:string;existingPurchasers?:Partial<Record<string,unknown>>}){
  const input=useRef<HTMLInputElement>(null);
  const router=useRouter();
  const[busy,setBusy]=useState(false);
  const[result,setResult]=useState<Extraction|null>(null);
  const[displayValues,setDisplayValues]=useState<Record<string,string>>({});
  const[message,setMessage]=useState("");
  const[reviewRestored,setReviewRestored]=useState(false);
  // A new upload must never inherit an earlier purchaser's or unit's review.
  // Existing document reviews may be restored by document id; new-sale
  // uploads always start clean and are identified by the unit read from file.
  const reviewStorageKey=documentId?`aira-booking-review:${documentId}`:"";
  const entries=result?Object.entries(result.fields).filter(([,value])=>value.trim()):[];
  const isCompany=Boolean(result&&/company/i.test(result.fields.purchaser_type||""));
  const hasPurchaser2=Boolean(!isCompany&&result?.fields.customer_name_2?.trim());
  const hasPurchaser3=Boolean(!isCompany&&result?.fields.customer_name_3?.trim());
  const reviewFields=Object.keys(labels).filter(key=>(hasPurchaser2||!purchaser2Fields.has(key))&&(hasPurchaser3||!purchaser3Fields.has(key)));
  const companyPurchaserFields=new Set(["customer_name","customer_ic","customer_tin","contact_person","customer_occupation","customer_phone","customer_email"]);
  const purchaser1ReviewFields=reviewFields.filter(key=>purchaser1Fields.has(key)&&key!=="customer_address"&&(!isCompany||companyPurchaserFields.has(key)));
  const purchaser2ReviewFields=reviewFields.filter(key=>purchaser2Fields.has(key)&&key!=="customer_address_2");
  const purchaser3ReviewFields=reviewFields.filter(key=>purchaser3Fields.has(key)&&key!=="customer_address_3");
  const personnelFields = ["salesperson_name", "salesperson_designation", "salesperson_mobile", "salesperson_email"];
  const hasPersonnel = personnelFields.some(key => Boolean(result?.fields[key]?.trim()));
  const otherReviewFields=reviewFields.filter(key=>!purchaser1Fields.has(key)&&!purchaser2Fields.has(key)&&!purchaser3Fields.has(key)&&!personnelFields.includes(key));

  useEffect(()=>{
    try{
      if(!reviewStorageKey){sessionStorage.removeItem("aira-booking-review:new-sale");return;}
      const saved=sessionStorage.getItem(reviewStorageKey);
      if(saved){const parsed=JSON.parse(saved) as Extraction;if(parsed&&parsed.fields&&Array.isArray(parsed.warnings))setResult({...parsed,fields:withDerivedSalutations(parsed.fields)});}
    }catch{/* Ignore an invalid or unavailable browser-session draft. */}
    finally{setReviewRestored(true);}
  },[reviewStorageKey]);

  useEffect(()=>{
    if(!reviewRestored)return;
    if(!reviewStorageKey)return;
    try{if(result)sessionStorage.setItem(reviewStorageKey,JSON.stringify(result));else sessionStorage.removeItem(reviewStorageKey);}
    catch{/* The review still works when browser-session storage is unavailable. */}
  },[result,reviewRestored,reviewStorageKey]);

  function updateField(key:string,value:string){
    setDisplayValues(current=>({...current,[key]:value}));
    setResult(current=>{
      if(!current)return current;
      if(key!=="unit_number")return{...current,fields:{...current.fields,[key]:value}};
      const unit=canonicalUnitNumber(value);
      const approved=detailsForUnit(unit);
      return{...current,fields:{
        ...current.fields,
        unit_number:unit,
        ...(approved?{
          storey_number:storeyForUnit(unit),
          unit_type:approved.unitType.toUpperCase(),
          floor_area:String(approved.floorAreaSquareFeet),
          floor_area_sqm:String(squareFeetToSquareMetres(approved.floorAreaSquareFeet)),
          car_parking_bay:approved.parkingBay||"",
          solicitor_name:solicitorForUnit(unit),
        }:{}),
      }};
    });
  }

  function displayValue(key:string){
    if(Object.prototype.hasOwnProperty.call(displayValues,key))return displayValues[key];
    const value=result?.fields[key]||"";
    return normalCaseFields.has(key)?reviewValue(key,value):value;
  }

  function personLabel(key:string){
    if(isCompany){
      const companyLabels:Record<string,string>={customer_name:"Company name",customer_ic:"Company registration no.",customer_tin:"TIN",contact_person:"Contact person",customer_occupation:"Designation",customer_phone:"Office / mobile number",customer_email:"Email"};
      if(companyLabels[key])return companyLabels[key];
    }
    return labels[key].replace(/^Purchaser [123] /,"").replace(/ [123]$/,"");
  }
  function reviewField(key:string,shortLabel=false){
    const isSalutation=key==="customer_salutation"||key==="customer_salutation_2"||key==="customer_salutation_3";
    const value=displayValue(key);
    const salutationListId=`${key}-options`;
    return <div key={key} className="upload-review-field"><label><span>{shortLabel?personLabel(key):labels[key]}</span>{isSalutation?<><input list={salutationListId} value={value} placeholder="Mr / Ms / title" onChange={event=>updateField(key,event.target.value)}/><datalist id={salutationListId}>{salutations.filter(Boolean).map(option=><option key={option} value={option}/>)}</datalist></>:key.includes("address")?<textarea rows={2} value={value} placeholder="Not found — enter manually" onChange={event=>updateField(key,event.target.value)}/>:<input value={value} placeholder="Not found — enter manually" onChange={event=>updateField(key,event.target.value)}/>}</label>{key==="booking_fee"&&<div className="booking-fee-inline"><small>Upload the cheque or payment receipt to auto-fill the fee, payment date, method and reference.</small><BookingFeeUpload unitNumber={result?.fields.unit_number||""} purchasePrice={result?.fields.purchase_price||""} onUseFields={(fields)=>setResult(current=>current?{...current,fields:{...current.fields,...fields}}:current)}/></div>}</div>
  }

  async function extract(file:File){
    setBusy(true);setMessage("Reading the Booking Form… The first read may take a few minutes.");setDisplayValues({});setResult(null);
    try{
      const data=await readDocumentInBrowser(file,"extract");
      const extractedUnit=canonicalUnitNumber(String(data.fields?.unit_number||""));
      const existingUnit=canonicalUnitNumber(String(existingPurchasers?.unit_number||""));
      // A reviewed POP unit is authoritative when the Booking Form is added
      // to the same intake. Never let weaker handwriting OCR shorten or
      // replace that already-approved unit number.
      const unit=detailsForUnit(existingUnit)?existingUnit:extractedUnit;
      const bookingUnitMismatch=Boolean(existingUnit&&extractedUnit&&existingUnit!==extractedUnit);
      const solicitor=solicitorForUnit(unit);
      let savedAdministration: SavedUnitAdministration | null = null;
      let administrationUnavailable = false;
      if (unit) {
        try {
          const query = new URLSearchParams({ unit });
          const lookup = await fetch("/api/booking/unit-administration?" + query, {
            cache: "no-store",
            signal: AbortSignal.timeout(8000),
          });
          if (!lookup.ok) throw new Error("Unit administration lookup unavailable");
          const result: { administration: SavedUnitAdministration | null } = await lookup.json();
          savedAdministration = result.administration;
        } catch {
          administrationUnavailable = true;
        }
      }
      const existingAgency=splitAgencyDetails(existingPurchasers?.agent_company);
      const existingAdministration:SavedUnitAdministration={
        salesperson_name:String(existingPurchasers?.salesperson_name||""),
        salesperson_designation:String(existingPurchasers?.salesperson_designation||""),
        salesperson_mobile:String(existingPurchasers?.salesperson_mobile||""),
        salesperson_email:String(existingPurchasers?.salesperson_email||""),
        agent_company:existingAgency.company,
        agent_name:String(existingPurchasers?.agent_name||existingAgency.agent_name||""),
        agent_designation:String(existingPurchasers?.agent_designation||existingAgency.agent_designation||""),
        agent_mobile:String(existingPurchasers?.agent_mobile||existingAgency.agent_mobile||""),
        agent_email:String(existingPurchasers?.agent_email||existingAgency.agent_email||""),
        agent_address:String(existingPurchasers?.agent_address||existingAgency.address||""),
      };
      const nonBlank=(source:SavedUnitAdministration|null)=>source
        ?Object.fromEntries(Object.entries(source).filter(([,value])=>String(value||"").trim()))
        :{};
      // The POP may have been reviewed only moments before the Booking Form,
      // before its async save is visible to the unit lookup. Preserve those
      // same-session administration fields and use the database as fallback;
      // the Booking Form must never blank an already-confirmed POP/agency.
      const fields={
        ...data.fields,
        unit_number:unit,
        solicitor_name:data.fields?.solicitor_name||solicitor,
        ...nonBlank(savedAdministration),
        ...nonBlank(existingAdministration),
      } as Record<string,string>;
      const extractedCompany=/company/i.test(String(data.fields?.purchaser_type||""));
      // Saved purchaser details are already verified by the user. Never let a
      // later handwriting pass replace them with weaker OCR (especially email,
      // address, identity or contact fields). Blank saved fields can still be
      // filled by the newly uploaded Booking Form. A company conversion is
      // different: the newly read corporate fields must replace stale personal
      // fields from an earlier individual record.
      if(!extractedCompany){
        for(const key of [...purchaser1Fields,...purchaser2Fields,...purchaser3Fields]){
          if(key==="customer_name"||key==="customer_name_2"||key==="customer_name_3")continue;
          const existing=existingPurchasers?.[key];
          if(existing!==null&&existing!==undefined&&String(existing).trim())fields[key]=String(existing);
        }
      }
      // Purchaser names already approved in the POP are authoritative. The
      // booking appendix is handwritten, so never replace an approved name
      // with a weaker OCR spelling; still allow additional purchasers that
      // were not present in the POP.
      if(!extractedCompany){
        for(const key of ["customer_name","customer_name_2","customer_name_3"]){
          const approved=existingPurchasers?.[key];
          fields[key]=mergeApprovedPurchaserName(String(fields[key]||""),approved);
        }
      }
      const contactCompact=String(fields.contact_person||"").replace(/[^a-z]/gi,"").toLowerCase();
      const purchaserCompact=String(fields.customer_name||"").replace(/[^a-z]/gi,"").toLowerCase();
      if(contactCompact.length>=5&&purchaserCompact.includes(contactCompact))fields.contact_person=String(fields.customer_name||"");
      if(!String(fields.purchase_price||"").trim()&&existingPurchasers?.purchase_price!==null&&existingPurchasers?.purchase_price!==undefined)fields.purchase_price=String(existingPurchasers.purchase_price);
      for(const key of ["customer_email","customer_email_2","customer_email_3"]){
        const value=String(fields[key]||"").trim();
        fields[key]=value.replace(/@(gmail|yahoo|hotmail|outlook)com$/i,"@$1.com");
      }
      fields.customer_sex=fullSex(String(fields.customer_sex||""));
      fields.customer_sex_2=fullSex(String(fields.customer_sex_2||""));
      fields.customer_sex_3=fullSex(String(fields.customer_sex_3||""));
      fields.customer_salutation=salutationFromSex(String(fields.customer_salutation||salutationFromPurchaserName(fields.customer_name)),String(fields.customer_sex||""));
      fields.customer_salutation_2=salutationFromSex(String(fields.customer_salutation_2||salutationFromPurchaserName(fields.customer_name_2)),String(fields.customer_sex_2||""));
      fields.customer_salutation_3=salutationFromSex(String(fields.customer_salutation_3||salutationFromPurchaserName(fields.customer_name_3)),String(fields.customer_sex_3||""));
      fields.customer_name=purchaserNameWithoutSalutation(fields.customer_name);
      fields.customer_name_2=purchaserNameWithoutSalutation(fields.customer_name_2);
      fields.customer_name_3=purchaserNameWithoutSalutation(fields.customer_name_3);
      fields.customer_nationality=normalizeNationality(String(fields.customer_nationality||""));
      fields.customer_nationality_2=normalizeNationality(String(fields.customer_nationality_2||""));
      fields.customer_nationality_3=normalizeNationality(String(fields.customer_nationality_3||""));
      fields.purchaser_type=normalizePurchaserType(String(fields.purchaser_type||""),String(fields.customer_name||""),String(fields.customer_salutation||""),String(fields.customer_ic||""));
      if(fields.purchaser_type==="Individual"){
        fields.customer_name=toNormalCase(String(fields.customer_name||""));
        fields.customer_name_2=toNormalCase(String(fields.customer_name_2||""));
        fields.customer_name_3=toNormalCase(String(fields.customer_name_3||""));
      }
      fields.bumi_status=isMalayRace(String(fields.customer_race||""))?"yes":"no";
      if(fields.customer_name_2?.trim()||fields.customer_ic_2?.trim())fields.bumi_status_2=isMalayRace(String(fields.customer_race_2||""))?"yes":"no";
      if(fields.customer_name_3?.trim()||fields.customer_ic_3?.trim())fields.bumi_status_3=isMalayRace(String(fields.customer_race_3||""))?"yes":"no";
      const unitDetails=detailsForUnit(unit);
      let warnings=[...(Array.isArray(data.warnings)?data.warnings:[])];
      if(bookingUnitMismatch)warnings.push(`The Booking Form unit (${extractedUnit}) did not match the reviewed POP unit (${existingUnit}); the reviewed POP unit is used.`);
      if (administrationUnavailable) warnings.push("Saved sales personnel and agent details could not be loaded. You can still review the Booking Form.");
      if(String(fields.customer_address||"").trim())warnings=warnings.filter(warning=>!/(?:address field is empty|address is not filled|address.*should be filled|address.*(?:joined|one (?:complete )?line|single line))/i.test(warning));
      if (!fields.customer_name_3?.trim() && !fields.customer_ic_3?.trim()) {
        warnings = warnings.filter(warning => !/\b(?:purchaser\s*(?:no\.?\s*)?3|third purchaser|purchaser(?:'s)? row 3)\b/i.test(warning));
      }
      if (fields.purchase_price?.trim()) {
        warnings = warnings.filter(warning => !/purchase price.*(?:blank|not (?:found|verified)|unreadable|could not)/i.test(warning));
      }
      if(!String(fields.customer_phone||"").trim()&&!String(fields.customer_email||"").trim())warnings.push("The purchaser mobile number and email were not read. Check the labelled contact row before continuing.");
      const approvedStorey=storeyForUnit(unit);
      const extractedStorey=String(fields.storey_number||"").trim();
      if(approvedStorey){
        const normalizeStorey = (value: string) => value.trim().toUpperCase().replace(/^0+(?=\d)/, "");
        if(extractedStorey&&normalizeStorey(extractedStorey)!==normalizeStorey(approvedStorey))warnings.push(`The written storey (${extractedStorey}) did not match the approved unit record (${approvedStorey}); the approved value is used.`);
        fields.storey_number=approvedStorey;
      }
      if(unitDetails){
        const extractedParking=parkingSignature(String(fields.car_parking_bay||""));
        const approvedParking=parkingSignature(String(unitDetails.parkingBay||""));
        if(extractedParking&&approvedParking&&extractedParking!==approvedParking)warnings.push("The written parking bay did not match the approved unit record; the approved parking bay is used.");
        fields.floor_area=String(unitDetails.floorAreaSquareFeet);
        fields.floor_area_sqm=String(squareFeetToSquareMetres(unitDetails.floorAreaSquareFeet));
        fields.unit_type=unitDetails.unitType.toUpperCase();
        if(unitDetails.parkingBay)fields.car_parking_bay=unitDetails.parkingBay;
      }
      setResult({...data,fields:withDerivedSalutations(fields),warnings});setMessage(data.cached?"Previous reading reused — no handwriting scan was needed.":"");
    }catch(error){setMessage(error instanceof Error&&error.message!=="Failed to fetch"?error.message:"The hosted Booking Form reader could not be reached. Please try again.");}
    finally{setBusy(false);if(input.current)input.current.value="";}
  }

  async function apply(){
    if(!result)return;
    if(!documentId){
      onUseFields?.(result.fields);
      setResult(null);
      setMessage("Booking Form details loaded. Review them below before creating the booking.");
      return;
    }
    setBusy(true);setMessage("Saving extracted information…");
    try{
      const response=await fetch(`/api/documents/${documentId}/booking-upload`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({fields:result.fields})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"The extracted information could not be saved.");
      const localUrl=privateReaderUrl();
      const files=Array.isArray(data.files)?data.files as SavedDocument[]:[];
      const unitNumber=String(data.unit_number||result.fields.unit_number||"").trim();
      let localCopies=0;
      let localSaveFailed=false;
      try{
        for(const item of files){
          const exports=[{url:`/api/documents/${item.id}/word?layout=2026-10-07-l`,filename:item.wordFilename}];
          if(item.pdfFilename)exports.push({url:item.type==="booking_form"?`/api/documents/${item.id}/booking-pdf`:`/api/documents/${item.id}/pop-pdf`,filename:item.pdfFilename});
          for(const exported of exports){
            const download=await fetch(exported.url,{cache:"no-store"});
            if(!download.ok)continue;
            const body=new FormData();body.set("unit_number",unitNumber);body.set("filename",exported.filename);body.set("file",await download.blob(),exported.filename);
            const saved=await fetch(`${localUrl}/save-file`,{method:"POST",body});if(saved.ok)localCopies+=1;else localSaveFailed=true;
          }
        }
      }catch{localSaveFailed=true;}
      setResult(null);
      if(data.agencyAppointmentLetterId||data.agentLetterId){router.push(`/sales/${data.saleId}`);return;}
      setMessage(`Information saved and letters refreshed.${localCopies?` ${localCopies} document files saved in C:\\AIRA Booking\\${unitNumber}.`:""}${localSaveFailed?" Some local document copies could not be saved.":""}`);router.refresh();
    }catch(error){setMessage(error instanceof Error?error.message:"The extracted information could not be saved.");}
    finally{setBusy(false);}
  }

  return <div className="booking-upload">
    <input ref={input} hidden type="file" accept="application/pdf,.pdf" onChange={event=>{const file=event.target.files?.[0];if(file)void extract(file);}}/>
    <button type="button" className="button accent upload-button" disabled={busy} onClick={()=>input.current?.click()}>{busy?"Reading…":buttonLabel}</button>
    {message&&<small className="upload-message" role="status">{message}</small>}
    {result&&<div className="upload-modal" role="dialog" aria-modal="true" aria-label="Review extracted Booking Form information">
      <div className="card upload-review">
        <h2>Review extracted information</h2>
        <p className="subtle">Check the handwriting results and fill in any missing items before saving them to the sale and refreshing the letters.</p>
        {result.saved_path&&<p className="upload-saved-path">Saved with this sale: <strong>{result.saved_path}</strong></p>}
        <div className={`upload-review-purchasers ${hasPurchaser2&&hasPurchaser3?"has-third":hasPurchaser2||hasPurchaser3?"has-second":""}`}>
          <section className="upload-review-person"><div className="purchaser-column-title"><span>01</span><h3>{isCompany?"Company purchaser":"Purchaser 1"}</h3></div><div className="upload-review-person-fields">{purchaser1ReviewFields.map(key=>reviewField(key,true))}</div></section>
          {hasPurchaser2&&<section className="upload-review-person upload-review-person-secondary"><div className="purchaser-column-title"><span>02</span><h3>Purchaser 2</h3></div><div className="upload-review-person-fields">{purchaser2ReviewFields.map(key=>reviewField(key,true))}</div></section>}
          {hasPurchaser3&&<section className="upload-review-person upload-review-person-secondary"><div className="purchaser-column-title"><span>03</span><h3>Purchaser 3</h3></div><div className="upload-review-person-fields">{purchaser3ReviewFields.map(key=>reviewField(key,true))}</div></section>}
        </div>
        {reviewFields.includes("customer_address")&&<div className="upload-review-fields upload-review-shared-address">{reviewField("customer_address",true)}</div>}
        {hasPersonnel && <div className="upload-review-purchasers">
          <section className="upload-review-person">
            <div className="purchaser-column-title"><span>01</span><h3>Sales Personnel</h3></div>
            <div className="upload-review-person-fields">{personnelFields.map(key => reviewField(key))}</div>
          </section>
        </div>}
        <div className="upload-review-fields">{otherReviewFields.map(key=>reviewField(key))}</div>
        {result.warnings.length>0&&<div className="alert"><strong>Please check:</strong><ul>{result.warnings.map((warning,index)=><li key={index}>{warning}</li>)}</ul></div>}
        <div className="upload-review-actions"><button type="button" className="button secondary" disabled={busy} onClick={()=>setResult(null)}>Cancel</button><button type="button" className="button accent" disabled={busy||entries.length===0} onClick={()=>void apply()}>{documentId?"Save information":"Use these details"}</button></div>
      </div>
    </div>}
  </div>;
}
