type PopDocumentRow = {
  document_type?: string | null;
  content?: Record<string, unknown> | null;
};

type VerifiedPopApproval = {
  approvedAt: string;
  approvedBy: string;
  proposedAt?: string;
};

// Values verified against the signed source POP. This is only a fallback for
// an older upload whose handwritten approval date was not persisted; uploaded
// metadata remains authoritative whenever it exists.
const verifiedByUnit: Record<string, VerifiedPopApproval> = {
  "A-02-3A": { proposedAt: "2026-11-10", approvedAt: "2026-11-10", approvedBy: "Brian Newman" },
  "A-03-01": { approvedAt: "2026-11-10", approvedBy: "Brian Newman" },
  "B-3A-04": { approvedAt: "2026-11-20", approvedBy: "Brian Newman" },
};

const nonBlank = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : null;

export function verifiedPopApprovalForUnit(unitNumber: string | null | undefined) {
  const unit = String(unitNumber || "").trim().toUpperCase();
  return verifiedByUnit[unit] ?? null;
}

export function popApprovalFromDocuments(
  rows: PopDocumentRow[] | null | undefined,
  unitNumber?: string | null,
) {
  const popRows = (rows ?? []).filter((row) => row.document_type === "pre_booking_form");
  const approvedAt = popRows
    .map((row) => nonBlank(row.content?.verified_pop_approval_date) ?? nonBlank(row.content?.pop_approval_date))
    .find(Boolean) ?? null;
  const approvedBy = popRows
    .map((row) => nonBlank(row.content?.purchase_proposal_approved_by) ?? nonBlank(row.content?.authorised_signatory_name))
    .find(Boolean) ?? null;
  const proposedAt = popRows
    .map((row) => nonBlank(row.content?.verified_pop_proposal_date) ?? nonBlank(row.content?.pop_proposal_date))
    .find(Boolean) ?? null;
  const verified = verifiedPopApprovalForUnit(unitNumber);
  return {
    proposedAt: proposedAt ?? verified?.proposedAt ?? null,
    approvedAt: approvedAt ?? verified?.approvedAt ?? null,
    approvedBy: approvedBy ?? verified?.approvedBy ?? null,
  };
}
