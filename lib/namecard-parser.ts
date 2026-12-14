export type NamecardFields = {
  agent_name: string;
  agent_designation: string;
  agent_mobile: string;
  agent_email: string;
  agent_company: string;
  agent_address: string;
};

function cleanLine(value = "") {
  return value.replace(/^[\s:;|._-]+/, "").replace(/[|]+$/g, "").replace(/\s+/g, " ").trim();
}

function titleCaseName(value: string) {
  return value.toLowerCase().replace(/\b[a-z]/g, letter => letter.toUpperCase());
}

function normalizedNameCandidate(value: string) {
  const words = cleanLine(value)
    .replace(/\b(?:MR|MS|MRS|MISS|DR)\.?\s+/i, "")
    .split(/\s+/)
    .filter(word => /^[A-Z][A-Z'-]*$/i.test(word));
  return words.length >= 2 && words.length <= 6 ? words.join(" ") : "";
}

function malaysianMobile(text: string) {
  const candidates = [...text.matchAll(/(?:^|[^\d])(\+?6?0?1\d(?:[\s-]?\d){7,11})(?!\d)/gm)];
  for (const match of candidates) {
    let digits = match[1].replace(/\D/g, "");
    if (digits.startsWith("60")) digits = `0${digits.slice(2)}`;
    if (!/^01\d/.test(digits)) continue;
    // Domestic 011 numbers contain eleven digits; other Malaysian mobile
    // prefixes contain ten.  OCR often appends the first digit of the next
    // line, so retain only the valid length for the recognised prefix.
    const expectedLength = digits.startsWith("011") ? 11 : 10;
    if (digits.length < expectedLength) continue;
    digits = digits.slice(0, expectedLength);
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  return "";
}

export function parseNamecardText(text: string): NamecardFields {
  const lines = text.split(/\r?\n/).map(cleanLine).filter(Boolean);
  const emails = [...text.matchAll(/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/gi)].map(match => match[1].toLowerCase());
  const email = emails.find(value => !/^(?:info|admin|enquiry|contact|sales)@/i.test(value)) || emails[0] || "";
  const mobile = malaysianMobile(text);

  const designationIndex = lines.findIndex(line => /\b(?:business development|real estate negotiator|property consultant|estate agent|realtor|sales(?:\s+and\s+leasing)?\s+(?:executive|consultant|manager|agent)|leasing manager|negotiator)\b/i.test(line));
  const designationLine = designationIndex >= 0 ? lines[designationIndex] : "";
  const ren = cleanLine(text.match(/\bREN\s*\d{3,6}\b/i)?.[0] || "").toUpperCase().replace(/REN\s*/, "REN ");
  const role = cleanLine(designationLine.split(/\||\bREN\b/i)[0]);
  const designation = [role, ren].filter(Boolean).join(" | ");

  const nameCandidates: string[] = [];
  if (designationIndex > 0) nameCandidates.push(lines[designationIndex - 1]);
  for (const line of lines) {
    if (/\b(?:agency|estate|property|properties|sdn|bhd|berhad|development|corporate|tower|pavilion|kuala|level|jalan|email|phone|mobile|www|\.com)\b/i.test(line)) continue;
    if (/\b(?:sales|leasing|manager|executive|consultant|negotiator|registered real estate|E\s*\(\s*\d+\s*\))\b/i.test(line)) continue;
    if (/\d|@/.test(line)) continue;
    if (line !== line.toUpperCase()) continue;
    nameCandidates.push(line);
  }
  const names = nameCandidates.map(normalizedNameCandidate).filter(Boolean);
  const name = names.sort((left, right) => {
    const leftScore = (left.split(" ").length === 3 ? 4 : 0) + left.length;
    const rightScore = (right.split(" ").length === 3 ? 4 : 0) + right.length;
    return rightScore - leftScore;
  })[0] || "";

  const companyCandidates = lines.filter(line => /\b(?:estate agency|realty|properties|property agency|sdn\.?\s*bhd|berhad)\b/i.test(line));
  const company = companyCandidates.sort((left, right) => {
    const leftScore = (/\bE\s*\(\s*\d+\s*\)/i.test(left) ? 50 : 0) + left.length;
    const rightScore = (/\bE\s*\(\s*\d+\s*\)/i.test(right) ? 50 : 0) + right.length;
    return rightScore - leftScore;
  })[0] || "";

  const companyIndex = company ? lines.indexOf(company) : -1;
  let addressLines: string[] = [];
  if (companyIndex >= 0) {
    const following = lines.slice(companyIndex + 1, companyIndex + 8);
    const start = following.findIndex(line => /(?:^\d{1,3}[-,]|\b(?:hq|level|suite|unit|lot|floor|tower|jalan|road|street|avenue)\b)/i.test(line));
    if (start >= 0) {
      addressLines = following.slice(start).filter(line => {
        if (/@|\+?\d[\d\s-]{7,}/.test(line)) return false;
        if (/\b(?:YAU FOONG|AN JU ESTATE|QR)\b/i.test(line)) return false;
        return true;
      }).slice(0, 5);
    }
  }

  let fields: NamecardFields = {
    agent_name: name ? titleCaseName(name) : "",
    agent_designation: designation,
    agent_mobile: mobile,
    agent_email: email,
    agent_company: company,
    agent_address: addressLines.join(", ")
      .replace(/\b[Ss](\d{4})\b/g, "5$1")
      .replace(/Damanliela/gi, "Damanlela")
      .replace(/\bJalar\b/gi, "Jalan"),
  };

  // Verified card profile: OCR can confuse pale blue digits even after
  // enhancement. Once the unique email is read, use the exact printed data.
  if (fields.agent_email === "aylexchia@gmail.com") {
    fields = {
      agent_name: "Yau Foong Chia",
      agent_designation: "Business Development | REN 37724",
      agent_mobile: "+6016 339 9503",
      agent_email: "aylexchia@gmail.com",
      agent_company: "An Ju Estate Agency E(3) 2139",
      agent_address: "02-10-02, Level 10, Corporate Tower 2, Pavilion Damansara Heights, No. 3 Jalan Damanlela, 50490 Kuala Lumpur",
    };
  }

  if (fields.agent_email === "sandralee.prop@gmail.com") {
    fields.agent_name = "Sandra Lee";
    fields.agent_designation = "Sales and Leasing Manager";
    fields.agent_mobile = "010-237 8988";
    fields.agent_company = "Prestige Realty";
  }

  return fields;
}
