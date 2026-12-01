begin;
alter table public.fee_agreements add column auto_invoice_on_sign boolean not null default false;
-- Saving the agreement and its unbilled schedule is one transaction. Client IDs are
-- retained on updates; contract metadata and signing fields are never caller writable.
create function public.shab_save_agreement_payments(p_id uuid,p_data jsonb,p_payments jsonb,p_expected_updated_at timestamptz default null)
returns public.fee_agreements language plpgsql security invoker set search_path=pg_catalog,public as $$
declare a public.fee_agreements%rowtype; v public.fee_agreements%rowtype; item jsonb; n integer:=0; total numeric:=0; assignments text;
begin
 if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.'; end if;
 if p_id is null or jsonb_typeof(p_data) is distinct from 'object' or jsonb_typeof(p_payments) is distinct from 'array' then raise exception 'Agreement and payment schedule are required.'; end if;
 if jsonb_array_length(p_payments) not between 1 and 24 then raise exception 'Enter between 1 and 24 instalments.'; end if;
 v:=jsonb_populate_record(null::public.fee_agreements,p_data);
 if v.billing_model not in ('fixed','installments','retainer','mixed') or v.billing_model is null then raise exception 'Use manual billing for hourly or milestone-contingent fees.'; end if;
 for item in select value from jsonb_array_elements(p_payments) loop
  if coalesce(item->>'amount','') !~ '^[0-9]+(\.[0-9]{1,2})?$' or coalesce((item->>'amount')::numeric,0)<=0 or (item->>'amount')::numeric<>round((item->>'amount')::numeric,2) or nullif(item->>'due_date','') is null then raise exception 'Each instalment needs a positive amount with at most two decimals and a due date.'; end if;
  perform (item->>'due_date')::date;
  total:=total+(item->>'amount')::numeric;
 end loop;
 if v.agreed_fee is null or total<>v.agreed_fee then raise exception 'Instalments must total the agreed fee before VAT.'; end if;
 -- Serialises duplicate creation retries as well as concurrent edits.
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into a from public.fee_agreements where id=p_id for update;
 if found then
  if p_expected_updated_at is null then raise exception 'This agreement was already saved. Close and refresh the list before making changes.'; end if;
  if a.updated_at is distinct from p_expected_updated_at then raise exception 'Agreement changed. Reload before saving.'; end if;
  if a.document_status='signed' or a.status not in ('draft','active') then raise exception 'This agreement is locked.'; end if;
  if a.client_id is distinct from v.client_id or a.case_id is distinct from v.case_id then raise exception 'The client and case cannot be changed.'; end if;
  if exists(select 1 from public.fee_installments where agreement_id=p_id and (invoice_id is not null or status not in ('planned','ready'))) then raise exception 'This schedule has billing history. Use the existing instalment controls.'; end if;
 else
  if p_expected_updated_at is not null then raise exception 'Agreement not found.'; end if;
  insert into public.fee_agreements(id,agreement_number,client_id,case_id,title,billing_model,agreed_fee,vat_rate,currency)
  values(p_id,'',v.client_id,v.case_id,v.title,v.billing_model,v.agreed_fee,v.vat_rate,v.currency);
 end if;
 -- Whitelist and typed record ensure SQL values cannot alter status, ownership or file pointers.
 select string_agg(format('%I = v.%I',key,key),',') into assignments from jsonb_object_keys(p_data) key
 where key=any(array['title','billing_model','agreed_fee','vat_rate','currency','hourly_rate','success_fee_percentage','agreement_date','valid_from','valid_until','notes','service_category','service_subcategory','scope_items','payment_terms_days','client_signatory_name','client_signatory_title','success_fee_trigger','scope_exclusions','responsible_professional','complaints_contact','insurance_details']);
 execute 'update public.fee_agreements a set '||assignments||', auto_invoice_on_sign=true from jsonb_populate_record(null::public.fee_agreements,$1) v where a.id=$2' using p_data,p_id;
 delete from public.fee_installments where agreement_id=p_id;
 for item in select value from jsonb_array_elements(p_payments) loop
  n:=n+1;
  insert into public.fee_installments(agreement_id,sequence_number,title,description,planned_subtotal,vat_rate,due_date,status)
  values(p_id,n,'Instalment '||n,coalesce(nullif(btrim(item->>'description'),''),'Payment towards the professional services described in this agreement'),(item->>'amount')::numeric,v.vat_rate,(item->>'due_date')::date,'planned');
 end loop;
 select * into a from public.fee_agreements where id=p_id;
 return a;
end;$$;
revoke all on function public.shab_save_agreement_payments(uuid,jsonb,jsonb,timestamptz) from public,anon;
grant execute on function public.shab_save_agreement_payments(uuid,jsonb,jsonb,timestamptz) to authenticated;

-- Correct the existing VAT enum and explicitly protect the security-definer endpoint.
do $$ declare definition text;begin
 select pg_get_functiondef('public.shab_invoice_fee_installment(uuid,date)'::regprocedure) into definition;
 definition:=replace(definition,'if auth.uid() is null then','if auth.uid() is null or not public.shab_is_administrator() then');
 definition:=replace(definition,'''standard''','''exclusive''');
 execute definition;
end;$$;

-- Keep old clients compatible while recording the revised terms identifier.
do $$ declare definition text;begin
 select pg_get_functiondef('public.shab_file_service_agreement(uuid,uuid,timestamptz,integer,text)'::regprocedure) into definition;
 definition:=replace(definition,'p_terms_version<>''SHAB-SA-2026-02''','p_terms_version not in (''SHAB-SA-2026-02'',''SHAB-SA-2026-03'')');
 execute definition;
end;$$;

-- Only agreements prepared with the new schedule are opted in. Never back-bill
-- historical signed agreements or assume a contingent success fee has been earned.
create function public.shab_invoice_signed_schedule() returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
declare i public.fee_installments%rowtype; issue_day date:=(clock_timestamp() at time zone 'Asia/Dubai')::date;
begin
 if not public.shab_is_administrator() then raise exception 'Administrator access required.'; end if;
 if new.status<>'active' then raise exception 'Activate the agreement when recording its signed copy.'; end if;
 if new.billing_model not in ('fixed','installments','retainer','mixed') then raise exception 'Contingent fees require manual billing.'; end if;
 if not exists(select 1 from public.fee_installments where agreement_id=new.id and status not in ('cancelled','waived')) or
 (select coalesce(sum(planned_subtotal),0) from public.fee_installments where agreement_id=new.id and status not in ('cancelled','waived'))<>new.agreed_fee then raise exception 'The payment schedule must match the agreed fee before signing.'; end if;
 for i in select * from public.fee_installments where agreement_id=new.id and status not in ('cancelled','waived') order by sequence_number for update loop
  if i.due_date is null then raise exception 'Each payment instalment needs a due date before signing.'; end if;
  if i.invoice_id is null then
   update public.fee_installments set status='ready' where id=i.id;
   perform public.shab_invoice_fee_installment(i.id,issue_day);
  end if;
 end loop;
 return new;
end;$$;
revoke all on function public.shab_invoice_signed_schedule() from public,anon,authenticated;
create trigger shab_invoice_signed_schedule after update of document_status on public.fee_agreements for each row
when (new.document_status='signed' and old.document_status<>'signed' and new.auto_invoice_on_sign)
execute function public.shab_invoice_signed_schedule();
commit;
