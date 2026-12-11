"use client";

import { useEffect, useRef, useState } from "react";
import { BookingFormUpload, type BookingUploadFields } from "@/components/booking-form-upload";
import { PopAdminUpload } from "@/components/pop-admin-upload";
import { SaleForm } from "@/components/sale-form";
import { detailsForUnit, squareFeetToSquareMetres } from "@/lib/unit-details";
import { profileForSalesPersonnel } from "@/lib/sales-personnel";
import { combineAgencyDetails } from "@/lib/agency-details";
import type { Sale } from "@/lib/types";
import { prepareUploadedPopDocuments } from "@/lib/actions/sales";

const numericFields = new Set(["floor_area", "floor_area_sqm", "purchase_price", "booking_fee"]);
const isMalayRace = (race: unknown) => /\b(malay|melayu)\b/i.test(String(race || "").trim());
const fullSex = (value: unknown) => { const normalized = String(value || "").trim().toUpperCase(); return normalized === "M" || normalized === "MALE" ? "Male" : normalized === "F" || normalized === "FEMALE" ? "Female" : String(value || "").trim(); };

function bookingValues(fields: BookingUploadFields): Partial<Sale> {
  const values: Record<string, unknown> = { project_name: "Aira Residence" };
  for (const [key, raw] of Object.entries(fields)) {
    const value = raw.trim();
    if (!value) continue;
    if (numericFields.has(key)) {
      const number = Number(value.replace(/[^0-9.-]/g, ""));
      if (Number.isFinite(number)) values[key] = number;
      continue;
    }
    if (key === "bumi_status" || key === "bumi_status_2" || key === "bumi_status_3") {
      const normalized = value.toLowerCase();
      if (["yes", "true", "bumi"].includes(normalized)) values[key] = true;
      if (["no", "false", "non-bumi", "non bumi"].includes(normalized)) values[key] = false;
      continue;
    }
    if (key === "payment_method") {
      const normalized = value.toLowerCase();
      values[key] = normalized.includes("cheque") ? "cheque" : normalized.includes("bank") || normalized.includes("transfer") ? "bank_transfer" : null;
      continue;
    }
    if (key === "purchaser_type") {
      values[key] = value.toLowerCase().includes("company") ? "company" : "individual";
      continue;
    }
    if (key === "unit_number") {
      values[key] = value.toUpperCase();
      continue;
    }
    values[key] = value;
  }
  // The reader can confuse a passport/identity number with a company
  // registration number. Treat the purchaser as a company only when the
  // purchaser name itself contains clear corporate wording.
  const purchaserName = String(values.customer_name || fields.customer_name || "").trim();
  const corporateName = /\b(?:SDN\.?\s*BHD\.?|BERHAD|LIMITED|LTD\.?|LLP|PLT|INC\.?|CORP(?:ORATION)?|ENTERPRISE)\b/i.test(purchaserName);
  values.purchaser_type = corporateName ? "company" : "individual";
  const unit = typeof values.unit_number === "string" ? values.unit_number : "";
  const unitDetails = detailsForUnit(unit);
  if (unitDetails) {
    values.floor_area = unitDetails.floorAreaSquareFeet;
    values.floor_area_sqm = squareFeetToSquareMetres(unitDetails.floorAreaSquareFeet);
    values.unit_type = unitDetails.unitType.toUpperCase();
    if (unitDetails.parkingBay) values.car_parking_bay = unitDetails.parkingBay;
  }
  values.bumi_status = isMalayRace(values.customer_race);
  values.customer_sex = fullSex(values.customer_sex);
  if (values.customer_name_2 || values.customer_ic_2) values.customer_sex_2 = fullSex(values.customer_sex_2);
  if (values.customer_name_2 || values.customer_ic_2) values.bumi_status_2 = isMalayRace(values.customer_race_2);
  if (values.customer_name_3 || values.customer_ic_3) values.customer_sex_3 = fullSex(values.customer_sex_3);
  if (values.customer_name_3 || values.customer_ic_3) values.bumi_status_3 = isMalayRace(values.customer_race_3);
  const salesperson = profileForSalesPersonnel(String(values.salesperson_name || ""));
  if (salesperson) {
    values.salesperson_name = salesperson.name;
    values.salesperson_designation = salesperson.designation;
    values.salesperson_email = salesperson.email;
    if (salesperson.mobile) values.salesperson_mobile = salesperson.mobile;
  }
  const combinedAgency = combineAgencyDetails(
    values.agent_company,
    values.agent_address,
    values.agent_name,
    values.agent_designation,
    values.agent_mobile,
    values.agent_email,
  );
  if (combinedAgency) values.agent_company = combinedAgency;
  return values as Partial<Sale>;
}

export function NewSaleIntake({ initialValues, bookingOnly = false }: { initialValues?: Partial<Sale>; bookingOnly?: boolean }) {
  const [mode, setMode] = useState<"booking" | "pop" | null>(initialValues ? "booking" : null);
  const [values, setValues] = useState<Partial<Sale> | undefined>(initialValues);
  const [revision, setRevision] = useState(0);
  const [bookingSource, setBookingSource] = useState<"uploaded" | "manual">("manual");
  const [popSource, setPopSource] = useState<"uploaded" | "manual">("manual");
  const entryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!initialValues?.id) return;
    void prepareUploadedPopDocuments(initialValues.id);
  }, [initialValues?.id]);

  useEffect(() => {
    if (!mode || revision === 0) return;
    entryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [mode, revision]);

  return <>
    <section className="card new-sale-intake">
      {!bookingOnly && <div className="new-sale-intake-copy">
        <p className="eyebrow">Start here</p>
        <h2>Upload either completed form</h2>
        <p className="subtle">Start with the POP Form or the Booking Form. Upload the other one later and it will update the same sale by unit number.</p>
      </div>}
      {!bookingOnly && <div className="optional-pop-action required-pop-action">
        <div><strong>POP Form</strong><span>Use this first or add it later. Agent details will prepare the two agent letters.</span></div>
        <div className="pop-intake-actions">
          <PopAdminUpload
            showNamecard={false}
            compact
            onUseFields={(fields) => {
              setValues((current) => ({ ...current, ...(fields as unknown as Partial<Sale>) }));
              setMode(null);
              setPopSource("uploaded");
              setRevision((current) => current + 1);
            }}
          />
          <button type="button" className="button secondary pop-intake-button" onClick={() => { setValues(undefined); setMode("pop"); setPopSource("manual"); setRevision((current) => current + 1); }}>
            Enter POP manually
          </button>
        </div>
      </div>}
      <div id="booking-form-upload" className="optional-pop-action booking-second-action">
        <div><strong>Booking Form</strong><span>Use this first or add it later. The unit number links it to the same sale.</span></div>
        <div className="new-sale-intake-actions">
          <BookingFormUpload
            buttonLabel="Upload Booking Form"
            existingPurchasers={values}
            onUseFields={(fields) => {
              setValues((current) => {
                const existing = { ...initialValues, ...current } as Partial<Sale>;
                const extracted = bookingValues(fields);
                const companyConversion = existing.purchaser_type === "individual" && extracted.purchaser_type === "company";
                if(companyConversion){
                  // This remains the same sale. Only its purchaser identity is
                  // changing, so retain the already verified payment and
                  // administration records instead of asking for re-uploads.
                  for(const key of ["sale_reference","sale_date","booking_fee","payment_method","payment_reference","salesperson_name","salesperson_designation","salesperson_mobile","salesperson_email","pop_assisting_member_2","agent_company","solicitor_name"] as const){
                    if(existing[key]!==null&&existing[key]!==undefined&&existing[key]!=="")extracted[key]=existing[key] as never;
                  }
                }
                return { ...existing, ...extracted };
              });
              setMode("booking");
              setBookingSource("uploaded");
              setRevision((current) => current + 1);
            }}
          />
          <button type="button" className="button secondary" onClick={() => { setValues(initialValues); setMode("booking"); setBookingSource("manual"); setRevision((current) => current + 1); }}>
            Enter booking manually
          </button>
        </div>
      </div>
    </section>
    {mode && <div ref={entryRef} className="new-sale-entry">
      <div className="new-sale-entry-heading">
        <p className="eyebrow">{mode === "booking" ? "Booking Form" : "POP Form"}</p>
        <h2>{mode === "booking" ? "Review booking details" : "Prepare proposal details"}</h2>
      </div>
      <SaleForm key={`${mode}-${revision}`} initialValues={values} mode={mode} bookingSource={bookingSource} popSource={popSource}/>
    </div>}
  </>;
}
