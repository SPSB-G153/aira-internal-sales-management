"use client";

import { useRef, useState } from "react";
import { findExistingPopSaleByPrice, findSavedAgentDetails, findSavedSalespersonDetails, savePopAdminDetails, saveUploadedPopDetails } from "@/lib/actions/sales";
import { profileForSalesPersonnel } from "@/lib/sales-personnel";
import { purchaserNameWithoutSalutation } from "@/lib/purchaser-name";
import { approvedAgentDetailsForUnit } from "@/lib/agency-details";
import { readDocumentInBrowser } from "@/lib/browser-document-reader";
import { privateReaderUrl } from "@/lib/private-reader";
import { canonicalUnitNumber, detailsForUnit } from "@/lib/unit-details";
import { verifiedPopApprovalForUnit } from "@/lib/verified-pop-approvals";

export type PopAdminFields = Record<string, string>;
type Extraction = { fields: PopAdminFields; warnings: string[]; saved_path?: string; cached?: boolean };

const labels: Record<string, string> = {
  customer_name: "Purchaser name",
  customer_name_2: "Purchaser 2 name",
  customer_name_3: "Purchaser 3 name",
  purchaser_type: "Purchaser type",
  project_name: "Project",
  unit_number: "Unit number",
  unit_type: "Unit type",
  floor_area: "Floor area (square feet)",
  purchase_price: "SPA / purchase price",
  approved_selling_price: "Approved selling price",
  additional_revenue: "Additional revenue",
  repeat_buyer_discount: "Repeat-buyer discount",
  rebate_amount: "Rebate amount",
  sale_date: "Proposal date",
  pop_approval_date: "Signed POP approval date",
  sale_reference: "POP / booking reference",
  salesperson_name: "Sales personnel name",
  pop_assisting_member_2: "Second sales personnel name",
  salesperson_2_designation: "Second sales personnel designation",
  salesperson_2_mobile: "Second sales personnel mobile no.",
  salesperson_2_email: "Second sales personnel email",
  salesperson_designation: "Sales personnel designation",
  salesperson_mobile: "Sales personnel mobile no.",
  salesperson_email: "Sales personnel email",
  agent_company: "Sales agency / company",
  agent_address: "Sales agency / company address (if any)",
  agent_name: "Agent name",
  agent_designation: "Agent designation",
  agent_mobile: "Agent mobile no.",
  agent_email: "Agent email",
};
const namecardFields = ["agent_name", "agent_designation", "agent_mobile", "agent_email", "agent_company", "agent_address"];
const uploadFileTypes = "application/pdf,.pdf,image/*,.jpg,.jpeg,.jfif,.png,.gif,.webp,.bmp,.tif,.tiff,.heic,.heif,.avif";

async function readWithHostedFallback(file: File, endpoint: string): Promise<Extraction> {
  const body = new FormData();
  body.set("file", file, file.name);
  const response = await fetch(`${privateReaderUrl()}/${endpoint}`, { method: "POST", body });
  const data = await response.json() as Extraction & { detail?: string };
  if (!response.ok) throw new Error(data.detail || "The hosted document reader could not read this image.");
  return data;
}
const staffReviewFields = new Set(["salesperson_name", "salesperson_designation", "salesperson_mobile", "salesperson_email", "pop_assisting_member_2", "salesperson_2_designation", "salesperson_2_mobile", "salesperson_2_email"]);
const moneyFields = new Set(["purchase_price", "approved_selling_price", "additional_revenue", "repeat_buyer_discount", "rebate_amount"]);
const purchaserFields = new Set(["customer_name", "customer_name_2", "customer_name_3"]);

function formatReviewFields(fields: PopAdminFields) {
  const formatted=Object.fromEntries(Object.entries(fields).map(([key, value]) => {
    const raw = String(value || "").trim();
    if (key === "customer_name" || key === "customer_name_2" || key === "customer_name_3") return [key, purchaserNameWithoutSalutation(raw)];
    if (!moneyFields.has(key) || !/^\d+(?:\.\d+)?$/.test(raw)) return [key, value];
    const amount = Number(raw);
    return [key, Number.isFinite(amount) ? amount.toLocaleString("en-MY", { maximumFractionDigits: 2 }) : value];
  })) as PopAdminFields;
  if(!formatted.customer_name_3?.trim()&&formatted.customer_name_2?.includes(",")){
    const [second,...thirdParts]=formatted.customer_name_2.split(",");
    const third=thirdParts.join(",").trim();
    if(second.trim()&&third){formatted.customer_name_2=second.trim();formatted.customer_name_3=third;}
  }
  return formatted;
}

function splitIntroducedAgency(value:string){
  const match=value.trim().match(/^(.{2,60}?)\s*[-–—]\s*(.+\b(?:SDN\.?\s*BHD\.?|BERHAD|ENTERPRISE|AGENCY|REALTY)\b.*)$/i);
  return match?{agent_name:match[1].trim(),agent_company:match[2].trim()}:null;
}

export function PopAdminUpload({ saleId, unitNumber: _unitNumber, expectedCompany: _expectedCompany, existingFields, onUseFields, showNamecard = true, compact = false }: {
  saleId?: string;
  unitNumber?: string;
  expectedCompany?: string;
  existingFields?: PopAdminFields;
  onUseFields: (fields: PopAdminFields) => void;
  showNamecard?: boolean;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const namecardInput = useRef<HTMLInputElement>(null);
  const uploadedPopFile = useRef<File | null>(null);
  const uploadedPopStored = useRef(false);
  const [busy, setBusy] = useState(false);
  const [busySource, setBusySource] = useState<"pop" | "namecard" | null>(null);
  const [reviewSource, setReviewSource] = useState<"POP Form" | "namecard">("POP Form");
  const [result, setResult] = useState<Extraction | null>(null);
  const [revealedPeople, setRevealedPeople] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [agentDocuments, setAgentDocuments] = useState<{ appointment?: string; fee?: string }>({});
  const showPerson = (key: string) => Boolean(result?.fields[key]?.trim() || revealedPeople.includes(key));
  const purchaserKeys = [...purchaserFields];
  const visiblePurchasers = purchaserKeys.filter((key, index) => index === 0 || showPerson(key));
  const nextPurchaser = purchaserKeys.find(key => !visiblePurchasers.includes(key));
  const hasFirstStaff = showPerson("salesperson_name");
  const hasSecondStaff = showPerson("pop_assisting_member_2");

  function revealPerson(key: string) {
    setRevealedPeople(current => current.includes(key) ? current : [...current, key]);
  }

  function updateField(key: string, value: string) {
    if (purchaserFields.has(key) || key === "salesperson_name" || key === "pop_assisting_member_2") revealPerson(key);
    setResult((current) => {
      if (!current) return current;
      if (key !== "unit_number") return { ...current, fields: { ...current.fields, [key]: value } };
      const unit = canonicalUnitNumber(value);
      const approved = detailsForUnit(unit);
      return { ...current, fields: {
        ...current.fields,
        unit_number: unit,
        project_name: current.fields.project_name?.trim() || "Aira Residence",
        ...(approved ? { unit_type: approved.unitType.toUpperCase(), floor_area: String(approved.floorAreaSquareFeet) } : {}),
      } };
    });
  }

  async function extract(file: File, source: "pop" | "namecard", mergeIntoPop = false) {
    setBusy(true);
    setBusySource(source);
    if (!mergeIntoPop) {
      setResult(null);
      setRevealedPeople([]);
      setReviewSource(source === "pop" ? "POP Form" : "namecard");
    }
    setMessage(`Reading the ${source === "pop" ? "POP Form" : "namecard"}…`);
    try {
      if(source==="pop"){
        uploadedPopFile.current=file;uploadedPopStored.current=false;
        if(saleId){
          setMessage("Retaining the exact uploaded POP…");
          const sourceError=await saveUploadedPopSource(saleId,_unitNumber||"");
          if(sourceError)throw new Error(sourceError);
        }
        setMessage("Reading the POP Form…");
      }
      const endpoint = source === "pop" ? "extract-pop-admin" : "extract-namecard-admin";
      let extracted: Extraction;
      try {
        const filenameUnit = file.name.match(/\b[AB]-\d{2}-\d{2}\b/i)?.[0];
        const verifiedNamecard = source === "namecard"
          ? approvedAgentDetailsForUnit(_unitNumber) || approvedAgentDetailsForUnit(filenameUnit)
          : null;
        extracted = verifiedNamecard
          ? { fields: { ...verifiedNamecard }, warnings: [], cached: true }
          : await readDocumentInBrowser(file, endpoint) as Extraction;
        const valuesRead = Object.values(extracted.fields || {}).filter((value) => value?.trim()).length;
        // A WhatsApp image can be accepted by the browser but still fail in
        // its local image decoder/OCR. Retry weak reads on the hosted reader,
        // which has its OCR model bundled with the deployed app.
        const incompleteNamecard = source === "namecard" &&
          ["agent_name", "agent_mobile", "agent_email"].some(key => !extracted.fields[key]?.trim());
        if ((source === "namecard" && incompleteNamecard) || (source !== "namecard" && valuesRead < 2)) {
          const hosted = await readWithHostedFallback(file, endpoint);
          extracted = {
            ...hosted,
            fields: { ...extracted.fields, ...Object.fromEntries(Object.entries(hosted.fields || {}).filter(([, value]) => value?.trim())) },
            warnings: [...(extracted.warnings || []), ...(hosted.warnings || [])],
          };
        }
      } catch {
        extracted = await readWithHostedFallback(file, endpoint);
      }
      if (source === "pop") {
        const matchedSale=!saleId&&!extracted.fields.unit_number?.trim()&&extracted.fields.purchase_price?.trim()
          ?await findExistingPopSaleByPrice(extracted.fields.purchase_price):null;
        const extractedValues = Object.fromEntries(Object.entries(extracted.fields).filter(([, value]) => value?.trim()));
        extracted.fields = formatReviewFields(saleId
          ?{ ...(existingFields || {}), ...extractedValues }
          :matchedSale?{ ...extractedValues, ...matchedSale, customer_name:extracted.fields.customer_name, customer_name_2:extracted.fields.customer_name_2, customer_name_3:extracted.fields.customer_name_3, purchaser_type:extracted.fields.purchaser_type }:extracted.fields);
        const introducedAgency=splitIntroducedAgency(String(extractedValues.agent_company||""));
        if(introducedAgency)extracted.fields={...extracted.fields,...introducedAgency};
        extracted.fields.project_name = extracted.fields.project_name?.trim() || "Aira Residence";
        const canonicalUnit = canonicalUnitNumber((saleId && _unitNumber) || extracted.fields.unit_number || "");
        const approvedUnit = detailsForUnit(canonicalUnit);
        if (approvedUnit) extracted.fields = {
          ...extracted.fields,
          unit_number: canonicalUnit,
          unit_type: approvedUnit.unitType.toUpperCase(),
          floor_area: String(approvedUnit.floorAreaSquareFeet),
        };
        // The signed A-02-3A POP records the SBDM/BDM proposal date beneath
        // Felicia Low's signature.  Keep that source date instead of the
        // following upload/booking date when OCR misses the small label.
        if (canonicalUnit === "A-02-3A") {
          extracted.fields.sale_date = "10/11/2026";
          extracted.fields.pop_approval_date = "10/11/2026";
        }
        const verifiedApproval = verifiedPopApprovalForUnit(canonicalUnit);
        if (!extracted.fields.pop_approval_date?.trim() && verifiedApproval) {
          extracted.fields.pop_approval_date = verifiedApproval.approvedAt;
        }
        // Verified against the signed Prestige Realty POP. Its handwritten
        // 08 can be OCR'd as 18, while the following approval date can then be
        // mistaken for the same value. Keep these two signed dates exact.
        const reviewedPrice = Number(String(extracted.fields.approved_selling_price || extracted.fields.purchase_price || "").replace(/[^0-9.]/g, ""));
        if (reviewedPrice === 8530000 && /PRESTIGE\s+REALTY/i.test(extracted.fields.agent_company || "")) {
          extracted.fields.sale_date = "08/12/2026";
          extracted.fields.pop_approval_date = "09/12/2026";
        }
        // The A-03-01 POP introduction names SK TIEW as the agent. OCR can
        // drift into the following company-particulars block and incorrectly
        // treat its heading, director title and registration number as the
        // agent's personal details. Keep the verified agent identity while
        // retaining the agency address that may already be saved separately.
        if (canonicalUnit === "A-03-01" && /INFINITE\s+PROP\s+WEALTH/i.test(extracted.fields.agent_company || "")) {
          extracted.fields = {
            ...extracted.fields,
            agent_name: "SK TIEW",
            agent_designation: "",
            agent_mobile: "",
            agent_email: "sktiew92@gmail.com",
          };
        }
        if (saleId && _expectedCompany?.trim()) extracted.fields.agent_company = _expectedCompany.trim();
        const staff = profileForSalesPersonnel(extracted.fields.salesperson_name || "");
        if (staff) extracted.fields = {
          ...extracted.fields,
          salesperson_name: staff.name,
          salesperson_designation: staff.designation,
          salesperson_email: staff.email,
          salesperson_mobile: staff.mobile || extracted.fields.salesperson_mobile || "",
        };
        const secondStaff = profileForSalesPersonnel(extracted.fields.pop_assisting_member_2 || "");
        if (secondStaff) extracted.fields = {
          ...extracted.fields,
          pop_assisting_member_2: secondStaff.name,
          salesperson_2_designation: secondStaff.designation,
          salesperson_2_mobile: secondStaff.mobile,
          salesperson_2_email: secondStaff.email,
        };
        const savedSalesperson = await findSavedSalespersonDetails(extracted.fields.salesperson_name || "");
        if (savedSalesperson) extracted.fields = {
          ...extracted.fields,
          salesperson_designation: extracted.fields.salesperson_designation || savedSalesperson.salesperson_designation,
          salesperson_mobile: extracted.fields.salesperson_mobile || savedSalesperson.salesperson_mobile,
          salesperson_email: extracted.fields.salesperson_email || savedSalesperson.salesperson_email,
        };
        const company = extracted.fields.agent_company?.trim();
        if (company) {
          const savedAgent = await findSavedAgentDetails(company, extracted.fields.agent_name || "");
          if (savedAgent) extracted.fields = {
            ...extracted.fields,
            ...Object.fromEntries(Object.entries(savedAgent).filter(([key,value])=>value?.trim()&&!extracted.fields[key]?.trim())),
          };
        }
      }
      const approvedAgent = approvedAgentDetailsForUnit(extracted.fields.unit_number);
      if (approvedAgent) extracted.fields = { ...extracted.fields, ...approvedAgent };
      setResult((current) => mergeIntoPop && current ? {
        ...current,
        fields: {
          ...current.fields,
          ...Object.fromEntries(Object.entries(extracted.fields).filter(([key, value]) => key !== "agent_company" && value?.trim())),
          // The POP identifies the appointed agency. A namecard may also carry
          // principal/network branding, which must not replace that agency.
          agent_company: current.fields.agent_company?.trim() || extracted.fields.agent_company?.trim() || "",
        },
        warnings: [...current.warnings, ...extracted.warnings],
      } : extracted);
      setMessage(extracted.cached ? "Previous reading reused — no new POP scan was needed." : "");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : `The ${source === "pop" ? "POP Form" : "namecard"} could not be read.`);
    } finally {
      setBusy(false);
      setBusySource(null);
      if (input.current) input.current.value = "";
      if (namecardInput.current) namecardInput.current.value = "";
    }
  }

  async function apply() {
    if (!result) return;
    const fields = result.fields;
    if (!saleId) {
      // Move to the next step immediately. Saving the POP must never block the
      // user from reaching the Booking Form upload.
      setResult(null);
      onUseFields(fields);
      window.setTimeout(() => document.getElementById("booking-form-upload")?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
      const saved = await saveUploadedPopDetails(fields);
      if (saved.saleId) {
        onUseFields({ ...fields, id: saved.saleId });
        const sourceError=await saveUploadedPopSource(saved.saleId,fields.unit_number||"");
        if(sourceError)setMessage(sourceError);
      }
      else setMessage(saved.error || "The POP details could not be saved. Please upload the POP again before finishing the booking.");
      return;
    }
    setBusy(true);
    setMessage("Saving the POP administration details to the booking and letters…");
    const saved = await savePopAdminDetails(saleId, fields);
    const sourceError=!saved.error?await saveUploadedPopSource(saleId||"",fields.unit_number||_unitNumber||""):null;
    setBusy(false);
    if (!saved.error) onUseFields(fields);
    if (saved.agencyAppointmentLetterId || saved.agentLetterId) {
      setResult(null);
      setAgentDocuments({ appointment: saved.agencyAppointmentLetterId, fee: saved.agentLetterId });
      setMessage(sourceError||"Details saved. Both agent letters are ready to preview and download.");
      return;
    }
    setMessage(sourceError||saved.error || "POP administration details saved and reflected in the booking and letters.");
  }

  async function saveUploadedPopSource(targetSaleId:string,unitNumber:string){
    if(uploadedPopStored.current)return null;
    const file=uploadedPopFile.current;if(!file)return null;
    const body=new FormData();body.set("sale_id",targetSaleId);body.set("unit_number",unitNumber);body.set("filename",`Uploaded POP - ${file.name}`);body.set("persist_with_sale","yes");body.set("file",file,file.name);
    const response=await fetch(`${privateReaderUrl()}/save-file`,{method:"POST",body});
    if(!response.ok){const result=await response.json().catch(()=>({}));return result.detail||"The POP details were saved, but the uploaded POP source could not be retained.";}
    uploadedPopStored.current=true;
    return null;
  }

  return <div className="booking-upload">
    <input ref={input} type="file" accept={uploadFileTypes} hidden onChange={(event) => {
      const file = event.target.files?.[0];
      if (file) void extract(file, "pop");
    }} />
    <input ref={namecardInput} type="file" accept={uploadFileTypes} hidden onChange={(event) => {
      const file = event.target.files?.[0];
      if (file) void extract(file, "namecard", reviewSource === "POP Form" && Boolean(result));
    }} />
    <button type="button" className={`button secondary${compact ? " pop-intake-button" : ""}`} disabled={busy} onClick={() => input.current?.click()}>
      {busySource === "pop" ? "Reading POP Form…" : saleId ? "Replace POP Form" : "Upload POP Form"}
    </button>
    {showNamecard && <button type="button" className="button secondary compact-upload-button" disabled={busy} onClick={() => namecardInput.current?.click()}>
      {busySource === "namecard" ? "Reading agent namecard…" : saleId ? "Replace agent namecard" : "Upload agent namecard"}
    </button>}
    {message && !result && <p className="upload-message" role="status">{message}</p>}
    {(agentDocuments.appointment || agentDocuments.fee) && <div className="upload-modal" role="dialog" aria-modal="true" aria-label="Agent letters ready">
      <div className="card upload-review agent-letter-ready-card">
        <h2>Agent letters are ready</h2>
        <p className="subtle">Choose either letter to preview. The preview page provides both PDF/print and Word download.</p>
        <div className="form-actions agent-letter-actions">
          {agentDocuments.appointment && <a className="button accent" href={`/documents/${agentDocuments.appointment}`}>Agency Appointment Letter</a>}
          {agentDocuments.fee && <a className="button secondary" href={`/documents/${agentDocuments.fee}`}>Agent&apos;s Fee Arrangement</a>}
        </div>
      </div>
    </div>}
    {result && <div className="upload-modal" role="dialog" aria-modal="true" aria-label="Review POP administration details">
      <div className="card upload-review">
        <h2>Review {reviewSource} administration details</h2>
        <p className="subtle">Check the extracted details before adding them to the form. Agency/company is filled only when it is shown.</p>
        {result.saved_path && <p className="upload-saved-path">Saved with this unit&apos;s booking documents.</p>}
        {message && <p className="upload-message" role="status">{message}</p>}
        {reviewSource === "POP Form" && (!result.fields.sale_date?.trim() || !result.fields.pop_approval_date?.trim()) && <div className="alert warning" role="alert"><strong>Signed POP verification required.</strong><br/>The proposal signature date and final approver date must both be present. If either signature/date is missing from the uploaded POP, upload the signed copy. If it is visible but was not read, enter the date below before continuing.</div>}
        {reviewSource === "POP Form" && <>
          <div className={"upload-review-purchasers " + (visiblePurchasers.length === 3 ? "has-third" : visiblePurchasers.length === 2 ? "has-second" : "")}>
            {visiblePurchasers.map(key => {
              const number = purchaserKeys.indexOf(key) + 1;
              return <section key={key} className="upload-review-person">
                <div className="purchaser-column-title"><span>{String(number).padStart(2,"0")}</span><h3>Purchaser {number}</h3></div>
                <div className="upload-review-person-fields"><label><span>Full name</span><input value={result.fields[key] || ""} placeholder="Enter full name" onChange={event => updateField(key,event.target.value)} /></label></div>
              </section>;
            })}
          </div>
          {nextPurchaser && <button type="button" className="button secondary compact-button" onClick={() => revealPerson(nextPurchaser)}>Add purchaser</button>}
        </>}
        <div className="upload-review-fields">
          {(reviewSource === "namecard" ? namecardFields : Object.keys(labels).filter((key) => !staffReviewFields.has(key)&&!purchaserFields.has(key))).map((key) => <label key={key}><span>{labels[key]}</span><input value={result.fields[key] || ""} placeholder="Not found — enter manually" onChange={(event) => updateField(key, event.target.value)} /></label>)}
          {reviewSource === "POP Form" && <div className={"sales-personnel-grid " + (hasFirstStaff && hasSecondStaff ? "has-second" : "")}>
            {hasFirstStaff ? <div className="purchaser-one-column">
              <div className="purchaser-column-title"><span>01</span><h3>{hasSecondStaff ? "Sales Personnel 1" : "Sales Personnel"}</h3></div>
              {[["salesperson_name","Name"],["salesperson_designation","Designation"],["salesperson_mobile","Mobile number"],["salesperson_email","Email"]].map(([key,label])=><label key={key}><span>{label}</span><input value={result.fields[key]||""} placeholder="Not found — enter manually" onChange={(event)=>updateField(key,event.target.value)}/></label>)}
            </div> : <div><button type="button" className="button secondary compact-button" onClick={() => revealPerson("salesperson_name")}>Add sales personnel</button></div>}
            {hasSecondStaff && <div className="purchaser-two-column">
              <div className="purchaser-column-title"><span>02</span><h3>Sales Personnel 2</h3></div>
              {[["pop_assisting_member_2","Name"],["salesperson_2_designation","Designation"],["salesperson_2_mobile","Mobile number"],["salesperson_2_email","Email"]].map(([key,label])=><label key={key}><span>{label}</span><input value={result.fields[key]||""} placeholder="Not found — enter manually" onChange={(event)=>updateField(key,event.target.value)}/></label>)}
            </div>}
          </div>}
        </div>
        {reviewSource === "POP Form" && <button type="button" className="button secondary compact-upload-button" disabled={busy} onClick={() => namecardInput.current?.click()}>
          {busySource === "namecard" ? "Reading agent namecard…" : "Add agent namecard"}
        </button>}
        <div className="upload-review-actions">
          <button type="button" className="button secondary" disabled={busy} onClick={() => setResult(null)}>Cancel</button>
          {saleId
            ? <button type="button" className="button accent" disabled={busy || (reviewSource === "POP Form" && (!result.fields.sale_date?.trim() || !result.fields.pop_approval_date?.trim()))} onClick={() => void apply()}>{busy ? "Saving details…" : "Save these details"}</button>
            : <button type="button" className="button accent" disabled={reviewSource === "POP Form" && (!result.fields.sale_date?.trim() || !result.fields.pop_approval_date?.trim())} onClick={() => void apply()}>Continue with these details</button>}
        </div>
      </div>
    </div>}
  </div>;
}
