begin;
-- Internal-only controls. No client-portal grants or public document access.
create table public.client_expiries (
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.clients(id),
 kind text not null check(kind in ('Power of attorney','Emirates ID','Passport','Trade licence')),
 label text not null check(length(trim(label)) between 1 and 160),
 expires_on date not null,
 assigned_staff_id uuid not null references public.staff(id),
 retired_at timestamptz,
 created_by uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 unique(client_id,kind,label,expires_on)
);
alter table public.client_expiries enable row level security;
revoke all on public.client_expiries from public,anon,authenticated;
grant select,insert,update on public.client_expiries to authenticated;
create policy expiry_read on public.client_expiries for select to authenticated using((select public.shab_is_active_app_user()));
create policy expiry_create on public.client_expiries for insert to authenticated with check((select public.shab_is_active_app_user()) and created_by=auth.uid());
create policy expiry_edit on public.client_expiries for update to authenticated using((select public.shab_is_administrator()) or (created_by=auth.uid() and (select public.shab_is_active_app_user()))) with check((select public.shab_is_administrator()) or (created_by=auth.uid() and (select public.shab_is_active_app_user())));
create index client_expiries_due on public.client_expiries(expires_on) where retired_at is null;

create view public.practice_deadline_sources with (security_invoker=true) as
 select 'limitation:'||c.id::text as source_key, c.id as case_id,
 'Limitation date'::text as kind, coalesce(c.matter_number,c.case_number) as title,
 ((c.limitation_date+time '23:59:59') at time zone 'Asia/Dubai') as due_at,
 coalesce(c.responsible_lawyer_id,c.assigned_staff_id) as staff_id,
 interval '30 days' as notice_before, interval '7 days' as escalation_before,
 '/cases/'||c.id::text as path
 from public.cases c where c.limitation_date is not null and c.limitation_warning_enabled
 and not coalesce(c.is_archived,false) and lower(c.status)<>'closed'
 union all
 select 'hearing:'||h.id::text,c.id,'Hearing reminder',h.title,h.hearing_at,
 coalesce(c.responsible_lawyer_id,h.assigned_staff_id,c.assigned_staff_id),
 greatest(coalesce(h.reminder_minutes,1440),0)*interval '1 minute',
 least(greatest(coalesce(h.reminder_minutes,1440),0),60)*interval '1 minute',
 '/cases/'||c.id::text
 from public.hearings h join public.cases c on c.id=h.case_id
 where lower(h.status) in ('scheduled','pending') and not coalesce(c.is_archived,false) and lower(c.status)<>'closed'
 union all
 select 'expiry:'||e.id::text,null::uuid,'Document expiry',e.kind||' · '||e.label,
 ((e.expires_on+time '23:59:59') at time zone 'Asia/Dubai'),e.assigned_staff_id,
 interval '60 days',interval '7 days','/practice-controls'
 from public.client_expiries e where e.retired_at is null;
revoke all on public.practice_deadline_sources from public,anon;
grant select on public.practice_deadline_sources to authenticated;

create table public.deadline_acknowledgements (
 source_key text not null, due_at timestamptz not null, staff_id uuid not null references public.staff(id),
 user_id uuid not null default auth.uid(), acknowledged_at timestamptz not null default now(),
 primary key(source_key,due_at,staff_id)
);
alter table public.deadline_acknowledgements enable row level security;
revoke all on public.deadline_acknowledgements from public,anon,authenticated;
grant select,insert on public.deadline_acknowledgements to authenticated;
create policy ack_read on public.deadline_acknowledgements for select to authenticated using((select public.shab_is_active_app_user()));
create policy ack_own on public.deadline_acknowledgements for insert to authenticated with check(
 user_id=auth.uid() and (select public.shab_is_active_app_user())
 and exists(select 1 from public.practice_deadline_sources d join public.staff s on s.id=d.staff_id
 join public.app_user_access a on a.user_id=auth.uid() and a.is_active
 where d.source_key=deadline_acknowledgements.source_key and d.due_at=deadline_acknowledgements.due_at
 and d.staff_id=deadline_acknowledgements.staff_id and s.status='active'
 and (s.user_id=a.user_id or (s.user_id is null and lower(trim(s.email))=a.email))));

create function shab_private.stamp_deadline_acknowledgement() returns trigger language plpgsql set search_path=pg_catalog as $$
begin new.user_id:=auth.uid();new.acknowledged_at:=now();return new;end;$$;
revoke all on function shab_private.stamp_deadline_acknowledgement() from public,anon,authenticated;
create trigger stamp_deadline_ack before insert on public.deadline_acknowledgements for each row execute function shab_private.stamp_deadline_acknowledgement();

create function public.get_my_practice_alerts()
returns table(source_key text,case_id uuid,kind text,title text,due_at timestamptz,staff_id uuid,owner_name text,path text,severity text,acknowledged_at timestamptz,can_acknowledge boolean)
language sql stable security invoker set search_path=pg_catalog,public as $$
 select d.source_key,d.case_id,d.kind,d.title,d.due_at,d.staff_id,coalesce(s.full_name,'Assign a responsible lawyer'),d.path,
 case when d.due_at<now() then 'overdue' when d.due_at<=now()+d.escalation_before then 'urgent' else 'upcoming' end,
 ack.acknowledged_at,
 coalesce(s.status='active' and (s.user_id=a.user_id or (s.user_id is null and lower(trim(s.email))=a.email)),false)
 from public.practice_deadline_sources d
 join public.app_user_access a on a.user_id=auth.uid() and a.is_active
 left join public.staff s on s.id=d.staff_id
 left join public.deadline_acknowledgements ack on ack.source_key=d.source_key and ack.due_at=d.due_at and ack.staff_id=d.staff_id
 where d.due_at<=now()+d.notice_before and (
 (s.status='active' and (s.user_id=a.user_id or (s.user_id is null and lower(trim(s.email))=a.email)))
 or (a.access_role='administrator' and (d.staff_id is null or s.status<>'active' or d.due_at<now() or (ack.source_key is null and d.due_at<=now()+d.escalation_before))))
 order by d.due_at,d.source_key;
$$;
revoke all on function public.get_my_practice_alerts() from public,anon;
grant execute on function public.get_my_practice_alerts() to authenticated;

-- Conservative name matching is a screening aid, never a legal clearance.
create function public.conflict_name(value text) returns text language sql immutable set search_path=pg_catalog as $$
 select regexp_replace(lower(coalesce(value,'')),'[^[:alnum:]]','','g');
$$;
create function public.conflict_names_match(a text,b text) returns boolean language sql immutable set search_path=pg_catalog,public as $$
 select length(public.conflict_name(a))>=4 and length(public.conflict_name(b))>=4 and
 (strpos(public.conflict_name(a),public.conflict_name(b))>0 or strpos(public.conflict_name(b),public.conflict_name(a))>0);
$$;
create function public.check_case_conflicts(p_client_id uuid,p_opponent text,p_company text default '',p_exclude uuid default null)
returns table(record_id uuid,record_type text,matched_name text,reason text)
language sql stable security invoker set search_path=pg_catalog,public as $$
 select cl.id,'client',cl.full_name,'Proposed opponent matches a client'
 from public.clients cl where public.shab_is_active_app_user() and (
 public.conflict_names_match(p_opponent,cl.full_name) or public.conflict_names_match(p_opponent,cl.company_name)
 or public.conflict_names_match(p_company,cl.full_name) or public.conflict_names_match(p_company,cl.company_name))
 union
 select c.id,'case',concat_ws(' / ',c.opponent_name,c.opponent_company),'Proposed client matches an adverse party'
 from public.cases c join public.clients cl on cl.id=p_client_id
 where public.shab_is_active_app_user() and (p_exclude is null or c.id<>p_exclude) and (
 public.conflict_names_match(cl.full_name,c.opponent_name) or public.conflict_names_match(cl.full_name,c.opponent_company)
 or public.conflict_names_match(cl.company_name,c.opponent_name) or public.conflict_names_match(cl.company_name,c.opponent_company));
$$;
revoke all on function public.check_case_conflicts(uuid,text,text,uuid) from public,anon;
grant execute on function public.check_case_conflicts(uuid,text,text,uuid) to authenticated;
alter table public.cases add column conflict_review_note text;
create table public.case_conflict_reviews (
 id uuid primary key default gen_random_uuid(),case_id uuid not null references public.cases(id),
 checked_at timestamptz not null default now(),checked_by uuid,match_count integer not null,
 review_note text,client_id uuid,opponent_name text,opponent_company text
);
alter table public.case_conflict_reviews enable row level security;
revoke all on public.case_conflict_reviews from public,anon,authenticated;
grant select on public.case_conflict_reviews to authenticated;
create policy conflict_audit_read on public.case_conflict_reviews for select to authenticated using((select public.shab_is_administrator()));
create function shab_private.enforce_case_conflict_check() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare matches integer;
begin
 if tg_op='UPDATE' and new.client_id is not distinct from old.client_id and new.opponent_name is not distinct from old.opponent_name and new.opponent_company is not distinct from old.opponent_company then return new; end if;
 if auth.uid() is null or not public.shab_is_active_app_user() then raise exception 'An active staff account must screen new or changed case parties'; end if;
 -- Serializes concurrent case creation and party changes.
 perform pg_advisory_xact_lock(728032);
 select count(*) into matches from public.check_case_conflicts(new.client_id,new.opponent_name,new.opponent_company,new.id);
 if matches>0 and (not public.shab_is_administrator() or length(trim(coalesce(new.conflict_review_note,'')))<20
 or (tg_op='UPDATE' and new.conflict_review_note is not distinct from old.conflict_review_note)) then
 raise exception 'Possible conflict of interest. Administrator review and a fresh decision note (at least 20 characters) are required before saving.';
 end if;
 insert into public.case_conflict_reviews(case_id,checked_by,match_count,review_note,client_id,opponent_name,opponent_company)
 values(new.id,auth.uid(),matches,case when matches>0 then new.conflict_review_note else null end,new.client_id,new.opponent_name,new.opponent_company);
 return new;
end;$$;
revoke all on function shab_private.enforce_case_conflict_check() from public,anon,authenticated;
create trigger case_conflict_screen after insert or update of client_id,opponent_name,opponent_company on public.cases for each row execute function shab_private.enforce_case_conflict_check();

create table public.court_workflow_steps (
 template_key text not null,step integer not null,title text not null,days_after integer not null check(days_after between 0 and 90),
 primary key(template_key,step)
);
alter table public.court_workflow_steps enable row level security;
revoke all on public.court_workflow_steps from public,anon,authenticated;
grant select on public.court_workflow_steps to authenticated;
create policy template_read on public.court_workflow_steps for select to authenticated using((select public.shab_is_active_app_user()));
insert into public.court_workflow_steps values
 ('Civil / commercial intake',1,'Review instructions, parties and conflict screening',0),
 ('Civil / commercial intake',2,'Verify authority, evidence and applicable deadlines',1),
 ('Civil / commercial intake',3,'Prepare claim strategy and filing checklist',3),
 ('RDC tenancy intake',1,'Review tenancy agreement, notices and payment evidence',0),
 ('RDC tenancy intake',2,'Confirm authority, jurisdiction and applicable deadlines',1),
 ('RDC tenancy intake',3,'Prepare filing and supporting-document checklist',3),
 ('Execution intake',1,'Verify executable instrument and outstanding balance',0),
 ('Execution intake',2,'Review authority, debtor details and execution documents',1),
 ('Execution intake',3,'Prepare execution application for lawyer review',3),
 ('Hearing preparation',1,'Confirm hearing instructions and submission cutoff',0),
 ('Hearing preparation',2,'Review evidence and prepare submissions',1),
 ('Hearing preparation',3,'Confirm attendance and client update',2);
create table public.court_workflow_runs (
 id uuid primary key default gen_random_uuid(),case_id uuid not null references public.cases(id),template_key text not null,
 start_on date not null,assigned_staff_id uuid not null references public.staff(id),created_by uuid not null default auth.uid(),created_at timestamptz not null default now(),
 unique(case_id,template_key,start_on)
);
alter table public.court_workflow_runs enable row level security;
revoke all on public.court_workflow_runs from public,anon,authenticated;
grant select,insert on public.court_workflow_runs to authenticated;
create policy workflow_read on public.court_workflow_runs for select to authenticated using((select public.shab_is_active_app_user()));
create policy workflow_create on public.court_workflow_runs for insert to authenticated with check((select public.shab_is_active_app_user()) and created_by=auth.uid());
alter table public.tasks add column workflow_run_id uuid references public.court_workflow_runs(id);
alter table public.tasks add column workflow_step integer;
create unique index task_workflow_step_once on public.tasks(workflow_run_id,workflow_step) where workflow_run_id is not null;
create function public.apply_court_workflow(p_case_id uuid,p_template text,p_start date,p_staff_id uuid)
returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
declare run_id uuid; linked_client uuid;
begin
 if auth.uid() is null or not public.shab_is_active_app_user() then raise exception 'Active staff access required'; end if;
 select client_id into linked_client from public.cases where id=p_case_id and not coalesce(is_archived,false) and lower(status)<>'closed';
 if linked_client is null then raise exception 'Choose an open case'; end if;
 if not exists(select 1 from public.staff where id=p_staff_id and status='active') then raise exception 'Choose an active responsible person'; end if;
 if p_start is null or not exists(select 1 from public.court_workflow_steps where template_key=p_template) then raise exception 'Choose a valid template and start date'; end if;
 insert into public.court_workflow_runs(case_id,template_key,start_on,assigned_staff_id) values(p_case_id,p_template,p_start,p_staff_id)
 on conflict(case_id,template_key,start_on) do nothing returning id into run_id;
 if run_id is null then raise exception 'This workflow already exists for this case and start date. Review existing tasks.'; end if;
 insert into public.tasks(case_id,client_id,assigned_staff_id,title,description,status,priority,due_at,created_by,workflow_run_id,workflow_step)
 select p_case_id,linked_client,p_staff_id,title,'Workflow checklist target. Responsible lawyer must verify all court and statutory deadlines.','pending','medium',
 ((p_start+days_after)+time '17:00') at time zone 'Asia/Dubai',auth.uid(),run_id,step
 from public.court_workflow_steps where template_key=p_template order by step;
 return run_id;
end;$$;
revoke all on function public.apply_court_workflow(uuid,text,date,uuid) from public,anon;
grant execute on function public.apply_court_workflow(uuid,text,date,uuid) to authenticated;
commit;
