const COMPANY_SUFFIX = /\b(?:SDN\.?\s*BHD\.?|BERHAD|ENTERPRISE|PLT|LLP|LIMITED|LTD\.?)\b/i;
const REJECTED_COMPANY = /\b(?:SELANGOR\s+PROPERT(?:Y|IES)|AIRA\s+RESIDENCE)\b/i;
const LEGAL_TEXT = /\b(?:hereby|whereas|shall|consent|assign|transfer|authorit(?:y|ies)|third parties|instituted|incurred|memorandum|agreement|pursuant|required|period of three|we further agree)\b/i;
const FIELD_HEADING = /\b(?:purchaser|nationality|salutation|nric|passport|company no|registration no|particulars of company|office no|email address)\b/i;

function clean(value = "") {
  return value.replace(/^[\s:;|._-]+/, "").replace(/[|]+$/g, "").replace(/\s+/g, " ").trim();
}

function compactIdentity(value = "") {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function validPersonName(value = "") {
  const candidate = clean(value);
  if (!candidate || candidate.length < 4 || candidate.length > 90) return false;
  if (LEGAL_TEXT.test(candidate) || FIELD_HEADING.test(candidate) || COMPANY_SUFFIX.test(candidate)) return false;
  if (/^(?:and|or|yes|no|true|false|not found)$/i.test(candidate)) return false;
  if (/\d{3,}/.test(candidate) || !/[A-Za-z]{2}/.test(candidate)) return false;
  return candidate.split(/\s+/).filter(Boolean).length >= 2;
}

function companyCandidates(text: string) {
  const candidates: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    let line = clean(rawLine)
      .replace(/^(?:company\s+name|purchaser(?:\(s\))?|name(?:\s+of\s+purchaser)?)\s*[:.-]?\s*/i, "")
      .replace(/\s*\(?\d{6,12}(?:-[A-Z])?\)?\s*$/i, "")
      .replace(/\s*company\s+no\.?\s*[:.-]?.*$/i, "")
      .trim();
    const suffix = line.match(COMPANY_SUFFIX);
    if (!suffix) continue;
    line = clean(line.slice(0, (suffix.index || 0) + suffix[0].length));
    if (line.length < 6 || line.length > 100 || REJECTED_COMPANY.test(line) || LEGAL_TEXT.test(line)) continue;
    candidates.push(line.toUpperCase().replace(/\bSDN\.?\s*BHD\.?\b/i, "SDN BHD"));
  }
  return candidates;
}

function bestCompanyName(text: string, current = "") {
  const candidates = companyCandidates(text);
  if (COMPANY_SUFFIX.test(current) && !REJECTED_COMPANY.test(current)) candidates.push(clean(current).toUpperCase());
  const counts = new Map<string, number>();
  for (const candidate of candidates) counts.set(candidate, (counts.get(candidate) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)[0]?.[0] || "";
}

function uniqueValues(values: string[]) {
  const seen = new Set<string>();
  return values.filter(value => {
    const key = compactIdentity(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function clearPurchaser(fields: Record<string, string>, suffix: "_2" | "_3") {
  for (const key of ["customer_name", "customer_ic", "customer_salutation", "customer_tin", "customer_nationality", "customer_sex", "customer_race", "bumi_status", "customer_occupation", "contact_person", "customer_phone", "customer_email", "customer_address"]) fields[`${key}${suffix}`] = "";
}

/**
 * Final safety pass shared by the browser and hosted readers. It does not
 * invent values: it chooses the strongest labelled/company evidence and
 * removes duplicated or structurally impossible purchaser records.
 */
export function normalizeBookingFields(text: string, fields: Record<string, string>) {
  const companyName = bestCompanyName(text, fields.customer_name);
  const companyFormEvidence = /\b(?:particulars\s+of\s+company|company\s+(?:registration|reg(?:istration)?|no\.?|number)|purchaser\s+type\s*[:.-]?\s*company)\b/i.test(text);
  // Agent/agency names may also end in "Sdn Bhd". A corporate suffix alone
  // must therefore be supported by the purchaser field or company-form labels.
  const isCompany = fields.purchaser_type === "Company" || COMPANY_SUFFIX.test(fields.customer_name || "") || Boolean(companyName && companyFormEvidence);

  if (isCompany) {
    fields.purchaser_type = "Company";
    if (companyName) fields.customer_name = companyName;

    const registrationNumbers = uniqueValues([
      fields.customer_ic || "",
      ...[...text.matchAll(/\b(?:company\s*(?:registration|reg(?:istration)?|no\.?|number)|registration\s*no\.?)\s*[:.-]?\s*(\d[\d\s-]{9,15})/gi)].map(match => match[1]),
      ...[...text.matchAll(/\b(\d{12})\b/g)].map(match => match[1]),
    ].map(compactIdentity).filter(value => /^\d{12}$/.test(value)));
    fields.customer_ic = registrationNumbers[0] || (/^\d{12}$/.test(compactIdentity(fields.customer_ic)) ? compactIdentity(fields.customer_ic) : "");

    const tinCandidates = uniqueValues([
      fields.customer_tin || "",
      ...[...text.matchAll(/\b(?:TIN|Tax Identification(?: No)?)\s*[:.-]?\s*([A-Z][A-Z0-9\s-]{9,14})/gi)].map(match => match[1]),
    ].map(compactIdentity).filter(value => /^C\d{10}$/.test(value)));
    fields.customer_tin = tinCandidates[0] || "";

    for (const key of ["customer_salutation", "customer_nationality", "customer_sex", "customer_race", "bumi_status"]) fields[key] = "";
    clearPurchaser(fields, "_2");
    clearPurchaser(fields, "_3");
    return fields;
  }

  fields.purchaser_type = "Individual";
  const identities = uniqueValues([fields.customer_ic || "", fields.customer_ic_2 || "", fields.customer_ic_3 || ""]);
  fields.customer_ic = identities[0] || "";
  fields.customer_ic_2 = identities[1] || "";
  fields.customer_ic_3 = identities[2] || "";
  for (const suffix of ["_2", "_3"] as const) {
    if (!validPersonName(fields[`customer_name${suffix}`] || "")) clearPurchaser(fields, suffix);
  }
  if (!validPersonName(fields.customer_name || "")) fields.customer_name = "";
  return fields;
}
