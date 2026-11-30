begin;
create schema if not exists shab_audit;
revoke all on schema shab_audit from public, anon, authenticated;
create table public.financial_change_history (
  id bigint generated always as identity primary key,
  recorded_at timestamptz not null default clock_timestamp(),
  table_name text not null,
  record_id text not null,
  owner_id uuid,
  action text not null check (action in ('BASELINE','INSERT','UPDATE','DELETE')),
  actor_id uuid,
  actor_email text,
  old_values jsonb,
  new_values jsonb,
  changed_columns text[] not null default '{}'
);
comment on table public.financial_change_history is 'Append-only application audit. BASELINE is a snapshot at installation, not original creation history. Retained after source deletion.';
create index financial_history_owner_time on public.financial_change_history(owner_id, recorded_at desc, id desc);
create index financial_history_record on public.financial_change_history(table_name, record_id, recorded_at desc);
alter table public.financial_change_history enable row level security;
revoke all on public.financial_change_history from public, anon, authenticated;
grant select on public.financial_change_history to authenticated;
create policy financial_history_read on public.financial_change_history for select to authenticated
using ((owner_id is not null and owner_id = (select auth.uid()) and (select public.shab_is_active_app_user()))
 or (owner_id is null and (select public.shab_is_administrator())));

create function shab_audit.capture_financial_change() returns trigger
language plpgsql security definer set search_path = pg_catalog as $$
declare
  before_row jsonb;
  after_row jsonb;
  target jsonb;
  changes text[];
begin
  if tg_op <> 'INSERT' then before_row := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then after_row := to_jsonb(new); end if;
  if tg_op = 'UPDATE' and (before_row - 'updated_at') = (after_row - 'updated_at') then return new; end if;
  target := coalesce(after_row, before_row);
  select coalesce(array_agg(k order by k), '{}') into changes
  from (select jsonb_object_keys(coalesce(before_row,'{}') || coalesce(after_row,'{}')) k) keys
  where coalesce(before_row,'{}')->k is distinct from coalesce(after_row,'{}')->k;
  insert into public.financial_change_history(table_name,record_id,owner_id,action,actor_id,actor_email,old_values,new_values,changed_columns)
  values(tg_table_name,coalesce(target->>'id',target->>'owner_id'),
    case when tg_table_name in ('private_sales_entries','private_sales_settings') then (target->>'owner_id')::uuid end,
    tg_op,auth.uid(),(select email from auth.users where id=auth.uid()),before_row,after_row,changes);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function shab_audit.capture_financial_change() from public,anon,authenticated;

do $$
declare target_table text;
begin
  foreach target_table in array array['private_sales_entries','private_sales_settings','invoices','payments','credit_notes','payment_reversals','payment_allocations','payment_allocation_reversals','expenses','expense_vendor_payments'] loop
    execute format('create trigger shab_financial_change_history after insert or update or delete on public.%I for each row execute function shab_audit.capture_financial_change()',target_table);
    execute format('insert into public.financial_change_history(table_name,record_id,owner_id,action,new_values) select %L,coalesce(to_jsonb(t)->>''id'',to_jsonb(t)->>''owner_id''),case when %L in (''private_sales_entries'',''private_sales_settings'') then (to_jsonb(t)->>''owner_id'')::uuid end,''BASELINE'',to_jsonb(t) from public.%I t',target_table,target_table,target_table);
  end loop;
end;
$$;
commit;
