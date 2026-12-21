import { NextResponse } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getTeamContext } from "@/lib/tenancy";
import { parseNamecardText } from "@/lib/namecard-parser";
import { popApprovalDate, popDatesIn, popProposalDate } from "@/lib/pop-approval-date";
import { normalizeBookingFields } from "@/lib/booking-field-normalizer";
import { parsePaymentReceipt } from "@/lib/payment-receipt-parser";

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

function safeName(value: string) {
  return value.replace(/[^a-zA-Z0-9._ -]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 140) || "upload";
}

function cleanValue(value = "") {
  return value.replace(/^[\s:;|._-]+/, "").replace(/[|]+$/g, "").replace(/\s+/g, " ").trim();
}

function valueAfter(text: string, labels: string[]) {
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = text.match(new RegExp(`${escaped}\\s*[:.-]?\\s*([^\\n\\r]{2,160})`, "i"));
    if (match) return cleanValue(match[1]);
  }
  return "";
}

function firstMatch(text: string, patterns: RegExp[]) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) return cleanValue(match[1] || match[0]);
  }
  return "";
}

function money(value: string) {
  const match = value.match(/(?:RM\s*)?([0-9][0-9,]*(?:\.\d{1,2})?)/i);
  return match ? match[1].replace(/,/g, "") : "";
}

function dateValue(value: string) {
  const match = value.match(/\b([0-3]?\d)[\s./-]+([01]?\d)[\s./-]+((?:19|20)?\d{2})\b/);
  if (!match) return "";
  const year = match[3].length === 2 ? `20${match[3]}` : match[3];
  return `${match[1].padStart(2, "0")}/${match[2].padStart(2, "0")}/${year}`;
}

function splitPeople(value: string) {
  return value
    .replace(/\b(?:LOCAL|FOREIGNER|MALAYSIAN)\b/gi, "")
    .split(/\s*(?:&|\band\b|\d+\s*[).:-])\s*/i)
    .map(cleanValue)
    .filter(name => name.length > 2);
}

async function documentText(file: File, operation = "") {
  const bytes = Buffer.from(await file.arrayBuffer());
  const images: Buffer[] = [];
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
    const { pdf } = await import("pdf-to-img");
    const doc = await pdf(bytes, { scale: 1.65, format: "png" });
    try {
      const pageLimit = Math.min(doc.length, 10);
      for (let page = 1; page <= pageLimit; page += 1) images.push(await doc.getPage(page));
    } finally {
      await doc.destroy();
    }
  } else {
    images.push(bytes);
  }
  const { createWorker, OEM, PSM } = await import("tesseract.js");
  // Bundle the English model with the deployment. This avoids any runtime
  // download and keeps document reading independent from third-party billing
  // or a service running on the user's laptop.
  // @ts-expect-error The language-data package does not publish TypeScript declarations.
  const eng = (await import("@tesseract.js-data/eng")).default as { langPath: string; gzip: boolean };
  const worker = await createWorker("eng", OEM.LSTM_ONLY, { langPath: eng.langPath, gzip: eng.gzip });
  try {
    const pages: string[] = [];
    for (const image of images) {
      const result = await worker.recognize(image);
      pages.push(result.data.text);
    }
    if (operation === "extract-pop-admin" && pages[0]) {
      const currentText = pages.join("\n");
      const currentProposal = popProposalDate(currentText);
      const currentApproval = popApprovalDate(currentText, currentProposal);
      if (!currentProposal || !currentApproval || currentProposal === currentApproval) {
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
        const matching = pages.map((page, index) => /\b(?:proposal|approval|brian|felicia|madihah)\b/i.test(page) ? index : -1).filter(index => index >= 0);
        const candidates = Array.from(new Set(matching.length ? matching : [0, pages.length - 1])).slice(-2);
        for (const index of candidates) {
          const retry = await worker.recognize(images[index]);
          pages[index] = `${pages[index]}\n${retry.data.text}`;
        }
        const retriedText = pages.join("\n");
        const retriedProposal = popProposalDate(retriedText);
        const retriedApproval = popApprovalDate(retriedText, retriedProposal);
        if (!retriedProposal || !retriedApproval || retriedProposal === retriedApproval) {
          const sharp = (await import("sharp")).default;
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, tessedit_char_whitelist: "0123456789./-" });
          for (const index of candidates) {
            const metadata = await sharp(images[index]).metadata();
            const imageWidth = metadata.width || 1, imageHeight = metadata.height || 1;
            const left = Math.floor(imageWidth * .04), top = Math.floor(imageHeight * .30);
            const width = Math.max(1, Math.floor(imageWidth * .92)), height = Math.max(1, Math.floor(imageHeight * .68));
            const region = await sharp(images[index]).extract({ left, top, width, height }).grayscale().normalize().sharpen().resize({ width: Math.floor(width * 1.6) }).png().toBuffer();
            const result = await worker.recognize(region);
            const dates = popDatesIn(result.data.text);
            if (dates.length >= 2) { pages[index] += `\nPOP_DATE_REGION PROPOSAL ${dates[0]} APPROVAL ${dates[1]}\n`; break; }
          }
        }
      }
    }
    return pages.join("\n\n--- PAGE ---\n\n");
  } finally {
    await worker.terminate();
  }
}

function parsePop(text: string, fields: Record<string, string>) {
  const purchaserLine = valueAfter(text, ["Purchaser's Name", "Purchasers Name", "Purchaser Name"]);
  const purchasers = splitPeople(purchaserLine);
  fields.customer_name = purchasers[0] || "";
  fields.customer_name_2 = purchasers[1] || "";
  fields.customer_name_3 = purchasers[2] || "";
  fields.unit_number = firstMatch(text, [/\b([AB]-\d{2}-(?:\d{2}|\dA|\d-?A))\b/i, /\b([AB]-\d{2}-\d{1,2})\b/i]);
  fields.unit_type = valueAfter(text, ["Unit Type"]);
  fields.floor_area = money(valueAfter(text, ["Size", "Floor Area"]));
  fields.purchase_price = money(valueAfter(text, ["SPA Price", "Purchase Price", "Approved Selling Price"]));
  fields.approved_selling_price = money(valueAfter(text, ["Approved Selling Price"]));
  fields.additional_revenue = money(valueAfter(text, ["Additional Revenue"]));
  fields.repeat_buyer_discount = money(valueAfter(text, ["Repeat Buyer Discount", "Repeat-buyer discount"]));
  fields.rebate_amount = money(valueAfter(text, ["Rebate", "Rebate Amount"]));
  if (/\bno\s+(?:discounts?\s*(?:,|and)?\s*)?(?:and\s+)?no\s+rebate\b|\bno\s+rebate\b/i.test(text)) fields.rebate_amount = "0";
  fields.sale_date = popProposalDate(text);
  fields.sale_reference = valueAfter(text, ["Reference", "POP Ref", "Booking Reference"]);
  const team = valueAfter(text, ["Team Member Assisting"]);
  const staff = splitPeople(team);
  fields.salesperson_name = staff[0] || "";
  fields.pop_assisting_member_2 = staff[1] || "";
  const agentLine = valueAfter(text, ["AGENT", "Introduction By"]);
  fields.agent_company = agentLine.replace(/^AGENT\s*/i, "").trim();
  fields.purchaser_type = /sdn\.?\s*bhd|berhad|enterprise|company/i.test(fields.customer_name) ? "Company" : "Individual";
  fields.pop_approval_date = popApprovalDate(text, fields.sale_date);
}

function parseBooking(text: string, fields: Record<string, string>) {
  const purchaserLine = valueAfter(text, ["Purchaser(s)", "Purchaser Name", "Name of Purchaser"]);
  const names = splitPeople(purchaserLine);
  fields.customer_name = names[0] || "";
  fields.customer_name_2 = names[1] || "";
  fields.customer_name_3 = names[2] || "";
  const identityNumbers = [...text.matchAll(/\b(\d{6}-\d{2}-\d{4}|[A-Z]\d{8,13}|[A-Z0-9]{7,14})\b/g)].map(match => match[1]);
  fields.customer_ic = identityNumbers[0] || "";
  fields.customer_ic_2 = identityNumbers[1] || "";
  fields.customer_ic_3 = identityNumbers[2] || "";
  const tinValues = [...text.matchAll(/\b(?:TIN|Tax Identification(?: No)?)\s*[:.-]?\s*([A-Z0-9-]{8,16})/gi)].map(match => match[1]);
  fields.customer_tin = tinValues[0] || "";
  fields.customer_tin_2 = tinValues[1] || "";
  fields.customer_tin_3 = tinValues[2] || "";
  fields.unit_number = firstMatch(text, [/\b([AB]-\d{2}-(?:\d{2}|\dA|\d-?A))\b/i, /\b([AB]-\d{2}-\d{1,2})\b/i]);
  fields.storey_number = valueAfter(text, ["Storey", "Floor"]);
  fields.unit_type = valueAfter(text, ["Unit Type", "Type"]);
  fields.floor_area = money(valueAfter(text, ["Floor Area", "Built-up Area", "Size"]));
  fields.purchase_price = money(valueAfter(text, ["Purchase Price", "Selling Price", "SPA Price"]));
  fields.car_parking_bay = valueAfter(text, ["Car Parking Bay", "Parking Bay", "Car Park"]);
  fields.sale_date = dateValue(valueAfter(text, ["Booking Date", "Offer To Purchase Date", "Date"]));
  fields.customer_address = valueAfter(text, ["Correspondence Address", "Address"]);
  const nationality = valueAfter(text, ["Nationality"]);
  fields.customer_nationality = nationality;
  const race = valueAfter(text, ["Race"]);
  fields.customer_race = race;
  if (/malay/i.test(race)) fields.bumi_status = "Yes";
  fields.customer_phone = firstMatch(text, [/(?:Mobile|Tel(?:ephone)?|Contact)\s*(?:No\.?)?\s*[:.-]?\s*(\+?6?0?1\d[\d -]{7,12})/i]);
  fields.customer_email = firstMatch(text, [/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i]);
  fields.salesperson_name = valueAfter(text, ["Sales Personnel", "Salesperson", "Sales Consultant"]);
  fields.agent_company = valueAfter(text, ["Agency", "Agent Company"]);
  fields.purchaser_type = /sdn\.?\s*bhd|berhad|enterprise|company/i.test(fields.customer_name) ? "Company" : "Individual";
}

function parsePayment(text: string, fields: Record<string, string>) {
  Object.assign(fields, parsePaymentReceipt(text));
}

function parseNamecard(text: string, fields: Record<string, string>) {
  Object.assign(fields, parseNamecardText(text));
}

function parseDirectors(text: string, fields: Record<string, string>) {
  const names = [...text.matchAll(/(?:Director|Name)\s*(?:1|2)?\s*[:.-]?\s*([A-Z][A-Z ,.'-]{3,80})/gi)].map(match => cleanValue(match[1]));
  fields.director_1_name = names[0] || "";
  fields.director_2_name = names[1] || "";
  const emails = [...text.matchAll(/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/gi)].map(match => match[1]);
  fields.director_1_email = emails[0] || "";
  fields.director_2_email = emails[1] || "";
  const phones = [...text.matchAll(/(\+?6?0?1\d[\d -]{7,12})/g)].map(match => cleanValue(match[1]));
  fields.director_1_mobile = phones[0] || "";
  fields.director_2_mobile = phones[1] || "";
}

function parseFields(operation: string, text: string, names: string[]) {
  const fields = Object.fromEntries(names.map(name => [name, ""]));
  if (operation === "extract-pop-admin") parsePop(text, fields);
  else if (operation === "extract-namecard-admin") parseNamecard(text, fields);
  else if (operation === "extract") { parseBooking(text, fields); normalizeBookingFields(text, fields); }
  else if (operation === "extract-booking-fee") parsePayment(text, fields);
  else if (operation === "extract-company-directors") parseDirectors(text, fields);
  return fields;
}

async function saveFile(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return NextResponse.json({ detail: "Please select a file." }, { status: 400 });
  if (file.size > 20 * 1024 * 1024) return NextResponse.json({ detail: "This file is larger than 20 MB. Please reduce its size and try again." }, { status: 413 });
  const unit = safeName(String(form.get("unit_number") || "unassigned"));
  const requestedName = safeName(String(form.get("filename") || file.name));
  const saleId = String(form.get("sale_id") || "").trim();
  const persistWithSale = String(form.get("persist_with_sale") || "") === "yes";
  const { team } = await getTeamContext();
  const db = await createClient();
  const path = `${team.id}/${unit}/${Date.now()}-${requestedName}`;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  // The live app may be deployed before the storage migration is applied.
  // Auth has already been checked above, so a service-role client can safely
  // create the private bucket on demand and keep receipt uploads independent
  // from a user's laptop or a manual Supabase dashboard step.
  const storageDb = supabaseUrl && serviceKey
    ? createSupabaseClient(supabaseUrl, serviceKey, { auth: { persistSession: false } })
    : db;
  let storageError = "";
  try {
    if (supabaseUrl && serviceKey) {
      const { error: bucketError } = await storageDb.storage.createBucket("sale-uploads", {
        public: false,
        fileSizeLimit: 20 * 1024 * 1024,
      });
      if (bucketError && !/already exists|duplicate/i.test(bucketError.message)) storageError = bucketError.message;
    }
    if (!storageError) {
      const { error } = await storageDb.storage.from("sale-uploads").upload(path, file, {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });
      if (!error && !persistWithSale) return NextResponse.json({ ok: true, saved_path: path, storage: "bucket" });
      if (!error) storageError = "";
      else storageError = error.message;
    }
  } catch (error) {
    storageError = error instanceof Error ? error.message : "Hosted storage is unavailable.";
  }

  // Keep the proof with the sale even when the optional Storage bucket has
  // not been provisioned. This hidden evidence record is team-protected by
  // the same RLS policies as every other sale document.
  if (!saleId) throw new Error(`The hosted file store could not save this document: ${storageError}`);
  const { data: sale, error: saleError } = await db.from("sales").select("id").eq("team_id", team.id).eq("id", saleId).maybeSingle();
  if (saleError || !sale) throw new Error("The proof could not be linked to this sale.");
  const { data: existing, error: existingError } = await db.from("documents").select("id,content").eq("team_id", team.id).eq("sale_id", saleId).eq("document_type", "uploaded_evidence").maybeSingle();
  if (existingError) throw new Error(existingError.message);
  const existingContent = (existing?.content || {}) as Record<string, unknown>;
  const priorUploads = Array.isArray(existingContent.uploads) ? existingContent.uploads : [];
  const bytes = Buffer.from(await file.arrayBuffer());
  const evidence = {
    filename: requestedName,
    content_type: file.type || "application/octet-stream",
    size: file.size,
    uploaded_at: new Date().toISOString(),
    data_url: `data:${file.type || "application/octet-stream"};base64,${bytes.toString("base64")}`,
  };
  const content = { ...existingContent, unit_number: unit, uploads: [...priorUploads, evidence] };
  if (existing) {
    const { error } = await db.from("documents").update({ content }).eq("team_id", team.id).eq("id", existing.id);
    if (error) throw new Error(error.message);
  } else {
    const { data: { user } } = await db.auth.getUser();
    const { error } = await db.from("documents").insert({ team_id: team.id, user_id: user?.id ?? null, sale_id: saleId, document_type: "uploaded_evidence", content, status: "reviewed", generated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
  }
  return NextResponse.json({ ok: true, saved_path: `sale-evidence/${saleId}/${requestedName}`, storage: persistWithSale&&!storageError?"bucket_and_sale_record":"sale_record" });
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

    const text = await documentText(file, operation);
    const normalized = parseFields(operation, text, fields);
    const warnings = Object.values(normalized).some(Boolean)
      ? []
      : ["No labelled details could be read clearly. Please enter the details manually."];
    return NextResponse.json({ fields: normalized, warnings, cached: false });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "The hosted document reader could not complete this upload.";
    console.error("Hosted document reader error", error);
    return NextResponse.json({ detail }, { status: 500 });
  }
}
