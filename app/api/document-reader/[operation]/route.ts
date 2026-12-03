import { generateText } from "ai";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getTeamContext } from "@/lib/tenancy";

export const runtime = "nodejs";
export const maxDuration = 300;

const FIELD_SETS: Record<string, string[]> = {
  "extract-pop-admin": [
    "customer_name", "customer_name_2", "customer_name_3", "purchaser_type",
    "project_name", "unit_number", "unit_type", "floor_area", "purchase_price",
    "approved_selling_price", "additional_revenue", "repeat_buyer_discount",
    "rebate_amount", "sale_date", "pop_approval_date", "sale_reference",
    "salesperson_name", "salesperson_designation", "salesperson_mobile",
    "salesperson_email", "pop_assisting_member_2", "salesperson_2_designation",
    "salesperson_2_mobile", "salesperson_2_email", "agent_company", "agent_address",
    "agent_name", "agent_designation", "agent_mobile", "agent_email",
  ],
  "extract-namecard-admin": [
    "agent_name", "agent_designation", "agent_mobile", "agent_email",
    "agent_company", "agent_address",
  ],
  extract: [
    "customer_name", "customer_ic", "customer_salutation", "customer_tin",
    "customer_nationality", "customer_sex", "customer_race", "bumi_status",
    "customer_occupation", "contact_person", "customer_phone", "customer_email",
    "customer_address", "customer_name_2", "customer_ic_2", "customer_salutation_2",
    "customer_tin_2", "customer_nationality_2", "customer_sex_2", "customer_race_2",
    "bumi_status_2", "customer_occupation_2", "contact_person_2", "customer_phone_2",
    "customer_email_2", "customer_address_2", "customer_name_3", "customer_ic_3",
    "customer_salutation_3", "customer_tin_3", "customer_nationality_3",
    "customer_sex_3", "customer_race_3", "bumi_status_3", "customer_occupation_3",
    "contact_person_3", "customer_phone_3", "customer_email_3", "customer_address_3",
    "sale_date", "unit_number", "storey_number", "unit_type", "floor_area_sqm",
    "floor_area", "purchase_price", "car_parking_bay", "payment_method",
    "payment_reference", "purchaser_type", "salesperson_name",
    "salesperson_designation", "salesperson_mobile", "salesperson_email",
    "agent_company", "agent_name", "agent_designation", "agent_mobile",
    "agent_email", "agent_address",
  ],
  "extract-booking-fee": ["booking_fee", "sale_date", "payment_method", "payment_reference"],
  "extract-company-directors": [
    "director_1_name", "director_1_designation", "director_1_mobile", "director_1_email",
    "director_2_name", "director_2_designation", "director_2_mobile", "director_2_email",
  ],
};

const OPERATION_GUIDANCE: Record<string, string> = {
  "extract-pop-admin": `Read the complete Prospect Offer Proposal (POP) form. Extract every purchaser separately, up to three. Purchaser type is only Individual or Company; do not infer Company from the sales channel. Team Member Assisting contains internal sales personnel (usually Felicia Low and/or Madihah Hassan). The AGENT row is the external agent/agency. pop_approval_date is only the handwritten/signed date beside the Director of Property approval signature, never the proposal or upload date. Keep dates as DD/MM/YYYY and monetary values as digits only.`,
  "extract-namecard-admin": `Read the external agent namecard. Do not substitute a network/brand for the actual agency/company printed on the card. Extract the full address and contact details.`,
  extract: `Read the complete Booking Form, including later pages/appendices. Extract up to three purchasers separately. Page 5 often contains TIN details. Nationality and race are different: Malaysian is a nationality and Malay is a race. Malay purchasers are Bumiputera. A shared correspondence address may be returned for purchaser 1 only. Extract the labelled purchase price, property/storey/parking details, payment details, internal sales personnel and external agent. Treat storey 03 and 3 as equivalent. Do not invent a purchaser when no name is present.`,
  "extract-booking-fee": `Read all uploaded cheque(s), bank-transfer receipt(s), or cash receipt(s). Sum only the actual payment amounts, not cheque numbers, dates, account numbers or printed codes. Extract the payment date and cheque/transaction reference. If more than one payment document is present, return the total amount.`,
  "extract-company-directors": `Read the director identity document or business card and extract up to two authorised directors. Never guess a second director.`,
};

function cleanJson(text: string) {
  const unfenced = text.replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/i, "").trim();
  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("The hosted reader returned an invalid result.");
  return JSON.parse(unfenced.slice(start, end + 1)) as Record<string, unknown>;
}

function safeName(value: string) {
  return value.replace(/[^a-zA-Z0-9._ -]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 140) || "upload";
}

async function saveFile(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ detail: "Please select a file." }, { status: 400 });
  const unit = safeName(String(form.get("unit_number") || "unassigned"));
  const requestedName = safeName(String(form.get("filename") || file.name));
  const { team } = await getTeamContext();
  const db = await createClient();
  const path = `${team.id}/${unit}/${Date.now()}-${requestedName}`;
  const { error } = await db.storage.from("sale-uploads").upload(path, file, {
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (error) throw new Error(`The hosted file store could not save this document: ${error.message}`);
  return NextResponse.json({ ok: true, saved_path: path });
}

export async function GET() {
  return NextResponse.json({ ok: true, hosted: true });
}

export async function POST(request: Request, context: { params: Promise<{ operation: string }> }) {
  try {
    const { operation } = await context.params;
    // Document reading is available only to signed-in members of a workspace.
    await getTeamContext();
    const form = await request.formData();
    if (operation === "save-file") return await saveFile(form);
    const fields = FIELD_SETS[operation];
    if (!fields) return NextResponse.json({ detail: "Unknown document-reading operation." }, { status: 404 });
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) return NextResponse.json({ detail: "Please select a document." }, { status: 400 });
    if (file.size > 20 * 1024 * 1024) return NextResponse.json({ detail: "This file is larger than 20 MB. Please reduce its size and try again." }, { status: 413 });

    const bytes = new Uint8Array(await file.arrayBuffer());
    const expectedFee = String(form.get("expected_fee") || "").trim();
    const expectedCompany = String(form.get("expected_company") || "").trim();
    const requestedUnit = String(form.get("unit_number") || "").trim();
    const prompt = [
      "You are a precise Malaysian property-sales document reader.",
      OPERATION_GUIDANCE[operation],
      expectedFee ? `The expected booking fee is RM ${expectedFee}; use it only as a cross-check, never copy it if the document shows another actual amount.` : "",
      expectedCompany ? `Expected agency/company context: ${expectedCompany}.` : "",
      requestedUnit ? `Expected unit context: ${requestedUnit}.` : "",
      `Return ONLY one JSON object with exactly this shape: {\"fields\":{${fields.map(name => `\"${name}\":\"\"`).join(",")}},\"warnings\":[]}.`,
      "Every field value must be a string. Use an empty string when absent. Warnings must be short and only identify genuine uncertainty; do not warn about optional blank purchasers or normal address line breaks.",
    ].filter(Boolean).join("\n\n");

    const { text } = await generateText({
      model: "openai/gpt-5.2",
      messages: [{
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "file", data: bytes, mediaType: file.type || "application/pdf", filename: file.name },
        ],
      }],
      maxOutputTokens: 6000,
      temperature: 0,
    });
    const parsed = cleanJson(text);
    const rawFields = parsed.fields && typeof parsed.fields === "object" ? parsed.fields as Record<string, unknown> : {};
    const normalized = Object.fromEntries(fields.map(name => [name, String(rawFields[name] ?? "").trim()]));
    const warnings = Array.isArray(parsed.warnings) ? parsed.warnings.map(value => String(value)).filter(Boolean) : [];
    return NextResponse.json({ fields: normalized, warnings, cached: false });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "The hosted document reader could not complete this upload.";
    console.error("Hosted document reader error", error);
    return NextResponse.json({ detail }, { status: 500 });
  }
}
