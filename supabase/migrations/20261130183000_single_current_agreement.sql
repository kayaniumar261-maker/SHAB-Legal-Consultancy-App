begin;
alter table public.documents add column if not exists is_archived boolean not null default false;
-- Keep audit evidence, while only the current agreement appears in normal document lists.
create or replace function public.shab_guard_agreement_document() returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if exists(select 1 from public.service_agreement_versions where document_id=old.id) or exists(select 1 from public.fee_agreements where signed_document_id=old.id) then
  if tg_op='DELETE' or (to_jsonb(new)-array['name','description','updated_at','is_archived']) is distinct from (to_jsonb(old)-array['name','description','updated_at','is_archived']) then raise exception 'Filed agreement documents are retained and cannot be replaced or deleted.'; end if;
 end if;
 return coalesce(new,old);
end;$$;
create function public.shab_archive_previous_agreement() returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if old.agreement_document_id is not null and old.agreement_document_id is distinct from new.agreement_document_id then
  update public.documents set is_archived=true where id=old.agreement_document_id;
 end if;
 if new.signed_document_id is not null and new.agreement_document_id is not null then
  update public.documents set is_archived=true where id=new.agreement_document_id;
 end if;
 return new;
end;$$;
revoke all on function public.shab_archive_previous_agreement() from public,anon,authenticated;
create trigger shab_archive_previous_agreement after update of agreement_document_id,signed_document_id on public.fee_agreements for each row execute function public.shab_archive_previous_agreement();
update public.documents d set is_archived=true where exists(select 1 from public.service_agreement_versions v join public.fee_agreements a on a.id=v.agreement_id where v.document_id=d.id and (d.id is distinct from a.agreement_document_id or a.signed_document_id is not null));
commit;
