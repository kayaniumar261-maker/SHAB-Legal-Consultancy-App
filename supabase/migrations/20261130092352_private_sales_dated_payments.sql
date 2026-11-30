begin;
create table public.private_sales_payments(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references public.private_sales_settings(owner_id),
 entry_id uuid not null references public.private_sales_entries(id) on delete restrict,
 paid_on date not null,
 amount numeric(12,2) not null check(amount>0),
 reference text not null check(length(btrim(reference)) between 1 and 200),
 created_at timestamptz not null default now(),
 unique(owner_id,entry_id,paid_on,amount,reference)
);
create index private_sales_payments_owner_date on public.private_sales_payments(owner_id,paid_on,id);
create index private_sales_payments_entry on public.private_sales_payments(entry_id);
alter table public.private_sales_payments enable row level security;
revoke all on public.private_sales_payments from public,anon,authenticated;
grant select,insert,delete on public.private_sales_payments to authenticated;
create policy private_sales_payments_owner on public.private_sales_payments for all to authenticated
using(owner_id=(select auth.uid()) and (select public.shab_is_active_app_user()))
with check(owner_id=(select auth.uid()) and (select public.shab_is_active_app_user()));

create function shab_audit.guard_sales_payment() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare entry public.private_sales_entries; rates public.private_sales_settings; total numeric; entitlement numeric;
begin
 select * into entry from public.private_sales_entries where id=new.entry_id for update;
 if not found or entry.owner_id<>new.owner_id or entry.kind='advance' or entry.paid then raise exception 'Choose your unpaid commission entry. Legacy settled commissions cannot receive another payment.'; end if;
 select * into rates from public.private_sales_settings where owner_id=entry.owner_id for share;
 entitlement:=case entry.kind when 'agreement' then rates.agreement_fee when 'closing' then round(entry.basis*rates.closing_rate,2) else round(entry.basis*rates.sourcing_rate,2) end;
 select coalesce(sum(amount),0) into total from public.private_sales_payments where entry_id=new.entry_id;
 if new.paid_on<entry.earned_on then raise exception 'Payment date cannot precede the earned date.'; end if;
 if total+new.amount>entitlement then raise exception 'Payment exceeds the remaining commission. Record excess money separately as an advance.'; end if;
 return new;
end; $$;
revoke all on function shab_audit.guard_sales_payment() from public,anon,authenticated;
create trigger guard_sales_payment before insert on public.private_sales_payments for each row execute function shab_audit.guard_sales_payment();

create function shab_audit.guard_paid_sales_entry() returns trigger
language plpgsql security definer set search_path=pg_catalog as $$
declare total numeric; first_payment date; rates public.private_sales_settings; entitlement numeric;
begin
 if new.owner_id is distinct from old.owner_id then raise exception 'A commission owner cannot be changed.'; end if;
 select coalesce(sum(amount),0),min(paid_on) into total,first_payment from public.private_sales_payments where entry_id=old.id;
 if total=0 then return new; end if;
 select * into rates from public.private_sales_settings where owner_id=old.owner_id for share;
 entitlement:=case new.kind when 'agreement' then rates.agreement_fee when 'closing' then round(new.basis*rates.closing_rate,2) when 'sourcing' then round(new.basis*rates.sourcing_rate,2) else 0 end;
 if new.paid or new.kind='advance' or entitlement<total or new.earned_on>first_payment then raise exception 'This edit conflicts with recorded payments. Review the payment history first.'; end if;
 return new;
end; $$;
revoke all on function shab_audit.guard_paid_sales_entry() from public,anon,authenticated;
create trigger guard_paid_sales_entry before update on public.private_sales_entries for each row execute function shab_audit.guard_paid_sales_entry();

create or replace function shab_audit.capture_financial_change() returns trigger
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
    case when tg_table_name in ('private_sales_entries','private_sales_settings','private_sales_payments') then (target->>'owner_id')::uuid end,
    tg_op,auth.uid(),(select email from auth.users where id=auth.uid()),before_row,after_row,changes);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function shab_audit.capture_financial_change() from public,anon,authenticated;

create trigger shab_financial_change_history after insert or update or delete on public.private_sales_payments for each row execute function shab_audit.capture_financial_change();
commit;
