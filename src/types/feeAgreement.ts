export type FeeBillingModel =
  | 'fixed'
  | 'installments'
  | 'milestones'
  | 'hourly'
  | 'retainer'
  | 'success_fee'
  | 'mixed';

export type FeeAgreementStatus =
  | 'draft'
  | 'active'
  | 'completed'
  | 'expired'
  | 'cancelled';

export type AgreementDocumentStatus =
  | 'draft'
  | 'generated'
  | 'sent'
  | 'signed'
  | 'superseded'
  | 'cancelled';

export type FeeInstallmentStatus =
  | 'planned'
  | 'ready'
  | 'invoiced'
  | 'paid'
  | 'waived'
  | 'cancelled';

export interface FeeAgreement {
  id: string;
  agreement_number: string;
  auto_invoice_on_sign?: boolean;
  client_id: string;
  case_id: string | null;
  title: string;
  billing_model: FeeBillingModel;
  status: FeeAgreementStatus;
  currency: string;
  agreed_fee: number;
  vat_rate: number;
  hourly_rate: number | null;
  success_fee_percentage: number | null;
  agreement_date: string;
  valid_from: string | null;
  valid_until: string | null;
  notes: string | null;
  service_category: string | null;
  service_subcategory: string | null;
  scope_items: string[];
  payment_terms_days: number;
  client_signatory_name: string | null;
  client_signatory_title: string | null;
  standard_terms_version: string;
  document_status: AgreementDocumentStatus;
  agreement_document_id: string | null;
  agreement_document_version: number;
  generated_at: string | null;
  sent_at: string | null;
  signed_at: string | null;
  signed_document_id: string | null;
  success_fee_trigger: string | null;
  scope_exclusions: string | null;
  responsible_professional: string | null;
  complaints_contact: string | null;
  insurance_details: string | null;
  cancellation_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface FeeInstallment {
  id: string;
  agreement_id: string;
  sequence_number: number;
  title: string;
  description: string | null;
  milestone: string | null;
  planned_subtotal: number;
  vat_rate: number;
  vat_amount: number;
  total_amount: number;
  due_date: string | null;
  status: FeeInstallmentStatus;
  invoice_id: string | null;
  ready_at: string | null;
  invoiced_at: string | null;
  paid_at: string | null;
  waived_at: string | null;
  cancelled_at: string | null;
  status_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type FeeAgreementWithInstallments = FeeAgreement & {
  installments: FeeInstallment[];
};

export type FeeAgreementSummary = {
  agreedFee: number;
  plannedSubtotal: number;
  plannedTotal: number;
  invoicedTotal: number;
  paidTotal: number;
  waivedTotal: number;
  cancelledTotal: number;
  unplannedBalance: number;
  nextInstallment: FeeInstallment | null;
  overdueInstallments: FeeInstallment[];
};

export type FeeAgreementInsert = Pick<
  FeeAgreement,
  | 'client_id'
  | 'case_id'
  | 'title'
  | 'billing_model'
  | 'currency'
  | 'agreed_fee'
  | 'vat_rate'
  | 'hourly_rate'
  | 'success_fee_percentage'
  | 'agreement_date'
  | 'valid_from'
  | 'valid_until'
  | 'notes'
  | 'service_category'
  | 'service_subcategory'
  | 'scope_items'
  | 'payment_terms_days'
  | 'client_signatory_name'
  | 'client_signatory_title'
> & Partial<Pick<FeeAgreement, 'success_fee_trigger' | 'scope_exclusions' | 'responsible_professional' | 'complaints_contact' | 'insurance_details'>> & {
  status?: FeeAgreementStatus;
};

export type FeeAgreementUpdate = Partial<
  Omit<FeeAgreementInsert, 'client_id' | 'case_id'>
> & {
  cancellation_reason?: string | null;
  document_status?: AgreementDocumentStatus;
  agreement_document_id?: string | null;
  agreement_document_version?: number;
  generated_at?: string | null;
  sent_at?: string | null;
  signed_at?: string | null;
  signed_document_id?: string | null;
};

export type FeeInstallmentInsert = Pick<
  FeeInstallment,
  | 'agreement_id'
  | 'title'
  | 'description'
  | 'milestone'
  | 'planned_subtotal'
  | 'vat_rate'
  | 'due_date'
> & {
  sequence_number?: number;
  status?: Extract<FeeInstallmentStatus, 'planned' | 'ready'>;
};

export type FeeInstallmentUpdate = Partial<
  Omit<FeeInstallmentInsert, 'agreement_id' | 'status'>
> & {
  status_reason?: string | null;
};
