import type { CSSProperties, ReactNode } from "react";
import { documentSteps } from "@/lib/templates";
import type { DocumentType } from "@/lib/types";
import { CurrentLetterDate, LetterDateProvider } from "@/components/current-letter-date";
import { noticeAddressLines } from "@/lib/notice-address";
import { purchaserGreeting } from "@/lib/purchaser-greeting";
import { designationForSalesPersonnel, profileForSalesPersonnel } from "@/lib/sales-personnel";
import { agencyLetterDetails } from "@/lib/agency-details";
import { katSignaturePath } from "@/lib/spa-prepared-signature";
import { ExactPopPreview } from "@/components/exact-pop-preview";

type Content=Record<string,unknown>;
function LetterPageNumber({page}:{page:number}){return <div className="notice-page-number"><span>{page}</span></div>}
function NoticePageFooter({page}:{page:number}){return <>{page===1&&<CompanyFooter/>}<LetterPageNumber page={page}/></>}
function NoticeAddress({address}:{address:string}){return <>{noticeAddressLines(address).map((line,index)=><span key={`${line}-${index}`}>{index>0&&<br/>}{line}</span>)}</>}
const individualIdDocument=(identifier:unknown)=>/^\d{6}-?\d{2}-?\d{4}$/.test(String(identifier??"").replace(/\s/g,""))?"identity card":"passport";
function AcceptanceLetterExact({content}:{content:Content}){
  const price=number(content,"purchase_price");
  const deposit=price*.1;
  const isCompany=value(content,"purchaser_type","individual")==="company";
  const purchaser=value(content,"customer_name").toLocaleUpperCase("en-MY");
  const purchaser2=value(content,"customer_name_2","").toLocaleUpperCase("en-MY");
  const purchaser3=value(content,"customer_name_3","").toLocaleUpperCase("en-MY");
  const salutation=value(content,"customer_salutation","Purchaser");
  const contact=value(content,"salesperson_name","Booking contact");
  const designation=designationForSalesPersonnel(contact);
  const agency=value(content,"agent_company","");
  return <>
    <article className="letter source-letter acceptance-exact notice-sheet notice-acceptance-sheet">
    <section className="notice-page">
      <CompanyHead/>
      <p className="notice-date"><CurrentLetterDate date={value(content,"letter_issued_at","")}/></p>
      <p className="notice-recipient"><b className="notice-recipient-names">{purchaser}{purchaser2&&<><br/>{purchaser2}</>}{purchaser3&&<><br/>{purchaser3}</>}</b><span className="notice-recipient-address"><NoticeAddress address={value(content,"customer_address")}/></span></p>
      <p className="notice-greeting">{purchaserGreeting(content)}</p>
      <p className="notice-subject"><b>RE:&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; NOTICE OF ACCEPTANCE OF OFFER TO PURCHASE</b></p>
      <dl className="notice-facts"><Fact label="Project"><b>{value(content,"project_name")}</b></Fact><Fact label="Property"><b>Parcel No. {value(content,"unit_number")}{towerFromUnit(value(content,"unit_number",""))?`, Tower ${towerFromUnit(value(content,"unit_number",""))}`:""}</b></Fact><Fact label="Developer"><b>Selangor Properties Sdn. Bhd.</b></Fact><Fact label="Proprietor"><b>{value(content,"proprietor_name","Bungsar Hill Holdings Sdn. Bhd.")}</b></Fact><Fact label="Purchaser(s)"><b>{purchaser2?<>1. {purchaser}<br/>2. {purchaser2}{purchaser3&&<><br/>3. {purchaser3}</>}</>:purchaser}</b></Fact><Fact label="Purchase Price"><b>{money(price)}</b></Fact></dl>
      <p>Greetings from Selangor Properties and the AIRA Residence team.</p>
      <p>We thank you for your Offer to Purchase the Property described above by way of the Booking Form dated {formattedOrdinalDate(content.sale_date)} (&ldquo;<b>Offer</b>&rdquo;). We are pleased that you have made such a discerning decision to purchase a unit in AIRA Residence &ndash; Kuala Lumpur&rsquo;s best kept secret. With your selection, we welcome you to the beginning of AIRA Residence&rsquo;s story and we encourage you to discover more of the hidden treasures which only living in the exclusive enclave of Damansara Heights can offer.</p>
      <p>You are just a few steps away from owning the Property and to help you move along the path to completing the sale and purchase documentation, we are pleased to inform you that your Offer is accepted subject to your execution of the Sale and Purchase Agreement (&ldquo;<b>SPA</b>&rdquo;), the Deed of Mutual Covenants and all other relevant documents in relation to the sale and purchase of the Property (collectively &ldquo;<b>Sale Documents</b>&rdquo;) in the manner described below.</p>
      <p>Firstly we ask that you kindly contact our {designation||"sales and marketing agent"}{designation?`, ${contact},`:` ${contact}${agency?` from ${agency}`:""}`} to fix an appointment to execute the Sale Documents within fourteen (14) days from the date of your receipt of this Letter.</p>
      <p>Secondly, to complete the sales process, please bring along the following documents during your appointment to execute the Sale Documents:</p>
      <NoticePageFooter page={1}/>
    </section>
    </article>
    <article className="letter source-letter acceptance-exact notice-sheet notice-acceptance-sheet">
    <section className="notice-page">
      <CompanyEmblem/>
      <ol className="notice-requirements"><li>a cheque or bank draft made in favour of &ldquo;<b>Selangor Properties Sdn. Bhd.</b>&rdquo; for a sum equivalent to <b>{money(deposit)}</b>, being payment of the first ten per centum (10%) of the Purchase Price as prescribed in the Third Schedule of the SPA; and</li>{isCompany?<li><i>For a corporation</i>:<ol type="a"><li>a certified true copy of your company&rsquo;s board of directors&rsquo; and shareholders&rsquo; (if applicable) resolution authorizing (i) the purchase of the Property, and (ii) the execution of the Sale Documents, the Memorandum of Transfer in respect of the Property together with all relevant documents thereto and in respect of the sale and purchase of the Property, by way of affixation of your company&rsquo;s common seal and execution by your company&rsquo;s authorized signatories;</li><li>a certified true copy of the latest Certificate of Incorporation, Change of Name Form (if applicable), Memorandum and Articles of Association, and Forms 24, 44 and 49; and</li><li>the company&rsquo;s rubber stamp.</li></ol></li>:<li><i>For an individual</i>: your {individualIdDocument(content.customer_ic)};</li>}</ol>
      <p>Once again, welcome to the AIRA Residence family - we look forward to the culmination of your purchase.</p>
      <p className="notice-closing">Yours faithfully,<br/><b>On behalf of Selangor Properties Sdn. Bhd.</b></p>
      <ApprovalSignature content={content} solicitorOnly/>
      <NoticePageFooter page={2}/>
    </section>
    </article>
  </>
}
function AcceptanceLetterSource({content}:{content:Content}){
  const price=number(content,"purchase_price");
  const deposit=price*.1;
  const purchaser=value(content,"customer_name").toLocaleUpperCase("en-MY");
  const purchaser2=value(content,"customer_name_2","").toLocaleUpperCase("en-MY");
  const purchaser3=value(content,"customer_name_3","").toLocaleUpperCase("en-MY");
  const recipients=[purchaser,purchaser2,purchaser3].filter(Boolean).join(" & ");
  const salutation=value(content,"customer_salutation","Purchaser");
  const isCompany=value(content,"purchaser_type","individual")==="company";
  const salesperson=value(content,"salesperson_name","your sales and marketing agent");
  const agency=value(content,"agent_company","");
  return <article className="letter source-letter acceptance-letter">
    <CompanyHead/>
    <p><CurrentLetterDate date={value(content,"letter_issued_at","")}/></p>
    <p><b>{recipients}</b><br/><NoticeAddress address={value(content,"customer_address")}/></p>
    <p className="notice-greeting">{purchaserGreeting(content)}</p>
    <p className="notice-subject"><b>RE:&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; NOTICE OF ACCEPTANCE OF OFFER TO PURCHASE</b></p>
    <dl className="acceptance-facts">
      <Fact label="Project"><b>{value(content,"project_name")}</b></Fact>
      <Fact label="Property"><b>Parcel No. {value(content,"unit_number")}{towerFromUnit(value(content,"unit_number",""))?`, Tower ${towerFromUnit(value(content,"unit_number",""))}`:""}</b></Fact>
      <Fact label="Developer"><b>Selangor Properties Sdn. Bhd.</b></Fact>
      <Fact label="Proprietor"><b>{value(content,"proprietor_name","Bungsar Hill Holdings Sdn. Bhd.")}</b></Fact>
<Fact label="Purchaser(s)"><b>{purchaser2?<>1. {purchaser}<br/>2. {purchaser2}{purchaser3&&<><br/>3. {purchaser3}</>}</>:purchaser}</b></Fact>
      <Fact label="Purchase Price"><b>{money(price)}</b></Fact>
    </dl>
    <p>Greetings from Selangor Properties and the AIRA Residence team.</p>
    <p>We thank you for your Offer to Purchase the Property described above by way of the Booking Form dated {formattedOrdinalDate(content.sale_date)} (&ldquo;<b>Offer</b>&rdquo;). We are pleased that you have made such a discerning decision to purchase a unit in AIRA Residence &ndash; Kuala Lumpur&rsquo;s best kept secret. With your selection, we welcome you to the beginning of AIRA Residence&rsquo;s story and we encourage you to discover more of the hidden treasures which only living in the exclusive enclave of Damansara Heights can offer.</p>
    <p>You are just a few steps away from owning the Property and to help you move along the path to completing the sale and purchase documentation, we are pleased to inform you that your Offer is accepted subject to your execution of the Sale and Purchase Agreement (&ldquo;<b>SPA</b>&rdquo;), the Deed of Mutual Covenants and all other relevant documents in relation to the sale and purchase of the Property (collectively &ldquo;<b>Sale Documents</b>&rdquo;) in the manner described below.</p>
    <p>Firstly we ask that you kindly contact our sales and marketing agent {salesperson}{agency?` from ${agency}`:""} to fix an appointment to execute the Sale Documents within fourteen (14) days from the date of your receipt of this Letter.</p>
    <section className="acceptance-requirements">
      <p>Secondly, to complete the sales process, please bring along the following documents during your appointment to execute the Sale Documents:</p>
      <ol><li>a cheque or bank draft made in favour of &ldquo;<b>Selangor Properties Sdn. Bhd.</b>&rdquo; for a sum equivalent to <b>{money(deposit)}</b>, being payment of the first ten per centum (10%) of the Purchase Price as prescribed in the Third Schedule of the SPA; and</li>{isCompany?<li><i>For a corporation</i>:<ol type="a"><li>a certified true copy of your company&rsquo;s board of directors&rsquo; and shareholders&rsquo; (if applicable) resolution authorizing (i) the purchase of the Property, and (ii) the execution of the Sale Documents, the memorandum of transfer in respect of the Property together with all relevant documents thereto and in respect of the sale and purchase of the Property, by way of affixation of your company&rsquo;s common seal and execution by your company&rsquo;s authorized signatories;</li><li>a certified true copy of the latest Certificate of Incorporation, Change of Name Form (if applicable), Memorandum and Articles of Association, and Forms 24, 44 and 49; and</li><li>the company&rsquo;s rubber stamp.</li></ol></li>:<li><i>For an individual</i>: your {individualIdDocument(content.customer_ic)};</li>}</ol>
      <p>Once again, welcome to the AIRA Residence family - we look forward to the culmination of your purchase.</p>
      <p className="notice-closing">Yours faithfully,<br/><b>On behalf of Selangor Properties Sdn. Bhd.</b></p>
      <ApprovalSignature content={content} solicitorOnly/>
    </section>
    <CompanyFooter/>
  </article>
}
const value=(content:Content,key:string,fallback="—")=>content[key]==null||content[key]===""?fallback:String(content[key]);
const towerFromUnit=(unit:string)=>{const tower=unit.split("-")[0]?.toUpperCase();return tower==="A"||tower==="B"?tower:"";};
const number=(content:Content,key:string)=>typeof content[key]==="number"?content[key] as number:0;
const money=(amount:unknown)=>typeof amount==="number"?new Intl.NumberFormat("en-MY",{style:"currency",currency:"MYR"}).format(amount):"—";
const formattedDate=(input:unknown,key?:string)=>{const value=key&&input&&typeof input==="object"?(input as Content)[key]:input;return typeof value==="string"&&value?new Intl.DateTimeFormat("en-MY",{day:"numeric",month:"long",year:"numeric"}).format(new Date(`${value}T00:00:00`)):"—";};
const formattedOrdinalDate=(input:unknown)=>{if(typeof input!=="string"||!input)return "—";const parsed=new Date(`${input}T00:00:00`);if(Number.isNaN(parsed.getTime()))return "—";const day=parsed.getDate();const suffix=day%100>=11&&day%100<=13?"th":day%10===1?"st":day%10===2?"nd":day%10===3?"rd":"th";return <>{day}<sup className="ordinal-suffix">{suffix}</sup> {new Intl.DateTimeFormat("en-MY",{month:"long",year:"numeric"}).format(parsed)}</>;};
const approvalDate=(input:unknown)=>typeof input==="string"&&input?input.split("-").reverse().map((part,index)=>index===2?part.slice(-2):part).join("."):"";

export function DocumentPreview({type,content,popImageUrl}:{type:DocumentType;content:Content;popImageUrl?:string}){
  const isAgentLetter=type==="agency_appointment_letter"||type==="agent_commission_letter";
  const previewContent=isAgentLetter||type==="acceptance_letter"?{...content,letter_issued_at:new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kuala_Lumpur"})}:content;
  const preview=type==="pre_booking_form"?<ProspectOfferForm content={previewContent}/>
    :type==="booking_form"?<BookingFormExact content={previewContent}/>
    :type==="acceptance_letter"?<AcceptanceLetterExact content={previewContent}/>
    :type==="agency_appointment_letter"?<AgencyAppointmentLetter content={previewContent}/>
    :type==="agent_commission_letter"?<AgentCommissionLetter content={previewContent}/>
    :type==="rebate_letter"?<RebateLetter content={previewContent}/>
    :type==="inventory_confirmation_letter"?<InventoryConfirmationLetter content={previewContent}/>
    :type==="spa_signing_checklist"?<SpaSigningChecklist content={previewContent} popImageUrl={popImageUrl}/>
    :type==="ccd_transmittal_letter"?<CcdTransmittalLetter content={previewContent}/>
    :<HovpLetterExact content={previewContent}/>;
  return <LetterDateProvider date={value(previewContent,"letter_issued_at","")}>{preview}</LetterDateProvider>;
}

const SHOW_CHECKLIST_SIGNATURE_PAGE=false;

function SpaSigningChecklist({content,popImageUrl}:{content:Content;popImageUrl?:string}){
  const price=number(content,"purchase_price");
  const booking=price*.02;
  const inventory=number(content,"inventory_payment_amount")&&!content.inventory_payment_not_required?number(content,"inventory_payment_amount"):0;
  const offerDate=value(content,"offer_to_purchase_date",value(content,"sale_date",""));
  const preparedDate=value(content,"prepared_signature_date","");
  const approvedBy=value(content,"purchase_proposal_approved_by",value(content,"authorised_signatory_name",""));
  const d=(input:unknown)=>typeof input==="string"&&input?new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date(`${input.slice(0,10)}T00:00:00`)):"";
  const ds=(input:unknown)=>typeof input==="string"&&input?`${input.slice(8,10)}.${input.slice(5,7)}.${input.slice(2,4)}`:"";
  const rows=[
    ["1",<>Prospect Offer Proposal Form DD <span className="spa-filled-date">{d(content.purchase_proposal_approved_at)}</span></>,"DOP","",""],
    ["2","Unit, area (m²), price agree to proposal; discounts within LOA","Sales/Fin","",""],
    ["3","Purchaser ID (I/C & Passport)","Sales",<span className="spa-kat-signature">Kat</span>,""],
    ["4",<>Offer To Purchase issued <span className="spa-filled-date">{d(offerDate)}</span></>,"Sales",<span className="spa-kat-signature">Kat</span>,""],
    ["5",<>Notice of Acceptance issued <span className="spa-filled-date">{d(content.notice_issued_at)}</span></>,"Sales",<span className="spa-kat-signature">Kat</span>,""],
    ["6","SPA & DOMC in approved standard form; deviations approved","Sales/Fin/CCD",<><span className="spa-kat-signature">Kat</span>/Mila</>,""],
    ["7","Booking fee and deposit received and banked","CCD/Finance","Mila/Shirley",""],
    ["",<>Booking (Deposit 2%) &nbsp; <b><u>OR</u> No.</b><span className="spa-or-date"><b><u>Date :</u></b></span></>,"","", ""],
    ["",<>Deposit 8% &nbsp; <b><u>OR</u> No.</b><span className="spa-or-date"><b><u>Date :</u></b></span></>,"","", ""],
  ];
  const information=[
    ["Project Name","AIRA RESIDENCE DAMANSARA","Unit No.",value(content,"unit_number","")],
    ["Purchase Price (RM)",new Intl.NumberFormat("en-MY",{maximumFractionDigits:0}).format(price),"", ""],
    ["Purchaser (1)",value(content,"customer_name","").toUpperCase(),"", ""],
    ["Purchaser (2)",value(content,"customer_name_2","").toUpperCase(),"", ""],
    ["Purchaser (3)",value(content,"customer_name_3","").toUpperCase(),"", ""],
    ["Booking (Deposit 2%)",new Intl.NumberFormat("en-MY",{maximumFractionDigits:0}).format(booking),"Received on :",ds(content.sale_date)],
    ["Deposit (Balance 8%)",`${new Intl.NumberFormat("en-MY",{maximumFractionDigits:0}).format(price*.08)}${inventory?` + ${new Intl.NumberFormat("en-MY",{maximumFractionDigits:0}).format(inventory)}`:""}`,"Received on :",ds(content.balance_deposit_received_at)],
    ["Purchase proposal approved by",approvedBy,"Approved on :",ds(content.purchase_proposal_approved_at)],
  ];
  return <div className="spa-checklist-document">
    <article className="spa-checklist-page"><h1>SELANGOR PROPERTIES SDN BHD</h1><h2>SALE &amp; PURCHASE — DOCUMENT SIGNING CHECKLIST</h2><p className="spa-checklist-note">To accompany each document submitted for the CEO&apos;s signature. Initial each item, or mark N/A with reason.</p>
      <table className="spa-checklist-info"><thead><tr><th colSpan={4}>GENERAL INFORMATION</th></tr></thead><tbody>{information.map((row,index)=><tr key={index}>{index>=1&&index<=4?<><td className="label">{row[0]}</td><td colSpan={3}>{row[1]}</td></>:row.map((cell,cellIndex)=><td key={cellIndex} className={cellIndex%2===0?"label":""}>{cell}</td>)}</tr>)}</tbody></table>
      <table className="spa-checklist-table"><thead><tr><th colSpan={5}>SECTION 1 — SPA SIGNING</th></tr><tr><th>No.</th><th>Check Item</th><th>Responsible</th><th>Checked by / Date</th><th>Reviewed by / Date</th></tr></thead><tbody>{rows.map((row,index)=><tr key={index}>{row.map((cell,cellIndex)=><td key={cellIndex}>{cell}</td>)}</tr>)}<tr><th colSpan={2}>Cleared for SPA signing</th><td colSpan={3}>CEO: ____________________ &nbsp;&nbsp; Date: ____________________</td></tr></tbody></table>
      <table className="spa-checklist-table"><thead><tr><th colSpan={5}>SECTION 2 — MEMORANDUM OF TRANSFER / FOREIGNER CONSENT</th></tr><tr><th>No.</th><th>Check Item</th><th>Responsible</th><th>Checked by / Date</th><th>Reviewed by / Date</th></tr></thead><tbody><tr><td>1</td><td>Foreigner Consent Form (Applicable &nbsp;&nbsp; N/Applicable)</td><td>CCD</td><td/><td/></tr><tr><td>2</td><td>MOT (Form 14A)</td><td>CCD</td><td/><td/></tr><tr className="spacer"><td/><td/><td/><td/><td/></tr><tr><th colSpan={2}>Cleared for MOT / Foreigner Consent execution</th><td colSpan={3}>CEO: ____________________ &nbsp;&nbsp; Date: ____________</td></tr></tbody></table>
    </article>
    {SHOW_CHECKLIST_SIGNATURE_PAGE?<article className="spa-checklist-page spa-checklist-signature-page"><table className="spa-checklist-signatures"><tbody><tr><td><b>Prepared <u>by :</u> Sales Admin</b><span>{preparedDate && <svg viewBox="-2 -2 143 72" width="58" height="29" role="img" aria-label="Kat" style={{marginTop:16}}><path d={katSignaturePath} fill="currentColor" stroke="currentColor" strokeWidth="1.7"/></svg>}</span><u>Date :</u>{preparedDate && <> &nbsp;{preparedDate}</>}</td><td><b>Verified <u>by :</u> Credit Control</b><span/><u>Date :</u></td></tr><tr><td><b>Reviewed <u>by :</u> Senior Manager, Finance</b><span/><u>Date :</u></td><td><b>Reviewed <u>by :</u> Chief Financial Officer</b><span/><u>Date :</u></td></tr></tbody></table><table className="spa-checklist-ceo"><tbody><tr><td><b>Approved for signing: Chief Executive Officer</b><span/><u>Date :</u></td></tr></tbody></table></article>:popImageUrl?<article className="spa-checklist-page spa-pop-source-page"><ExactPopPreview src={popImageUrl}/></article>:<ProspectOfferForm content={content}/>}
  </div>;
}

function CcdTransmittalLetter({content}:{content:Content}){
  const unit=value(content,"unit_number","");
  const purchasers=[value(content,"customer_name",""),value(content,"customer_name_2",""),value(content,"customer_name_3","")].filter(Boolean).join(" & ").toUpperCase();
  const signedDate=String(content.spa_signed_at||content.letter_issued_at||"");
  const parsedDate=signedDate?new Date(`${signedDate.slice(0,10)}T00:00:00Z`):null;
  const headerDate=parsedDate&&!Number.isNaN(parsedDate.getTime())?`${String(parsedDate.getUTCDate()).padStart(2,"0")}.${String(parsedDate.getUTCMonth()+1).padStart(2,"0")}.${String(parsedDate.getUTCFullYear()).slice(-2)}`:"—";
  const generatedRaw=String(content.letter_issued_at||"");
  const generatedDate=generatedRaw?new Date(generatedRaw.length===10?`${generatedRaw}T00:00:00Z`:generatedRaw):null;
  const signatureDate=generatedDate&&!Number.isNaN(generatedDate.getTime())?new Intl.DateTimeFormat("en-GB",{day:"2-digit",month:"short",year:"numeric",timeZone:"Asia/Kuala_Lumpur"}).format(generatedDate):"—";
  const uploadedItems=Array.isArray(content.ccd_uploaded_items)?content.ccd_uploaded_items.filter((item):item is string=>typeof item==="string"):[];
  const knownA0303Correspondence=String(content.unit_number||"").toUpperCase()==="A-03-03"?["A-03-03 physical cheques_17.11.26","A-03-03 PURCHASE CONDITIONS LETTER (signed)"]:[];
  const knownUnitCorrespondence=String(content.unit_number||"").toUpperCase()==="A-03-3A"?["A-03-3A_Parking"]:[];
  const correspondenceItems=uploadedItems.filter(item=>/^(Supporting Document|Inventory fully signed|Other correspondence)\b/i.test(item));
  const correspondenceDetailItems=[...correspondenceItems.map(item=>{const clean=item.replace(/^(Supporting Document|Other correspondence)\s*-\s*/i,"").replace(/\.(pdf|docx?|xlsx?)$/i,"");if(/^Inventory fully signed$/i.test(item))return"Inventory fully signed";if(/cheque|purchase conditions/i.test(clean))return clean;return /^Supporting Document\b/i.test(item)?"Inventory fully signed":clean;}),...knownA0303Correspondence,...knownUnitCorrespondence].filter((item,index,items)=>items.indexOf(item)===index);
  const correspondenceDetails=correspondenceDetailItems.length?`• ${correspondenceDetailItems.join("\n• ")}`:"";
  const bookingCheque=content.payment_method==="cheque"&&Boolean(content.booking_fee);
  const balanceCheque=content.balance_deposit_payment_method==="cheque"||uploadedItems.some(item=>/^8% balance deposit|^SPA Balance 8 Percent/i.test(item));
  const postDatedCheques=!balanceCheque&&uploadedItems.some(item=>/post[- ]dated cheque/i.test(item));
  const bookingChequeDetails=[content.payment_reference?`Reference: ${String(content.payment_reference)}`:"",content.sale_date?`Date: ${String(content.sale_date)}`:""].filter(Boolean).join(" • ");
  const balanceChequeDetails=[content.balance_deposit_reference?`Reference: ${String(content.balance_deposit_reference)}`:"",content.balance_deposit_received_at?`Date: ${String(content.balance_deposit_received_at)}`:""].filter(Boolean).join(" • ");
  const rows=[
    [content.purchaser_type==="company"?"Company documents":value(content,"ccd_identity_label","Photocopy of NRIC / Passport"),Boolean(content.ccd_identity_uploaded),value(content,"ccd_identity_details","")],
    ["Notice of Acceptance Letter",Boolean(content.ccd_notice_uploaded),""],
    ["Confirmation of Rebate Offer",Boolean(content.ccd_rebate_uploaded),""],
    ["Approved POP",Boolean(content.ccd_pop_uploaded),""],
    ["Other Misc. Correspondence Letter",Boolean(content.ccd_misc_uploaded||correspondenceItems.length||knownA0303Correspondence.length||knownUnitCorrespondence.length),correspondenceDetails],
    ["Booking Form",Boolean(content.ccd_booking_uploaded||(content.sale_date&&content.customer_name&&content.unit_number&&content.purchase_price)),""],
    ["2% booking fee cheque",bookingCheque,bookingChequeDetails],
    ["8% balance deposit cheque",balanceCheque,balanceChequeDetails],
    ["Post-dated cheques provided",postDatedCheques,""],
    ["SPA signing completed",Boolean(content.ccd_spa_completed),value(content,"spa_signed_at","")],
    ...uploadedItems.filter(item=>!/^(Supporting Document|Inventory fully signed|Other correspondence)\b/i.test(item)&&!/cheque|^2% booking fee|^8% balance deposit|^SPA Balance 8 Percent/i.test(item)).map(item=>[item,true,""] as const),
  ].filter(([,checked])=>checked) as ReadonlyArray<readonly [string,boolean,string]>;
  return <article className="letter ccd-transmittal"><CompanyEmblem/><h1>TRANSMITTAL</h1><dl className="ccd-transmittal-head"><div><dt>To</dt><dd>Credit Control Department</dd></div><div><dt>From</dt><dd>Sales Department</dd></div><div><dt>Date</dt><dd>{headerDate}</dd></div><div><dt>RE</dt><dd>Documents for Unit No : {unit} (AIRA Residence Damansara)<br/><b>- {purchasers}</b></dd></div></dl><p>We enclose herewith the following documents for your further action.</p><p className="ccd-file-line">Customer file unit : {unit} which contains the followings : -</p><ol className="ccd-checklist">{rows.map(([label,checked,details])=><li key={label}><span>{label}{details&&<small>{details}</small>}</span><b>{checked?"√":""}</b></li>)}</ol><p>Thank You.</p><div className="ccd-signoff"><strong>Kat</strong><span>……………………………………………</span><b>Katherine Chew</b><span>Date : {signatureDate}</span></div></article>;
}

function AgencyCommissionTable(){return <table className="agency-commission-table agency-commission-table-approved"><thead><tr><th rowSpan={2}>TOWER / UNIT TYPE</th><th>SALES COMMISSION</th></tr><tr><th className="agency-commission-rate">% Purchase Price</th></tr></thead><tbody><tr><th colSpan={2}>Domestic Sales:</th></tr><tr><th>TOWER A</th><td/></tr><tr><td>Type A1</td><td>2.00</td></tr><tr><td>Type B</td><td>2.00</td></tr><tr><td>Type A2</td><td>2.00</td></tr><tr><td>Types D, E &amp; F</td><td>2.00</td></tr><tr><th>TOWER B</th><td/></tr><tr><td>Types G &amp; H</td><td>3.00</td></tr><tr className="agency-table-spacer"><td colSpan={2} aria-hidden="true"/></tr><tr className="agency-international"><th colSpan={2}>International Sales (Towers A &amp; B): &nbsp;&nbsp;&nbsp; <b>3.0%</b> of the Purchase Price</th></tr></tbody></table>}

function AgencyAppointmentLetter({content}:{content:Content}){
  const agency=value(content,"agent_company","");
  const details=agencyLetterDetails(agency,{company:agency,address:value(content,"agent_address",""),agent_name:value(content,"agent_name",""),agent_designation:value(content,"agent_designation",""),agent_mobile:value(content,"agent_mobile",""),agent_email:value(content,"agent_email","")});
  const address=value(content,"agent_address","");
  const letterIssuedAt=value(content,"letter_issued_at","");
  const primarySalesperson=profileForSalesPersonnel(value(content,"salesperson_name",""));
  const secondSalesperson=profileForSalesPersonnel(value(content,"pop_assisting_member_2",""));
  const primaryContact=primarySalesperson?`${primarySalesperson.name} at ${primarySalesperson.mobile} or via email at ${primarySalesperson.email}`:`${value(content,"salesperson_name","")} at ${value(content,"salesperson_mobile","")} or via email at ${value(content,"salesperson_email","")}`;
  const secondContact=secondSalesperson?` Alternatively, you can also contact ${secondSalesperson.name} at ${secondSalesperson.mobile} or via email at ${secondSalesperson.email}`:" Alternatively, you can also contact Ms Katherine Chew at +60193901491 or via email at katherine.chew@selangorproperties.com.my";
  const recipient=<p className="notice-recipient agent-recipient">{details.contactName&&<><b>{details.contactName}</b><br/></>}{details.contactPosition&&<><b>{details.contactPosition}</b><br/></>}<b>{agency}</b><br/><NoticeAddress address={address}/></p>;
  return <div className="agent-commission-letter agency-appointment-letter">
    <article className="letter source-letter acceptance-exact notice-sheet agent-commission-sheet"><section className="notice-page agent-commission-page"><CompanyHead/><p className="notice-date"><CurrentLetterDate date={letterIssuedAt}/></p>{recipient}<p className="notice-greeting">{details.greeting}</p><div className="agent-appointment-subject"><b>AGENCY APPOINTMENT TO THE AIRA RESIDENCE DEVELOPMENT</b><br/><b>No. 8, Jalan Batai, Bukit Damansara, Kuala Lumpur</b></div><p>We would like to thank you for introducing a prospect for the AIRA Residence project and herein wish to take the opportunity to formalize your agency appointment.</p><p>As you know, AIRA Residence is a very special project due to its unique location, low density and harmonious fusion of Asian and European design aesthetics. AIRA has been almost exclusively designed for owner-occupiers and already houses a marquee family of residents from all segments of local and international society. Our brand speaks to those who instinctively understand our language and our way of being.</p><p>Your firm&apos;s representative will be required to escort the Prospect through the development and to lead the sales pitch. One of our Relationship Managers will accompany the Prospect/Salesperson and provide support whenever required. Our RMs are very well trained in the product, thus their presence will reinforce SPSB&apos;s commitment to your Prospect(s).</p><p>We welcome your initiative to introduce both local and foreign buyers. With regards international sales, we define a &lsquo;foreign buyer&rsquo; in the following manner:</p><p><b>International Sales &ndash; Definition of a Foreign Buyer</b></p><ol className="agency-definition"><li>Any individual, corporation or company that is a foreign national and wishes to purchase a property in Malaysia for investment or dwelling purposes and is subject to restrictions or guidelines set by FIC or by any other related guideline related to foreign property purchase.</li><li>Individuals who are not Malaysian citizens seeking to purchase for vacation/second home market under Malaysia My Second Home (MM2H).</li><li>International Sales do not include individual purchasers bearing NRIC, red IC, PR holders, UN special pass holders or foreign nationals via marriage, work assignments or the like.</li></ol><CompanyFooter/><LetterPageNumber page={1}/></section></article>
    <article className="letter source-letter acceptance-exact notice-sheet agent-commission-sheet agency-table-page"><section className="notice-page agent-commission-page"><CompanyEmblem/><h2>Sales Commission Structure</h2><p>As an Appointed Agent you will gain entitlement to the following Sales Commission structure:</p><AgencyCommissionTable/><p><i>NB: The Commission structure shown in the above Table is valid for <b>12 months</b> from the date of this letter.</i></p><p>The Sales Commission for both Towers &lsquo;A&rsquo; &amp; &lsquo;B&rsquo; will be paid in Ringgit Malaysia within 30 days of our receipt of the following:</p><ul className="agent-commission-list"><li>a stamped copy of the Sales &amp; Purchase Agreement (SPA)</li><li>a copy of the relevant State Authority&apos;s Consent Approval for Foreigners; and</li><li>the Agent&apos;s Tax Invoice</li></ul><p>You shall at all times sell the units at the List Price approved by us and shall not adjust, revise, increase or amend the selling price for the units. Given the scarcity of units available for purchase in AIRA Residence and our philosophy of protecting purchaser&apos;s investment, the List Prices quoted are <b>fixed</b> and non-negotiable.</p><p>As the sale of units @ AIRA Residence is on a first-come-first-serve basis, the Appointed Agent is encouraged to check with SPSB on the availability of units and to confirm the List Prices from time to time in case there has been a price increase.</p><p>Please also note that you are strictly prohibited to advertise AIRA in any media platform without our approval.</p><LetterPageNumber page={2}/></section></article>
    <article className="letter source-letter acceptance-exact notice-sheet agent-commission-sheet agency-closing-page"><section className="notice-page agent-commission-page"><CompanyEmblem/><p>I trust that the above outline is clear, however, should you require any further clarification please contact {primaryContact}.{secondContact} for further assistance.</p><p>We look forward to working with you and your team and hope that our collaboration on AIRA Residence is a productive and profitable relationship for both companies.</p><p className="agent-commission-closing">Yours faithfully,<br/><i>For and on behalf of <b>SELANGOR PROPERTIES SDN. BHD.</b></i></p><ApprovalSignature content={content} hideCopy templateSignatory/><LetterPageNumber page={3}/></section></article>
    <article className="letter source-letter acceptance-exact notice-sheet agent-commission-sheet"><section className="notice-page agent-commission-page agent-commission-acceptance"><CompanyEmblem/><h2>ACCEPTANCE</h2><div className="agent-acceptance-subject"><b>AGENCY APPOINTMENT TO THE AIRA RESIDENCE DEVELOPMENT</b><br/><b>No. 8, Jalan Batai, Bukit Damansara, Kuala Lumpur</b></div><p>We, {agency||"____________________"} agree to become an Appointed Agent for AIRA Residence condominium project on the basis of the terms and conditions outlined herein and further, agree to adhere to the policies and sales procedures set forth by Selangor Properties Sdn. Bhd. and to always represent the project honestly and with the highest levels of professional conduct.</p><div className="agent-acceptance-signature"><span/><p>Signature:</p><p><b>Name:</b><i/></p><p><b>I/C No.:</b><i/></p><p><b>Date:</b><i/></p></div><LetterPageNumber page={4}/></section></article>
  </div>;
}

function AgentCommissionLetter({content}:{content:Content}){
  const agency=value(content,"agent_company","");
  const agencyDetails=agencyLetterDetails(agency,{company:agency,address:value(content,"agent_address",""),agent_name:value(content,"agent_name",""),agent_designation:value(content,"agent_designation",""),agent_mobile:value(content,"agent_mobile",""),agent_email:value(content,"agent_email","")});
  const enteredAgencyAddress=value(content,"agent_address","");
  const agencyAddress=enteredAgencyAddress
    ? noticeAddressLines(enteredAgencyAddress)
    : /\bIQI\b/i.test(agency)?["9-3, 3rd Floor, Medan Klang Lama 28,","Jalan Klang Lama,","58000 Kuala Lumpur."]:[];
  const purchaser=value(content,"customer_name").toUpperCase();
  const unit=value(content,"unit_number");
  const price=number(content,"purchase_price");
  const netPurchasePrice=Math.max(price-number(content,"rebate_amount"),0);
  const priceText=`RM${new Intl.NumberFormat("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2}).format(price)}`;
  const netPriceText=`RM${new Intl.NumberFormat("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2}).format(netPurchasePrice)}`;
  const letterIssuedAt=value(content,"letter_issued_at","");
  return <div className="agent-commission-letter">
    <article className="letter source-letter acceptance-exact notice-sheet agent-commission-sheet agent-commission-page-one">
      <section className="notice-page agent-commission-page">
        <CompanyEmblem/>
        <p className="notice-date"><CurrentLetterDate date={letterIssuedAt}/></p>
        <p className="notice-recipient agent-recipient">{agencyDetails.contactName&&<><b>{agencyDetails.contactName}</b><br/></>}{agencyDetails.contactPosition&&<><b>{agencyDetails.contactPosition}</b><br/></>}<b>{agency}</b><br/>{agencyAddress.map((line,index)=><span key={line}>{line}{index<agencyAddress.length-1&&<br/>}</span>)}</p>
        <p className="notice-greeting">{agencyDetails.greeting}</p>
        <p className="notice-subject agent-fee-subject"><b>AGENT&apos;S FEE ARRANGEMENT<br/>UNIT {unit}<br/>PURCHASER: {purchaser}<br/>PURCHASE PRICE: {priceText}</b></p>
        <dl className="agent-commission-facts">
        </dl>
        <p>We refer to your letter of appointment{agencyDetails.appointmentDate?<> dated {agencyDetails.appointmentDate}</>:null} and the recent sale of Unit {unit} to the abovementioned purchaser.</p>
        <p>We are pleased to advise that in the case of this sale only, the agent&apos;s commission will be increased from 2.00% to <b>3.00%</b> of the Net Purchase Price of <b>{netPriceText}</b>.</p>
        <p>The Sales Commission will be paid in Ringgit Malaysia within 30 days of our receipt of the following:</p>
        <ul className="agent-commission-list"><li>a stamped copy of the Sales &amp; Purchase Agreement (SPA);</li><li>the Agent&apos;s Tax Invoice.</li></ul>
        <p>We look forward to continuing our working collaboration and wish you every success in supporting our sales efforts during the year ahead.</p>
        <p className="agent-commission-closing">Yours faithfully,<br/><i>For and behalf <b>SELANGOR PROPERTIES SDN. BHD.</b></i></p>
        <ApprovalSignature content={content} hideCopy templateSignatory/>
        <CompanyFooter/>
      </section>
    </article>
  </div>;
}

function BookingFormExact({content}:{content:Content}){
  const purchaser=value(content,"customer_name","");const purchaser2=value(content,"customer_name_2","");const price=number(content,"purchase_price");const earnest=price*.02;const balance=price*.08;
  const address=value(content,"customer_address","").split(/\r?\n|,/).map(line=>line.trim()).filter(Boolean).slice(0,4);
  const page=(number:number,children?:ReactNode)=><figure className="booking-template-page" key={number}><img src={`/templates/booking-form-page-${number}.png`} alt={`Booking Form template page ${number}`}/>{children}</figure>;
  const field=(text:string,left:number,top:number,size=14,weight=400)=><span className="booking-template-field" style={{left:`${left/11.9}%`,top:`${top/16.84}%`,fontSize:`${size/11.9}cqw`,fontWeight:weight} as CSSProperties}>{text}</span>;
  const details=[
    [purchaser,144,698],[value(content,"customer_salutation","").toString(),366,698],[value(content,"customer_tin","").toString(),544,698],[value(content,"customer_nationality","").toString(),730,698],[value(content,"customer_sex","").toString(),880,698],[value(content,"customer_race","").toString(),990,698],
    [purchaser2,144,744],[value(content,"customer_salutation_2","").toString(),366,744],[value(content,"customer_tin_2","").toString(),544,744],[value(content,"customer_nationality_2","").toString(),730,744],[value(content,"customer_sex_2","").toString(),880,744],[value(content,"customer_race_2","").toString(),990,744],
    [value(content,"customer_ic","").toString(),144,934],[value(content,"customer_ic_2","").toString(),144,980],
    [value(content,"customer_occupation","").toString(),810,934],[value(content,"customer_occupation_2","").toString(),810,980],
    [value(content,"contact_person","").toString(),150,1218],[value(content,"contact_person_2","").toString(),150,1264],[value(content,"customer_phone","").toString(),500,1218],[value(content,"customer_phone_2","").toString(),500,1264],[value(content,"customer_email","").toString(),790,1218],[value(content,"customer_email_2","").toString(),790,1264],
  ] as [string,number,number][];
  return <section className="booking-template-document">
    {page(1,<>{field(purchaser,176,510)}{field(purchaser2,176,558)}{field(value(content,"customer_ic",""),176,668)}{field(value(content,"customer_ic_2",""),176,716)}{address.map((line,index)=>field(line,104,832+index*48))}{field(formattedDate(content.sale_date),176,1032)}{field(value(content,"project_name","Residensi Aira Damansara (Aira Residence Damansara)"),356,1340,13,700)}{field(value(content,"unit_number",""),470,1388,13,700)}{field(value(content,"storey_number",""),704,1388,13,700)}{field(purchaser,360,1456,13,700)}{field(purchaser2,360,1504,13,700)}</>)}
    {page(2,<>{field(`RM ${new Intl.NumberFormat("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2}).format(earnest)}`,176,772,13)}{field(new Intl.NumberFormat("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2}).format(earnest),630,772,13)}{field(`RM ${new Intl.NumberFormat("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2}).format(balance)}`,616,954,13)}{field(new Intl.NumberFormat("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2}).format(balance),616,1000,13)}</>)}
    {page(3)}{page(4)}
    {page(5,<>{field(value(content,"unit_number",""),388,202,12)}{field(value(content,"storey_number",""),388,250,12)}{field(value(content,"unit_type",""),388,298,12)}{field(value(content,"floor_area_sqm",""),532,348,12)}{field(value(content,"floor_area",""),840,348,12)}{field(new Intl.NumberFormat("en-MY",{minimumFractionDigits:2,maximumFractionDigits:2}).format(price),430,398,12)}{field(value(content,"car_parking_bay",""),388,446,12)}{details.map(([text,left,top])=>text?field(text,left,top,11):null)}{address.map((line,index)=>field(line,150,1380+index*44,11))}</>)}
  </section>
}

function InventoryConfirmationLetter({content}:{content:Content}){
  const purchaser=value(content,"customer_name");
  const purchaser2=value(content,"customer_name_2","");
  const salutation=value(content,"customer_salutation","Purchaser");
  const salutation2=value(content,"customer_salutation_2","");
  const unit=value(content,"unit_number");
  const inventoryPrice=number(content,"inventory_payment_amount")||number(content,"quoted_id_net_selling_price");
  const firstName=(name:string)=>name.trim().split(/\s+/)[0]||"Purchaser";
  const named=(name:string,salute:string)=>`${salute?`${salute.toUpperCase()} `:""}${name.toUpperCase()}`;
  const purchaserLabel=named(purchaser,salutation);
  const purchaser2Label=purchaser2?named(purchaser2,salutation2):"";
  return <div className="inventory-letter-exact">
    <article className="letter source-letter acceptance-exact notice-sheet">
      <section className="notice-page inventory-page">
        <CompanyHead/>
        <p className="notice-date"><CurrentLetterDate date={value(content,"letter_issued_at","")}/></p>
        <p className="notice-recipient"><b>{purchaserLabel}{purchaser2Label&&<><br/>{purchaser2Label}</>}</b><br/><NoticeAddress address={value(content,"customer_address")}/></p>
        <p>Dear {salutation} {firstName(purchaser)}{purchaser2&&<> &amp; {salutation2} {firstName(purchaser2)}</>},</p>
        <div className="inventory-subject"><span>Re:</span><b>AIRA RESIDENCE<br/>CONFIRMATION OF INVENTORIES FOR UNIT {unit}</b></div>
        <p>Greetings from AIRA Residence&hellip;.</p>
        <p>Thank you for taking the next step towards culminating your purchase of the abovementioned unit which features an interior design crafted by Piet Boon Studio, one of Europe&rsquo;s leading interior design firms based in Amsterdam.</p>
        <p>The attached Schedule of Inventories for Unit {unit} is included in the sale on an <i>&ldquo;as is where is&rdquo;</i> basis at a selling price of <b>{money(inventoryPrice)}</b>.</p>
        <p>Please note that we make no express or implied warranties or representations about the working condition, durability, fitness for purpose, or merchantability of the inventories <i>&ldquo;as is where is&rdquo;</i> basis. Furthermore, from the date of deemed delivery of vacant possession of the abovementioned unit, we will not be accountable to you for any incidental or indirect losses or damages arising from the use of the mentioned inventories.</p>
        <p>We kindly ask that you sign the acknowledgement and acceptance below.</p>
        <p>Once again, congratulations for becoming part of the AIRA family.</p>
        <p className="inventory-closing">Yours sincerely,<br/><i>For and on behalf of</i> <b>Selangor Properties Sdn. Bhd.</b></p>
        <ApprovalSignature content={content} hideCopy/>
        <CompanyFooter/>
        <LetterPageNumber page={1}/>
      </section>
    </article>
    <article className="letter source-letter acceptance-exact notice-sheet">
      <section className="notice-page inventory-page inventory-ack-page">
        <CompanyEmblem/>
        <h2>ACKNOWLEDGEMENT &amp; ACCEPTANCE</h2>
        <p>{purchaser2?<>We, <b>{purchaserLabel} (NRIC: {value(content,"customer_ic","")})</b> and <b>{purchaser2Label} (NRIC: {value(content,"customer_ic_2","")})</b></>:<>I, <b>{purchaserLabel} (NRIC: {value(content,"customer_ic","")})</b></>} hereby acknowledge receipt of this letter, and confirm my understanding of, and agreement to the contents of this letter.</p>
        <div className={`inventory-ack-signatures ${purchaser2?"two":"one"}`}>{[purchaser,...(purchaser2?[purchaser2]:[])].map((name,index)=><div key={`${name}-${index}`}><p>Signature: <span/></p><p>Name: <span/></p><p>NRIC No. <span/></p><p>Date: <span/></p></div>)}</div>
        <LetterPageNumber page={2}/>
      </section>
    </article>
  </div>
}

function HovpLetterExact({content}:{content:Content}){
  const purchaser=value(content,"customer_name");
  const unit=value(content,"unit_number");
  const tower=towerFromUnit(unit);
  const salesperson=value(content,"salesperson_name","");
  const salespersonDesignation=value(content,"salesperson_designation","");
  const salespersonMobile=value(content,"salesperson_mobile","");
  const salespersonEmail=value(content,"salesperson_email","");
  const hovpDate=value(content,"hovp_date","");
  return <div className="hovp-exact">
    <article className="letter source-letter hovp-letter hovp-sheet">
      <HovpHead/>
      <p className="notice-date"><CurrentLetterDate date={value(content,"letter_issued_at","")}/></p>
      <p className="notice-recipient"><b>{purchaser.toUpperCase()}</b><br/><NoticeAddress address={value(content,"customer_address")}/></p>
      <p className="notice-greeting">{purchaserGreeting(content)}</p>
      <h1 className="source-subject">Re: &nbsp; AIRA Residence &ndash; Handover of Vacant Possession</h1>
      <p>We refer to your purchase of Unit <b>{unit}</b>, AIRA Residence (&ldquo;Unit&rdquo;).</p>
      <p>We are pleased to inform you that vacant possession of the Unit is available for handover on <b><CurrentLetterDate date={hovpDate}/></b>.</p>
      <p>The handover of the Unit shall be on the following basis:</p>
      <ol className="hovp-terms">
        <li><span>As-Is, Where-Is Basis and No Defect Liability Period</span><p>The Unit, including all fixtures, fittings, furniture, appliances and other items within the Unit, is handed over and accepted on an &ldquo;as-is, where-is&rdquo; basis in its existing condition at the time of handover, in accordance with the terms of the Sale and Purchase Agreement (&ldquo;SPA&rdquo;).</p></li>
        <li><span>Handover Items</span><p>The applicable keys, access cards, remote controls and other handover items relating to the Unit will be handed over upon the completion of procedures and documentation required for the handover of vacant possession of the Unit, including the signing of the relevant handover documents, delivery of keys, access cards and remotes, and fulfilment of the applicable handover requirements imposed by SPSB.</p></li>
        <li><span>Building Management</span><p>Following handover, matters relating to the building, common areas, facilities and services should be referred to AIRA Building Management.</p></li>
      </ol>
      <p className="management-contact"><b>AIRA Building Management</b><br/>AIRA Residence Lobby (Ground Floor)<br/>Tel: 03-2011 5908<br/>Email: <a href="mailto:airaresidencemgmt@gmail.com">airaresidencemgmt@gmail.com</a></p>
      <ol className="hovp-terms hovp-contact-term" start={4}>
        <li><span>Handover Coordination</span><p>For matters relating to the HOVP and handover arrangements, please contact:</p><p className="hovp-contact">Name: {salesperson}<br/>Designation: {salespersonDesignation}<br/>Mobile: {salespersonMobile}<br/>Email: {salespersonEmail}</p></li>
      </ol>
      <p>Please sign the HOVP Handover Acknowledgement below as confirmation of receipt and acceptance of vacant possession.</p>
      <p>Thank you.</p>
      <p>Yours faithfully,<br/>For and behalf SELANGOR PROPERTIES SDN. BHD.</p>
      <ApprovalSignature content={content} hideCopy templateSignatory/>
      <CompanyFooter/><LetterPageNumber page={1}/>
    </article>
    <article className="letter source-letter hovp-sheet hovp-ack-sheet">
      <HovpHead/>
      <h2 className="hovp-ack-title">HOVP HANDOVER ACKNOWLEDGEMENT</h2>
      <p className="hovp-ack-project"><b>AIRA Residence</b></p>
      <dl className="hovp-ack-fields"><div><dt>Tower</dt><i>:</i><dd>{tower}</dd></div><div><dt>Unit No.</dt><i>:</i><dd>{unit}</dd></div><div><dt>HOVP Date</dt><i>:</i><dd><CurrentLetterDate date={hovpDate}/></dd></div></dl>
      <p className="hovp-ack-text">I/We acknowledge receipt of the keys, access cards, remote controls and other applicable handover items for the above Unit and confirm that vacant possession has been handed over and accepted on an &ldquo;as-is, where-is&rdquo; basis.</p>
      <div className="hovp-ack-signatures">
        <p className="hovp-ack-column-title">Purchaser</p><p className="hovp-ack-column-title">For Selangor Properties Sdn. Bhd.</p>
        <div className="hovp-ack-signature-row"><div className="hovp-ack-field"><dt>Signature</dt><i>:</i><dd/></div><div className="hovp-ack-field"><dt>Signature</dt><i>:</i><dd/></div></div>
        <div className="hovp-ack-signature-row"><div className="hovp-ack-field"><dt>Purchaser&rsquo;s Name</dt><i>:</i><dd>{purchaser}</dd></div><div className="hovp-ack-field"><dt>Name</dt><i>:</i><dd/></div></div>
        <div className="hovp-ack-signature-row"><div className="hovp-ack-field"><dt>NRIC/Passport No.</dt><i>:</i><dd>{value(content,"customer_ic","")}</dd></div><div className="hovp-ack-field"><dt>Designation</dt><i>:</i><dd/></div></div>
        <div className="hovp-ack-signature-row"><div className="hovp-ack-field"><dt>Date</dt><i>:</i><dd/></div><div className="hovp-ack-field"><dt>Date</dt><i>:</i><dd/></div></div>
      </div>
      <LetterPageNumber page={2}/>
    </article>
  </div>;
}

function Letter({content,title,children}:{content:Content;title:string;children:ReactNode}){return <article className="letter source-letter"><div className="source-band"><span>Step {documentSteps[content.document_type as DocumentType]||""}</span><b>{title}</b><small>Generated from approved record</small></div><CompanyHead/><p><CurrentLetterDate/></p><p><b>{value(content,"customer_name").toUpperCase()}</b><br/>{value(content,"customer_address")}</p>{children}<CompanyFooter/></article>}

function ProspectOfferForm({content}:{content:Content}){
  const approved=number(content,"approved_selling_price")||number(content,"purchase_price");
  const proposed=number(content,"purchase_price");
  const additional=number(content,"additional_revenue");
  const discount=number(content,"repeat_buyer_discount");
  const rebate=number(content,"rebate_amount");
  const floorArea=number(content,"floor_area");
  const net=Math.max(proposed-rebate,0);
  const total=discount+rebate;
  const psf=(amount:number)=>floorArea>0?` (RM${new Intl.NumberFormat("en-MY",{maximumFractionDigits:0}).format(amount/floorArea)} psf)`:"";
  const pct=(amount:number)=>approved>0?`${((amount/approved)*100).toFixed(2)}%`:"0.00%";
  const assistants=[value(content,"salesperson_name",""),value(content,"pop_assisting_member_2","")].filter(Boolean).join(" / ");
  return <article className="letter source-letter pop-form"><div className="source-band"><span>Step {documentSteps.pre_booking_form}</span><b>Prospect Offer Proposal Form</b><small>Editable POP record</small></div><div className="pop-title"><div>SALES<br/><b>PROSPECT OFFER PROPOSAL FORM</b></div><strong>AIRA<br/><small>RESIDENCE</small></strong></div><dl className="pop-grid"><Fact label="Introduction By - Agent">{value(content,"pop_introduction_agent","NOT APPLICABLE")}</Fact><Fact label="SPSB">{value(content,"pop_introduction_spsb","DIRECT SALES")}</Fact><Fact label="Team Member Assisting">{assistants}</Fact><Fact label="Purchaser's Name">{[value(content,"customer_name",""),value(content,"customer_name_2",""),value(content,"customer_name_3","")].filter(Boolean).map((name,index,array)=><span key={`${name}-${index}`}>{index+1}. {name}{index<array.length-1&&<br/>}</span>)}</Fact><Fact label="Unit No.">{value(content,"unit_number")}</Fact><Fact label="Unit Type">{value(content,"unit_type").toUpperCase()}</Fact><Fact label="Size">{value(content,"floor_area")} ft²</Fact><Fact label="Approved Selling Price">{money(approved)}{psf(approved)}</Fact><Fact label="Actual Proposed Selling Price">{money(proposed)}{psf(proposed)}</Fact><Fact label="Additional Revenue">{money(additional)}</Fact><Fact label="Repeat Buyer Discount Offered">{money(discount)} &nbsp; &apos;A&apos; &nbsp; {pct(discount)}</Fact><Fact label="SPA Price">{money(proposed)}{psf(proposed)}</Fact><Fact label="INCENTIVES - ID Value of any Rebate being proposed for the Purchaser">{money(rebate)} &nbsp; &apos;B&apos; &nbsp; {pct(rebate)}</Fact><Fact label="Hence, PROPOSED NET SELLING PRICE">{money(net)}{psf(net)}</Fact><Fact label="Hence: Total Value of Incentives">{money(total)} = A + B</Fact></dl><PopApproval content={content}/></article>
}

function PopApproval({content}:{content:Content}){const date=approvalDate(content.sale_date);const salesperson=value(content,"salesperson_name","N/A");const assistant=value(content,"pop_assisting_member_2","");return <section className="pop-approvals"><div className="pop-approval-row"><section><h3>1. SBDM/BDM&apos;s Proposal:</h3><div className="pop-approval-line"/><div className="pop-approval-meta"><span><b>{salesperson}</b><br/>Business Development Manager{assistant&&<><br/><b>{assistant}</b><br/>Senior Relationship Manager</>}</span><span>Date<br/><b>{date}</b></span></div></section><div className="pop-approval-input"><b>Notes:</b><br/>{value(content,"pop_proposal_note","")}<br/><br/><b>Conditions of Sale:</b><br/>{value(content,"pop_conditions_note","")}</div></div><div className="pop-approval-row"><section><h3>2. Comments/Approval:</h3><div className="pop-approval-line"/><div className="pop-approval-meta"><span>Director of Property</span><span>Date<br/><b>{date}</b></span></div></section><div className="pop-approval-input">{value(content,"pop_comments_note","")}</div></div></section>}

function BookingForm({content}:{content:Content}){const price=number(content,"purchase_price");const earnest=number(content,"booking_fee");const balanceDeposit=Math.max(price*.08,0);const purchaser=value(content,"customer_name");const purchaser2=value(content,"customer_name_2","");return <article className="letter source-letter booking-letter"><CompanyHead/><h1 className="source-subject">BOOKING FORM</h1><p><b>Purchaser's Name:</b><br/>1. {purchaser}<br/>{purchaser2?`2. ${purchaser2}`:"2. "}</p><p><b>Purchaser's NRIC / Passport / Company No.:</b><br/>1. {value(content,"customer_ic")}<br/>{purchaser2?`2. ${value(content,"customer_ic_2")}`:"2. "}</p><p><b>Purchaser's Address:</b><br/>{value(content,"customer_address")}</p><p>Date : {formattedDate(content,"sale_date")}</p><p>To : <b>SELANGOR PROPERTIES SDN. BHD.</b><br/>Level 3, Block D, The FIVE @ KPD<br/>Kompleks Pejabat Damansara, Jalan Dungun, Damansara Heights, 50490 Kuala Lumpur, Malaysia</p><p>Dear Sirs,</p><h2 className="source-subject">OFFER TO PURCHASE</h2><p>I/We, the undersigned, hereby irrevocably and unconditionally offer to purchase (&ldquo;Offer&rdquo;) from you the Property at the Purchase Price based on the terms hereinafter appearing and subject to the terms and conditions stipulated in the Sale and Purchase Agreement (&ldquo;SPA&rdquo;), the Deed of Mutual Covenants and all other documents in relation to the sale of the Property to be executed by me/us in accordance with paragraph 3 below (&ldquo;Sale Documents&rdquo;). I/we hereby agree and confirm that the sale and purchase of the Property shall be on the following basis:</p><ol><li>on an as is where is basis;</li><li>free from all encumbrances;</li><li>subject to the existing category of land use and all restrictions in interest and conditions, whether express or implied, endorsed on and contained in the document of title;</li><li>the Purchase Price shall be final and conclusive, and not subject to any adjustment or variation unless expressly provided in the Sale Documents; and</li><li>I/we have examined and inspected, or is deemed to have examined and inspected the Property as a whole and conducted the necessary due diligence, and is satisfied with the state, nature, boundaries, positions, area, measurements, status and condition of the Property and accepts the Property in such state, nature, boundaries, positions, area, measurements, status and condition in every respect, and I/we shall be deemed to have notice and full knowledge of the same and effect thereof.</li></ol><p>I/We acknowledge and agree that I/we am/are required to pay you ten per centum (10%) of the Purchase Price (&ldquo;Deposit&rdquo;). I/We hereby deposit with you a non-refundable sum of Ringgit Malaysia {money(earnest)}, being the sum equivalent to two per centum (2%) of the Purchase Price (&ldquo;Earnest Deposit&rdquo;) only by way of my/our cheque made in your favor towards part payment of the Deposit.</p><p>Subject to you accepting the Offer by issuing to me/us a written notice (&ldquo;Acceptance Notice&rdquo;) on such date as you may notify me/us, I/we agree and undertake to execute the Sale Documents within fourteen (14) days from the date of my/our receipt of the Acceptance Notice (&ldquo;Execution Period&rdquo;) and to pay the balance of the Deposit of Ringgit Malaysia {money(balanceDeposit)}, being the sum equivalent to eight per centum (8%) of the Purchase Price (&ldquo;Balance Deposit&rdquo;) in accordance with the SPA upon my/our execution of the Sale Documents.</p><p>If I/we fail to execute the Sale Documents or pay the Balance Deposit within the Execution Period for any reason whatsoever, we acknowledge and agree that the Earnest Deposit shall be forfeited by you as agreed liquidated damages and shall not be refundable to me/us. In such event, the Offer shall be deemed to have lapsed and treated as withdrawn and cancelled, and have no further force and effect whatsoever. You shall then be at liberty to deal with and/or dispose the Property in any manner as you shall deem fit without any further notice to or reference to me/us and I/we shall have no claim whatsoever and howsoever against you and/or the Property arising from or in connection with this Offer.</p><p>I/We acknowledge and agree that I/we am/are required to pay you ninety per centum (90%) of the Purchase Price (&ldquo;Balance Purchase Price&rdquo;) within three (3) months from the date of the Sale Documents / six (6) weeks from the date on which I/we have obtained the State Authority Approval pursuant to Section 433B of the National Land Code (if applicable). The Purchaser shall execute the necessary documents and submit the application for State Authority Approval within 14 days from the date of the Sale Documents, and obtain such approval within 2 months from the date of the Sale Documents.</p><p>All payments shall be deemed paid only upon your receipt of such monies in cleared funds and in the event my/our cheque is stopped, dishonoured, rejected or bounced by the relevant financial institution for any reason whatsoever, the Offer shall be deemed to have lapsed and treated as withdrawn and cancelled, and have no further force and effect whatsoever. You shall then be at liberty to deal with the Property in any manner as you shall deem fit without any further reference to me/us and I/we shall have no claim whatsoever and howsoever against you and/or the Property.</p><p>The Acceptance Notice shall be deemed sufficiently served on me/us (i) if it is sent by registered post addressed to my/our address stated herein and the Acceptance Notice shall be deemed received by me/us upon the expiry of a period of three (3) days of posting of the Acceptance Notice, or (ii) if it is delivered by hand to me/us, it shall be deemed received by me/us upon delivery.</p><p>I/We further agree that I/we shall not howsoever assign, transfer, novate or nominate the Offer to any other party without your prior written consent, which consent shall be at your sole discretion and you shall have the right to refuse consent without assigning any reason whatsoever. I/We agree and acknowledge that in the event you grant such consent, you shall be entitled to impose any requirements, terms and conditions as you shall deem fit and I/we shall forthwith comply with the same at my/our own costs.</p><p>I/We further undertake that I/we shall not hold you responsible in any way, and I/we shall keep you fully indemnified against all claims, demands, suits, actions, prosecutions, fines, losses, damages, costs and expenses which may be instituted against or otherwise incurred or suffered by you in connection with or howsoever arising from my/our instructions or requests herein or the Offer.</p><p>Meanwhile, the following documents are enclosed herewith for your attention and further action:</p><ol><li>the duly completed Appendix setting out the Property details and Purchaser's particulars; and</li><li>(for individual) a photocopy of my/our identity card / passport; or (for company) a certified true copy of the latest Certificate of Incorporation, Change of Name Form (if applicable), Memorandum and Articles of Association, and Forms 24, 44 and 49.</li></ol><p>I/We further agree and give my/our consent to you to:</p><ol><li>collect, obtain, store, use, keep, use and process my/our Personal Data which have been provided to you herein and any other forms or documents, and/or howsoever by me/us as necessary or required for you to communicate with me/us, to prepare the Sale Documents and any other related documentation (if any), for any other matters or purposes pertaining to the Offer and/or my/our purchase of the Property, to provide services or carry out transactions which I/we have requested or authorized, and to send to me/us notifications and marketing materials on your projects or developments;</li><li>disclose my/our Personal Data to any appropriate authorities or third parties where required or permitted by law, or for legal purposes; and</li><li>release, furnish, disclose and provide my/our Personal Data and this Letter to the banks or financial institutions agreed by me/us for my/our application for financial facility in respect of my/our purchase of the Property.</li></ol><p>&ldquo;Personal Data&rdquo; includes all data defined in the Personal Data Protection Act 2010, and all data disclosed by me/us to you for the Offer, my/our purchase of the Property and other purposes as may be prescribed by you and consented to by me/us.</p><p>Yours faithfully,</p><Signature name={purchaser} role="Name and NRIC / Passport No."/>{purchaser2&&<Signature name={purchaser2} role="Name and NRIC / Passport No."/>}<section className="appendix-section"><h2 className="source-title compact">APPENDIX</h2><Facts content={content}/><h3>PROPERTY DETAILS</h3><Facts content={content}/><h3>PURCHASER'S PARTICULARS</h3><Facts content={content}/></section><CompanyFooter/></article>}

function AcceptanceLetter({content}:{content:Content}){const balance=Math.max(number(content,"purchase_price")*.1-number(content,"booking_fee"),0);const purchaser=value(content,"customer_name");const salutation=value(content,"customer_salutation","Purchaser");const salesperson=value(content,"salesperson_name","your sales and marketing agent");const agency=value(content,"agent_company","");const tower=towerFromUnit(value(content,"unit_number",""));return <article className="letter source-letter acceptance-letter"><CompanyHead/><p><CurrentLetterDate/></p><p><b>{purchaser.toUpperCase()}</b><br/>{value(content,"customer_address")}</p><p>Dear {salutation} {purchaser.split(" ")[0]},</p><h1 className="source-subject">RE: &nbsp; NOTICE OF ACCEPTANCE OF OFFER TO PURCHASE</h1><dl className="acceptance-facts"><Fact label="Project">{value(content,"project_name")}</Fact><Fact label="Property">Parcel No. {value(content,"unit_number")}{tower?`, Tower ${tower}`:""}</Fact><Fact label="Developer">Selangor Properties Sdn Bhd</Fact><Fact label="Proprietor">{value(content,"proprietor_name","Bangsar Hill Holdings Sdn. Bhd.")}</Fact><Fact label="Purchaser">{purchaser}</Fact><Fact label="Purchase Price">{money(content.purchase_price)}</Fact></dl><p>Greetings from the AIRA Residence team.</p><p>We thank you for your Offer to Purchase the Property described above, dated {formattedDate(content.sale_date)} (&ldquo;Offer&rdquo;). We are pleased that you have made such a discerning decision to purchase a unit in this award-winning development. We encourage you to discover more of the hidden treasures that only living in the exclusive enclave of Damansara Heights can offer.</p><p>You are just a few steps away from owning the Property and to help you to progress the path to completing the sale and purchase documentation, we are pleased to inform you that your Offer is accepted subject to your execution of the Sale and Purchase Agreement (&ldquo;SPA&rdquo;), the Deed of Mutual Covenants and all other relevant documents in relation to the sale and purchase of the Property (collectively &ldquo;Sale Documents&rdquo;) in the manner described below.</p><p>As a first step, we kindly ask that you to contact your sales and marketing agents, {salesperson}{agency?` from ${agency}`:""}, to fix an appointment to execute the Sale Documents within fourteen (14) days from the date of your receipt of this Letter.</p><section className="acceptance-page-two"><p>Secondly, to complete the sales process, please bring along the following documents during your appointment to execute the Sale Documents:</p><ol><li>a cheque or bank draft made in favour of &ldquo;Selangor Properties Sdn Bhd&rdquo; for a sum equivalent to <b>{money(balance)}</b>, being payment of the Balance Deposit of the Purchase Price as prescribed in the Sixth Schedule of the SPA; and</li><li>if you are an individual, your identity card or passport; or, if you are a corporation:<ol type="a"><li>a certified true copy of your company&rsquo;s board of directors&rsquo; and shareholders&rsquo; (if applicable) resolution authorizing (i) the purchase of the Property, and (ii) the execution of the Sale Documents, the memorandum of transfer in respect of the Property together with all relevant documents thereto and in respect of the sale and purchase of the Property, by way of affixation of your company&rsquo;s common seal and execution by your company&rsquo;s authorized signatories;</li><li>a certified true copy of the Authorised Signatory(ies)&rsquo;s NRIC, latest Certificate of Incorporation, Change of Name Form (if applicable), Memorandum and Articles of Association, and Forms 24, 44 and 49; and</li><li>the company&rsquo;s rubber stamp.</li></ol></li></ol><p>Once again, welcome to the AIRA Residence family - we look forward to the culmination of your purchase.</p><p>Yours faithfully,<br/>On behalf of Selangor Properties Sdn Bhd</p><ApprovalSignature content={content}/></section><CompanyFooter/></article>}

function RebateLetter({content}:{content:Content}){const purchaser=value(content,"customer_name");return <article className="letter source-letter rebate-letter rebate-exact"><CompanyHead/><p className="rebate-date"><CurrentLetterDate/></p><p className="rebate-recipient"><b>{purchaser.toUpperCase()}</b><br/>{value(content,"customer_address")}</p><p>Dear {value(content,"customer_salutation","Purchaser")} {purchaser.split(" ")[0]},</p><div className="rebate-subject"><span>Re:</span><b>AIRA RESIDENCE<br/>UNIT {value(content,"unit_number")} &ndash; CONFIRMATION OF REBATE OFFER</b></div><p>Greetings from AIRA Residence&hellip;</p><p>Thank you for taking the next step towards culminating your purchase of the abovementioned unit.</p><p>As agreed, a rebate of <b>{money(content.rebate_amount)}</b> has been approved and will be offset directly from the payment of your Balance Purchase Price that follows the signing of the Sale and Purchase Agreement (SPA) and payment of Balance Deposit under the Sixth Schedule.</p><p>Once again, congratulations for becoming part of the AIRA family.</p><p className="rebate-closing">Yours sincerely,<br/><i>For and on behalf of <b>SELANGOR PROPERTIES SDN. BHD.</b></i></p><ApprovalSignature content={content} hideCopy/><CompanyFooter/><LetterPageNumber page={1}/></article>}

function HovpLetter({content}:{content:Content}){const handover=value(content,"hovp_date","To be confirmed");const purchaser=value(content,"customer_name");const salesperson=value(content,"salesperson_name","");return <article className="letter source-letter hovp-letter"><CompanyHead/><p><CurrentLetterDate/></p><p><b>{purchaser.toUpperCase()}</b><br/>{value(content,"customer_address")}</p><p>Dear Sir or Madam,</p><h1 className="source-subject">RE: &nbsp; AIRA RESIDENCE - HANDOVER OF VACANT POSSESSION</h1><p>We refer to your purchase of Unit <b>{value(content,"unit_number")}</b>, AIRA Residence (&ldquo;Unit&rdquo;).</p><p>We are pleased to inform you that vacant possession of the Unit is available for handover on <b>{handover}</b>.</p><p>The handover of the Unit shall be on the following basis:</p><h3>As-Is, Where-Is Basis and No DLP</h3><p>The Unit, including all fixtures, fittings, furniture, appliances and other items within the Unit, is handed over and accepted on an &ldquo;as-is, where-is&rdquo; basis in its existing condition at the time of handover, in accordance with the terms of the Sale and Purchase Agreement (&ldquo;SPA&rdquo;).</p><h3>Handover Items</h3><p>The applicable keys, access cards, remote controls and other handover items relating to the Unit will be handed over upon completion of the handover formalities.</p><h3>Renovation and Alteration</h3><p>Following handover, any renovation, alteration or modification carried out within the Unit shall be at your own cost and responsibility.</p><h3>Building Management</h3><p>Following handover, matters relating to the building, common areas, facilities and building management shall be referred to AIRA Building Management.</p><p className="management-contact">AIRA Building Management<br/>Tel: 03-2011 5908<br/>Email: <a href="mailto:airaresidencemgmt@gmail.com">airaresidencemgmt@gmail.com</a></p><p>For matters relating to the HOVP and handover arrangements, please contact:</p><p className="hovp-contact">Name: {salesperson}<br/>Designation: <br/>Mobile: <br/>Email: </p><p>Please sign the HOVP Handover Acknowledgement below as confirmation of receipt and acceptance of vacant possession.</p><p>Thank you.</p><p>Yours faithfully,<br/>For and behalf SELANGOR PROPERTIES SDN. BHD.</p><ApprovalSignature content={content}/><section className="appendix-section hovp-acknowledgement"><h2 className="source-title compact">HOVP HANDOVER ACKNOWLEDGEMENT</h2><p><b>AIRA Residence</b></p><p>I/We acknowledge receipt of the keys, access cards, remote controls and other applicable handover items for the above Unit and confirm that vacant possession has been handed over and accepted on an &ldquo;as-is, where-is&rdquo; basis.</p><dl className="acceptance-facts"><Fact label="Tower">{value(content,"storey_number")}</Fact><Fact label="Unit No.">{value(content,"unit_number")}</Fact><Fact label="HOVP Date">{handover}</Fact></dl><div className="source-signatures"><Signature name={purchaser} role="Purchaser's name, NRIC / Passport No. and date"/><ApprovalSignature content={content}/></div></section><CompanyFooter/></article>}

function CompanyHead(){return <header className="source-letter-head"><img src="/selangor-properties-berhad-letterhead.png" alt="Selangor Properties Sdn. Bhd."/></header>}
function CompanyEmblem(){return <header className="source-letter-head source-letter-head-emblem"><img src="/selangor-properties-emblem.png" alt="Selangor Properties Sdn. Bhd."/></header>}
function HovpHead(){return <header className="hovp-letter-head"><img src="/aira-residence-logo.png" alt="AIRA Residence"/><img src="/selangor-properties-berhad-letterhead.png" alt="Selangor Properties Sdn. Bhd."/></header>}
function RebateSignatory({content}:{content:Content}){return <div className="rebate-signatory"><div className="rebate-signature-space"/><div className="rebate-signature-rule"/><b>{value(content,"authorised_signatory_name","")}</b><span>{value(content,"authorised_signatory_position","")}</span></div>}
function CompanyFooter(){return <footer className="source-footer"><div><b>SELANGOR PROPERTIES SDN. BHD.</b><span>Registration No. 196301000340 (5199-X)</span></div><div>Level 3, Block D, The FIVE @ KPD, Kompleks Pejabat Damansara, Jalan Dungun, Damansara Heights, 50490 Kuala Lumpur,<br/>Malaysia. <span className="footer-contact">t +603 2094 1122</span><span className="footer-contact">f +603 2095 0150</span></div></footer>}
function Facts({content}:{content:Content}){return <dl className="source-grid letter-facts"><Fact label="Project">{value(content,"project_name")}</Fact><Fact label="Property">Parcel No. {value(content,"unit_number")}</Fact><Fact label="Purchaser">{value(content,"customer_name")}</Fact><Fact label="Purchase price">{money(content.purchase_price)}</Fact></dl>}
function Fact({label,children}:{label:string;children:ReactNode}){return <div><dt>{label}</dt><dd>{children}</dd></div>}
function Signature({name,role}:{name:string;role:string}){return <div><span/><b>{name}</b><small>{role}</small></div>}
function ApprovalSignature({content,hideCopy=false,solicitorOnly=false,templateSignatory=false}:{content:Content;hideCopy?:boolean;solicitorOnly?:boolean;templateSignatory?:boolean}){const name=value(content,"authorised_signatory_name",templateSignatory?"BRIAN NEWMAN":"");const designation=value(content,"authorised_signatory_position",templateSignatory?"Director of Property":"");const solicitor=value(content,"solicitor_name","");const agency=value(content,"agent_company","");return <div className="approval-signature"><div className="signature-space"/><div className="signature-rule"/>{!templateSignatory&&<div>Authorized Signatory</div>}<div><b>{name}</b></div><div><b>{designation}</b></div>{!hideCopy&&<><div className="copy-line">c.c. &nbsp; {solicitor}</div>{!solicitorOnly&&agency&&<div className="copy-line agent-copy">c.c. &nbsp; {value(content,"salesperson_name","")}{value(content,"salesperson_name","")&&", "}{agency}</div>}</>}</div>}
