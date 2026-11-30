begin;
-- Restrictive policies compose with existing active-account and deletion guards.
create policy shab_confidential_document_administrators on public.documents
as restrictive for all to authenticated
using (not is_confidential or (select public.shab_is_administrator()))
with check (not is_confidential or (select public.shab_is_administrator()));

-- Runs outside document RLS to prevent a hidden confidential row from making
-- its object appear unclassified. Conflicting aliases always fail closed.
create function shab_audit.can_read_legal_object(object_bucket text, object_path text)
returns boolean language sql stable security definer set search_path = pg_catalog as $$
 select public.shab_is_administrator() or (
   public.shab_is_active_app_user()
   and exists(select 1 from public.documents d where d.storage_bucket=object_bucket and d.storage_path=object_path and not d.is_confidential)
   and not exists(select 1 from public.documents d where d.storage_bucket=object_bucket and d.storage_path=object_path and d.is_confidential)
 );
$$;
revoke all on function shab_audit.can_read_legal_object(text,text) from public,anon,authenticated;
grant usage on schema shab_audit to authenticated;
grant execute on function shab_audit.can_read_legal_object(text,text) to authenticated;
create policy shab_confidential_legal_object_read on storage.objects
as restrictive for select to authenticated
using (bucket_id <> 'legal-documents' or shab_audit.can_read_legal_object(bucket_id,name));
create policy shab_confidential_legal_object_update on storage.objects
as restrictive for update to authenticated
using (bucket_id <> 'legal-documents' or shab_audit.can_read_legal_object(bucket_id,name))
with check (bucket_id <> 'legal-documents' or shab_audit.can_read_legal_object(bucket_id,name));
-- Existing staff deletion restrictions still apply. Unclassified objects are
-- readable/removable only by administrators; upload INSERT remains available.
create policy shab_confidential_legal_object_delete on storage.objects
as restrictive for delete to authenticated
using (bucket_id <> 'legal-documents' or shab_audit.can_read_legal_object(bucket_id,name));
comment on function shab_audit.can_read_legal_object(text,text) is 'Internal Storage policy helper. Unclassified and confidential files require an active administrator. Standard classified files remain available to active staff.';
commit;
