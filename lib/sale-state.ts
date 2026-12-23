import type { Sale } from "@/lib/types";

type PaymentFields = Pick<Sale, "booking_fee" | "sale_date" | "payment_method">;

type ReferenceFields = Pick<Sale, "sale_date" | "unit_number">;
type BalanceDepositFields = Pick<Sale, "balance_deposit_received_at" | "balance_deposit_payment_method" | "balance_deposit_reference">;
type ForeignConsentFields = Pick<Sale, "purchaser_type" | "customer_name" | "customer_ic" | "customer_ic_2" | "customer_ic_3" | "foreign_consent_required">;

const isMalaysianIc = (value: string | null) => /^\d{6}-?\d{2}-?\d{4}$/.test(String(value || "").replace(/\s/g, ""));

export function requiresForeignConsent(sale: ForeignConsentFields) {
  if (sale.foreign_consent_required !== null && sale.foreign_consent_required !== undefined) {
    return sale.foreign_consent_required;
  }
  if (sale.purchaser_type === "company") {
    const companyName = sale.customer_name.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
    return !(/\bSDN BHD$/.test(companyName) || /\bBERHAD$/.test(companyName) || /\bBHD$/.test(companyName));
  }
  const identifiers = [sale.customer_ic, sale.customer_ic_2, sale.customer_ic_3].filter((value): value is string => Boolean(value?.trim()));
  if (!identifiers.length) return Boolean(sale.foreign_consent_required);
  return identifiers.some((identifier) => !isMalaysianIc(identifier));
}

export function operationalSaleReference(sale: ReferenceFields) {
  const date = sale.sale_date?.replace(/[^0-9]/g, "").slice(0, 8);
  const unit = sale.unit_number?.trim().toUpperCase();
  return date?.length === 8 && unit ? `S-${date}_${unit}` : null;
}

export const hasRecordedBookingPayment = (sale: PaymentFields) =>
  Boolean(sale.booking_fee && sale.booking_fee > 0 && sale.sale_date && sale.payment_method);

export const hasRecordedBalanceDeposit = (sale: BalanceDepositFields) =>
  Boolean(
    sale.balance_deposit_received_at
    && sale.balance_deposit_payment_method
    && (sale.balance_deposit_payment_method === "cash" || sale.balance_deposit_reference),
  );

export function saleDisplayStatus(sale: Sale) {
  if ((sale.status === "confirmed" || sale.status === "spa_signed") && !hasRecordedBookingPayment(sale)) {
    return { label: "Pending Payment", className: "draft" };
  }
  if (sale.status === "hovp_ready") return { label: "Clearance Letter Uploaded", className: "confirmed" };
  if (sale.vacant_possession_delivered_at) return { label: "Vacant Possession Delivered", className: "confirmed" };
  if (sale.mot_registered_at) return { label: "MOT Registered", className: "confirmed" };
  if (sale.mot_registration_submitted_at) return { label: "MOT Registration Pending", className: "generated" };
  if (sale.spa_signed_at) {
    if (!hasRecordedBalanceDeposit(sale)) return { label: "SPA Signed - 8% Pending", className: "draft" };
    if (!sale.spa_developer_executed_at) return { label: "Executed SPA / MOT Pending", className: "draft" };
    if (requiresForeignConsent(sale) && !sale.foreign_consent_received_at) return { label: "Foreign Consent Pending", className: "draft" };
    const inventoryIncluded=sale.inventory_payment_not_required||sale.inventory_payment_reference==="Included in selling price";
    if (sale.inventory_required && !inventoryIncluded && !sale.inventory_payment_received_at) return { label: "Inventory Payment Pending", className: "draft" };
    if (!sale.balance_purchase_price_received_at) return { label: "90% Balance Pending", className: "draft" };
    return { label: "Clearance Letter Pending", className: "draft" };
  }
  if (sale.spa_sent_to_developer_at) return { label: "Developer Execution Pending", className: "generated" };
  if (sale.spa_signing_scheduled_at) return { label: "SPA Signing Pending", className: "draft" };
  if (sale.notice_issued_at) {
    return { label: "SPA Signing Pending", className: "draft" };
  }
  if (sale.status === "confirmed" && hasRecordedBookingPayment(sale) && sale.payment_method === "cheque") return { label: "Pending 2% Clearance", className: "draft" };
  if (sale.status === "booking_draft") return { label: "Booking Draft", className: "draft" };
  if (sale.status === "draft") return { label: "POP", className: "draft" };
  return { label: sale.status.replaceAll("_", " "), className: sale.status };
}
