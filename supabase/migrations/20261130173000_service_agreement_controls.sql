begin;
alter table public.fee_agreements
 add column if not exists signed_document_id uuid references public.documents(id) on delete restrict,
 add column if not exists success_fee_trigger text,
 add column if not exists scope_exclusions text,
 add column if not exists responsible_professional text,
 add column if not exists complaints_contact text,
 add column if not exists insurance_details text;
create table public.service_agreement_versions (
 id uuid primary key default gen_random_uuid(),
 agreement_id uuid not null references public.fee_agreements(id) on delete restrict,
 version integer not null check(version>0),
 document_id uuid not null references public.documents(id) on delete restrict,
 terms_version text not null,
 snapshot jsonb,
 created_by uuid references auth.users(id),
 created_at timestamptz not null default now(),
 unique(agreement_id,version), unique(document_id)
);
alter table public.service_agreement_versions enable row level security;
revoke all on public.service_agreement_versions from public,anon,authenticated;
grant select on public.service_agreement_versions to authenticated;
create policy agreement_versions_admin_read on public.service_agreement_versions for select to authenticated using((select public.shab_is_administrator()));
-- Old files remain untouched. Their original input snapshot cannot be reconstructed reliably.
insert into public.service_agreement_versions(agreement_id,version,document_id,terms_version,snapshot,created_by,created_at)
 select id,greatest(1,agreement_document_version),agreement_document_id,standard_terms_version,null,created_by,coalesce(generated_at,created_at)
 from public.fee_agreements where agreement_document_id is not null;
create function public.shab_protect_signed_agreement() returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if tg_op='DELETE' then
  if old.document_status='signed' then raise exception 'Signed agreements cannot be deleted.'; end if;
  return old;
 end if;
 if old.document_status='signed' and (
  (to_jsonb(new)-array['status','cancellation_reason','updated_at']) is distinct from
  (to_jsonb(old)-array['status','cancellation_reason','updated_at'])
 ) then raise exception 'Signed terms are locked. Create a separate amendment agreement.'; end if;
 if old.document_status<>'signed' and
  (to_jsonb(new)-array['status','cancellation_reason','updated_at','document_status','agreement_document_id','agreement_document_version','standard_terms_version','generated_at','sent_at','signed_at','signed_document_id']) is distinct from
  (to_jsonb(old)-array['status','cancellation_reason','updated_at','document_status','agreement_document_id','agreement_document_version','standard_terms_version','generated_at','sent_at','signed_at','signed_document_id']) then
  new.document_status:='draft';
 end if;
 if new.document_status='signed' then
  if old.document_status not in ('generated','sent','signed') then raise exception 'File the current terms before recording a signed copy.'; end if;
  if new.signed_document_id is null or not exists(select 1 from public.documents d where d.id=new.signed_document_id and d.client_id=new.client_id and d.case_id is not distinct from new.case_id and d.is_confidential and d.mime_type='application/pdf') then
   raise exception 'Upload a confidential signed PDF for the same client and matter first.';
  end if;
 end if;
 return new;
end;$$;
revoke all on function public.shab_protect_signed_agreement() from public,anon,authenticated;
create trigger shab_lock_signed_agreement before update or delete on public.fee_agreements for each row execute function public.shab_protect_signed_agreement();
create function public.shab_agreement_installment_revision() returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
declare a public.fee_agreements%rowtype;
begin
 if tg_op='UPDATE' and new.agreement_id is distinct from old.agreement_id then raise exception 'Fee stages cannot be moved between agreements.'; end if;
 select * into a from public.fee_agreements where id=coalesce(new.agreement_id,old.agreement_id) for update;
 if a.document_status='signed' and (tg_op in ('INSERT','DELETE') or
  (to_jsonb(new)-array['vat_amount','total_amount','status','invoice_id','ready_at','invoiced_at','paid_at','waived_at','cancelled_at','status_reason','updated_at']) is distinct from
  (to_jsonb(old)-array['vat_amount','total_amount','status','invoice_id','ready_at','invoiced_at','paid_at','waived_at','cancelled_at','status_reason','updated_at'])) then
   raise exception 'Signed fee stage terms are locked. Create a separate amendment.';
 end if;
 -- Also invalidates an in-flight generation if the schedule or its status changes.
 update public.fee_agreements set updated_at=clock_timestamp(), document_status=case when document_status='signed' then 'signed' else 'draft' end where id=a.id;
 return coalesce(new,old);
end;$$;
revoke all on function public.shab_agreement_installment_revision() from public,anon,authenticated;
create trigger shab_agreement_installment_revision before insert or update or delete on public.fee_installments for each row execute function public.shab_agreement_installment_revision();
create function public.shab_file_service_agreement(p_agreement_id uuid,p_document_id uuid,p_expected_updated_at timestamptz,p_expected_version integer,p_terms_version text) returns public.fee_agreements
language plpgsql security definer set search_path=pg_catalog,public as $$
declare a public.fee_agreements%rowtype; snap jsonb;
begin
 if auth.uid() is null or not public.shab_is_administrator() then raise exception 'Administrator access required.'; end if;
 select * into a from public.fee_agreements where id=p_agreement_id for update;
 if not found then raise exception 'Agreement not found.'; end if;
 if a.document_status='signed' or a.status not in ('draft','active') then raise exception 'This agreement cannot be regenerated.'; end if;
 if a.updated_at is distinct from p_expected_updated_at or a.agreement_document_version<>p_expected_version then raise exception 'Agreement changed during generation. Reload and try again.'; end if;
 if nullif(btrim(a.service_category),'') is null or jsonb_array_length(a.scope_items)=0 or
 nullif(btrim(a.responsible_professional),'') is null or nullif(btrim(a.complaints_contact),'') is null or nullif(btrim(a.insurance_details),'') is null then raise exception 'Complete scope and professional details before filing.'; end if;
 if a.billing_model='hourly' and coalesce(a.hourly_rate,0)<=0 then raise exception 'Hourly rate is required.'; end if;
 if a.billing_model in ('success_fee','mixed') and (coalesce(a.success_fee_percentage,0)<=0 or nullif(btrim(a.success_fee_trigger),'') is null) then raise exception 'Success fee percentage and trigger are required.'; end if;
 if a.billing_model in ('installments','milestones','mixed') and not exists(select 1 from public.fee_installments where agreement_id=a.id and status not in ('cancelled','waived')) then raise exception 'Fee stages are required.'; end if;
 if exists(select 1 from public.fee_installments where agreement_id=a.id and status not in ('cancelled','waived')) and
 abs((select coalesce(sum(planned_subtotal),0) from public.fee_installments where agreement_id=a.id and status not in ('cancelled','waived'))-a.agreed_fee)>0.01 then raise exception 'Active fee stages must match the agreed fee.'; end if;
 if exists(select 1 from public.fee_installments where agreement_id=a.id and status not in ('cancelled','waived') and coalesce(nullif(btrim(milestone),''),nullif(btrim(description),'')) is null) then raise exception 'Describe the work for every fee stage.'; end if;
 if p_terms_version<>'SHAB-SA-2026-02' then raise exception 'Unsupported terms version.'; end if;
 if not exists(select 1 from public.documents d where d.id=p_document_id and d.client_id=a.client_id and d.case_id is not distinct from a.case_id and d.is_confidential and d.mime_type like 'text/html%') then raise exception 'Agreement file must be confidential and match the engagement.'; end if;
 snap:=to_jsonb(a)||jsonb_build_object('installments',coalesce((select jsonb_agg(to_jsonb(i) order by i.sequence_number) from public.fee_installments i where i.agreement_id=a.id),'[]'::jsonb));
 insert into public.service_agreement_versions(agreement_id,version,document_id,terms_version,snapshot,created_by)
 values(a.id,p_expected_version+1,p_document_id,p_terms_version,snap,auth.uid());
 update public.fee_agreements set agreement_document_id=p_document_id,agreement_document_version=p_expected_version+1,document_status='generated',standard_terms_version=p_terms_version,generated_at=now(),sent_at=null where id=a.id returning * into a;
 return a;
end;$$;
revoke all on function public.shab_file_service_agreement(uuid,uuid,timestamptz,integer,text) from public,anon;
grant execute on function public.shab_file_service_agreement(uuid,uuid,timestamptz,integer,text) to authenticated;
create function public.shab_guard_agreement_document() returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if exists(select 1 from public.service_agreement_versions where document_id=old.id) or exists(select 1 from public.fee_agreements where signed_document_id=old.id) then
  if tg_op='DELETE' or (to_jsonb(new)-array['name','description','updated_at']) is distinct from (to_jsonb(old)-array['name','description','updated_at']) then raise exception 'Filed agreement documents are retained and cannot be replaced or deleted.'; end if;
 end if;
 return coalesce(new,old);
end;$$;
revoke all on function public.shab_guard_agreement_document() from public,anon,authenticated;
create trigger shab_guard_agreement_document before update or delete on public.documents for each row execute function public.shab_guard_agreement_document();
create function public.shab_is_filed_agreement_object(p_bucket text,p_path text) returns boolean language sql stable security definer set search_path=pg_catalog,public as $$
 select exists(select 1 from public.documents d where d.storage_bucket=p_bucket and d.storage_path=p_path and (exists(select 1 from public.service_agreement_versions v where v.document_id=d.id) or exists(select 1 from public.fee_agreements a where a.signed_document_id=d.id)));
$$;
revoke all on function public.shab_is_filed_agreement_object(text,text) from public,anon;
grant execute on function public.shab_is_filed_agreement_object(text,text) to authenticated;
create policy retain_agreement_objects_delete on storage.objects as restrictive for delete to authenticated using(not public.shab_is_filed_agreement_object(bucket_id,name));
create policy retain_agreement_objects_update on storage.objects as restrictive for update to authenticated using(not public.shab_is_filed_agreement_object(bucket_id,name)) with check(not public.shab_is_filed_agreement_object(bucket_id,name));
commit;
