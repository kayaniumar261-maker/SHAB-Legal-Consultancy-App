import { tr, getLocale, useLocale, trEnum } from '../../i18n/locale';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  FilePlus2,
  LoaderCircle,
  Pencil,
  Plus,
  ReceiptText,
  ScrollText,
  X,
} from 'lucide-react';

import {
  changeFeeInstallmentStatus,
  createFeeAgreement,
  saveAgreementWithPayments,
  createFeeInstallment,
  generateInvoiceFromInstallment,
  getFeeAgreements,
  summarizeFeeAgreement,
  updateFeeAgreement,
  updateFeeInstallment,
} from '../../services/feeAgreementService';
import { AgreementDocuments } from '../agreements/AgreementDocuments';
import { getCompanySettings, type CompanySettings } from '../../services/companySettingsService';
import {
  getFinancialLedger,
  type FinancialLedgerSummary,
} from '../../services/financialLedgerService';
import type {
  FeeAgreementInsert,
  FeeAgreementWithInstallments,
  FeeBillingModel,
  FeeInstallment,
  FeeInstallmentInsert,
} from '../../types/feeAgreement';
import { FinancialLedger } from '../finance/FinancialLedger';
import './CaseBillingWorkspace.css';

type CaseBillingWorkspaceProps = {
  caseId: string;
  clientId: string;
  caseReference?: string | null;
};

const serviceCategories = [
  'Legal Consultation', 'Legal Notice', 'Contract Drafting and Review',
  'Debt Recovery', 'Civil and Commercial Disputes',
  'Real Estate and Rental Disputes', 'Labour and Employment',
  'Criminal Matters', 'Arbitration', 'Corporate and Commercial',
  'Banking and Financial Disputes', 'Family and Personal Status',
  'Execution and Enforcement', 'Retainer Services', 'Others',
];

const billingModels: Array<{ value: FeeBillingModel; label: string }> = [
  { value: 'fixed', label: 'Fixed fee' },
  { value: 'installments', label: 'Installments' },
  { value: 'milestones', label: 'Milestones' },
  { value: 'hourly', label: 'Hourly' },
  { value: 'retainer', label: 'Retainer' },
  { value: 'success_fee', label: 'Success fee' },
  { value: 'mixed', label: 'Mixed' },
];

const today = () => new Date().toISOString().slice(0, 10);

const money = (amount: number, currency: string) =>
  new Intl.NumberFormat(getLocale("en-AE"), {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(amount);

const emptyLedgerSummary: FinancialLedgerSummary = {
  invoiceCount: 0, paymentCount: 0, creditNoteCount: 0, reversalCount: 0,
  totalBilled: 0, grossCollected: 0, totalCredited: 0, totalReversed: 0,
  netCollected: 0, outstanding: 0, collectionRate: 0,
};

export function CaseBillingWorkspace({
  caseId,
  clientId,
  caseReference,
}: CaseBillingWorkspaceProps) {
  const interfaceLanguage = useLocale();
  const [agreements, setAgreements] = useState<FeeAgreementWithInstallments[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showAgreementForm, setShowAgreementForm] = useState(false);
  const [showInstallmentForm, setShowInstallmentForm] = useState(false);
  const [editingAgreement, setEditingAgreement] = useState<FeeAgreementWithInstallments | null>(null);
  const [editingInstallment, setEditingInstallment] = useState<FeeInstallment | null>(null);
  const [ledgerVersion, setLedgerVersion] = useState(0);
  const [ledgerSummary, setLedgerSummary] = useState<FinancialLedgerSummary>(emptyLedgerSummary);
  const [companySettings, setCompanySettings] = useState<CompanySettings | null>(null);

  const loadAgreements = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [rows, ledger, settings] = await Promise.all([
        getFeeAgreements({ caseId }),
        getFinancialLedger({ caseId }),
        getCompanySettings(),
      ]);
      setAgreements(rows);
      setLedgerSummary(ledger.summary);
      setCompanySettings(settings);
      setSelectedId((current) =>
        rows.some((item) => item.id === current) ? current : rows[0]?.id ?? null,
      );
    } catch (loadError) {
      setAgreements([]);
      setLedgerSummary(emptyLedgerSummary);
      setError(loadError instanceof Error ? loadError.message : 'Unable to load fee agreements.');
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    void loadAgreements();
  }, [loadAgreements]);

  const selected = useMemo(
    () => agreements.find((item) => item.id === selectedId) ?? null,
    [agreements, selectedId, interfaceLanguage],
  );
  const summary = useMemo(
    () => selected ? summarizeFeeAgreement(selected) : null,
    [selected, interfaceLanguage],
  );
  const hasOpenAgreement = agreements.some((item) => ['draft', 'active'].includes(item.status));
  const vatEnabled = Boolean(
    companySettings?.vat_registered &&
    companySettings.tax_registration_number?.replace(/\D/g, '').length === 15 &&
    companySettings.vat_effective_date,
  );
  const defaultVatRate = vatEnabled ? Number(companySettings?.default_vat_rate ?? 0) : 0;
  const netBillable = Math.max(0, ledgerSummary.totalBilled - ledgerSummary.totalCredited);
  const unbilledAgreementBalance = Math.max(0, (summary?.agreedFee ?? 0) - netBillable);

  async function changeAgreementStatus(status: 'completed' | 'cancelled') {
    if (!selected) return;
    let cancellationReason: string | null = null;
    if (status === 'cancelled') {
      cancellationReason = window.prompt(tr("Reason for cancelling this fee agreement:"))?.trim() || null;
      if (!cancellationReason) return;
    } else if (!window.confirm(tr("Complete this fee agreement? No further installments can be changed afterward."))) {
      return;
    }
    try {
      setBusyId(selected.id); setError(null);
      await updateFeeAgreement(selected.id, { status, cancellation_reason: cancellationReason });
      await loadAgreements();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Unable to update agreement.');
    } finally { setBusyId(null); }
  }

  async function changeStatus(
    installment: FeeInstallment,
    status: 'planned' | 'ready' | 'waived' | 'cancelled',
  ) {
    let reason: string | undefined;
    if (status === 'waived' || status === 'cancelled') {
      reason = window.prompt(tr("Reason for marking this installment {0}:", [status]))?.trim();
      if (!reason) return;
    }

    try {
      setBusyId(installment.id);
      setError(null);
      await changeFeeInstallmentStatus(installment.id, status, reason);
      await loadAgreements();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Unable to update installment.');
    } finally {
      setBusyId(null);
    }
  }

  async function invoiceInstallment(installment: FeeInstallment) {
    try {
      setBusyId(installment.id);
      setError(null);
      await generateInvoiceFromInstallment(installment.id, today());
      await loadAgreements();
      setLedgerVersion((value) => value + 1);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Unable to generate invoice.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="case-billing-workspace">
      <section className="fee-agreement-panel">
        <header className="fee-agreement-header">
          <div>
            <span className="case-billing-eyebrow">{tr("Engagement terms")}</span>
            <h3>{tr("Fee Agreement & Installment Plan")}</h3>
            <p>{tr("Track the agreed professional fee before amounts become invoices and payments.")}</p>
          </div>
          {!hasOpenAgreement && <button className="fee-primary-button" type="button" onClick={() => setShowAgreementForm(true)}>
            <Plus size={16} />{" "}{tr("New Agreement")}</button>}
        </header>

        {error && <div className="fee-message error"><AlertCircle size={17} />{tr(error)}</div>}
        {!loading && !vatEnabled && (
          <div className="fee-message vat-guard">
            <AlertCircle size={17} />{tr("Company VAT registration is pending. New fee agreements and installments are locked to 0% VAT.")}</div>
        )}

        {loading ? (
          <div className="fee-empty"><LoaderCircle className="fee-spin" size={23} />{" "}{tr("Loading fee agreement…")}</div>
        ) : agreements.length === 0 ? (
          <div className="fee-empty">
            <CircleDollarSign size={30} />
            <strong>{tr("No fee agreement recorded")}</strong>
            <span>{tr("Enter the engagement terms and payment instalments together.")}</span>
          </div>
        ) : (
          <>
            {agreements.length > 1 && (
              <label className="fee-agreement-picker">{tr("Agreement")}<select value={selectedId ?? ''} onChange={(event) => setSelectedId(event.target.value)}>
                  {agreements.map((agreement) => (
                    <option key={agreement.id} value={agreement.id}>
                      {agreement.agreement_number} — {agreement.title}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {selected && summary && (
              <div className="fee-agreement-content">
                <div className="fee-agreement-title-row">
                  <div>
                    <span>{selected.agreement_number}</span>
                    <h4>{selected.title}</h4>
                    <p>{selected.service_category || tr("Service category pending")} · {billingModels.find((model) => model.value === selected.billing_model)?.label} · {selected.vat_rate}{tr("% VAT ·")}{" "}{trEnum(selected.status)}</p>
                    <p>{tr("Document:")}{" "}{selected.document_status}</p>
                  </div>
                  {['draft', 'active'].includes(selected.status) && <div className="fee-agreement-actions">
                    <button className="fee-secondary-button" type="button" disabled={selected.document_status === 'signed'} onClick={() => setEditingAgreement(selected)}><Pencil size={15} />{" "}{tr("Edit")}</button>
                    <button className="fee-secondary-button" type="button" disabled={selected.document_status === 'signed'} onClick={() => setShowInstallmentForm(true)}><CalendarClock size={16} />{" "}{tr("Add Installment")}</button>
                    <button className="fee-secondary-button" type="button" disabled={busyId === selected.id} onClick={() => void changeAgreementStatus('completed')}>{tr("Complete")}</button>
                    <button className="fee-danger-button" type="button" disabled={busyId === selected.id} onClick={() => void changeAgreementStatus('cancelled')}>{tr("Cancel agreement")}</button>
                  </div>}
                </div>

                <AgreementDocuments agreement={selected} caseReference={caseReference} onChanged={loadAgreements} />
                <div className="fee-dashboard-heading">
                  <div><CircleDollarSign size={18} /><strong>{tr("Case Financial Position")}</strong></div>
                  <span>{tr("Agreement and live ledger totals")}</span>
                </div>
                <div className="fee-summary-grid fee-dashboard-grid">
                  <FeeStat label={tr("Agreed fee")} value={money(summary.agreedFee, selected.currency)} />
                  <FeeStat label={tr("Total invoiced")} value={money(ledgerSummary.totalBilled, selected.currency)} />
                  <FeeStat label={tr("Credited")} value={money(ledgerSummary.totalCredited, selected.currency)} />
                  <FeeStat label={tr("Net billable")} value={money(netBillable, selected.currency)} />
                  <FeeStat label={tr("Gross collected")} value={money(ledgerSummary.grossCollected, selected.currency)} />
                  <FeeStat label={tr("Reversed")} value={money(ledgerSummary.totalReversed, selected.currency)} warning={ledgerSummary.totalReversed > 0} />
                  <FeeStat label={tr("Net collected")} value={money(ledgerSummary.netCollected, selected.currency)} />
                  <FeeStat label={tr("Outstanding")} value={money(ledgerSummary.outstanding, selected.currency)} warning={ledgerSummary.outstanding > 0} />
                  <FeeStat label={tr("Unbilled agreement")} value={money(unbilledAgreementBalance, selected.currency)} warning={unbilledAgreementBalance > 0} />
                </div>
                {(summary.nextInstallment || summary.overdueInstallments.length > 0) && <div className={`fee-plan-alert${summary.overdueInstallments.length ? ' overdue' : ''}`}>
                  <CalendarClock size={17} />
                  <div><strong>{summary.overdueInstallments.length ? tr("{0} overdue installment{1}", [summary.overdueInstallments.length, summary.overdueInstallments.length === 1 ? '' : 's']) : tr("Next installment")}</strong>
                  <span>{summary.overdueInstallments.length ? tr("Review the overdue schedule before further billing.") : `${summary.nextInstallment?.title}${summary.nextInstallment?.due_date ? ` · ${formatDate(summary.nextInstallment.due_date)}` : ''}`}</span></div>
                </div>}

                <div className="fee-installments-heading">
                  <div><ReceiptText size={17} /><strong>{tr("Installment schedule")}</strong></div>
                  <span>{selected.installments.length}{" "}{tr("item")}{selected.installments.length === 1 ? '' : 's'}</span>
                </div>

                {selected.installments.length === 0 ? (
                  <div className="fee-installment-empty">{tr("No installments have been planned.")}</div>
                ) : (
                  <div className="fee-installment-list">
                    {selected.installments.map((installment) => (
                      <article className="fee-installment-row" key={installment.id}>
                        <div className="fee-installment-sequence">{installment.sequence_number}</div>
                        <div className="fee-installment-main">
                          <strong>{installment.title}</strong>
                          <span>{installment.due_date ? tr("Due {0}", [formatDate(installment.due_date)]) : tr("No due date")}{installment.milestone ? ` · ${installment.milestone}` : ''}</span>
                        </div>
                        <div className="fee-installment-amount">
                          <strong>{money(Number(installment.total_amount), selected.currency)}</strong>
                          <span>{tr("incl. VAT")}</span>
                        </div>
                        <span className={`fee-status ${installment.status}`}>{trEnum(installment.status)}</span>
                        <div className="fee-installment-actions">
                          {busyId === installment.id ? <LoaderCircle className="fee-spin" size={18} /> : (
                            <>
                              {installment.status === 'planned' && <button type="button" onClick={() => void changeStatus(installment, 'ready')}>{tr("Mark ready")}</button>}
                              {installment.status === 'planned' && selected.document_status !== 'signed' && <button type="button" onClick={() => setEditingInstallment(installment)}><Pencil size={13} />{" "}{tr("Edit")}</button>}
                              {installment.status === 'ready' && <button type="button" onClick={() => void invoiceInstallment(installment)}><FilePlus2 size={14} />{" "}{tr("Generate invoice")}</button>}
                              {['planned', 'ready'].includes(installment.status) && <button type="button" onClick={() => void changeStatus(installment, 'waived')}>{tr("Waive")}</button>}
                              {['planned', 'ready'].includes(installment.status) && <button type="button" onClick={() => void changeStatus(installment, 'cancelled')}>{tr("Cancel")}</button>}
                              {installment.status === 'paid' && <CheckCircle2 size={18} className="fee-paid-icon" />}
                            </>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>

      <FinancialLedger
        key={`${caseId}-${ledgerVersion}`}
        caseId={caseId}
        title={tr("Case Financial Ledger")}
        description={tr("Complete invoice, collection, credit-note and payment-reversal history for this legal matter.")}
      />

      {showAgreementForm && (
        <AgreementModal
          caseId={caseId}
          clientId={clientId}
          vatEnabled={vatEnabled}
          defaultVatRate={defaultVatRate}
          onClose={() => setShowAgreementForm(false)}
          onSaved={async () => { setShowAgreementForm(false); await loadAgreements(); }}
        />
      )}
      {editingAgreement && <AgreementModal caseId={caseId} clientId={clientId} agreement={editingAgreement} vatEnabled={vatEnabled} defaultVatRate={defaultVatRate} onClose={() => setEditingAgreement(null)} onSaved={async () => { setEditingAgreement(null); await loadAgreements(); }} />}
      {showInstallmentForm && selected && (
        <InstallmentModal
          agreement={selected}
          vatEnabled={vatEnabled}
          defaultVatRate={defaultVatRate}
          onClose={() => setShowInstallmentForm(false)}
          onSaved={async () => { setShowInstallmentForm(false); await loadAgreements(); }}
        />
      )}
      {editingInstallment && selected && <InstallmentModal agreement={selected} installment={editingInstallment} vatEnabled={vatEnabled} defaultVatRate={defaultVatRate} onClose={() => setEditingInstallment(null)} onSaved={async () => { setEditingInstallment(null); await loadAgreements(); }} />}
    </div>
  );
}

function FeeStat({ label, value, warning = false }: { label: string; value: string; warning?: boolean }) {
  const interfaceLanguage = useLocale();
  return <div className={`fee-summary-stat${warning ? ' warning' : ''}`}><span>{label}</span><strong>{value}</strong></div>;
}

export function AgreementModal({ caseId, clientId, agreement, vatEnabled, defaultVatRate, onClose, onSaved }: {
  caseId: string | null; clientId: string; agreement?: FeeAgreementWithInstallments; vatEnabled: boolean; defaultVatRate: number; onClose: () => void; onSaved: () => Promise<void>;
}) {
  const interfaceLanguage = useLocale();
  const [form, setForm] = useState({
    title: agreement?.title ?? 'Professional Legal Fees', billing_model: agreement?.billing_model ?? 'installments' as FeeBillingModel,
    agreed_fee: agreement ? String(agreement.agreed_fee) : '', vat_rate: String(vatEnabled ? (agreement?.vat_rate ?? defaultVatRate) : 0), currency: agreement?.currency ?? 'AED', agreement_date: agreement?.agreement_date ?? today(),
    valid_from: agreement?.valid_from ?? today(), valid_until: agreement?.valid_until ?? '', hourly_rate: agreement?.hourly_rate ? String(agreement.hourly_rate) : '', success_fee_percentage: agreement?.success_fee_percentage ? String(agreement.success_fee_percentage) : '', notes: agreement?.notes ?? '',
    service_category: agreement?.service_category ?? 'Legal Consultation', service_subcategory: agreement?.service_subcategory ?? '',
    scope_items: agreement?.scope_items?.join('\n') ?? '', payment_terms_days: String(agreement?.payment_terms_days ?? 7),
    client_signatory_name: agreement?.client_signatory_name ?? '', client_signatory_title: agreement?.client_signatory_title ?? '',
    success_fee_trigger: agreement?.success_fee_trigger ?? '', scope_exclusions: agreement?.scope_exclusions ?? '',
    responsible_professional: agreement?.responsible_professional ?? '', complaints_contact: agreement?.complaints_contact ?? 'info@shabadvocates.com', insurance_details: agreement?.insurance_details ?? '',
  });
  const [newId] = useState(() => crypto.randomUUID());
  const scheduleLocked = Boolean(agreement?.installments.some(i => !['planned', 'ready'].includes(i.status) || i.invoice_id));
  const simplePayments = ['fixed', 'installments', 'retainer', 'mixed'].includes(form.billing_model) && !scheduleLocked;
  const [payments, setPayments] = useState(() => agreement?.installments.length ? agreement.installments.map(i => ({amount: String(i.planned_subtotal), due_date: i.due_date ?? '', description: i.milestone || i.description || ''})) : [{amount: '', due_date: today(), description: ''}, {amount: '', due_date: '', description: ''}]);
  const scheduled = payments.reduce((sum, p) => sum + Math.round(Number(p.amount || 0) * 100), 0) / 100;
  const paymentChange = (index: number, key: 'amount' | 'due_date' | 'description', value: string) => setPayments(rows => rows.map((row, i) => i === index ? {...row, [key]: value} : row));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.title.trim() || Number(form.agreed_fee) < 0 || form.agreed_fee === '') {
      setError('Enter an agreement title and valid agreed fee.'); return;
    }
    if (!Number.isFinite(Number(form.agreed_fee)) || !/^[A-Z]{3}$/.test(form.currency.trim().toUpperCase())) { setError('Enter a valid amount and three-letter currency.'); return; }
    if (form.valid_from && form.valid_until && form.valid_until < form.valid_from) { setError('Valid until cannot be earlier than valid from.'); return; }
    if (['success_fee','mixed'].includes(form.billing_model) && (!form.success_fee_trigger.trim() || !(Number(form.success_fee_percentage)>0))) { setError('Enter the success fee percentage and its precise trigger and calculation basis.'); return; }
    const payload: FeeAgreementInsert = {
      client_id: clientId, case_id: caseId, title: form.title.trim(), billing_model: form.billing_model,
      currency: form.currency.trim().toUpperCase(), agreed_fee: Number(form.agreed_fee), vat_rate: vatEnabled ? Number(form.vat_rate) : 0,
      hourly_rate: form.billing_model==='hourly' && form.hourly_rate ? Number(form.hourly_rate) : null,
      success_fee_percentage: ['success_fee','mixed'].includes(form.billing_model) && form.success_fee_percentage ? Number(form.success_fee_percentage) : null,
      agreement_date: form.agreement_date, valid_from: form.valid_from || null, valid_until: form.valid_until || null,
      notes: form.notes.trim() || null, status: 'draft',
      success_fee_trigger: form.success_fee_trigger.trim() || null, scope_exclusions: form.scope_exclusions.trim() || null,
      responsible_professional: form.responsible_professional.trim() || null, complaints_contact: form.complaints_contact.trim() || null, insurance_details: form.insurance_details.trim() || null,
      service_category: form.service_category, service_subcategory: form.service_subcategory.trim() || null,
      scope_items: form.scope_items.split('\n').map((item) => item.trim()).filter(Boolean),
      payment_terms_days: Number(form.payment_terms_days), client_signatory_name: form.client_signatory_name.trim() || null,
      client_signatory_title: form.client_signatory_title.trim() || null,
    };
    if (simplePayments && (payments.some(p => !p.due_date || !(Number(p.amount) > 0) || !Number.isFinite(Number(p.amount))) || Math.abs(scheduled - Number(form.agreed_fee)) > 0.009)) { setError('Enter an amount and due date for each instalment. The instalments must total the agreed fee before VAT.'); return; }
    try { setSaving(true); setError(null); if (simplePayments) { await saveAgreementWithPayments(agreement?.id ?? newId, payload, payments.map(p => ({amount: Number(p.amount), due_date: p.due_date, description: p.description.trim() || 'Payment towards the professional services described in this agreement'})), agreement?.updated_at ?? null); } else if (agreement) { const { client_id, case_id, status, ...update } = payload; void client_id; void case_id; void status; await updateFeeAgreement(agreement.id, update); } else { await createFeeAgreement(payload); } await onSaved(); }
    catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'Unable to create agreement.'); }
    finally { setSaving(false); }
  }

  return <FeeModal title={agreement ? tr("Edit Fee Agreement") : tr("New Fee Agreement")} onClose={onClose} saving={saving} onSubmit={submit} error={tr(error)}>
    <label className="fee-field">{tr("Service category")}<select value={form.service_category} onChange={(e) => setForm({ ...form, service_category: e.target.value })}>{serviceCategories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
    <label className="fee-field">{tr("Service or subcategory")}<input dir="auto" placeholder={tr("e.g. Cheque dispute recovery")} value={form.service_subcategory} onChange={(e) => setForm({ ...form, service_subcategory: e.target.value })} /></label>
    <label className="fee-field fee-field-wide">{tr("Scope of services")}<textarea dir="auto" rows={5} placeholder={tr("Enter one service per line Legal advice and case assessment Correspondence with the opposing party")} value={form.scope_items} onChange={(e) => setForm({ ...form, scope_items: e.target.value })} required /></label>
    <label className="fee-field fee-field-wide">{tr("Agreement title")}<input dir="auto" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></label>
    <label className="fee-field">{tr("Billing model")}<select value={form.billing_model} onChange={(e) => setForm({ ...form, billing_model: e.target.value as FeeBillingModel })}>{billingModels.map((model) => <option key={model.value} value={model.value}>{model.label}</option>)}</select></label>
    <label className="fee-field">{tr("Agreement date")}<input dir="ltr" type="date" value={form.agreement_date} onChange={(e) => setForm({ ...form, agreement_date: e.target.value })} required /></label>
    <label className="fee-field">{tr("Agreed fee")}<input dir="ltr" type="number" min="0" step="0.01" value={form.agreed_fee} onChange={(e) => setForm({ ...form, agreed_fee: e.target.value })} required /></label>
    <label className="fee-field">{tr("VAT rate %")}<input dir="ltr" type="number" min="0" max="100" step="0.01" value={form.vat_rate} onChange={(e) => setForm({ ...form, vat_rate: e.target.value })} required disabled={!vatEnabled} />{!vatEnabled && <small className="fee-vat-note">{tr("Locked at 0% until FTA registration is active.")}</small>}</label>
    {simplePayments && <section className="fee-field-wide agreement-payment-editor" aria-label={tr('Payment instalments')}>
      <h4>{tr('Payment instalments')}</h4><p>{tr('Enter amounts before VAT and the agreed due dates. Uploading the signed agreement creates one unpaid invoice per instalment. No email is sent automatically.')}</p>
      {form.billing_model === 'mixed' && <p>{tr('Only the fixed agreed fee is scheduled here. Success fees are invoiced separately when their agreed trigger is met.')}</p>}
      {payments.map((p, i) => <div className="agreement-payment-row" key={i}>
        <strong>{tr('Instalment')} {i + 1}</strong>
        <label className="fee-field">{tr('Amount before VAT')} ({form.currency})<input type="number" min="0.01" step="0.01" required value={p.amount} onChange={e => paymentChange(i, 'amount', e.target.value)} /></label>
        <label className="fee-field">{tr('Due date')}<input type="date" required value={p.due_date} onChange={e => paymentChange(i, 'due_date', e.target.value)} /></label>
        <label className="fee-field">{tr('Payment description (optional)')}<input dir="auto" value={p.description} onChange={e => paymentChange(i, 'description', e.target.value)} /></label>
        <button type="button" className="fee-secondary-button" disabled={payments.length === 1 || saving} onClick={() => setPayments(rows => rows.filter((_, n) => n !== i))}>{tr('Remove')}</button>
      </div>)}
      <button type="button" className="fee-secondary-button" disabled={saving || payments.length >= 24} onClick={() => setPayments(rows => [...rows, {amount: '', due_date: '', description: ''}])}>{tr('Add another instalment')}</button>
      <p aria-live="polite"><strong>{tr('Scheduled')}: {form.currency} {scheduled.toFixed(2)}</strong> · {tr('Remaining')}: {form.currency} {(Number(form.agreed_fee || 0) - scheduled).toFixed(2)} · {tr('Including VAT')}: {form.currency} {payments.reduce((sum,p)=>sum+Math.round(Number(p.amount||0)*(1+Number(form.vat_rate||0)/100)*100)/100,0).toFixed(2)}</p>
    </section>}
    {scheduleLocked && <p className="fee-field-wide">{tr('This schedule already has billing history. Use the existing instalment controls; issued invoices are preserved.')}</p>}
    <label className="fee-field">{tr("Currency")}<input dir="auto" maxLength={3} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} required /></label>
    <label className="fee-field">{tr("Valid from")}<input dir="ltr" type="date" value={form.valid_from} onChange={(e) => setForm({ ...form, valid_from: e.target.value })} /></label>
    <label className="fee-field">{tr("Valid until")}<input dir="ltr" type="date" value={form.valid_until} onChange={(e) => setForm({ ...form, valid_until: e.target.value })} /></label>
    <label className="fee-field">{tr("Invoice payment days")}<input dir="ltr" type="number" min="0" max="365" value={form.payment_terms_days} onChange={(e) => setForm({ ...form, payment_terms_days: e.target.value })} required /></label>
    <label className="fee-field">{tr("Client signatory")}<input dir="auto" value={form.client_signatory_name} onChange={(e) => setForm({ ...form, client_signatory_name: e.target.value })} /></label>
    <label className="fee-field">{tr("Signatory title")}<input dir="auto" value={form.client_signatory_title} onChange={(e) => setForm({ ...form, client_signatory_title: e.target.value })} /></label>
    {form.billing_model === 'hourly' && <label className="fee-field">{tr("Hourly rate")}<input dir="ltr" type="number" min="0" step="0.01" value={form.hourly_rate} onChange={(e) => setForm({ ...form, hourly_rate: e.target.value })} /></label>}
    {['success_fee', 'mixed'].includes(form.billing_model) && <label className="fee-field">{tr("Success fee %")}<input dir="ltr" type="number" min="0" max="100" step="0.01" value={form.success_fee_percentage} onChange={(e) => setForm({ ...form, success_fee_percentage: e.target.value })} /></label>}
    <label className="fee-field fee-field-wide">{tr("Excluded services")}<textarea dir="auto" rows={2} value={form.scope_exclusions} onChange={e=>setForm({...form,scope_exclusions:e.target.value})}/></label>
    <label className="fee-field">{tr("Responsible lawyer or consultant")}<input dir="auto" value={form.responsible_professional} onChange={e=>setForm({...form,responsible_professional:e.target.value})}/></label>
    <label className="fee-field">{tr("Complaints contact")}<input dir="auto" value={form.complaints_contact} onChange={e=>setForm({...form,complaints_contact:e.target.value})}/></label>
    <label className="fee-field fee-field-wide">{tr("Professional insurance details")}<textarea dir="auto" rows={2} placeholder={tr("Insurer, policy and coverage details, or an accurate statement of coverage")} value={form.insurance_details} onChange={e=>setForm({...form,insurance_details:e.target.value})}/></label>
    {['success_fee','mixed'].includes(form.billing_model)&&<label className="fee-field fee-field-wide">{tr("Success fee trigger and calculation basis")}<textarea dir="auto" rows={3} required placeholder={tr("Define the recovery or outcome, calculation basis and when payment becomes due")} value={form.success_fee_trigger} onChange={e=>setForm({...form,success_fee_trigger:e.target.value})}/></label>}
    <label className="fee-field fee-field-wide">{tr("Notes")}<textarea dir="auto" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
  </FeeModal>;
}

export function InstallmentModal({ agreement, installment, vatEnabled, defaultVatRate, onClose, onSaved }: {
  agreement: FeeAgreementWithInstallments; installment?: FeeInstallment; vatEnabled: boolean; defaultVatRate: number; onClose: () => void; onSaved: () => Promise<void>;
}) {
  const interfaceLanguage = useLocale();
  const [form, setForm] = useState({ title: installment?.title ?? '', planned_subtotal: installment ? String(installment.planned_subtotal) : '', vat_rate: String(vatEnabled ? (installment?.vat_rate ?? agreement.vat_rate ?? defaultVatRate) : 0), due_date: installment?.due_date ?? '', milestone: installment?.milestone ?? '', description: installment?.description ?? '', status: 'planned' as 'planned' | 'ready' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.title.trim() || Number(form.planned_subtotal) <= 0) { setError('Enter a title and an amount greater than zero.'); return; }
    const payload: FeeInstallmentInsert = {
      agreement_id: agreement.id, title: form.title.trim(), description: form.description.trim() || null,
      milestone: form.milestone.trim() || null, planned_subtotal: Number(form.planned_subtotal), vat_rate: vatEnabled ? Number(form.vat_rate) : 0,
      due_date: form.due_date || null, status: form.status,
    };
    try { setSaving(true); setError(null); if (installment) { const { agreement_id, status, ...update } = payload; void agreement_id; void status; await updateFeeInstallment(installment.id, update); } else { await createFeeInstallment(payload); } await onSaved(); }
    catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'Unable to create installment.'); }
    finally { setSaving(false); }
  }
  return <FeeModal title={installment ? tr("Edit Planned Installment") : tr("Add Installment")} onClose={onClose} saving={saving} onSubmit={submit} error={tr(error)}>
    <label className="fee-field fee-field-wide">{tr("Title")}<input dir="auto" placeholder={tr("e.g. Initial engagement payment")} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></label>
    <label className="fee-field">{tr("Subtotal (")}{agreement.currency})<input dir="ltr" type="number" min="0.01" step="0.01" value={form.planned_subtotal} onChange={(e) => setForm({ ...form, planned_subtotal: e.target.value })} required /></label>
    <label className="fee-field">{tr("VAT rate %")}<input dir="ltr" type="number" min="0" max="100" step="0.01" value={form.vat_rate} onChange={(e) => setForm({ ...form, vat_rate: e.target.value })} required disabled={!vatEnabled} />{!vatEnabled && <small className="fee-vat-note">{tr("Locked at 0% until FTA registration is active.")}</small>}</label>
    <label className="fee-field">{tr("Due date")}<input dir="ltr" type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} /></label>
    {!installment && <label className="fee-field">{tr("Initial state")}<select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as 'planned' | 'ready' })}><option value="planned">{tr("Planned")}</option><option value="ready">{tr("Ready to invoice")}</option></select></label>}
    <label className="fee-field fee-field-wide">{tr("Milestone")}<input dir="auto" placeholder={tr("Optional milestone or deliverable")} value={form.milestone} onChange={(e) => setForm({ ...form, milestone: e.target.value })} /></label>
    <label className="fee-field fee-field-wide">{tr("Description")}<textarea dir="auto" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
  </FeeModal>;
}

function FeeModal({ title, onClose, saving, onSubmit, error, children }: {
  title: string; onClose: () => void; saving: boolean; onSubmit: (event: React.FormEvent) => void;
  error: string | null; children: React.ReactNode;
}) {
  const interfaceLanguage = useLocale();
  return <div className="fee-modal-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <form className="fee-modal" onSubmit={onSubmit}>
      <header><div><span className="case-billing-eyebrow">{tr("Billing setup")}</span><h3>{title}</h3></div><button type="button" onClick={onClose} disabled={saving} aria-label={tr("Close")}><X size={19} /></button></header>
      {error && <div className="fee-message error"><AlertCircle size={17} />{tr(error)}</div>}
      <div className="fee-form-grid">{children}</div>
      <footer><button className="fee-secondary-button" type="button" onClick={onClose} disabled={saving}>{tr("Cancel")}</button><button className="fee-primary-button" type="submit" disabled={saving}>{saving ? <LoaderCircle className="fee-spin" size={16} /> : <Plus size={16} />}{" "}{tr("Save")}</button></footer>
    </form>
  </div>;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(getLocale("en-AE"), { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00:00`));
}
