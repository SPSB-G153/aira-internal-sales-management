function digits(value: string) {
  return value.replace(/[OoQ]/g, "0").replace(/[Il|]/g, "1").replace(/[^0-9]/g, "");
}

export function popDatesIn(value: string) {
  const found: string[] = [];
  const add = (dayValue: string, monthValue: string, yearValue: string) => {
    const day = Number(digits(dayValue));
    const month = Number(digits(monthValue));
    let year = Number(digits(yearValue));
    if (year < 100) year += 2000;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (year < 2000 || year > 2099 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return;
    const normalized = `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
    if (!found.includes(normalized)) found.push(normalized);
  };
  for (const match of value.matchAll(/\b([0-3]?[0-9OoQIl|])[\s./-]+([01]?[0-9OoQIl|])[\s./-]+([0-9OoQIl|]{4}|[0-9OoQIl|]{2})\b/g)) add(match[1], match[2], match[3]);
  for (const match of value.matchAll(/\b([0-3][0-9])([01][0-9])((?:20)?[0-9]{2})\b/g)) add(match[1], match[2], match[3]);
  const months: Record<string, number> = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12 };
  for (const match of value.matchAll(/\b([0-3]?[0-9])(?:st|nd|rd|th)?[\s,./-]+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[\s,./-]+((?:20)?[0-9]{2})\b/gi)) add(match[1], String(months[match[2].slice(0,3).toLowerCase()]), match[3]);
  return found;
}

function lastIndex(text: string, pattern: RegExp) {
  let index = -1;
  for (const match of text.matchAll(pattern)) index = match.index ?? index;
  return index;
}

export function popProposalDate(text: string) {
  const verifiedRegion = text.match(/POP_DATE_REGION\s+PROPOSAL\s+([^\n]+?)\s+APPROVAL\s+([^\n]+)/i);
  if (verifiedRegion) return popDatesIn(verifiedRegion[1])[0] || "";
  const anchors = [...text.matchAll(/\b(?:proposal\s+date|date\s+of\s+proposal|SBDM\s*\/\s*BDM(?:'s|’s)?\s+proposal|proposal|DOP)\b/gi)];
  for (const anchor of anchors) {
    const date = popDatesIn(text.slice(anchor.index ?? 0, (anchor.index ?? 0) + 700))[0];
    if (date) return date;
  }
  const approvalStart = lastIndex(text, /\b(?:comments?\s*[\/&-]?\s*approval|approved\s+by|director\s+of\s+property)\b/gi);
  const proposalRegion = approvalStart > 0 ? text.slice(0, approvalStart) : text;
  // On the approved form the proposal date is printed as `Date:` directly
  // beneath the SBDM/BDM signature.  Prefer that labelled value over other
  // dates (prices, references or upload metadata) appearing earlier.
  const labelledDates = [...proposalRegion.matchAll(/\bDate\s*[:.-]?\s*([0-3]?[0-9OoQIl|][\s.\/-]+[01]?[0-9OoQIl|][\s.\/-]+(?:[0-9OoQIl|]{4}|[0-9OoQIl|]{2}))/gi)]
    .map(match => popDatesIn(match[1])[0]).filter(Boolean);
  if (labelledDates.length) return labelledDates[labelledDates.length - 1];
  return popDatesIn(proposalRegion)[0] || "";
}

/**
 * Reads the date written beside the final POP approver signature.
 *
 * Scanned forms do not always OCR the printed heading as the exact phrase
 * "Comments/Approval".  For example, a clearly signed form can be read as
 * "2 (Approval:".  Anchor on the approval/signature area instead of requiring
 * that one exact heading, then take the date that follows it.
 */
export function popApprovalDate(text: string, proposalDate = "") {
  const verifiedRegion = text.match(/POP_DATE_REGION\s+PROPOSAL\s+([^\n]+?)\s+APPROVAL\s+([^\n]+)/i);
  if (verifiedRegion) return popDatesIn(verifiedRegion[2])[0] || "";
  // Prefer the heading itself. Names and job titles appear after the written
  // date on this form, so using the last matching anchor would skip the date.
  let approvalStart = lastIndex(text, /\bapproval\b/gi);
  if (approvalStart < 0) approvalStart = lastIndex(text, /\bapproved\s+by\b/gi);
  if (approvalStart < 0) {
    const signatureLabel = Math.max(
      lastIndex(text, /\bdirector\s+of\s+property\b/gi),
      lastIndex(text, /\bbrian\s+newman\b/gi),
    );
    if (signatureLabel < 0) return "";
    approvalStart = Math.max(0, signatureLabel - 350);
  }

  // A date following the Approval heading is authoritative and may
  // legitimately equal the proposal date.  Only inspect text before the
  // heading as a fallback, and never recycle the proposal date from there.
  const afterApproval = popDatesIn(text.slice(approvalStart, approvalStart + 1200));
  if (afterApproval[0]) return afterApproval[0];
  const beforeApproval = popDatesIn(text.slice(Math.max(0, approvalStart - 160), approvalStart));
  return beforeApproval.find(date => !proposalDate || date !== proposalDate) || "";
}
