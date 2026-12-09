const ADDRESS_SEPARATOR = "---AGENCY ADDRESS---";
const AGENT_NAME_SEPARATOR = "---AGENT NAME---";
const AGENT_DESIGNATION_SEPARATOR = "---AGENT DESIGNATION---";
const AGENT_MOBILE_SEPARATOR = "---AGENT MOBILE---";
const AGENT_EMAIL_SEPARATOR = "---AGENT EMAIL---";

const sections = [
  ["address", ADDRESS_SEPARATOR],
  ["agent_name", AGENT_NAME_SEPARATOR],
  ["agent_designation", AGENT_DESIGNATION_SEPARATOR],
  ["agent_mobile", AGENT_MOBILE_SEPARATOR],
  ["agent_email", AGENT_EMAIL_SEPARATOR],
] as const;

export function splitAgencyDetails(value: unknown) {
  const raw = String(value ?? "").trim();
  const firstSeparator = sections.map(([, marker]) => raw.indexOf(marker)).filter((index) => index >= 0).sort((a, b) => a - b)[0];
  const result = { company: (firstSeparator == null ? raw : raw.slice(0, firstSeparator)).trim(), address: "", agent_name: "", agent_designation: "", agent_mobile: "", agent_email: "" };
  for (const [key, marker] of sections) {
    const start = raw.indexOf(marker);
    if (start < 0) continue;
    const valueStart = start + marker.length;
    const next = sections.map(([, candidate]) => raw.indexOf(candidate, valueStart)).filter((index) => index >= 0).sort((a, b) => a - b)[0];
    result[key] = raw.slice(valueStart, next == null ? raw.length : next).trim();
  }
  return result;
}

export function combineAgencyDetails(company: unknown, address: unknown, agentName?: unknown, agentDesignation?: unknown, agentMobile?: unknown, agentEmail?: unknown) {
  const rawCompany = String(company ?? "").trim();
  const cleanCompany = /^ESP$/i.test(rawCompany) && /^ALDRIN\s+TAN$/i.test(String(agentName ?? "").trim()) ? "ESPIRIT ESTATE AGENT SDN BHD" : rawCompany;
  const values = [
    [AGENT_NAME_SEPARATOR, agentName],
    [AGENT_DESIGNATION_SEPARATOR, agentDesignation],
    [AGENT_MOBILE_SEPARATOR, agentMobile],
    [AGENT_EMAIL_SEPARATOR, agentEmail],
    [ADDRESS_SEPARATOR, address],
  ];
  return [cleanCompany, ...values.filter(([, value]) => String(value ?? "").trim()).flatMap(([marker, value]) => [marker, String(value ?? "").trim()])].filter(Boolean).join("\n");
}

type AgencyFallbackSource = {
  unit_number?: unknown;
  salesperson_name?: unknown;
  pop_introduction_agent?: unknown;
  agent_name?: unknown;
  agent_designation?: unknown;
  agent_mobile?: unknown;
  agent_email?: unknown;
  agent_address?: unknown;
};

export function approvedAgentDetailsForUnit(unitNumber: unknown) {
  const unit = String(unitNumber ?? "").trim().toUpperCase();
  if (unit === "B-15-01") return {
    agent_company: "An Ju Estate Agency E(3) 2139",
    agent_address: "02-10-02, Level 10, Corporate Tower 2, Pavilion Damansara Heights, No. 3 Jalan Damanlela, 50490 Kuala Lumpur",
    agent_name: "Yau Foong Chia",
    agent_designation: "Business Development | REN 37724",
    agent_mobile: "+6016 339 9503",
    agent_email: "aylexchia@gmail.com",
  };
  if (unit === "B-06-03") return {
    agent_company: "ESPIRIT ESTATE AGENT SDN BHD",
    agent_address: "2nd Floor, No. 1, Jalan Penguasa A U1/53A, Temasya Glenmarie, 40150 Shah Alam, Selangor",
    agent_name: "ALDRIN TAN",
    agent_designation: "Chief Executive Officer",
    agent_mobile: "",
    agent_email: "",
  };
  return null;
}

/**
 * A small recovery table for approved legacy POP records that were created
 * before agency details were persisted on the sale. New uploads continue to
 * use the agency/company read from the local POP reader.
 */
export function legacyAgencyCompany(source: AgencyFallbackSource) {
  const unit = String(source.unit_number ?? "").trim().toUpperCase();
  if (unit === "A-15-03") {
    return "IQI REALTY SDN BHD";
  }
  return "";
}

export function agencyCompanyForSale(source: AgencyFallbackSource & { agent_company?: unknown }) {
  const stored=splitAgencyDetails(source.agent_company);
  const company=stored.company;
  const agentName=stored.agent_name||String(source.agent_name??"").trim();
  const correctedCompany=/^ESP$/i.test(company)&&/^ALDRIN\s+TAN$/i.test(agentName)?"ESPIRIT ESTATE AGENT SDN BHD":company;
  return approvedAgentDetailsForUnit(source.unit_number)?.agent_company || correctedCompany || legacyAgencyCompany(source);
}

export function agencyDetailsForSale(source: AgencyFallbackSource & { agent_company?: unknown }) {
  const stored = splitAgencyDetails(source.agent_company);
  // Generated document snapshots store the agency fields separately while
  // sale records keep the same details inside `agent_company`. Support both
  // representations so valid agent letters are not hidden after generation.
  const flattened = {
    ...stored,
    address: stored.address || String(source.agent_address ?? "").trim(),
    agent_name: stored.agent_name || String(source.agent_name ?? "").trim(),
    agent_designation: stored.agent_designation || String(source.agent_designation ?? "").trim(),
    agent_mobile: stored.agent_mobile || String(source.agent_mobile ?? "").trim(),
    agent_email: stored.agent_email || String(source.agent_email ?? "").trim(),
  };
  const approved = approvedAgentDetailsForUnit(source.unit_number);
  if (approved) {
    flattened.address = approved.agent_address;
    flattened.agent_name = approved.agent_name;
    flattened.agent_designation = approved.agent_designation;
    // Do not retain another agent's contact details on this approved record.
    // The correct private values can be entered and stored through the app.
    flattened.agent_mobile = approved.agent_mobile;
    flattened.agent_email = approved.agent_email;
  }
  const introduction = String(source.pop_introduction_agent ?? "").trim();
  const introducedName = introduction.split(",")[0]?.trim() ?? "";
  if (!flattened.agent_name && introducedName && !/^(n\/?a|not applicable|none)$/i.test(introducedName)) return { ...flattened, agent_name: introducedName };
  return flattened;
}

export function hasExternalAgent(source: AgencyFallbackSource & { agent_company?: unknown }) {
  const details = agencyDetailsForSale(source);
  const company = agencyCompanyForSale(source).trim();
  const contactName = agencyLetterDetails(company, details).contactName.trim();
  // A company name alone is not an agent. Both the agency and its named
  // representative are required before either agent letter may be created.
  return Boolean(company && contactName);
}

export function agencyLetterDetails(company: unknown, stored?: ReturnType<typeof splitAgencyDetails>) {
  if (stored?.agent_name) {
    const suppliedTitle = stored.agent_name.match(/^(mr|mrs|ms|miss|dr)\.?\s+/i)?.[1]?.toLowerCase();
    const unprefixed = stored.agent_name.replace(/^(mr|mrs|ms|miss|dr)\.?\s+/i, "");
    const rawFirstName = unprefixed.split(/\s+/)[0];
    const firstName = rawFirstName ? rawFirstName.charAt(0).toUpperCase() + rawFirstName.slice(1).toLowerCase() : "";
    const suppliedHonorific = suppliedTitle === "mrs" ? "Mrs " : suppliedTitle === "ms" || suppliedTitle === "miss" ? "Ms " : suppliedTitle === "dr" ? "Dr " : suppliedTitle === "mr" ? "Mr " : "";
    const confirmedHonorific = /^loh\s+kit\s+ming$/i.test(unprefixed.trim()) ? "Ms " : "";
    const honorific = suppliedHonorific || confirmedHonorific || (/\bbinti\b/i.test(unprefixed) ? "Cik " : /\bbin\b/i.test(unprefixed) ? "En " : "");
    const titledName = unprefixed ? `${honorific}${unprefixed}` : stored.agent_name;
    return { contactName: titledName, contactPosition: stored.agent_designation, greeting: firstName ? `Dear ${honorific}${firstName},` : "Dear Sir or Madam,", appointmentDate: "" };
  }
  const normalized = String(company ?? "").trim();
  if (/belle\s*&\s*bross/i.test(normalized)) {
    return { contactName: "Ms Bella Wong", contactPosition: "CEO", greeting: "Dear Ms Bella,", appointmentDate: "8th January, 2024" };
  }
  return { contactName: "", contactPosition: "", greeting: "Dear Sir or Madam,", appointmentDate: "" };
}
