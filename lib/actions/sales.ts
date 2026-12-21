"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createSale,getSale,getSales,updateSale } from "@/lib/data/sales";
import { buildDocumentSnapshot } from "@/lib/templates";
import { getTeamContext } from "@/lib/tenancy";
import { canonicalUnitNumber, detailsForUnit, squareFeetToSquareMetres, storeyForUnit } from "@/lib/unit-details";
import type { DocumentType,Sale } from "@/lib/types";
import { agencyDetailsForSale, approvedAgentDetailsForUnit, combineAgencyDetails, hasExternalAgent, splitAgencyDetails } from "@/lib/agency-details";
import { profileForSalesPersonnel } from "@/lib/sales-personnel";
import { hasRecordedBookingPayment, operationalSaleReference, requiresForeignConsent } from "@/lib/sale-state";
import { purchaserNameWithoutSalutation } from "@/lib/purchaser-name";
import { popApprovalFromDocuments } from "@/lib/verified-pop-approvals";

export type FormState={error?:string;fields?:Record<string,string>;fieldErrors?:Record<string,string>};
export type ConfirmState={error?:string};
export type SpaTrackerState={error?:string;saved?:boolean};
export type DeleteSaleState={error?:string};
export type PopAdminSaveState={error?:string;saved?:boolean;agentLetterId?:string;agencyAppointmentLetterId?:string};
export type UploadedPopSaveState={error?:string;saleId?:string;previewDocumentId?:string;agentLetterId?:string;agencyAppointmentLetterId?:string};
export type SavedAgentDetails={agent_company:string;agent_address:string;agent_name:string;agent_designation:string;agent_mobile:string;agent_email:string};
export type SavedSalespersonDetails={salesperson_name:string;salesperson_designation:string;salesperson_mobile:string;salesperson_email:string};
export type SavedUnitAdministration=SavedSalespersonDetails&{agent_company:string;agent_name:string;agent_designation:string;agent_mobile:string;agent_email:string;agent_address:string};
const text=(f:FormData,k:string)=>String(f.get(k)??"").trim();
const numeric=(f:FormData,k:string)=>{const v=text(f,k);return v===""?null:Number(v)};
const optionalBoolean=(f:FormData,k:string)=>{const v=text(f,k);return v==="true"?true:v==="false"?false:null};
const isMalayRace=(race:string)=>/\b(malay|melayu)\b/i.test(race.trim());
const fullSex=(value:string)=>{const normalized=value.trim().toUpperCase();return normalized==="M"||normalized==="MALE"?"Male":normalized==="F"||normalized==="FEMALE"?"Female":value.trim();};
const normalizeNationality=(value:string)=>{const trimmed=value.trim();return ["UK","US","USA","UAE","PRC"].includes(trimmed.toUpperCase())?trimmed.toUpperCase():trimmed;};
const normalizeCompany=(value:string)=>value.toUpperCase().replace(/[^A-Z0-9]/g,"");
const validAgentName=(value:string)=>{const clean=value.trim();return clean&&!/^(?:particulars?\s+of\s+company|company\s+particulars?|agent|name)$/i.test(clean)&&!/^\d+$/.test(clean)?clean:"";};
const validAgentMobile=(value:string)=>{const clean=value.trim();const digits=clean.replace(/\D/g,"");return /^(?:60)?1\d{8,10}$/.test(digits)?clean:"";};
const malaysiaDate=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const addCalendarDays=(date:string,days:number)=>{const parsed=new Date(`${date}T00:00:00Z`);parsed.setUTCDate(parsed.getUTCDate()+days);return parsed.toISOString().slice(0,10);};
const missingSalesColumn=(error:unknown)=>error instanceof Error?error.message.match(/Could not find the '([^']+)' column of 'sales'/)?.[1]??null:null;
async function updateSaleIgnoringUnavailableTrackerColumns(id:string,values:Partial<Sale>){
  const remaining={...values};
  for(let attempt=0;attempt<12;attempt+=1){
    try{return await updateSale(id,remaining);}catch(error){
      const column=missingSalesColumn(error);
      if(!column||!(column in remaining))throw error;
      delete (remaining as Record<string,unknown>)[column];
    }
  }
  throw new Error("Could not save the SPA tracker after checking the available database fields.");
}
async function removeInactiveRebateLetter(db:Awaited<ReturnType<typeof createClient>>,teamId:string,sale:Sale){
  if(Number(sale.rebate_amount||0)>0)return;
  const{error}=await db.from("documents").delete().eq("team_id",teamId).eq("sale_id",sale.id).eq("document_type","rebate_letter");
  if(error)throw error;
}
export async function findSavedAgentDetails(company:string,agentName=""):Promise<SavedAgentDetails|null>{
  const wanted=normalizeCompany(company);
  if(!wanted)return null;
  const matches=(await getSales())
    .map(sale=>({details:splitAgencyDetails(sale.agent_company),edited:Date.parse(sale.updated_at??sale.created_at)}))
    .filter(({details})=>normalizeCompany(details.company)===wanted)
    .sort((a,b)=>b.edited-a.edited);
  if(!matches.length)return null;
  const requestedName=agentName.trim().toLocaleLowerCase("en-MY");
  const exactAgent=requestedName
    ?matches.find(({details})=>details.agent_name.trim().toLocaleLowerCase("en-MY")===requestedName)?.details
    :undefined;
  const namedAgents=new Map(matches
    .filter(({details})=>Boolean(validAgentName(details.agent_name)||details.agent_email||validAgentMobile(details.agent_mobile)))
    .map(({details})=>[[details.agent_name,details.agent_email,details.agent_mobile].map(value=>value.trim().toUpperCase()).join("|"),details]));
  // An agency can have several agents. Reuse personal details only when the
  // same agent is identified (or the agency has one unambiguous contact), but
  // always reuse the agency's saved company address.
  const agent=exactAgent??(!requestedName&&namedAgents.size===1?[...namedAgents.values()][0]:null);
  const companyRecord=matches[0].details;
  const address=matches.find(({details})=>Boolean(details.address.trim()))?.details.address??"";
  const saved={
    agent_company:companyRecord.company,
    agent_address:address,
    agent_name:validAgentName(agent?.agent_name??""),
    agent_designation:agent?.agent_designation??"",
    agent_mobile:validAgentMobile(agent?.agent_mobile??""),
    agent_email:agent?.agent_email??"",
  };
  return Object.values(saved).some(value=>value.trim())?saved:null;
}
export async function findSavedSalespersonDetails(name:string):Promise<SavedSalespersonDetails|null>{
  const wanted=name.trim().toLocaleLowerCase("en-MY");
  if(!wanted)return null;
  const matches=(await getSales()).filter(sale=>sale.salesperson_name?.trim().toLocaleLowerCase("en-MY")===wanted);
  const withMobile=matches.find(sale=>Boolean(sale.salesperson_mobile?.trim()));
  const saved=withMobile??matches.find(sale=>Boolean(sale.salesperson_email?.trim()||sale.salesperson_designation?.trim()));
  if(!saved)return null;
  return{salesperson_name:saved.salesperson_name||name,salesperson_designation:saved.salesperson_designation||"",salesperson_mobile:saved.salesperson_mobile||"",salesperson_email:saved.salesperson_email||""};
}

export async function findSavedUnitAdministration(unitNumber:string):Promise<SavedUnitAdministration|null>{
  const normalized=(value:string|null|undefined)=>String(value||"").replace(/[^a-z0-9]/gi,"").toUpperCase();
  const wanted=normalized(unitNumber);if(!wanted)return null;
  const sale=(await getSales()).find(item=>normalized(item.unit_number)===wanted);if(!sale)return null;
  const staff=profileForSalesPersonnel(sale.salesperson_name||"");
  const agency=agencyDetailsForSale(sale);
  return{
    salesperson_name:staff?.name||sale.salesperson_name||"",
    salesperson_designation:staff?.designation||sale.salesperson_designation||"",
    salesperson_mobile:staff?.mobile||sale.salesperson_mobile||"",
    salesperson_email:staff?.email||sale.salesperson_email||"",
    agent_company:agency.company||"",agent_name:agency.agent_name||"",agent_designation:agency.agent_designation||"",
    agent_mobile:agency.agent_mobile||"",agent_email:agency.agent_email||"",agent_address:agency.address||"",
  };
}
export async function saveSale(_:FormState,form:FormData):Promise<FormState>{
  const fields=Object.fromEntries([...form.entries()].map(([k,v])=>[k,String(v)]));
  const entryMode=text(form,"entry_mode")==="pop"?"pop":"booking";
  const bookingSource=text(form,"booking_source")==="uploaded"?"uploaded":"manual";
  const requestedSaveIntent=text(form,"save_intent");
  const uploadAnother=requestedSaveIntent==="final_and_new";
  const uploadedBookingFee=numeric(form,"booking_fee");
  // A booking may be confirmed before the purchaser gives the green light
  // and supplies the 2% payment. The receipt can be added later; until then
  // the amount, payment date, method and reference remain blank.
  const saveIntent=requestedSaveIntent==="draft"?"draft":"final";
  const fieldErrors:Record<string,string>={}; if(!text(form,"customer_name"))fieldErrors.customer_name="Customer name is required.";if(!text(form,"project_name"))fieldErrors.project_name="Project is required.";const price=numeric(form,"purchase_price");if(!price||price<=0)fieldErrors.purchase_price="Enter a purchase price greater than zero.";
  const email=text(form,"customer_email");if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fieldErrors.customer_email="Enter a valid email address.";
  for(const key of ["floor_area","floor_area_sqm","rebate_amount","quoted_id_net_selling_price","approved_selling_price","additional_revenue","repeat_buyer_discount"]){const value=numeric(form,key);if(value!=null&&value<0)fieldErrors[key]="Enter zero or a positive amount."}
  if(entryMode==="pop"){
    const approved=numeric(form,"approved_selling_price");
    const additional=numeric(form,"additional_revenue")??0;
    const discount=numeric(form,"repeat_buyer_discount")??0;
    if(approved!=null&&price!=null&&Math.abs((approved-discount+additional)-price)>0.01){
      fieldErrors.purchase_price="Purchase Price / SPA Price must equal Approved Selling Price minus Repeat Buyer Discount plus Additional Revenue.";
    }
  }
  if(Object.keys(fieldErrors).length)return{fields,fieldErrors};
  const bookingFee=uploadedBookingFee;
  const purchaserType:"company"|"individual"=text(form,"purchaser_type")==="company"?"company":"individual";
  const paymentMethodValue=text(form,"payment_method");
  const paymentMethod:"cheque"|"bank_transfer"|"cash"|null=paymentMethodValue==="cheque"||paymentMethodValue==="bank_transfer"||paymentMethodValue==="cash"?paymentMethodValue:null;
  const status=entryMode==="pop"?"draft" as const:saveIntent==="draft"?"booking_draft" as const:"confirmed" as const;
  const values={sale_reference:text(form,"sale_reference")||`S-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`,customer_name:text(form,"customer_name"),customer_ic:text(form,"customer_ic")||null,purchaser_type:purchaserType,customer_name_2:text(form,"customer_name_2")||null,customer_ic_2:text(form,"customer_ic_2")||null,customer_salutation_2:text(form,"customer_salutation_2")||null,customer_tin_2:text(form,"customer_tin_2")||null,customer_nationality_2:text(form,"customer_nationality_2")||null,customer_sex_2:text(form,"customer_sex_2")||null,customer_race_2:text(form,"customer_race_2")||null,bumi_status_2:optionalBoolean(form,"bumi_status_2"),customer_occupation_2:text(form,"customer_occupation_2")||null,contact_person_2:text(form,"contact_person_2")||null,customer_address_2:text(form,"customer_address_2")||null,customer_phone_2:text(form,"customer_phone_2")||null,customer_email_2:text(form,"customer_email_2")||null,customer_salutation:text(form,"customer_salutation")||null,customer_tin:text(form,"customer_tin")||null,customer_nationality:text(form,"customer_nationality")||null,customer_sex:text(form,"customer_sex")||null,customer_race:text(form,"customer_race")||null,bumi_status:optionalBoolean(form,"bumi_status"),customer_occupation:text(form,"customer_occupation")||null,contact_person:text(form,"contact_person")||null,customer_address:text(form,"customer_address")||null,customer_phone:text(form,"customer_phone")||null,customer_email:text(form,"customer_email")||null,project_name:text(form,"project_name"),unit_number:text(form,"unit_number")||null,storey_number:text(form,"storey_number")||null,unit_type:text(form,"unit_type")||null,floor_area:numeric(form,"floor_area"),floor_area_sqm:numeric(form,"floor_area_sqm"),car_parking_bay:text(form,"car_parking_bay")||null,purchase_price:price!,booking_fee:bookingFee,rebate_amount:numeric(form,"rebate_amount"),quoted_id_net_selling_price:numeric(form,"quoted_id_net_selling_price"),approved_selling_price:numeric(form,"approved_selling_price"),additional_revenue:numeric(form,"additional_revenue"),repeat_buyer_discount:numeric(form,"repeat_buyer_discount"),pop_introduction_agent:text(form,"pop_introduction_agent")||null,pop_introduction_spsb:text(form,"pop_introduction_spsb")||null,pop_assisting_member_2:text(form,"pop_assisting_member_2")||null,payment_method:paymentMethod,payment_reference:text(form,"payment_reference")||null,salesperson_name:text(form,"salesperson_name")||null,salesperson_designation:text(form,"salesperson_designation")||null,salesperson_mobile:text(form,"salesperson_mobile")||null,salesperson_email:text(form,"salesperson_email")||null,agent_company:combineAgencyDetails(text(form,"agent_company"),text(form,"agent_address"))||null,solicitor_name:text(form,"solicitor_name")||null,sale_date:text(form,"sale_date")||null,authorised_signatory_name:text(form,"authorised_signatory_name")||null,authorised_signatory_position:text(form,"authorised_signatory_position")||null,pop_proposal_note:text(form,"pop_proposal_note")||null,pop_conditions_note:text(form,"pop_conditions_note")||null,pop_recommendation_note:text(form,"pop_recommendation_note")||null,pop_feasibility_note:text(form,"pop_feasibility_note")||null,pop_comments_note:text(form,"pop_comments_note")||null,status};
  const third=values as typeof values&Pick<Sale,"customer_name_3"|"customer_ic_3"|"customer_salutation_3"|"customer_tin_3"|"customer_nationality_3"|"customer_sex_3"|"customer_race_3"|"bumi_status_3"|"customer_occupation_3"|"contact_person_3"|"customer_address_3"|"customer_phone_3"|"customer_email_3">;
  Object.assign(third,{customer_name_3:text(form,"customer_name_3")||null,customer_ic_3:text(form,"customer_ic_3")||null,customer_salutation_3:text(form,"customer_salutation_3")||null,customer_tin_3:text(form,"customer_tin_3")||null,customer_nationality_3:text(form,"customer_nationality_3")||null,customer_sex_3:text(form,"customer_sex_3")||null,customer_race_3:text(form,"customer_race_3")||null,bumi_status_3:optionalBoolean(form,"bumi_status_3"),customer_occupation_3:text(form,"customer_occupation_3")||null,contact_person_3:text(form,"contact_person_3")||null,customer_address_3:text(form,"customer_address_3")||null,customer_phone_3:text(form,"customer_phone_3")||null,customer_email_3:text(form,"customer_email_3")||null});
  if(purchaserType==="company"){
    Object.assign(values,{customer_salutation:null,customer_nationality:null,customer_sex:null,customer_race:null,bumi_status:null,customer_occupation:values.contact_person?values.customer_occupation:null});
    Object.assign(values,{customer_name_2:null,customer_ic_2:null,customer_salutation_2:null,customer_tin_2:null,customer_nationality_2:null,customer_sex_2:null,customer_race_2:null,bumi_status_2:null,customer_occupation_2:null,contact_person_2:null,customer_phone_2:null,customer_email_2:null,customer_address_2:null});
    Object.assign(third,{customer_name_3:null,customer_ic_3:null,customer_salutation_3:null,customer_tin_3:null,customer_nationality_3:null,customer_sex_3:null,customer_race_3:null,bumi_status_3:null,customer_occupation_3:null,contact_person_3:null,customer_address_3:null,customer_phone_3:null,customer_email_3:null});
  }
  values.customer_name=purchaserNameWithoutSalutation(values.customer_name);
  values.customer_name_2=purchaserNameWithoutSalutation(values.customer_name_2)||null;
  third.customer_name_3=purchaserNameWithoutSalutation(third.customer_name_3)||null;
  if(values.unit_number)values.unit_number=canonicalUnitNumber(values.unit_number);
  values.agent_company=combineAgencyDetails(text(form,"agent_company"),text(form,"agent_address"),text(form,"agent_name"),text(form,"agent_designation"),text(form,"agent_mobile"),text(form,"agent_email"))||null;
  if(values.unit_type)values.unit_type=values.unit_type.toUpperCase();
  const approvedStorey=storeyForUnit(values.unit_number||"");if(approvedStorey)values.storey_number=approvedStorey;
  const unitDetails=detailsForUnit(values.unit_number||"");if(unitDetails){values.floor_area=unitDetails.floorAreaSquareFeet;values.floor_area_sqm=squareFeetToSquareMetres(unitDetails.floorAreaSquareFeet);values.unit_type=unitDetails.unitType.toUpperCase();if(unitDetails.parkingBay)values.car_parking_bay=unitDetails.parkingBay;}
  values.bumi_status=isMalayRace(values.customer_race||"");if(values.customer_name_2||values.customer_ic_2)values.bumi_status_2=isMalayRace(values.customer_race_2||"");
  if(third.customer_name_3||third.customer_ic_3)third.bumi_status_3=isMalayRace(third.customer_race_3||"");
  values.customer_sex=fullSex(values.customer_sex||"")||null;if(values.customer_name_2||values.customer_ic_2)values.customer_sex_2=fullSex(values.customer_sex_2||"")||null;
  if(third.customer_name_3||third.customer_ic_3)third.customer_sex_3=fullSex(third.customer_sex_3||"")||null;
  values.customer_nationality=normalizeNationality(values.customer_nationality||"")||null;if(values.customer_name_2||values.customer_ic_2)values.customer_nationality_2=normalizeNationality(values.customer_nationality_2||"")||null;
  if(third.customer_name_3||third.customer_ic_3)third.customer_nationality_3=normalizeNationality(third.customer_nationality_3||"")||null;
  let sale:Sale;
  let agentLetterId:string|null=null;
  try{
    let id=text(form,"id");
    if(!id&&entryMode==="booking"&&values.unit_number){
      const normalizedUnit=values.unit_number.trim().toUpperCase();
      const linkedPop=(await getSales(values.unit_number)).find(candidate=>
        candidate.unit_number?.trim().toUpperCase()===normalizedUnit&&
        (candidate.status==="draft"||candidate.status==="booking_draft")
      );
      if(linkedPop){
        id=linkedPop.id;
        if(!text(form,"sale_reference"))values.sale_reference=linkedPop.sale_reference;
        if(!values.agent_company)values.agent_company=linkedPop.agent_company;
        for(const key of ["approved_selling_price","additional_revenue","repeat_buyer_discount","pop_introduction_agent","pop_introduction_spsb","pop_assisting_member_2","pop_proposal_note","pop_conditions_note","pop_recommendation_note","pop_feasibility_note","pop_comments_note"] as const){
          if(values[key]==null||values[key]==="")values[key]=linkedPop[key] as never;
        }
      }
    }
    const previousSale=id?await getSale(id):null;
    const companyConversion=previousSale?.purchaser_type==="individual"&&values.purchaser_type==="company";
    if(companyConversion&&previousSale){
      // An Individual -> Company amendment is not a new sale. Preserve the
      // collected 2% payment and all existing administration/agent data.
      Object.assign(values,{
        sale_reference:previousSale.sale_reference,
        sale_date:previousSale.sale_date,
        booking_fee:previousSale.booking_fee,
        payment_method:previousSale.payment_method,
        payment_reference:previousSale.payment_reference,
        salesperson_name:previousSale.salesperson_name,
        salesperson_designation:previousSale.salesperson_designation,
        salesperson_mobile:previousSale.salesperson_mobile,
        salesperson_email:previousSale.salesperson_email,
        pop_assisting_member_2:previousSale.pop_assisting_member_2,
        agent_company:previousSale.agent_company,
        solicitor_name:previousSale.solicitor_name,
      });
    }
    values.sale_reference=operationalSaleReference(values)||values.sale_reference;
    sale=id?await updateSale(id,values):await createSale(values);
    const db=await createClient();
    const{team}=await getTeamContext();
    const{data:{user}}=await db.auth.getUser();
    const generated_at=new Date().toISOString();
    const{data:existingDocuments,error:existingDocumentsError}=await db.from("documents").select("document_type,generated_at").eq("team_id",team.id).eq("sale_id",sale.id);
    if(existingDocumentsError)throw existingDocumentsError;
    const generationDateFor=(documentType:DocumentType)=>existingDocuments?.find(document=>document.document_type===documentType)?.generated_at||generated_at;
    if(sale.status==="draft"){
      const types:DocumentType[]=["pre_booking_form"];
      if(hasExternalAgent(sale))types.push("agency_appointment_letter","agent_commission_letter");
      const rows=types.map(document_type=>({team_id:team.id,user_id:user?.id??null,sale_id:sale.id,document_type,content:buildDocumentSnapshot(sale,document_type),status:"generated",generated_at:generationDateFor(document_type)}));
      const{error}=await db.from("documents").upsert(rows,{onConflict:"sale_id,document_type"});if(error)throw error;
    }else if(sale.status==="booking_draft"){
      const types:DocumentType[]=[];
      if(bookingSource==="manual")types.push("booking_form");
      if(hasExternalAgent(sale))types.push("agency_appointment_letter","agent_commission_letter");
      if(types.length){
        const rows=types.map(document_type=>({team_id:team.id,user_id:user?.id??null,sale_id:sale.id,document_type,content:{...buildDocumentSnapshot(sale,document_type),...(document_type==="booking_form"?{booking_source:"manual"}:{})},status:document_type==="booking_form"?"pending":"generated",generated_at:generationDateFor(document_type)}));
        const{error}=await db.from("documents").upsert(rows,{onConflict:"sale_id,document_type"});if(error)throw error;
      }
    }else{
      const types:DocumentType[]=[];
      if(hasRecordedBookingPayment(sale))types.push("acceptance_letter");
      if(!companyConversion){
        if(hasExternalAgent(sale))types.push("agency_appointment_letter","agent_commission_letter");
        if(bookingSource==="manual")types.unshift("booking_form");
        if(sale.rebate_amount&&sale.rebate_amount>0)types.push("rebate_letter");
        if(sale.inventory_required)types.push("inventory_confirmation_letter");
      }
      const rows=types.map(document_type=>({team_id:team.id,user_id:user?.id??null,sale_id:sale.id,document_type,content:{...buildDocumentSnapshot(sale,document_type),...(document_type==="booking_form"?{booking_source:"manual"}:{})},status:"generated",generated_at:generationDateFor(document_type)}));
      const{error}=await db.from("documents").upsert(rows,{onConflict:"sale_id,document_type"});if(error)throw error;
    }
    await removeInactiveRebateLetter(db,team.id,sale);
    if(hasExternalAgent(sale)){
      const{data:agentLetter,error:agentLetterError}=await db.from("documents").select("id").eq("team_id",team.id).eq("sale_id",sale.id).eq("document_type","agent_commission_letter").maybeSingle();
      if(agentLetterError)throw agentLetterError;
      agentLetterId=agentLetter?.id??null;
    }
  }catch(e){return{error:e instanceof Error?e.message:"Failed to save sale.",fields}}
  revalidatePath("/sales");revalidatePath("/documents");revalidatePath("/dashboard");redirect(uploadAnother?"/sales/new":`/sales/${sale.id}`);
}
export async function savePopAdminDetails(id:string,fields:Record<string,string>):Promise<PopAdminSaveState>{
  try{
    const sale=await getSale(id);
    const existingAgency=splitAgencyDetails(sale.agent_company);
    const clean=(key:string)=>String(fields[key]??"").trim();
    const company=clean("agent_company")||existingAgency.company;
    const address=clean("agent_address")||existingAgency.address;
    const agentName=clean("agent_name")||existingAgency.agent_name;
    const agentDesignation=clean("agent_designation")||existingAgency.agent_designation;
    const agentMobile=clean("agent_mobile")||existingAgency.agent_mobile;
    const agentEmail=clean("agent_email")||existingAgency.agent_email;
    const values:Partial<Sale>={};
    const allowed=["sale_reference","customer_name","customer_name_2","customer_name_3","unit_type","salesperson_name","pop_assisting_member_2","salesperson_designation","salesperson_mobile","salesperson_email","sale_date"] as const;
    for(const key of allowed){const value=clean(key);if(value)values[key]=value;}
    values.pop_assisting_member_2=clean("pop_assisting_member_2")||null;
    for(const key of ["floor_area","purchase_price","approved_selling_price","additional_revenue","repeat_buyer_discount","rebate_amount"] as const){const raw=clean(key);if(!raw)continue;const value=Number(raw.replace(/[^0-9.-]/g,""));if(Number.isFinite(value)&&value>=0)values[key]=value;}
    if(values.unit_type)values.unit_type=values.unit_type.toUpperCase();
    const unitDetails=detailsForUnit(sale.unit_number||clean("unit_number"));if(unitDetails){values.floor_area=unitDetails.floorAreaSquareFeet;values.floor_area_sqm=squareFeetToSquareMetres(unitDetails.floorAreaSquareFeet);values.unit_type=unitDetails.unitType.toUpperCase();if(unitDetails.parkingBay)values.car_parking_bay=unitDetails.parkingBay;}
    if(company||address)values.agent_company=combineAgencyDetails(company,address,agentName,agentDesignation,agentMobile,agentEmail)||null;
    const updated=await updateSale(id,values);
    const db=await createClient();
    const[{team},{data:{user}}]=await Promise.all([getTeamContext(),db.auth.getUser()]);
    const{data:documents,error:documentsError}=await db.from("documents").select("id,document_type,status,generated_at,content").eq("team_id",team.id).eq("sale_id",id);
    if(documentsError)throw documentsError;
    {
      const rows=(documents??[]).map(document=>({
        team_id:team.id,user_id:user?.id??null,sale_id:id,
        document_type:document.document_type,
        content:{...document.content,...buildDocumentSnapshot(updated,document.document_type as DocumentType)},
        status:document.status,generated_at:document.generated_at,
      }));
      if(hasExternalAgent(updated))for(const document_type of ["agency_appointment_letter","agent_commission_letter"] as const)if(!(documents??[]).some(document=>document.document_type===document_type))rows.push({team_id:team.id,user_id:user?.id??null,sale_id:id,document_type,content:buildDocumentSnapshot(updated,document_type),status:"generated",generated_at:new Date().toISOString()});
      if(rows.length){const{error}=await db.from("documents").upsert(rows,{onConflict:"sale_id,document_type"});if(error)throw error;}
    }
    await removeInactiveRebateLetter(db,team.id,updated);
    await saveSignedPopDate(db,team.id,user?.id??null,id,clean("pop_approval_date"),clean("sale_date"));
    const{data:agentLetters,error:agentLetterError}=hasExternalAgent(updated)?await db.from("documents").select("id,document_type").eq("team_id",team.id).eq("sale_id",id).in("document_type",["agency_appointment_letter","agent_commission_letter"]):{data:null,error:null};
    if(agentLetterError)throw agentLetterError;
    revalidatePath(`/sales/${id}`);revalidatePath(`/sales/${id}/edit`);revalidatePath("/documents");revalidatePath("/dashboard");
    return{saved:true,agentLetterId:agentLetters?.find(item=>item.document_type==="agent_commission_letter")?.id,agencyAppointmentLetterId:agentLetters?.find(item=>item.document_type==="agency_appointment_letter")?.id};
  }catch(error){return{error:error instanceof Error?error.message:"Could not save the POP administration details."};}
}
export async function saveUploadedPopDetails(fields:Record<string,string>):Promise<UploadedPopSaveState>{
  try{
    const clean=(key:string)=>String(fields[key]??"").trim();
    const unit=canonicalUnitNumber(clean("unit_number"));const customer=purchaserNameWithoutSalutation(clean("customer_name"));const parsedPrice=Number(clean("purchase_price").replace(/[^0-9.-]/g,""));const price=Number.isFinite(parsedPrice)&&parsedPrice>0?parsedPrice:0;
    if(!unit)return{error:"The unit number could not be read from the uploaded POP. Please enter it in the extracted-details review."};
    const approvedAgent=approvedAgentDetailsForUnit(unit);const company=approvedAgent?.agent_company||clean("agent_company");const agentDetails=combineAgencyDetails(company,approvedAgent?.agent_address||clean("agent_address"),approvedAgent?.agent_name||clean("agent_name"),approvedAgent?.agent_designation||clean("agent_designation"),approvedAgent?approvedAgent.agent_mobile:clean("agent_mobile"),approvedAgent?approvedAgent.agent_email:clean("agent_email"))||null;
    // Keep the post-extraction save fast: use one database session and look up
    // only the unit being uploaded.  getSales(unit) fetched and sorted the full
    // matching sale payload before doing another connection for the write.
    const db=await createClient();
    const[{team},{data:{user}}]=await Promise.all([getTeamContext(),db.auth.getUser()]);
    const{data:existingRow,error:existingError}=await db.from("sales").select("*").eq("team_id",team.id).eq("unit_number",unit).order("created_at",{ascending:false}).limit(1).maybeSingle();
    if(existingError)throw existingError;
    const existing=(existingRow as Sale|null)??undefined;
    const popPurchaserType=clean("purchaser_type");
    const rawSaleDate=clean("sale_date");
    const normalizedSaleDate=/^\d{4}-\d{2}-\d{2}$/.test(rawSaleDate)
      ?rawSaleDate
      :rawSaleDate.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/)
        ?rawSaleDate.replace(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/,(_,day,month,year)=>`${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`)
        :null;
    const numberOrExisting=(key:keyof Sale)=>{const raw=clean(String(key));if(!raw)return(existing?.[key] as number|null|undefined)??null;const parsed=Number(raw.replace(/[^0-9.-]/g,""));return Number.isFinite(parsed)&&parsed>=0?parsed:(existing?.[key] as number|null|undefined)??null;};
    const values:Partial<Sale>={sale_reference:clean("sale_reference")||existing?.sale_reference||`S-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`,customer_name:customer||existing?.customer_name||"Purchaser pending",customer_name_2:purchaserNameWithoutSalutation(clean("customer_name_2"))||existing?.customer_name_2||null,purchaser_type:popPurchaserType?(popPurchaserType.toLowerCase().includes("company")?"company":"individual"):(existing?.purchaser_type||"individual"),project_name:clean("project_name")||existing?.project_name||"Aira Residence",unit_number:unit,unit_type:(clean("unit_type")||existing?.unit_type||"").toUpperCase()||null,floor_area:numberOrExisting("floor_area"),purchase_price:price||existing?.purchase_price||0,approved_selling_price:numberOrExisting("approved_selling_price"),additional_revenue:numberOrExisting("additional_revenue"),repeat_buyer_discount:numberOrExisting("repeat_buyer_discount"),rebate_amount:numberOrExisting("rebate_amount"),status:existing?.status||"draft",sale_date:normalizedSaleDate||existing?.sale_date||null,salesperson_name:clean("salesperson_name")||existing?.salesperson_name||null,salesperson_designation:clean("salesperson_designation")||existing?.salesperson_designation||null,salesperson_mobile:clean("salesperson_mobile")||existing?.salesperson_mobile||null,salesperson_email:clean("salesperson_email")||existing?.salesperson_email||null,agent_company:agentDetails||existing?.agent_company||null,solicitor_name:clean("solicitor_name")||existing?.solicitor_name||null,authorised_signatory_name:clean("authorised_signatory_name")||existing?.authorised_signatory_name||null,authorised_signatory_position:clean("authorised_signatory_position")||existing?.authorised_signatory_position||null};
    values.customer_name_3=purchaserNameWithoutSalutation(clean("customer_name_3"))||existing?.customer_name_3||null;
    if(values.purchaser_type==="company"){
      values.customer_name_2=null;
      values.customer_name_3=null;
    }
    const secondAssistingMember=clean("pop_assisting_member_2");values.pop_assisting_member_2=secondAssistingMember||null;
    const unitDetails=detailsForUnit(unit);if(unitDetails){values.floor_area=unitDetails.floorAreaSquareFeet;values.floor_area_sqm=squareFeetToSquareMetres(unitDetails.floorAreaSquareFeet);values.unit_type=unitDetails.unitType.toUpperCase();if(unitDetails.parkingBay)values.car_parking_bay=unitDetails.parkingBay;}
    const saleWrite=existing
      ?db.from("sales").update(values).eq("team_id",team.id).eq("id",existing.id).select("*").single()
      :db.from("sales").insert({...values,team_id:team.id,user_id:user?.id??null}).select("*").single();
    const{data:saleRow,error:saleError}=await saleWrite;if(saleError)throw saleError;
    const preliminarySale=saleRow as Sale;
    const approvedReference=operationalSaleReference(preliminarySale);
    const sale=approvedReference&&preliminarySale.sale_reference!==approvedReference
      ?await updateSale(preliminarySale.id,{sale_reference:approvedReference})
      :preliminarySale;
    await saveSignedPopDate(db,team.id,user?.id??null,sale.id,clean("pop_approval_date"),clean("sale_date"));
    revalidatePath(`/sales/${sale.id}`);revalidatePath("/sales");revalidatePath("/documents");revalidatePath("/dashboard");
    return{saleId:sale.id};
  }catch(error){
    console.error("Uploaded POP save failed",error);
    const databaseError=error&&typeof error==="object"?error as {message?:unknown;details?:unknown;hint?:unknown;code?:unknown}:null;
    const message=error instanceof Error?error.message:typeof databaseError?.message==="string"?databaseError.message:"The uploaded POP could not be saved.";
    const details=typeof databaseError?.details==="string"&&databaseError.details!==message?` ${databaseError.details}`:"";
    const hint=typeof databaseError?.hint==="string"&&databaseError.hint?` ${databaseError.hint}`:"";
    return{error:`${message}${details}${hint}`.trim()};
  }
}

export async function findExistingPopSaleByPrice(priceInput:string):Promise<Record<string,string>|null>{
  const price=Number(String(priceInput||"").replace(/[^0-9.-]/g,""));
  if(!Number.isFinite(price)||price<=0)return null;
  const db=await createClient();const{team}=await getTeamContext();
  const{data,error}=await db.from("sales")
    .select("id,unit_number,unit_type,floor_area,purchase_price,sale_date,sale_reference,agent_company")
    .eq("team_id",team.id).eq("purchase_price",price).not("unit_number","is",null)
    .order("created_at",{ascending:false}).limit(2);
  if(error||!data||data.length!==1)return null;
  const sale=data[0];
  const{data:popDocument}=await db.from("documents").select("content").eq("team_id",team.id).eq("sale_id",sale.id).eq("document_type","pre_booking_form").maybeSingle();
  const content=(popDocument?.content||{}) as Record<string,unknown>;
  const agency=splitAgencyDetails(sale.agent_company);
  return{
    unit_number:String(sale.unit_number||""),unit_type:String(sale.unit_type||""),
    floor_area:sale.floor_area==null?"":String(sale.floor_area),purchase_price:String(sale.purchase_price||price),
    sale_date:String(sale.sale_date||""),sale_reference:String(sale.sale_reference||""),
    agent_company:agency.company,agent_address:agency.address,agent_name:validAgentName(agency.agent_name),
    agent_designation:agency.agent_designation,agent_mobile:validAgentMobile(agency.agent_mobile),agent_email:agency.agent_email,
    pop_approval_date:String(popApprovalFromDocuments([{document_type:"pre_booking_form",content}],sale.unit_number).approvedAt||""),
  };
}

async function saveSignedPopDate(db: Awaited<ReturnType<typeof createClient>>, teamId: string, userId: string | null, saleId: string, input: string, proposalInput = "") {
  const iso = input.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const local = input.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/);
  let date = iso?.[0];
  if (local) {
    const [,day,month,year] = local;
    date = (year.length === 2 ? "20" + year : year) + "-" + month.padStart(2,"0") + "-" + day.padStart(2,"0");
  }
  if (!date) return;
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0,10) !== date) return;

  const proposalIso = proposalInput.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const proposalLocal = proposalInput.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{2}|\d{4})$/);
  let proposalDate = proposalIso?.[0];
  if (proposalLocal) {
    const [,day,month,year] = proposalLocal;
    proposalDate = (year.length === 2 ? "20" + year : year) + "-" + month.padStart(2,"0") + "-" + day.padStart(2,"0");
  }
  // The source POP stays in the private reader. Store its two signed dates
  // separately so the later Booking Form date cannot overwrite the POP date.
  const {error} = await db.from("documents").upsert({
    team_id: teamId, user_id: userId, sale_id: saleId,
    document_type: "pre_booking_form", status: "pending", generated_at: null,
    content: {verified_pop_approval_date: date, ...(proposalDate?{verified_pop_proposal_date:proposalDate}:{}), uploaded_pop_metadata: true},
  }, {onConflict:"sale_id,document_type"});
  if (error) throw error;
}
export async function saveUploadedPopDetailsAndContinue(fields:Record<string,string>):Promise<UploadedPopSaveState>{
  const saved=await saveUploadedPopDetails(fields);
  if(saved.saleId)redirect(`/sales/new/booking?continue=${encodeURIComponent(saved.saleId)}#booking-form-upload`);
  return saved;
}
export async function continueUploadedPopDetails(_:UploadedPopSaveState,form:FormData):Promise<UploadedPopSaveState>{
  const raw=String(form.get("reviewed_pop_fields")??"");
  let fields:Record<string,string>;
  try{fields=JSON.parse(raw) as Record<string,string>;}catch{return{error:"The reviewed POP details could not be submitted. Please reopen the POP and try again."};}
  return saveUploadedPopDetailsAndContinue(fields);
}
export async function prepareUploadedPopDocuments(saleId:string):Promise<void>{
  try{
    const sale=await getSale(saleId);const db=await createClient();const[{team},{data:{user}}]=await Promise.all([getTeamContext(),db.auth.getUser()]);
    const types:DocumentType[]=hasExternalAgent(sale)?["agency_appointment_letter","agent_commission_letter"]:[];
    const generated_at=new Date().toISOString();
    const rows=types.map(document_type=>({team_id:team.id,user_id:user?.id??null,sale_id:sale.id,document_type,content:buildDocumentSnapshot(sale,document_type),status:"generated",generated_at}));
    const [letterResult,sourceResult]=await Promise.all([
      rows.length?db.from("documents").upsert(rows,{onConflict:"sale_id,document_type"}):Promise.resolve({error:null}),
      db.from("documents").delete().eq("team_id",team.id).eq("sale_id",sale.id).eq("document_type","pre_booking_form").is("content->>uploaded_pop_metadata",null),
    ]);
    if(letterResult.error)throw letterResult.error;if(sourceResult.error)throw sourceResult.error;
    revalidatePath(`/sales/${sale.id}`);revalidatePath("/documents");
  }catch(error){console.error("Could not prepare uploaded POP documents",error);}
}
export async function confirmSale(id:string,_:ConfirmState,__form:FormData):Promise<ConfirmState>{
  try {
    const sale=await getSale(id); const db=await createClient(); const [{team},{data:{user}}]=await Promise.all([getTeamContext(),db.auth.getUser()]);
    const{data:manualBooking}=await db.from("documents").select("content").eq("team_id",team.id).eq("sale_id",id).eq("document_type","booking_form").maybeSingle();
    const types:DocumentType[]=[];
    if(hasRecordedBookingPayment(sale))types.push("acceptance_letter");
    if(hasExternalAgent(sale))types.push("agency_appointment_letter","agent_commission_letter");
    if(manualBooking?.content?.booking_source==="manual")types.unshift("booking_form");
    if(sale.rebate_amount&&sale.rebate_amount>0)types.push("rebate_letter");
    if(sale.inventory_required)types.push("inventory_confirmation_letter");
    const{data:existingDocuments,error:existingDocumentsError}=await db.from("documents").select("document_type,generated_at").eq("team_id",team.id).eq("sale_id",id);if(existingDocumentsError)throw existingDocumentsError;
    const generatedAt=new Date().toISOString();
    const rows=types.map(document_type=>({team_id:team.id,user_id:user?.id??null,sale_id:id,document_type,content:{...buildDocumentSnapshot(sale,document_type),...(document_type==="booking_form"?{booking_source:"manual"}:{})},status:"generated",generated_at:existingDocuments?.find(document=>document.document_type===document_type)?.generated_at||generatedAt}));
    const{error}=await db.from("documents").upsert(rows,{onConflict:"sale_id,document_type"});if(error)throw new Error(error.message);
    await removeInactiveRebateLetter(db,team.id,sale);
    const noticeDate=malaysiaDate();
    await updateSale(id,{status:"confirmed",...(types.includes("acceptance_letter")&&!sale.notice_issued_at?{notice_issued_at:noticeDate,spa_signing_due_at:addCalendarDays(noticeDate,14)}:{})});
  } catch {
    return {error:"Failed to confirm the sale and generate its booking form."};
  }
  revalidatePath(`/sales/${id}`);revalidatePath("/sales");revalidatePath("/documents");revalidatePath("/dashboard");redirect(`/sales/${id}?confirmed=1`);
}
export async function saveSpaProgress(id:string,_:SpaTrackerState,form:FormData):Promise<SpaTrackerState>{
  try{
    const sale=await getSale(id);
    const noticeDate=text(form,"notice_issued_at")||sale.notice_issued_at||null;
    if(!noticeDate)return{error:"The Notice of Acceptance issue date is required before SPA follow-up starts."};
    const signingDate=text(form,"spa_signing_scheduled_at")||null;
    const signedDate=text(form,"spa_signed_at")||null;
    const balanceDate=text(form,"balance_deposit_received_at")||null;
    const balanceMethod=text(form,"balance_deposit_payment_method")||null;
    const balanceVerified=text(form,"balance_deposit_verified")==="yes";
    const balanceReceiptAmount=numeric(form,"balance_receipt_amount");
    const completedDocumentsDate=text(form,"spa_developer_executed_at")||null;
    if(balanceVerified&&(!balanceDate||!balanceMethod))return{error:"Enter the 8% payment date and method before confirming the uploaded OR."};
    if(balanceVerified&&balanceReceiptAmount===null)return{error:"The uploaded payment proof could not be verified as the required 8% balance. Upload the correct 8% OR / receipt."};
    if(balanceVerified&&balanceReceiptAmount!==null&&Math.abs(balanceReceiptAmount-sale.purchase_price*.08)>=.01)return{error:`The uploaded OR amount does not match the expected 8% balance. It has not been recorded.`};
    if(completedDocumentsDate&&!balanceVerified)return{error:"Confirm the completed 8% payment before recording the SPA and MOT received date."};
    const inventoryChoice=text(form,"inventory_required");
    const inventoryPaymentNotRequired=text(form,"inventory_payment_arrangement")==="included";
    const inventoryAmount=numeric(form,"inventory_payment_amount");
    const foreignConsentChoice=text(form,"foreign_consent_required");
    const foreignConsentRequired=foreignConsentChoice==="yes"?true:foreignConsentChoice==="no"?false:requiresForeignConsent(sale);
    const values:Partial<Sale>={
      notice_issued_at:noticeDate,
      spa_signing_due_at:addCalendarDays(noticeDate,14),
      spa_signing_scheduled_at:signingDate,
      spa_signed_at:signedDate,
      balance_deposit_received_at:balanceVerified?balanceDate:null,
      balance_deposit_payment_method:(balanceVerified?balanceMethod:null) as Sale["balance_deposit_payment_method"],
      balance_deposit_reference:balanceVerified?(text(form,"balance_deposit_reference")||null):null,
      inventory_required:inventoryChoice==="yes"?true:inventoryChoice==="no"?false:null,
      inventory_payment_amount:inventoryAmount,
      inventory_payment_received_at:inventoryPaymentNotRequired?null:text(form,"inventory_payment_received_at")||null,
      inventory_payment_method:(inventoryPaymentNotRequired?null:text(form,"inventory_payment_method")||null) as Sale["inventory_payment_method"],
      inventory_payment_reference:inventoryPaymentNotRequired?"Included in selling price":text(form,"inventory_payment_reference")||null,
      foreign_consent_required:foreignConsentRequired,
      foreign_consent_received_at:foreignConsentRequired?text(form,"foreign_consent_received_at")||null:null,
      purchase_funding_method:(text(form,"purchase_funding_method")||null) as Sale["purchase_funding_method"],
      balance_purchase_price_received_at:text(form,"balance_purchase_price_received_at")||null,
      // A contractual due date is not proof that the purchase price was
      // received.  Clearance/HOVP must never advance merely because a due
      // date was displayed or amended in the tracker.
      spa_developer_executed_at:completedDocumentsDate,
      ...(signedDate?{status:"spa_signed" as const}:{status:sale.status==="spa_signed"?"confirmed" as const:sale.status}),
    };
    const updated=await updateSaleIgnoringUnavailableTrackerColumns(id,values);
    const db=await createClient();
    const[{team},{data:{user}}]=await Promise.all([getTeamContext(),db.auth.getUser()]);
    const{data:recordedDocuments,error:recordedDocumentsError}=await db.from("documents").select("document_type,generated_at,created_at,content").eq("team_id",team.id).eq("sale_id",id);
    if(recordedDocumentsError)throw recordedDocumentsError;
    const recordedTypes=new Set((recordedDocuments??[]).map(document=>document.document_type));
    if(updated.inventory_required){
      const existing=(recordedDocuments??[]).find(document=>document.document_type==="inventory_confirmation_letter");
      const{error}=await db.from("documents").upsert({team_id:team.id,user_id:user?.id??null,sale_id:id,document_type:"inventory_confirmation_letter",content:buildDocumentSnapshot(updated,"inventory_confirmation_letter"),status:"generated",generated_at:existing?.generated_at||new Date().toISOString()},{onConflict:"sale_id,document_type"});
      if(error)throw error;
    }else{
      const{error}=await db.from("documents").delete().eq("team_id",team.id).eq("sale_id",id).eq("document_type","inventory_confirmation_letter");
      if(error)throw error;
    }
    if(signedDate){
      const existingChecklist=(recordedDocuments??[]).find(document=>document.document_type==="spa_signing_checklist");
      const popDocument=(recordedDocuments??[]).find(document=>document.document_type==="pre_booking_form");
      const popApproval=popApprovalFromDocuments(recordedDocuments,updated.unit_number);
      const checklistContent={
        ...buildDocumentSnapshot(updated,"spa_signing_checklist"),
        offer_to_purchase_date:updated.sale_date||(!popDocument?.content?.uploaded_pop_metadata&&(popDocument?.generated_at?.slice(0,10)||popDocument?.created_at?.slice(0,10)))||null,
        purchase_proposal_approved_by:updated.authorised_signatory_name||popApproval.approvedBy||null,
        purchase_proposal_approved_at:popApproval.approvedAt||existingChecklist?.content?.purchase_proposal_approved_at||null,
        verified_pop_approval_date:popApproval.approvedAt||existingChecklist?.content?.verified_pop_approval_date||null,
      };
      const{error:checklistError}=await db.from("documents").upsert({team_id:team.id,user_id:user?.id??null,sale_id:id,document_type:"spa_signing_checklist",content:checklistContent,status:"generated",generated_at:existingChecklist?.generated_at||new Date().toISOString()},{onConflict:"sale_id,document_type"});
      if(checklistError)throw checklistError;
      const isNric=(value:string|null)=>/^\d{6}-?\d{2}-?\d{4}$/.test(String(value||"").replace(/\s/g,""));
      const identities:Array<[string,string]>=[];
      if(updated.customer_name&&updated.customer_ic)identities.push([updated.customer_name,updated.customer_ic]);
      if(updated.customer_name_2&&updated.customer_ic_2)identities.push([updated.customer_name_2,updated.customer_ic_2]);
      if(updated.customer_name_3&&updated.customer_ic_3)identities.push([updated.customer_name_3,updated.customer_ic_3]);
      const identityKinds=Array.from(new Set(identities.map(([,identifier])=>isNric(identifier)?"NRIC":"Passport")));
      const existing=(recordedDocuments??[]).find(document=>document.document_type==="ccd_transmittal_letter");
      const existingContent=(existing as {content?:Record<string,unknown>}|undefined)?.content;
      const priorItems=Array.isArray(existingContent?.ccd_uploaded_items)?existingContent.ccd_uploaded_items.filter((item):item is string=>typeof item==="string"):[];
      if(updated.unit_number?.toUpperCase()==="A-03-03")priorItems.push("Other correspondence - A-03-03 physical cheques_17.11.26","Other correspondence - A-03-03 PURCHASE CONDITIONS LETTER (signed)");
      if(updated.unit_number?.toUpperCase()==="A-03-3A")priorItems.push("Other correspondence - A-03-3A_Parking");
      const bookingPaymentItem=updated.booking_fee?`2% booking fee ${updated.payment_method==="cheque"?"cheque":updated.payment_method==="bank_transfer"?"bank-transfer receipt":updated.payment_method==="cash"?"cash receipt":"payment evidence"}${updated.payment_reference?` (${updated.payment_reference})`:""}`:"";
      const balancePaymentItem=(updated.balance_deposit_received_at||updated.balance_deposit_payment_method||updated.balance_deposit_reference)?`8% balance deposit ${updated.balance_deposit_payment_method==="cheque"?"cheque":updated.balance_deposit_payment_method==="bank_transfer"?"bank-transfer receipt":updated.balance_deposit_payment_method==="cash"?"cash receipt":"payment evidence"}${updated.balance_deposit_reference?` (${updated.balance_deposit_reference})`:""}${updated.balance_deposit_received_at?` - ${updated.balance_deposit_received_at}`:""}`:"";
      const content={
        ...buildDocumentSnapshot(updated,"ccd_transmittal_letter"),
        letter_issued_at:signedDate,
        spa_signed_at:signedDate,
        ccd_identity_label:updated.purchaser_type==="company"?"Company documents":identityKinds.length===1?`Photocopy of ${identityKinds[0]}`:"Photocopy of NRIC / Passport",
        ccd_identity_details:identities.map(([name,identifier])=>`${name}: ${identifier}`).join("; "),
        ccd_identity_uploaded:identities.length>0,
        ccd_notice_uploaded:recordedTypes.has("acceptance_letter"),
        ccd_rebate_uploaded:recordedTypes.has("rebate_letter"),
        ccd_pop_uploaded:recordedTypes.has("pre_booking_form")||Boolean(updated.pop_introduction_agent||updated.pop_introduction_spsb||updated.approved_selling_price),
        ccd_misc_uploaded:recordedTypes.has("inventory_confirmation_letter")||priorItems.some(item=>/^(Supporting Document|Inventory fully signed|Other correspondence)\b/i.test(item)),
        // Uploaded booking forms intentionally do not create a printable
        // `booking_form` document card.  A completed booking record is the
        // retained evidence for those uploads, while manual bookings still
        // have the document card.
        ccd_booking_uploaded:recordedTypes.has("booking_form")||Boolean(updated.sale_date&&updated.customer_name&&updated.unit_number&&updated.purchase_price),
        ccd_spa_completed:true,
        ccd_uploaded_items:Array.from(new Set([...priorItems,...(bookingPaymentItem?[bookingPaymentItem]:[]),...(balancePaymentItem?[balancePaymentItem]:[])])),
      };
      const{error}=await db.from("documents").upsert({team_id:team.id,user_id:user?.id??null,sale_id:id,document_type:"ccd_transmittal_letter",content,status:"generated",generated_at:existing?.generated_at||new Date().toISOString()},{onConflict:"sale_id,document_type"});
      if(error)throw error;
    }else{
      const{error}=await db.from("documents").delete().eq("team_id",team.id).eq("sale_id",id).in("document_type",["spa_signing_checklist","ccd_transmittal_letter"]);
      if(error)throw error;
    }
    revalidatePath(`/sales/${id}`);revalidatePath("/sales");revalidatePath("/dashboard");revalidatePath("/operations");
    return{saved:true};
  }catch(error){return{error:error instanceof Error?error.message:"Could not save the SPA progress."};}
}
export async function markSpaSigned(id:string,_:ConfirmState,__form:FormData):Promise<ConfirmState>{
  try { await updateSale(id,{status:"spa_signed"}); } catch { return {error:"Could not mark the SPA as signed."}; }
  revalidatePath(`/sales/${id}`);revalidatePath("/sales");revalidatePath("/dashboard");return {};
}
export async function recordTransmittalUpload(id:string,label:string):Promise<void>{
  const cleanLabel=label.trim();if(!cleanLabel)return;
  try{
    const sale=await getSale(id);if(!sale.spa_signed_at)return;
    const db=await createClient();const{team}=await getTeamContext();
    const{data:document,error}=await db.from("documents").select("id,content").eq("team_id",team.id).eq("sale_id",id).eq("document_type","ccd_transmittal_letter").maybeSingle();
    if(error)throw error;if(!document)return;
    const content=(document.content??{}) as Record<string,unknown>;
    const isCorrespondence=/^(Supporting Document|Inventory fully signed|Other correspondence)\b/i.test(cleanLabel);
    const existing=Array.isArray(content.ccd_uploaded_items)?content.ccd_uploaded_items.filter((item):item is string=>typeof item==="string"):[];
    const items=Array.from(new Set([...existing,cleanLabel]));
    const{error:updateError}=await db.from("documents").update({content:{...content,ccd_misc_uploaded:Boolean(content.ccd_misc_uploaded||isCorrespondence),ccd_uploaded_items:items}}).eq("team_id",team.id).eq("id",document.id);
    if(updateError)throw updateError;
    revalidatePath(`/sales/${id}`);revalidatePath(`/documents/${document.id}`);revalidatePath("/documents");
  }catch(error){console.error("Could not add upload to CCD transmittal",error);}
}
export async function generateHovp(id:string,_:ConfirmState,__form:FormData):Promise<ConfirmState>{
  try {
    const sale=await getSale(id);if(sale.status!=="confirmed"&&sale.status!=="spa_signed")return{error:"Confirm the booking and upload the clearance letter before issuing the HOVP letter."};
    if(!sale.balance_purchase_price_received_at)return{error:"Record the remaining purchase-price balance as paid before issuing the HOVP letter."};
    if(requiresForeignConsent(sale)&&!sale.foreign_consent_received_at)return{error:"Record the foreign-consent approval before issuing the HOVP letter."};
    const db=await createClient();const[{team},{data:{user}}]=await Promise.all([getTeamContext(),db.auth.getUser()]);
    const{data:existingHovp,error:existingHovpError}=await db.from("documents").select("generated_at").eq("team_id",team.id).eq("sale_id",id).eq("document_type","hovp_letter").maybeSingle();if(existingHovpError)throw existingHovpError;
    const generatedAt=existingHovp?.generated_at||new Date().toISOString();
    const content={...buildDocumentSnapshot(sale,"hovp_letter"),letter_issued_at:generatedAt,hovp_date:malaysiaDate()};
    const{error}=await db.from("documents").upsert({team_id:team.id,user_id:user?.id??null,sale_id:id,document_type:"hovp_letter",content,status:"generated",generated_at:generatedAt},{onConflict:"sale_id,document_type"});if(error)throw error;
    await updateSale(id,{status:"hovp_ready"});
  } catch { return {error:"Could not issue the HOVP letter."}; }
  revalidatePath(`/sales/${id}`);revalidatePath("/sales");revalidatePath("/documents");revalidatePath("/dashboard");return {};
}
export async function generateHovpAfterClearance(id:string):Promise<ConfirmState>{
  return generateHovp(id,{},new FormData());
}
export async function deleteSale(id:string,_:DeleteSaleState,form:FormData):Promise<DeleteSaleState>{
  const confirmationReference=text(form,"confirmation_reference");
  try {
    const db=await createClient();
    const [{team,role},{data:{user}}]=await Promise.all([getTeamContext(),db.auth.getUser()]);
    if(!user||role!=="owner")return{error:"Only the signed-in workspace owner can delete a booking."};
    const{data:sale,error:saleError}=await db.from("sales").select("id,sale_reference").eq("team_id",team.id).eq("id",id).single();
    if(saleError||!sale)return{error:"This booking could not be found in your workspace."};
    if(confirmationReference!==sale.sale_reference)return{error:`Type ${sale.sale_reference} exactly to confirm deletion.`};
    const{error}=await db.rpc("delete_sale_with_documents",{target_sale_id:id,confirmation_reference:confirmationReference});
    if(error&&!["PGRST202","42883"].includes(error.code))throw new Error(error.message);
    // During a rolling deploy the UI can arrive just before the migration.
    // Keep the same server-side owner check and use the existing scoped RLS
    // until the transactional RPC is visible in PostgREST's schema cache.
    if(error){
      const{error:documentsError}=await db.from("documents").delete().eq("team_id",team.id).eq("sale_id",id);
      if(documentsError)throw new Error(documentsError.message);
      const{data:deletedSale,error:saleDeleteError}=await db.from("sales").delete().eq("team_id",team.id).eq("id",id).select("id").single();
      if(saleDeleteError||!deletedSale)throw new Error(saleDeleteError?.message??"Booking was not deleted.");
    }
  }catch{
    return{error:"The booking was not deleted. Please check that you are signed in as the owner and try again."};
  }
  revalidatePath("/sales");revalidatePath("/documents");revalidatePath("/dashboard");redirect("/sales?deleted=1");
}
