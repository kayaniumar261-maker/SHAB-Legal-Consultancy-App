-- Retire Practice Controls without deleting operational or audit history.
begin;
alter table public.cases disable trigger case_conflict_screen;
revoke all on function public.get_my_practice_alerts(), public.check_case_conflicts(uuid,text,text,uuid), public.apply_court_workflow(uuid,text,date,uuid) from public, anon, authenticated;
-- Existing financial RPCs must enforce the same administrator boundary as their tables.
CREATE OR REPLACE FUNCTION public.shab_issue_credit_note(p_invoice_id uuid, p_subtotal numeric, p_vat_rate numeric, p_issue_date date, p_reason text)
 RETURNS credit_notes
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  target_invoice public.invoices%rowtype;
  created_note public.credit_notes%rowtype;
  calculated_vat numeric(14, 2);
  calculated_total numeric(14, 2);
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then
    raise exception
      'Authentication is required.';
  end if;

  if p_subtotal is null
    or p_subtotal <= 0
  then
    raise exception
      'Credit-note subtotal must be greater than zero.';
  end if;

  if p_vat_rate is null
    or p_vat_rate < 0
    or p_vat_rate > 100
  then
    raise exception
      'Credit-note VAT rate is invalid.';
  end if;

  if nullif(btrim(p_reason), '') is null
    or length(btrim(p_reason)) < 5
  then
    raise exception
      'A meaningful credit-note reason is required.';
  end if;

  select *
  into target_invoice
  from public.invoices
  where id = p_invoice_id
  for update;

  if not found then
    raise exception
      'Invoice was not found.';
  end if;

  if target_invoice.status in (
    'draft',
    'cancelled',
    'written_off',
    'credited'
  ) then
    raise exception
      'A credit note cannot be issued against this invoice status.';
  end if;

  calculated_vat :=
    round(
      p_subtotal *
      p_vat_rate /
      100,
      2
    );

  calculated_total :=
    round(
      p_subtotal +
      calculated_vat,
      2
    );

  if calculated_total >
    coalesce(
      target_invoice.balance_amount,
      0
    )
  then
    raise exception
      'Credit note cannot exceed the outstanding invoice balance.';
  end if;

  insert into public.credit_notes (
    credit_note_number,
    invoice_id,
    client_id,
    case_id,
    issue_date,
    subtotal,
    vat_rate,
    vat_amount,
    total_amount,
    currency,
    reason,
    created_by
  )
  values (
    public.shab_next_credit_note_number(
      coalesce(p_issue_date, current_date)
    ),
    target_invoice.id,
    target_invoice.client_id,
    target_invoice.case_id,
    coalesce(p_issue_date, current_date),
    round(p_subtotal, 2),
    p_vat_rate,
    calculated_vat,
    calculated_total,
    target_invoice.currency,
    btrim(p_reason),
    auth.uid()
  )
  returning *
  into created_note;

  perform public.refresh_invoice_totals(
    target_invoice.id
  );

  return created_note;
end;
$function$

;
CREATE OR REPLACE FUNCTION public.shab_reverse_payment(p_payment_id uuid, p_amount numeric, p_reversal_date date, p_reason text)
 RETURNS payment_reversals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  target_payment public.payments%rowtype;
  created_reversal public.payment_reversals%rowtype;
  available_amount numeric(14, 2);
  next_reversed_amount numeric(14, 2);
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then
    raise exception
      'Authentication is required.';
  end if;

  if p_amount is null
    or p_amount <= 0
  then
    raise exception
      'Reversal amount must be greater than zero.';
  end if;

  if nullif(btrim(p_reason), '') is null
    or length(btrim(p_reason)) < 5
  then
    raise exception
      'A meaningful reversal reason is required.';
  end if;

  select *
  into target_payment
  from public.payments
  where id = p_payment_id
  for update;

  if not found then
    raise exception
      'Payment was not found.';
  end if;

  if target_payment.status not in (
    'completed',
    'refunded'
  ) then
    raise exception
      'Only completed payments may be reversed.';
  end if;

  available_amount :=
    target_payment.amount -
    coalesce(
      target_payment.reversed_amount,
      0
    );

  if p_amount > available_amount then
    raise exception
      'Reversal cannot exceed the unreversed payment amount.';
  end if;

  insert into public.payment_reversals (
    reversal_number,
    payment_id,
    invoice_id,
    amount,
    currency,
    reversal_date,
    reason,
    created_by
  )
  values (
    public.shab_next_payment_reversal_number(
      coalesce(
        p_reversal_date,
        current_date
      )
    ),
    target_payment.id,
    target_payment.invoice_id,
    round(p_amount, 2),
    target_payment.currency,
    coalesce(
      p_reversal_date,
      current_date
    ),
    btrim(p_reason),
    auth.uid()
  )
  returning *
  into created_reversal;

  next_reversed_amount :=
    coalesce(
      target_payment.reversed_amount,
      0
    ) +
    round(p_amount, 2);

  perform set_config(
    'shab.payment_action',
    'reverse',
    true
  );

  update public.payments
  set
    reversed_amount =
      next_reversed_amount,
    status =
      case
        when next_reversed_amount >= amount
          then 'refunded'
        else status
      end,
    updated_at = now()
  where id = target_payment.id;

  perform public.refresh_invoice_totals(
    target_payment.invoice_id
  );

  return created_reversal;
end;
$function$

;
CREATE OR REPLACE FUNCTION public.shab_change_fee_installment_status(p_installment_id uuid, p_status text, p_reason text DEFAULT NULL::text)
 RETURNS fee_installments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  target public.fee_installments%rowtype;
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  select * into target from public.fee_installments
  where id = p_installment_id for update;

  if not found then
    raise exception 'Installment was not found.';
  end if;

  if target.invoice_id is not null then
    raise exception 'An invoiced installment must follow the invoice lifecycle.';
  end if;

  if p_status not in ('planned', 'ready', 'waived', 'cancelled') then
    raise exception 'This installment status cannot be selected manually.';
  end if;

  update public.fee_installments
  set status = p_status, status_reason = nullif(btrim(coalesce(p_reason, '')), '')
  where id = p_installment_id
  returning * into target;

  return target;
end;
$function$

;
CREATE OR REPLACE FUNCTION public.shab_record_client_funds(p_client_id uuid, p_case_id uuid, p_amount numeric, p_currency text, p_payment_date date, p_payment_method text DEFAULT NULL::text, p_reference_number text DEFAULT NULL::text, p_notes text DEFAULT NULL::text, p_received_by_staff_id uuid DEFAULT NULL::uuid)
 RETURNS client_fund_receipts
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare created public.client_fund_receipts%rowtype; case_client uuid;
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  if p_amount is null or p_amount<=0 then raise exception 'Receipt amount must be greater than zero.'; end if;
  if p_case_id is not null then select client_id into case_client from public.cases where id=p_case_id;
    if case_client is distinct from p_client_id then raise exception 'The selected case does not belong to this client.'; end if; end if;
  insert into public.client_fund_receipts(receipt_number,client_id,case_id,amount,currency,payment_date,payment_method,reference_number,notes,received_by_staff_id,created_by)
  values(public.shab_next_payment_receipt_number(coalesce(p_payment_date,current_date)),p_client_id,p_case_id,round(p_amount,2),upper(btrim(coalesce(p_currency,'AED'))),coalesce(p_payment_date,current_date),nullif(btrim(p_payment_method),''),nullif(btrim(p_reference_number),''),nullif(btrim(p_notes),''),p_received_by_staff_id,auth.uid()) returning * into created;
  return created;
end; $function$

;
CREATE OR REPLACE FUNCTION public.shab_allocate_client_funds(p_receipt_id uuid, p_invoice_id uuid, p_amount numeric, p_allocation_date date DEFAULT CURRENT_DATE, p_notes text DEFAULT NULL::text)
 RETURNS payment_allocations
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare receipt public.client_fund_receipts%rowtype; invoice public.invoices%rowtype; created public.payment_allocations%rowtype; available numeric(14,2);
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  if p_amount is null or p_amount<=0 then raise exception 'Allocation amount must be greater than zero.'; end if;
  select * into receipt from public.client_fund_receipts where id=p_receipt_id for update;
  if not found then raise exception 'Client funds receipt was not found.'; end if;
  select * into invoice from public.invoices where id=p_invoice_id for update;
  if not found then raise exception 'Invoice was not found.'; end if;
  if receipt.client_id<>invoice.client_id then raise exception 'Funds and invoice must belong to the same client.'; end if;
  if receipt.currency<>invoice.currency then raise exception 'Funds and invoice currencies must match.'; end if;
  if invoice.status in ('draft','paid','credited','cancelled','written_off') then raise exception 'This invoice cannot receive an allocation.'; end if;
  available:=receipt.amount-receipt.allocated_amount-receipt.reversed_amount;
  if p_amount>available then raise exception 'Allocation exceeds unallocated client funds.'; end if;
  if p_amount>invoice.balance_amount then raise exception 'Allocation exceeds the invoice outstanding balance.'; end if;
  insert into public.payment_allocations(receipt_id,invoice_id,amount,allocation_date,notes,created_by)
  values(receipt.id,invoice.id,round(p_amount,2),coalesce(p_allocation_date,current_date),nullif(btrim(p_notes),''),auth.uid()) returning * into created;
  perform public.shab_refresh_client_fund_receipt(receipt.id);
  perform public.refresh_invoice_totals(invoice.id);
  return created;
end; $function$

;
CREATE OR REPLACE FUNCTION public.shab_reverse_payment_allocation(p_allocation_id uuid, p_amount numeric, p_reversal_date date, p_reason text)
 RETURNS payment_allocation_reversals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare allocation public.payment_allocations%rowtype; created public.payment_allocation_reversals%rowtype;
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  if p_amount is null or p_amount<=0 then raise exception 'Reversal amount must be greater than zero.'; end if;
  if length(btrim(coalesce(p_reason,'')))<5 then raise exception 'A meaningful reversal reason is required.'; end if;
  select * into allocation from public.payment_allocations where id=p_allocation_id for update;
  if not found then raise exception 'Allocation was not found.'; end if;
  if p_amount>allocation.amount-allocation.reversed_amount then raise exception 'Reversal exceeds the active allocation.'; end if;
  insert into public.payment_allocation_reversals(allocation_id,amount,reversal_date,reason,created_by)
  values(allocation.id,round(p_amount,2),coalesce(p_reversal_date,current_date),btrim(p_reason),auth.uid()) returning * into created;
  update public.payment_allocations set reversed_amount=reversed_amount+round(p_amount,2),status=case when reversed_amount+round(p_amount,2)>=amount then 'reversed' else 'active' end where id=allocation.id;
  perform public.shab_refresh_client_fund_receipt(allocation.receipt_id);
  perform public.refresh_invoice_totals(allocation.invoice_id);
  return created;
end; $function$

;
CREATE OR REPLACE FUNCTION public.shab_reverse_unallocated_client_funds(p_receipt_id uuid, p_amount numeric, p_reversal_date date, p_reason text)
 RETURNS client_fund_reversals
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare receipt public.client_fund_receipts%rowtype; created public.client_fund_reversals%rowtype; available numeric(14,2);
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  if p_amount is null or p_amount<=0 then raise exception 'Reversal amount must be greater than zero.'; end if;
  if length(btrim(coalesce(p_reason,'')))<5 then raise exception 'A meaningful reversal reason is required.'; end if;
  select * into receipt from public.client_fund_receipts where id=p_receipt_id for update;
  if not found then raise exception 'Client funds receipt was not found.'; end if;
  available:=receipt.amount-receipt.allocated_amount-receipt.reversed_amount;
  if p_amount>available then raise exception 'Only unallocated client funds can be reversed.'; end if;
  insert into public.client_fund_reversals(receipt_id,amount,reversal_date,reason,created_by)
  values(receipt.id,round(p_amount,2),coalesce(p_reversal_date,current_date),btrim(p_reason),auth.uid()) returning * into created;
  update public.client_fund_receipts set reversed_amount=reversed_amount+round(p_amount,2),updated_at=now() where id=receipt.id;
  perform public.shab_refresh_client_fund_receipt(receipt.id);
  return created;
end; $function$

;
CREATE OR REPLACE FUNCTION public.shab_save_accounting_period(p_period_start date, p_period_end date)
 RETURNS accounting_periods
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare result public.accounting_periods%rowtype;
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  if p_period_start is null or p_period_end is null or p_period_end<p_period_start then raise exception 'Enter a valid accounting period.'; end if;
  if exists(select 1 from public.accounting_periods where daterange(period_start,period_end,'[]') && daterange(p_period_start,p_period_end,'[]')) then raise exception 'Accounting periods cannot overlap.'; end if;
  insert into public.accounting_periods(period_start,period_end) values(p_period_start,p_period_end) returning * into result; return result;
end; $function$

;
CREATE OR REPLACE FUNCTION public.shab_set_accounting_period_lock(p_period_id uuid, p_locked boolean, p_reason text)
 RETURNS accounting_periods
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare result public.accounting_periods%rowtype;
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  if p_locked and length(btrim(coalesce(p_reason,'')))<5 then raise exception 'A meaningful lock reason is required.'; end if;
  update public.accounting_periods set status=case when p_locked then 'locked' else 'open' end,locked_at=case when p_locked then now() else null end,locked_by=case when p_locked then auth.uid() else null end,lock_reason=case when p_locked then btrim(p_reason) else null end where id=p_period_id returning * into result;
  if not found then raise exception 'Accounting period was not found.'; end if; return result;
end; $function$

;
CREATE OR REPLACE FUNCTION public.shab_update_tax_settings(p_vat_registered boolean, p_tax_registration_number text, p_default_vat_rate numeric, p_vat_effective_date date)
 RETURNS company_settings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  result public.company_settings%rowtype;
  normalized_trn text := nullif(regexp_replace(coalesce(p_tax_registration_number, ''), '[^0-9]', '', 'g'), '');
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then
    raise exception 'Authentication is required.';
  end if;

  if coalesce(p_vat_registered, false) then
    if normalized_trn is null or length(normalized_trn) <> 15 then
      raise exception 'A UAE TRN must contain exactly 15 digits.';
    end if;
    if p_vat_effective_date is null then
      raise exception 'The FTA VAT effective date is required.';
    end if;
    if p_default_vat_rate is null or p_default_vat_rate <= 0 or p_default_vat_rate > 100 then
      raise exception 'Enter a valid default VAT rate.';
    end if;
  end if;

  update public.company_settings
  set
    vat_registered = coalesce(p_vat_registered, false),
    tax_registration_number = case when p_vat_registered then normalized_trn else null end,
    default_vat_rate = case when p_vat_registered then p_default_vat_rate else 0 end,
    vat_effective_date = case when p_vat_registered then p_vat_effective_date else null end,
    updated_at = now()
  where id = 'primary'
  returning * into result;

  return result;
end;
$function$

;
CREATE OR REPLACE FUNCTION public.shab_change_expense_status(p_expense_id uuid, p_status text, p_reason text DEFAULT NULL::text)
 RETURNS expenses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  target public.expenses%rowtype;
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  select * into target from public.expenses where id = p_expense_id for update;
  if not found then raise exception 'Expense was not found.'; end if;
  if p_status not in ('approved', 'paid', 'void') then
    raise exception 'This expense status cannot be selected manually.';
  end if;
  if p_status = 'void' and length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'A meaningful void reason is required.';
  end if;

  update public.expenses set
    status = p_status,
    approved_at = case when p_status = 'approved' then now() else approved_at end,
    approved_by = case when p_status = 'approved' then auth.uid() else approved_by end,
    paid_at = case when p_status = 'paid' then now() else paid_at end,
    voided_at = case when p_status = 'void' then now() else voided_at end,
    void_reason = case when p_status = 'void' then btrim(p_reason) else void_reason end
  where id = p_expense_id
  returning * into target;

  return target;
end;
$function$

;
CREATE OR REPLACE FUNCTION public.shab_bill_recoverable_disbursement(p_expense_id uuid, p_issue_date date, p_due_date date)
 RETURNS invoices
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  target public.expenses%rowtype;
  settings public.company_settings%rowtype;
  created_invoice public.invoices%rowtype;
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  if p_issue_date is null or p_due_date is null or p_due_date < p_issue_date then
    raise exception 'Enter a valid invoice issue date and due date.';
  end if;

  select * into target from public.expenses where id = p_expense_id for update;
  if not found then raise exception 'Expense was not found.'; end if;
  if target.status not in ('approved', 'paid') then
    raise exception 'Only approved or paid expenses can be billed.';
  end if;
  if target.expense_type <> 'client_disbursement'
     or not target.recoverable_from_client
     or target.client_id is null then
    raise exception 'Only recoverable client disbursements can be billed.';
  end if;
  if target.reimbursement_status <> 'unbilled' or target.billed_invoice_id is not null then
    raise exception 'This disbursement has already been billed or is not available for billing.';
  end if;

  select * into settings from public.company_settings where id = 'primary';
  if coalesce(settings.vat_registered, false) then
    raise exception 'VAT registration is active. Review the recharge VAT treatment before creating this invoice.';
  end if;

  perform public.shab_assert_accounting_date_open(p_issue_date);

  insert into public.invoices (
    client_id, case_id, invoice_number, issue_date, due_date, status, currency,
    subtotal, vat_rate, vat_amount, discount_amount, total_amount, paid_amount,
    credited_amount, balance_amount, description, notes, created_by, amount,
    vat_treatment, supply_date, is_tax_invoice
  ) values (
    target.client_id, target.case_id, '', p_issue_date, p_due_date, 'draft',
    target.currency, target.total_amount, 0, 0, 0, target.total_amount, 0, 0,
    target.total_amount,
    target.category,
    target.description || '. Client disbursement dated ' ||
      to_char(target.expense_date, 'DD Mon YYYY') || '. Supplier: ' ||
      coalesce(target.vendor_name, 'Not specified') || '. Expense reference: ' ||
      target.expense_number || '.',
    auth.uid(), target.total_amount, 'out_of_scope', p_issue_date, false
  ) returning * into created_invoice;

  update public.expenses
  set reimbursement_status = 'billed',
      billed_invoice_id = created_invoice.id,
      updated_at = now()
  where id = target.id;

  return created_invoice;
end;
$function$

;
CREATE OR REPLACE FUNCTION public.shab_record_vendor_payment(p_expense_id uuid, p_payment_date date, p_amount numeric, p_payment_method text, p_payment_reference text, p_notes text DEFAULT NULL::text, p_proof_file_name text DEFAULT NULL::text, p_proof_storage_path text DEFAULT NULL::text)
 RETURNS expense_vendor_payments
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  bill public.expenses%rowtype;
  payment public.expense_vendor_payments%rowtype;
  new_paid numeric(14,2);
begin
  if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.' using errcode='42501'; end if;
  if auth.uid() is null then raise exception 'Authentication is required.'; end if;
  if p_amount is null or round(p_amount, 2) <= 0 then raise exception 'Payment amount must be greater than zero.'; end if;
  if p_payment_date is null then raise exception 'Payment date is required.'; end if;
  if nullif(trim(p_payment_method), '') is null then raise exception 'Payment method is required.'; end if;
  if nullif(trim(p_payment_reference), '') is null then raise exception 'Payment reference is required.'; end if;
  if (p_proof_file_name is null) <> (p_proof_storage_path is null) then raise exception 'Payment proof details are incomplete.'; end if;

  select * into bill from public.expenses where id = p_expense_id for update;
  if not found then raise exception 'Vendor bill was not found.'; end if;
  if bill.vendor_id is null then raise exception 'A vendor must be linked before recording payment.'; end if;
  if bill.status <> 'approved' then raise exception 'Only approved vendor bills can be paid.'; end if;

  new_paid := round(bill.paid_amount + p_amount, 2);
  if new_paid > bill.total_amount then raise exception 'Payment exceeds the remaining vendor bill balance.'; end if;

  insert into public.expense_vendor_payments(
    expense_id, payment_date, amount, payment_method, payment_reference, notes,
    proof_file_name, proof_storage_path, recorded_by
  ) values (
    p_expense_id, p_payment_date, round(p_amount, 2), trim(p_payment_method),
    trim(p_payment_reference), nullif(trim(p_notes), ''), p_proof_file_name,
    p_proof_storage_path, auth.uid()
  ) returning * into payment;

  update public.expenses set
    paid_amount = new_paid,
    payment_method = trim(p_payment_method),
    payment_reference = trim(p_payment_reference),
    status = case when new_paid = total_amount then 'paid' else 'approved' end,
    paid_at = case when new_paid = total_amount then now() else null end,
    updated_at = now()
  where id = p_expense_id;

  return payment;
end;
$function$

;

revoke insert,update,delete on public.client_expiries,public.deadline_acknowledgements,public.court_workflow_runs from authenticated;

-- Portal data is deliberately separate from staff records. No direct API grants.
create table shab_private.portal_members (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id),
 email text not null check(email=lower(trim(email)) and length(email) between 3 and 254),
 user_id uuid references auth.users(id), active boolean not null default true,
 created_at timestamptz not null default now(), unique(client_id,email)
);
create table shab_private.portal_updates (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id),
 case_id uuid not null references public.cases(id), title text not null check(length(title) between 1 and 200),
 status text not null check(length(status) between 1 and 80), summary text not null check(length(summary) between 1 and 5000),
 published_at timestamptz not null default now(), published_by uuid not null references auth.users(id),
 active boolean not null default true
);
create table shab_private.portal_shares (
 id uuid primary key default gen_random_uuid(), client_id uuid not null references public.clients(id),
 kind text not null check(kind in ('document','invoice')), record_id uuid not null,
 active boolean not null default true, published_at timestamptz not null default now(),
 unique(client_id,kind,record_id)
);
create table shab_private.portal_audit (
 id bigint generated always as identity primary key, user_id uuid not null,
 action text not null, client_id uuid, record_id uuid, created_at timestamptz not null default now()
);
create index portal_members_identity on shab_private.portal_members(user_id,email) where active;
create index portal_updates_client on shab_private.portal_updates(client_id,published_at desc);
create index portal_shares_client on shab_private.portal_shares(client_id) where active;
create index portal_audit_download_rate on shab_private.portal_audit(user_id,created_at desc);
alter table shab_private.portal_members enable row level security;
alter table shab_private.portal_updates enable row level security;
alter table shab_private.portal_shares enable row level security;
alter table shab_private.portal_audit enable row level security;
revoke all on shab_private.portal_members,shab_private.portal_updates,shab_private.portal_shares,shab_private.portal_audit from public,anon,authenticated;

-- Privileged lookup is private, narrow, checks current identity and live membership every call.
create function shab_private.portal_request(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 actor uuid:=auth.uid(); actor_email text; allowed uuid[]; cid uuid;
 rid uuid; item_kind text; target_email text; result jsonb; location jsonb;
 is_admin boolean:=public.shab_is_administrator();
begin
 if actor is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select lower(trim(email)) into actor_email from auth.users where id=actor and email_confirmed_at is not null and deleted_at is null and (banned_until is null or banned_until<now());
 if actor_email is null then raise exception 'A verified email account is required' using errcode='42501'; end if;
 if p_action in ('member','revoke_member','publish','withdraw','share','unshare','manage','preview') then
  if not is_admin then raise exception 'Administrator access required' using errcode='42501'; end if;
  cid:=(p_data->>'client_id')::uuid;
  if cid is null or not exists(select 1 from public.clients where id=cid) then raise exception 'Select a client'; end if;
  if p_action='member' then
   target_email:=lower(trim(p_data->>'email'));
   if target_email is null or target_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Valid email required'; end if;
   perform pg_advisory_xact_lock(hashtextextended('portal-identity:'||target_email,0));
   if exists(select 1 from public.app_user_access where lower(email)=target_email and is_active) then raise exception 'Use a separate client account, not an active staff account'; end if;
   insert into shab_private.portal_members(client_id,email,user_id)
    values(cid,target_email,(select id from auth.users where lower(email)=target_email and email_confirmed_at is not null and deleted_at is null limit 1))
    on conflict(client_id,email) do update set active=true;
  elsif p_action='revoke_member' then
   update shab_private.portal_members set active=false where id=(p_data->>'id')::uuid and client_id=cid;
  elsif p_action='publish' then
   rid:=(p_data->>'case_id')::uuid;
   if not exists(select 1 from public.cases where id=rid and client_id=cid) then raise exception 'Case must belong to selected client'; end if;
   insert into shab_private.portal_updates(client_id,case_id,title,status,summary,published_by)
    values(cid,rid,trim(p_data->>'title'),trim(p_data->>'status'),trim(p_data->>'summary'),actor);
  elsif p_action='withdraw' then
   update shab_private.portal_updates set active=false where client_id=cid and id=(p_data->>'id')::uuid;
  elsif p_action='share' then
   rid:=(p_data->>'record_id')::uuid; item_kind:=p_data->>'kind';
   if item_kind='document' then
    if not exists(select 1 from public.documents d left join public.cases c on c.id=d.case_id
     where d.id=rid and d.is_confidential=false and not coalesce(d.is_archived,false)
     and coalesce(d.client_id,c.client_id)=cid and (d.case_id is null or c.client_id=cid)
     and d.storage_bucket='legal-documents' and d.storage_path is not null) then raise exception 'Document must be non-confidential and belong to this client'; end if;
   elsif item_kind='invoice' then
    if not exists(select 1 from public.invoices where id=rid and client_id=cid and status<>'draft') then raise exception 'Only issued invoices for this client may be shared'; end if;
   else raise exception 'Unsupported item'; end if;
   insert into shab_private.portal_shares(client_id,kind,record_id) values(cid,item_kind,rid)
    on conflict(client_id,kind,record_id) do update set active=true,published_at=now();
  elsif p_action='unshare' then
   update shab_private.portal_shares set active=false where id=(p_data->>'id')::uuid and client_id=cid;
  elsif p_action='manage' then
   return jsonb_build_object('members',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at desc) from shab_private.portal_members m where m.client_id=cid),'[]'::jsonb),
    'updates',coalesce((select jsonb_agg(to_jsonb(u) order by u.published_at desc) from shab_private.portal_updates u where u.client_id=cid),'[]'::jsonb),
    'shares',coalesce((select jsonb_agg(to_jsonb(s)) from shab_private.portal_shares s where s.client_id=cid),'[]'::jsonb));
  end if;
  if p_action<>'preview' then
   insert into shab_private.portal_audit(user_id,action,client_id,record_id) values(actor,p_action,cid,coalesce(rid,nullif(p_data->>'id','')::uuid));
   return jsonb_build_object('ok',true);
  end if;
  allowed:=array[cid];
 else
  -- Claim by verified email once; an email change or deleted/recreated identity does not transfer access.
  update shab_private.portal_members set user_id=actor where active and user_id is null and email=actor_email;
  select array_agg(client_id) into allowed from shab_private.portal_members where active and user_id=actor and email=actor_email;
  if allowed is null then raise exception 'No active client portal access. Contact SHAB to approve your email.' using errcode='42501'; end if;
 end if;
 if p_action='download' then
  rid:=(p_data->>'id')::uuid;
  perform pg_advisory_xact_lock(hashtextextended('portal-download:'||actor::text,0));
  -- Limit successful authorization requests, per account, without logging tokens or document contents.
  if (select count(*) from shab_private.portal_audit where user_id=actor and action='download' and created_at>now()-interval '1 minute')>=30 then raise exception 'Please wait a minute before downloading again'; end if;
  select jsonb_build_object('bucket',d.storage_bucket,'path',d.storage_path,'name',d.name) into location
   from shab_private.portal_shares s join public.documents d on d.id=s.record_id left join public.cases c on c.id=d.case_id
   where s.kind='document' and s.active and s.id=rid and s.client_id=any(allowed)
   and d.is_confidential=false and not coalesce(d.is_archived,false) and coalesce(d.client_id,c.client_id)=s.client_id
   and (d.case_id is null or c.client_id=s.client_id) and d.storage_bucket='legal-documents';
  if location is null then raise exception 'Document unavailable' using errcode='42501'; end if;
  insert into shab_private.portal_audit(user_id,action,record_id) values(actor,'download',rid);
  return location;
 end if;
 if p_action not in ('read','preview') then raise exception 'Unsupported action'; end if;
 return jsonb_build_object(
 'clients',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',full_name)) from public.clients where id=any(allowed)),'[]'::jsonb),
 'updates',coalesce((select jsonb_agg(jsonb_build_object('id',u.id,'client_id',u.client_id,'title',u.title,'status',u.status,'summary',u.summary,'published_at',u.published_at) order by u.published_at desc) from shab_private.portal_updates u join public.cases c on c.id=u.case_id and c.client_id=u.client_id where u.active and u.client_id=any(allowed)),'[]'::jsonb),
 'documents',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'client_id',s.client_id,'name',d.name,'published_at',s.published_at)) from shab_private.portal_shares s join public.documents d on d.id=s.record_id left join public.cases c on c.id=d.case_id where s.kind='document' and s.active and s.client_id=any(allowed) and coalesce(d.client_id,c.client_id)=s.client_id and (d.case_id is null or c.client_id=s.client_id) and d.is_confidential=false and not coalesce(d.is_archived,false) and d.storage_bucket='legal-documents'),'[]'::jsonb),
 'invoices',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'client_id',s.client_id,'number',i.invoice_number,'issue_date',i.issue_date,'due_date',i.due_date,'status',i.status,'currency',i.currency,'total',i.total_amount,'paid',i.paid_amount,'balance',i.balance_amount,'credited',i.credited_amount)) from shab_private.portal_shares s join public.invoices i on i.id=s.record_id and i.client_id=s.client_id where s.kind='invoice' and s.active and s.client_id=any(allowed) and i.status<>'draft'),'[]'::jsonb));
end $$;
revoke all on function shab_private.portal_request(text,jsonb) from public,anon;
grant usage on schema shab_private to authenticated;
grant execute on function shab_private.portal_request(text,jsonb) to authenticated;
create function public.client_portal_request(p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language sql security invoker set search_path=pg_catalog as $$select shab_private.portal_request(p_action,p_data)$$;
revoke all on function public.client_portal_request(text,jsonb) from public,anon;
grant execute on function public.client_portal_request(text,jsonb) to authenticated;
-- A portal identity cannot accidentally become staff through the older invitation/activation flow.
create function shab_private.guard_portal_staff_activation() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
begin
 if new.is_active then
  perform pg_advisory_xact_lock(hashtextextended('portal-identity:'||lower(trim(new.email)),0));
  if exists(select 1 from shab_private.portal_members where user_id=new.user_id or email=lower(trim(new.email))) then
   raise exception 'Client portal identities cannot be activated as staff' using errcode='42501';
  end if;
 end if;
 return new;
end $$;
revoke all on function shab_private.guard_portal_staff_activation() from public,anon,authenticated;
create trigger portal_staff_separation before insert or update on public.app_user_access
for each row execute function shab_private.guard_portal_staff_activation();
commit;
