export type SaleStatus = "draft" | "booking_draft" | "confirmed" | "spa_signed" | "hovp_ready";
export type DocumentType = "pre_booking_form" | "booking_form" | "acceptance_letter" | "agency_appointment_letter" | "agent_commission_letter" | "rebate_letter" | "inventory_confirmation_letter" | "spa_signing_checklist" | "ccd_transmittal_letter" | "hovp_letter";
export type DocumentStatus = "pending" | "generated" | "reviewed";
export type TeamRole = "owner" | "admin" | "member";

export interface Team {
  id:string; name:string; slug:string; created_by:string|null; created_at:string; updated_at:string;
}
export interface TeamMembership {
  team_id:string; user_id:string; role:TeamRole; created_at:string;
}
export interface TeamInvitation {
  id:string; team_id:string; email:string; role:Exclude<TeamRole,"owner">; token:string;
  invited_by:string; expires_at:string; accepted_at:string|null; accepted_by:string|null; created_at:string;
}
export interface TeamContext {
  team:Pick<Team,"id"|"name"|"slug">; role:TeamRole|null; isDemo:boolean;
}

export interface Sale {
  id:string; team_id:string; user_id:string|null; sale_reference:string; customer_name:string; customer_ic:string|null;
  purchaser_type:"individual"|"company"|null;
  customer_name_2:string|null; customer_ic_2:string|null; customer_salutation_2:string|null; customer_tin_2:string|null; customer_nationality_2:string|null; customer_sex_2:string|null; customer_race_2:string|null; bumi_status_2:boolean|null; customer_occupation_2:string|null; contact_person_2:string|null; customer_phone_2:string|null; customer_email_2:string|null; customer_address_2:string|null; customer_salutation:string|null; customer_tin:string|null;
  customer_name_3:string|null; customer_ic_3:string|null; customer_salutation_3:string|null; customer_tin_3:string|null; customer_nationality_3:string|null; customer_sex_3:string|null; customer_race_3:string|null; bumi_status_3:boolean|null; customer_occupation_3:string|null; contact_person_3:string|null; customer_phone_3:string|null; customer_email_3:string|null; customer_address_3:string|null;
  customer_nationality:string|null; customer_sex:string|null; customer_race:string|null; bumi_status:boolean|null;
  customer_occupation:string|null; contact_person:string|null;
  customer_address:string|null; customer_phone:string|null; customer_email:string|null; project_name:string;
  unit_number:string|null; storey_number:string|null; unit_type:string|null; floor_area:number|null; floor_area_sqm:number|null;
  car_parking_bay:string|null; purchase_price:number;
  booking_fee:number|null; spa_value:number|null; loan_amount:number|null; loan_percentage:number|null;
  payment_method:"cheque"|"bank_transfer"|"cash"|null; payment_reference:string|null;
  rebate_amount:number|null; rebate_percentage:number|null; quoted_id_net_selling_price:number|null; salesperson_name:string|null;
  approved_selling_price:number|null; additional_revenue:number|null; repeat_buyer_discount:number|null;
  pop_introduction_agent:string|null; pop_introduction_spsb:string|null; pop_assisting_member_2:string|null;
  salesperson_designation:string|null; salesperson_mobile:string|null; salesperson_email:string|null; sale_date:string|null;
  agent_company:string|null; proprietor_name:string|null; solicitor_name:string|null;
  authorised_signatory_name:string|null; authorised_signatory_position:string|null;
  notice_issued_at:string|null; spa_signing_due_at:string|null; spa_signing_scheduled_at:string|null; spa_signed_at:string|null;
  balance_deposit_received_at:string|null; balance_deposit_payment_method:"cheque"|"bank_transfer"|"cash"|null; balance_deposit_reference:string|null;
  inventory_required:boolean|null; inventory_payment_not_required:boolean|null; inventory_payment_amount:number|null; inventory_payment_received_at:string|null;
  inventory_payment_method:"cheque"|"bank_transfer"|"cash"|null; inventory_payment_reference:string|null;
  foreign_consent_required:boolean|null; foreign_consent_application_at:string|null; foreign_consent_received_at:string|null;
  purchase_funding_method:"cash"|"financing"|null; financier_undertaking_received_at:string|null; differential_sum_received_at:string|null;
  spa_sent_to_developer_at:string|null; spa_developer_executed_at:string|null; mot_signed_at:string|null;
  mot_adjudication_submitted_at:string|null; mot_stamp_duty_paid_at:string|null; balance_purchase_price_received_at:string|null;
  original_title_requested_at:string|null; original_title_released_at:string|null; mot_registration_submitted_at:string|null; mot_registered_at:string|null;
  vacant_possession_delivered_at:string|null;
  pop_proposal_note:string|null; pop_conditions_note:string|null; pop_recommendation_note:string|null; pop_feasibility_note:string|null; pop_comments_note:string|null;
  status:SaleStatus; created_at:string; updated_at?:string|null;
}
export interface SaleDocument { id:string; team_id:string; user_id:string|null; sale_id:string; document_type:DocumentType; content:Record<string,unknown>; status:DocumentStatus; generated_at:string|null; created_at:string; }
export const documentNames:Record<DocumentType,string>={pre_booking_form:"Prospect Offer Proposal Form",booking_form:"Aira Booking Form",acceptance_letter:"Notice of Acceptance",agency_appointment_letter:"Agency Appointment Letter",agent_commission_letter:"Agent's Fee Arrangement",rebate_letter:"Rebate Letter",inventory_confirmation_letter:"Confirmation of Inventories",spa_signing_checklist:"SPA Signing Checklist",ccd_transmittal_letter:"Internal Transmittal to CCD",hovp_letter:"HOVP Letter"};
