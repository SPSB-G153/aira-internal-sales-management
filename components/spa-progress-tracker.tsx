"use client";

import Link from "next/link";
import { useActionState, useMemo, useRef, useState } from "react";
import { recordTransmittalUpload, saveSpaProgress, type SpaTrackerState } from "@/lib/actions/sales";
import { privateReaderUrl } from "@/lib/private-reader";
import { hasRecordedBalanceDeposit, requiresForeignConsent } from "@/lib/sale-state";
import type { Sale } from "@/lib/types";

const money=(value:number)=>new Intl.NumberFormat("en-MY",{style:"currency",currency:"MYR"}).format(value);
const uploadFileTypes="application/pdf,.pdf,image/*,.jpg,.jpeg,.png,.gif,.webp,.bmp,.tif,.tiff,.heic,.heif";
const displayDate=(value:string|null|undefined)=>value?new Intl.DateTimeFormat("en-MY",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(`${value.slice(0,10)}T00:00:00Z`)):"—";
const addDays=(date:string,days:number)=>{const value=new Date(`${date}T00:00:00Z`);value.setUTCDate(value.getUTCDate()+days);return value.toISOString().slice(0,10);};
const addMonths=(date:string,months:number)=>{const value=new Date(`${date}T00:00:00Z`);value.setUTCMonth(value.getUTCMonth()+months);return value.toISOString().slice(0,10);};
const daysBetween=(from:string,to:string)=>Math.ceil((Date.parse(`${to}T00:00:00Z`)-Date.parse(`${from}T00:00:00Z`))/86400000);
const todayInMalaysia=()=>{const parts=Object.fromEntries(new Intl.DateTimeFormat("en",{timeZone:"Asia/Kuala_Lumpur",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(part=>[part.type,part.value]));return `${parts.year}-${parts.month}-${parts.day}`;};

type Alert={title:string;detail:string;due?:string;className:"generated"|"draft"|"confirmed"};
function dueAlert(title:string,due:string,today:string,detail:string):Alert{const remaining=daysBetween(today,due);if(remaining<0)return{title:`${title} overdue by ${Math.abs(remaining)} day${Math.abs(remaining)===1?"":"s"}`,detail,due,className:"draft"};if(remaining===0)return{title:`${title} due today`,detail,due,className:"draft"};return{title:`${title} due in ${remaining} day${remaining===1?"":"s"}`,detail,due,className:remaining<=3?"draft":"generated"};}
function trackerAlert(sale:Sale,noticeIssuedAt:string,today:string):Alert{
  const signingDue=sale.spa_signing_due_at||addDays(noticeIssuedAt,14);
  if(!sale.spa_signed_at)return dueAlert("SPA signing",sale.spa_signing_scheduled_at||signingDue,today,sale.spa_signing_scheduled_at?"Scheduled signing date":"14 days from Notice of Acceptance");
  if(!hasRecordedBalanceDeposit(sale))return{title:"8% balance pending",detail:"Record the 8% payment date, method and cheque / transfer reference.",className:"draft"};
  if(!sale.spa_developer_executed_at)return{title:"Executed SPA and MOT pending",detail:"Record when the completed softcopy or hardcopy is received from the solicitor.",className:"generated"};
  if(sale.foreign_consent_required&&!sale.foreign_consent_received_at)return dueAlert("Foreign consent",addMonths(sale.spa_signed_at,2),today,"Conditional period under the draft SPA");
  const paymentStart=sale.foreign_consent_required?sale.foreign_consent_received_at:sale.spa_signed_at;
  const paymentDue=paymentStart?(sale.foreign_consent_required?addDays(paymentStart,42):addMonths(paymentStart,3)):undefined;
  if(!sale.balance_purchase_price_received_at)return paymentDue?dueAlert("90% balance",paymentDue,today,"Record the date the remaining purchase-price balance was paid"):{title:"90% balance pending",detail:"Record the date the remaining purchase-price balance was paid.",className:"draft"};
  return{title:"Awaiting clearance letter",detail:"Upload the clearance letter when received to release the HOVP Letter.",className:"generated"};
}

export function SpaProgressTracker({sale,noticeIssuedAt,inventoryLetterId,showUnit,balanceUploads=[]}:{sale:Sale;noticeIssuedAt:string;inventoryLetterId?:string;showUnit?:{name:string;value:number};balanceUploads?:string[]}){
  const action=saveSpaProgress.bind(null,sale.id);const[state,formAction,pending]=useActionState<SpaTrackerState,FormData>(action,{});
  const balanceInput=useRef<HTMLInputElement>(null),inventoryInput=useRef<HTMLInputElement>(null),consentInput=useRef<HTMLInputElement>(null),transmittalInput=useRef<HTMLInputElement>(null);
  const[uploadMessage,setUploadMessage]=useState(""),[uploadError,setUploadError]=useState("");
  const existingBalanceReference=(sale.balance_deposit_reference||"").replace(/^OR verified\s*:?\s*/i,"");
  const[balanceDate,setBalanceDate]=useState(sale.balance_deposit_received_at||"");
  const[balanceMethod,setBalanceMethod]=useState(sale.balance_deposit_payment_method||"");
  const[balanceReference,setBalanceReference]=useState(existingBalanceReference);
  const[balanceReceiptAmount,setBalanceReceiptAmount]=useState<number|null>(hasRecordedBalanceDeposit(sale)?sale.purchase_price*.08:null);
  const[balanceReceiptReadAttempted,setBalanceReceiptReadAttempted]=useState(false);
  const[balanceUploadLabel,setBalanceUploadLabel]=useState("");
  const[balanceProofSaved,setBalanceProofSaved]=useState(balanceUploads.length>0);
  const[balanceConfirmed,setBalanceConfirmed]=useState(hasRecordedBalanceDeposit(sale));
  const hasInventory=sale.inventory_required??Boolean(showUnit||inventoryLetterId||sale.quoted_id_net_selling_price);
  const inventoryIncluded=sale.inventory_payment_not_required||sale.inventory_payment_reference==="Included in selling price";
  const[inventoryArrangement,setInventoryArrangement]=useState<"separate"|"included">(inventoryIncluded?"included":"separate");
  const[foreignConsent,setForeignConsent]=useState(requiresForeignConsent(sale));
  const[funding,setFunding]=useState<""|"cash"|"financing">(sale.purchase_funding_method||"");
  const today=todayInMalaysia();const alert=useMemo(()=>trackerAlert({...sale,foreign_consent_required:foreignConsent},noticeIssuedAt,today),[sale,foreignConsent,noticeIssuedAt,today]);const signingDue=sale.spa_signing_due_at||addDays(noticeIssuedAt,14);
  const nextSection=/^(?:SPA signing|8% balance)/i.test(alert.title)?1:/^Executed SPA/i.test(alert.title)?2:/^Foreign consent/i.test(alert.title)?3:/^(?:90% balance|Awaiting clearance)/i.test(alert.title)?4:0;
  const balanceDueBase=foreignConsent?sale.foreign_consent_received_at:sale.spa_signed_at;
  const balanceDue=balanceDueBase?(foreignConsent?addDays(balanceDueBase,42):addMonths(balanceDueBase,3)):null;
  const expectedBalance=sale.purchase_price*.08;
  const balanceAmountMismatch=balanceReceiptAmount!==null&&Math.abs(balanceReceiptAmount-expectedBalance)>=.01;
  const balanceAmountUnreadable=balanceReceiptReadAttempted&&balanceReceiptAmount===null;
  const balanceCanConfirm=balanceProofSaved&&balanceReceiptAmount!==null&&!balanceAmountMismatch;
  function enterBalanceReceiptAmount(raw:string){
    const parsed=raw===""?null:Number(raw);const amount=parsed!==null&&Number.isFinite(parsed)&&parsed>0?parsed:null;
    setBalanceReceiptAmount(amount);setBalanceConfirmed(false);setBalanceReceiptReadAttempted(true);
    if(amount===null){setUploadMessage("Enter the amount shown on the uploaded TT / OR to verify it against the expected 8% balance.");return;}
    const expectedBookingFee=sale.booking_fee||sale.purchase_price*.02;
    if(Math.abs(amount-expectedBalance)<.01){setUploadMessage("The entered amount matches the expected 8%. Complete the payment date, method and reference, then tick the confirmation below.");return;}
    setUploadMessage(Math.abs(amount-expectedBookingFee)<.01?`Wrong payment proof: ${money(amount)} is the 2% booking payment, not the required 8% balance of ${money(expectedBalance)}.`:`Amount mismatch: ${money(amount)} does not match the required 8% balance of ${money(expectedBalance)}.`);
  }
  async function upload(file:File,kind:"balance"|"inventory"|"foreign_consent"|"transmittal"){
    setUploadMessage("");setUploadError("");
    try{
      const label=kind==="transmittal"?`Other correspondence - ${file.name}`:`${kind==="balance"?"SPA Balance 8 Percent":kind==="inventory"?"Inventory Payment":"Foreign Consent Approval"} - ${file.name}`;
      const body=new FormData();body.set("sale_id",sale.id);body.set("unit_number",sale.unit_number||sale.sale_reference);body.set("filename",label);body.set("file",file,file.name);
      const response=await fetch(`${privateReaderUrl()}/save-file`,{method:"POST",body});const result=await response.json();if(!response.ok)throw new Error(result.detail||"The file could not be saved.");
      if(kind==="balance"){
        setBalanceProofSaved(true);setBalanceConfirmed(false);setBalanceReceiptReadAttempted(true);setBalanceReceiptAmount(null);setBalanceUploadLabel(label);
        try{
          const readBody=new FormData();readBody.set("file",file,file.name);
          const readResponse=await fetch(`${privateReaderUrl()}/extract-booking-fee`,{method:"POST",body:readBody});
          const readResult=await readResponse.json();
          if(readResponse.ok){
            const fields=(readResult.fields||{}) as Record<string,string>;
            const amount=Number(fields.booking_fee||0);const validAmount=Number.isFinite(amount)&&amount>0?amount:null;setBalanceReceiptAmount(validAmount);
            if(Math.abs(amount-expectedBalance)<.01){
              if(fields.sale_date)setBalanceDate(fields.sale_date);
              if(fields.payment_method)setBalanceMethod(fields.payment_method);
              if(fields.payment_reference)setBalanceReference(fields.payment_reference);
              await recordTransmittalUpload(sale.id,label);
              setUploadMessage("OR saved as proof. The amount matches the expected 8%. Check the extracted details and tick the confirmation below.");
            }else{
              setBalanceDate("");setBalanceMethod("");setBalanceReference("");
              const expectedBookingFee=sale.booking_fee||sale.purchase_price*.02;
              const isTwoPercent=validAmount!==null&&Math.abs(validAmount-expectedBookingFee)<.01;
              setUploadMessage(isTwoPercent?`Wrong payment proof: the uploaded amount ${money(validAmount??0)} is the 2% booking payment, not the required 8% balance of ${money(expectedBalance)}. Upload the correct 8% OR / receipt.`:`Amount mismatch: the uploaded amount does not match the required 8% balance of ${money(expectedBalance)}. It was not recorded. Upload the correct 8% OR / receipt.`);
            }
          }else{setBalanceDate("");setBalanceMethod("");setBalanceReference("");setUploadMessage("The app could not read the amount automatically from this TT / OR. Enter the amount shown on it below for verification.");}
        }catch{
          setBalanceDate("");setBalanceMethod("");setBalanceReference("");setUploadMessage("The app could not read the amount automatically from this TT / OR. Enter the amount shown on it below for verification.");
        }
      }else{await recordTransmittalUpload(sale.id,label);setUploadMessage("File saved and added to the internal Transmittal.");}
    }catch(error){setUploadError(error instanceof Error&&error.message!=="Failed to fetch"?error.message:"The hosted document store could not be reached. Please try again.");}
  }
  return <section className="card detail-card spa-tracker" id="transaction-tracker">
    <div className="page-header spa-tracker-head"><div><p className="eyebrow">Transaction tracker</p><h2>SPA, payment, MOT & completion</h2><p className="field-note">SPA and MOT are handled by the appointed solicitors. This app records progress only.</p></div><span className={`badge ${alert.className}`}>{alert.className==="draft"?"ACTION REQUIRED":alert.className==="confirmed"?"COMPLETED":"IN PROGRESS"}</span></div>
    <div className={`tracker-alert ${alert.className}`}><strong>{alert.title}</strong><span>{alert.detail}{alert.due?` · Due ${displayDate(alert.due)}`:""}</span></div>
    <div className="spa-timeline"><div><small>Notice issued</small><strong>{displayDate(noticeIssuedAt)}</strong></div><span>→</span><div><small>SPA target</small><strong>{displayDate(signingDue)}</strong></div><span>→</span><div><small>Current milestone</small><strong>{alert.title}</strong></div></div>
    <form action={formAction} className="spa-tracker-form"><input type="hidden" name="notice_issued_at" value={noticeIssuedAt}/>
      <div className="tracker-fields tracker-schedule"><label>Scheduled SPA signing date<input type="date" name="spa_signing_scheduled_at" defaultValue={sale.spa_signing_scheduled_at||""}/><small>Date arranged for the purchaser to sign the SPA.</small></label></div>
      <fieldset className={nextSection===1?"tracker-next-action":""}><legend>1. SPA signing and 10% deposit</legend><div className="tracker-fields"><label>Actual SPA signing date<input type="date" name="spa_signed_at" defaultValue={sale.spa_signed_at||""}/></label><label>8% payment date<input type="date" name="balance_deposit_received_at" value={balanceDate} onChange={e=>{setBalanceDate(e.target.value);setBalanceConfirmed(false);}}/></label><label>8% payment method<select name="balance_deposit_payment_method" value={balanceMethod} onChange={e=>{setBalanceMethod(e.target.value as Sale["balance_deposit_payment_method"]||"");setBalanceConfirmed(false);}}><option value="">Select</option><option value="cheque">Cheque</option><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option></select></label><label>8% cheque / transfer reference<input value={balanceReference} onChange={e=>{setBalanceReference(e.target.value);setBalanceConfirmed(false);}}/></label></div><input type="hidden" name="balance_deposit_reference" value={balanceConfirmed?`OR verified${balanceReference?`: ${balanceReference}`:""}`:""}/><input type="hidden" name="balance_deposit_verified" value={balanceConfirmed?"yes":"no"}/><input type="hidden" name="balance_receipt_amount" value={balanceReceiptAmount??""}/><p className="tracker-amount">Expected 8% balance: <strong>{money(expectedBalance)}</strong></p>{balanceReceiptAmount!==null&&balanceReceiptReadAttempted&&<p className={`receipt-reading ${balanceAmountMismatch?"mismatch":"match"}`}>Uploaded TT / OR amount <strong>{money(balanceReceiptAmount)}</strong>{balanceAmountMismatch?` — this does not match the expected ${money(expectedBalance)} and will not be recorded as 8%.`:" — amount matches."}</p>}{balanceAmountUnreadable&&<p className="receipt-reading mismatch"><strong>Amount not automatically readable.</strong> Enter the amount exactly as shown on the uploaded TT / OR below.</p>}{balanceReceiptReadAttempted&&<label className="tracker-choice">Amount shown on TT / OR (RM)<input type="number" min="0" step="0.01" value={balanceReceiptAmount??""} onChange={e=>enterBalanceReceiptAmount(e.target.value)}/></label>}<input ref={balanceInput} hidden type="file" accept={uploadFileTypes} onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f,"balance");}}/><button type="button" className="button secondary tracker-upload" onClick={()=>{if(balanceInput.current){balanceInput.current.value="";balanceInput.current.click();}}}>Upload 8% TT / OR / receipt</button>{balanceCanConfirm&&<label className="receipt-confirmation"><input type="checkbox" checked={balanceConfirmed} onChange={e=>{setBalanceConfirmed(e.target.checked);if(e.target.checked&&balanceUploadLabel)void recordTransmittalUpload(sale.id,balanceUploadLabel);}}/><span>I checked the uploaded TT / OR and confirm <strong>{money(expectedBalance)}</strong> was banked in.</span></label>}{balanceUploads.length>0&&<div className="field-note"><strong>Uploaded proof:</strong>{balanceUploads.map(item=><span key={item} style={{display:"block"}}>{item.replace(/^SPA Balance 8 Percent\s*-\s*/i,"")}</span>)}</div>}{uploadMessage&&<p className={`upload-message ${balanceAmountMismatch?"action-error":""}`}>{uploadMessage}</p>}{uploadError&&<p className="action-error">{uploadError}</p>}</fieldset>
      <fieldset className={nextSection===2?"tracker-next-action":""}><legend>2. Executed legal documents received</legend><p className="field-note">The solicitor handles all legal processing. Record when the completed SPA and MOT softcopy or hardcopy is received by you.</p><label>Completed documents received date<input type="date" name="spa_developer_executed_at" defaultValue={sale.spa_developer_executed_at||""}/></label></fieldset>
      <fieldset className={nextSection===3?"tracker-next-action":""}><legend>3. Foreign consent</legend><input type="hidden" name="foreign_consent_required" value={foreignConsent?"yes":"no"}/><label className="tracker-choice">Required for this purchaser?<select value={foreignConsent?"yes":"no"} onChange={event=>setForeignConsent(event.target.value==="yes")}><option value="no">No</option><option value="yes">Yes</option></select></label><div className={`tracker-fields ${foreignConsent?"":"disabled"}`}><label>Approval received<input disabled={!foreignConsent} type="date" name="foreign_consent_received_at" defaultValue={sale.foreign_consent_received_at||""}/></label></div><input ref={consentInput} hidden type="file" accept="application/pdf,image/*" onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f,"foreign_consent");}}/><button disabled={!foreignConsent} type="button" className="button secondary tracker-upload" onClick={()=>consentInput.current?.click()}>Upload foreign-consent approval</button><p className="field-note">Automatically set from the purchaser details. Change it here when a locally incorporated company is foreign-owned.</p></fieldset>
      <fieldset className={nextSection===4?"tracker-next-action":""}><legend>4. Purchase funding and balance</legend><label className="tracker-choice">Settlement route<select name="purchase_funding_method" value={funding} onChange={e=>setFunding(e.target.value as typeof funding)}><option value="">Select</option><option value="cash">Cash / own funds</option><option value="financing">Bank financing</option></select></label><div className="show-unit-master"><span>Calculated SPA balance</span><strong>90% of purchase price</strong><b>{money(sale.purchase_price*0.9)}</b></div><div className="tracker-fields"><label>Balance due date<input type="date" value={balanceDue||""} readOnly/></label><label>Balance payment received date<input type="date" name="balance_purchase_price_received_at" defaultValue={sale.balance_purchase_price_received_at||""}/></label></div><p className="field-note">The due date is calculated as three months from the SPA signing date, or six weeks from the foreign-consent approval date where applicable. The HOVP letter is released only after the balance payment received date is recorded.</p></fieldset>
      {hasInventory&&<fieldset><legend>5. Show-unit inventories</legend><input type="hidden" name="inventory_required" value="yes"/>{showUnit&&<div className="show-unit-master"><span>Approved show unit</span><strong>{showUnit.name}</strong><b>{money(showUnit.value)}</b></div>}<div className="inventory-arrangement"><button type="button" className={inventoryArrangement==="separate"?"selected":""} onClick={()=>setInventoryArrangement("separate")}>Separate inventory payment</button><button type="button" className={inventoryArrangement==="included"?"selected":""} onClick={()=>setInventoryArrangement("included")}>Included in selling price</button></div><input type="hidden" name="inventory_payment_arrangement" value={inventoryArrangement}/>{inventoryArrangement==="included"&&<input type="hidden" name="inventory_payment_amount" value={sale.inventory_payment_amount??showUnit?.value??""}/>}<div className={`tracker-fields inventory-payment-fields ${inventoryArrangement==="included"?"disabled":""}`}><label>Inventory value / separate amount (RM)<input disabled={inventoryArrangement==="included"} type="number" min="0" step="0.01" name="inventory_payment_amount" defaultValue={sale.inventory_payment_amount??showUnit?.value??""}/></label><label>Inventory payment date<input disabled={inventoryArrangement==="included"} type="date" name="inventory_payment_received_at" defaultValue={sale.inventory_payment_received_at||""}/></label><label>Inventory payment method<select disabled={inventoryArrangement==="included"} name="inventory_payment_method" defaultValue={sale.inventory_payment_method||""}><option value="">Select</option><option value="cheque">Cheque</option><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option></select></label><label>Inventory cheque / transfer reference<input disabled={inventoryArrangement==="included"} name="inventory_payment_reference" defaultValue={sale.inventory_payment_reference||""}/></label></div><div className="form-actions tracker-actions">{inventoryLetterId&&<Link className="button secondary" href={`/documents/${inventoryLetterId}`}>View inventory letter</Link>}<input ref={inventoryInput} hidden multiple type="file" accept="application/pdf,image/*" onChange={e=>{const files=Array.from(e.target.files??[]);if(files.length)void(async()=>{for(const file of files)await upload(file,"inventory");})();}}/><button disabled={inventoryArrangement==="included"} type="button" className="button secondary tracker-upload" onClick={()=>inventoryInput.current?.click()}>Upload inventory cheque(s) / receipt(s)</button></div>{inventoryArrangement==="separate"&&<p className="field-note">If the 8% and inventory cheques are in one uploaded file, enter the inventory amount, date and cheque number above. The combined file remains saved as supporting evidence.</p>}</fieldset>}
      {sale.spa_signed_at&&<fieldset><legend>Internal CCD Transmittal</legend><p className="field-note">Any additional cheque, letter or correspondence uploaded here is added to the Transmittal checklist by filename.</p><input ref={transmittalInput} hidden multiple type="file" accept="application/pdf,image/*" onChange={e=>{const files=Array.from(e.target.files??[]);if(files.length)void(async()=>{for(const file of files)await upload(file,"transmittal");})();}}/><button type="button" className="button secondary tracker-upload" onClick={()=>transmittalInput.current?.click()}>Upload other document for Transmittal</button></fieldset>}
      <div className="form-actions"><button className="button accent" disabled={pending}>{pending?"Saving…":"Save tracker progress"}</button><Link className="button secondary" href="/dashboard">Back to main</Link>{state.saved&&<span className="tracker-saved" role="status">Saved. Next action: {alert.title}. Follow the gold-highlighted section above.</span>}</div>{state.error&&<p className="action-error">{state.error}</p>}
    </form>
  </section>;
}
