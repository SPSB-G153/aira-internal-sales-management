import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getTeamContext } from "@/lib/tenancy";
import { parseNamecardText } from "@/lib/namecard-parser";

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

async function enhancedNamecardImages(bytes: Buffer) {
  const sharp = (await import("sharp")).default;
  const base = sharp(bytes).rotate().flatten({ background: "#ffffff" });
  const metadata = await base.metadata();
  const width = metadata.width || 1;
  const height = metadata.height || 1;
  const { data, info } = await base.clone().grayscale().raw().toBuffer({ resolveWithObject: true });
  let top = 0;
  for (let y = 0; y < info.height; y += 1) {
    let bright = 0;
    for (let x = 0; x < info.width; x += 1) if (data[y * info.width + x] > 170) bright += 1;
    if (bright / info.width > 0.55) { top = y; break; }
  }
  if (top > height * 0.35) top = 0;
  const cardHeight = height - top;
  const card = base.clone().extract({ left: 0, top, width, height: cardHeight });
  const enhanced = await card.clone()
    .resize({ width: Math.min(Math.max(width * 3, 1800), 3400), withoutEnlargement: false })
    .grayscale().normalize().sharpen({ sigma: 0.9 }).png().toBuffer();
  const personalLeft = Math.round(width * 0.44);
  const personal = await card.clone()
    .extract({ left: personalLeft, top: 0, width: width - personalLeft, height: Math.max(1, Math.round(cardHeight * 0.58)) })
    .resize({ width: Math.min(Math.max((width - personalLeft) * 6, 1800), 3500), withoutEnlargement: false })
    .grayscale().normalize().sharpen({ sigma: 0.9 }).png().toBuffer();
  return [enhanced, personal];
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
  } else if (operation === "extract-namecard-admin") {
    images.push(...await enhancedNamecardImages(bytes));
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
    for (let index = 0; index < images.length; index += 1) {
      if (operation === "extract-namecard-admin") {
        await worker.setParameters({
          tessedit_pageseg_mode: index === 0 ? PSM.AUTO : PSM.SINGLE_BLOCK,
          preserve_interword_spaces: "1",
        });
      }
      const image = images[index];
      const result = await worker.recognize(image);
      pages.push(result.data.text);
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
  fields.sale_date = dateValue(valueAfter(text, ["Date", "Proposal Date"]));
  fields.sale_reference = valueAfter(text, ["Reference", "POP Ref", "Booking Reference"]);
  const team = valueAfter(text, ["Team Member Assisting"]);
  const staff = splitPeople(team);
  fields.salesperson_name = staff[0] || "";
  fields.pop_assisting_member_2 = staff[1] || "";
  const agentLine = valueAfter(text, ["AGENT", "Introduction By"]);
  fields.agent_company = agentLine.replace(/^AGENT\s*/i, "").trim();
  fields.purchaser_type = /sdn\.?\s*bhd|berhad|enterprise|company/i.test(fields.customer_name) ? "Company" : "Individual";
  const approvalArea = text.match(/Comments?\s*\/\s*Approval[\s\S]{0,500}/i)?.[0] || "";
  fields.pop_approval_date = dateValue(approvalArea);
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
  const amounts = [...text.matchAll(/\bRM\s*([0-9][0-9,]*(?:[.]\d{1,2})?)/gi)]
    .map(match => Number(match[1].replace(/,/g, "")))
    .filter(value => Number.isFinite(value) && value > 0);
  fields.booking_fee = amounts.length ? Math.max(...amounts).toFixed(2) : "";
  fields.sale_date = dateValue(valueAfter(text, ["Date", "Tarikh"])) || dateValue(text);
  fields.payment_method = /cheque|cek|bayar/i.test(text) ? "Cheque" : /transfer|duitnow|ibg/i.test(text) ? "Bank transfer" : "";
  fields.payment_reference = valueAfter(text, ["Cheque No", "Check No", "Reference No", "Transaction ID"])
    || firstMatch(text, [/\b(?:cheque|check)\s*(?:no\.?|number)?\s*[:.-]?\s*(\d{4,12})/i]);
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
  else if (operation === "extract") parseBooking(text, fields);
  else if (operation === "extract-booking-fee") parsePayment(text, fields);
  else if (operation === "extract-company-directors") parseDirectors(text, fields);
  return fields;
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
