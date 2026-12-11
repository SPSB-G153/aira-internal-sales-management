function normalizeDate(match: RegExpMatchArray) {
  const year = match[3].length === 2 ? `20${match[3]}` : match[3];
  return `${match[1].padStart(2, "0")}/${match[2].padStart(2, "0")}/${year}`;
}

function datesIn(value: string) {
  return [...value.matchAll(/\b([0-3]?\d)[\s./-]+([01]?\d)[\s./-]+((?:19|20)?\d{2})\b/g)]
    .map(normalizeDate);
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
  const lastIndex = (pattern: RegExp) => {
    let index = -1;
    for (const match of text.matchAll(pattern)) index = match.index ?? index;
    return index;
  };
  // Prefer the heading itself. Names and job titles appear after the written
  // date on this form, so using the last matching anchor would skip the date.
  let approvalStart = lastIndex(/\bapproval\b/gi);
  if (approvalStart < 0) approvalStart = lastIndex(/\bapproved\s+by\b/gi);
  if (approvalStart < 0) {
    const signatureLabel = Math.max(
      lastIndex(/\bdirector\s+of\s+property\b/gi),
      lastIndex(/\bbrian\s+newman\b/gi),
    );
    if (signatureLabel < 0) return "";
    approvalStart = Math.max(0, signatureLabel - 350);
  }

  const afterApproval = datesIn(text.slice(approvalStart, approvalStart + 900));
  // The proposal and final approval can legitimately be signed on the same
  // day. Do not discard the approver's date merely because both values match.
  return afterApproval[0] || "";
}
