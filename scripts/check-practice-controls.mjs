import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
const admin = "00000000-0000-4000-8000-000000000001",
  lawyer = "00000000-0000-4000-8000-000000000002",
  other = "00000000-0000-4000-8000-000000000003";
const staff = "00000000-0000-4000-8000-000000000011",
  otherStaff = "00000000-0000-4000-8000-000000000012";
const client = "00000000-0000-4000-8000-000000000021",
  opponent = "00000000-0000-4000-8000-000000000022",
  matter = "00000000-0000-4000-8000-000000000031";
await db.exec(`create role anon;create role authenticated;create schema auth;create schema shab_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth,shab_private to authenticated;
create table app_user_access(user_id uuid primary key,email text,is_active boolean,access_role text);
create function shab_is_active_app_user() returns boolean language sql stable security definer as $$select exists(select 1 from app_user_access where user_id=auth.uid() and is_active)$$;
create function shab_is_administrator() returns boolean language sql stable security definer as $$select exists(select 1 from app_user_access where user_id=auth.uid() and is_active and access_role='administrator')$$;
create table staff(id uuid primary key,user_id uuid,email text,full_name text,status text);
create table clients(id uuid primary key,full_name text,company_name text);
create table cases(id uuid primary key default gen_random_uuid(),client_id uuid references clients(id),opponent_name text,opponent_company text,matter_number text,case_number text,limitation_date date,limitation_warning_enabled boolean default true,is_archived boolean default false,status text default 'open',responsible_lawyer_id uuid,assigned_staff_id uuid);
create table hearings(id uuid primary key default gen_random_uuid(),case_id uuid,hearing_at timestamptz,assigned_staff_id uuid,reminder_minutes integer,title text,status text);
create table tasks(id uuid primary key default gen_random_uuid(),case_id uuid,client_id uuid,assigned_staff_id uuid,title text,description text,status text,priority text,due_at timestamptz,created_by uuid);
grant select on app_user_access,staff,clients,hearings to authenticated;grant select,insert,update on cases,tasks to authenticated;
insert into app_user_access values('${admin}','admin@example.invalid',true,'administrator'),('${lawyer}','lawyer@example.invalid',true,'staff'),('${other}','other@example.invalid',true,'staff');
insert into staff values('${staff}','${lawyer}','lawyer@example.invalid','Lawyer','active'),('${otherStaff}','${other}','other@example.invalid','Other','active');
insert into clients values('${client}','Alpha Trading LLC',null),('${opponent}','Beta Holdings LLC',null);
insert into cases(id,client_id,case_number,opponent_name,responsible_lawyer_id,limitation_date) values('${matter}','${client}','TEST-1','Outside Company','${staff}',current_date+3);
`);
await db.exec(
  fs.readFileSync(
    "supabase/migrations/20261230080100_practice_controls.sql",
    "utf8",
  ),
);
const scalar = async (sql) => Object.values((await db.query(sql)).rows[0])[0];
const login = async (user) =>
  db.exec(
    `reset role;set role authenticated;select set_config('request.jwt.claim.sub','${user}',false);`,
  );
await login(lawyer);
assert.equal(
  await scalar("select count(*)::int from get_my_practice_alerts()"),
  1,
);
await db.exec(
  `insert into deadline_acknowledgements(source_key,due_at,staff_id) select source_key,due_at,staff_id from get_my_practice_alerts();`,
);
assert.ok(await scalar("select acknowledged_at from get_my_practice_alerts()"));
await login(other);
assert.equal(
  await scalar("select count(*)::int from get_my_practice_alerts()"),
  0,
);
await assert.rejects(
  () =>
    db.exec(
      `insert into deadline_acknowledgements(source_key,due_at,staff_id) values('limitation:${matter}',now(),'${staff}');`,
    ),
  /row-level security/,
);
await login(admin);
assert.equal(
  await scalar("select count(*)::int from get_my_practice_alerts()"),
  0,
  "acknowledged future deadline stops escalation",
);
await db.exec(
  `update cases set limitation_date=current_date-1 where id='${matter}';`,
);
assert.equal(
  await scalar("select count(*)::int from get_my_practice_alerts()"),
  1,
  "changed date invalidates acknowledgement; overdue persists",
);
assert.equal(
  await scalar("select acknowledged_at from get_my_practice_alerts()"),
  null,
);
await db.exec(`update cases set status='closed' where id='${matter}';`);
assert.equal(
  await scalar("select count(*)::int from get_my_practice_alerts()"),
  0,
);
await db.exec(
  `update cases set status='open',limitation_date=null where id='${matter}';`,
);
await db.exec(
  `reset role;insert into hearings(case_id,hearing_at,title,status,reminder_minutes) values('${matter}',now()+interval '20 minutes','Test hearing','scheduled',30);`,
);
await login(lawyer);
assert.equal(
  await scalar("select count(*)::int from get_my_practice_alerts()"),
  1,
  "recorded hearing reminder used",
);
await db.exec(
  `insert into client_expiries(client_id,kind,label,expires_on,assigned_staff_id) values('${client}','Passport','Client passport',current_date+2,'${staff}');`,
);
assert.equal(
  await scalar(
    "select count(*)::int from get_my_practice_alerts() where kind='Document expiry'",
  ),
  1,
);
await login(other);
await db.exec("update client_expiries set retired_at=now();");
assert.equal(
  await scalar(
    "select count(*)::int from client_expiries where retired_at is null",
  ),
  1,
  "other staff cannot retire reminder",
);
await login(lawyer);
await assert.rejects(
  () =>
    db.exec(
      `insert into cases(client_id,opponent_name) values('${client}','Beta Holdings LLC');`,
    ),
  /Possible conflict/,
);
assert.equal(
  await scalar(
    `select count(*)::int from check_case_conflicts('${client}','BETA HOLDINGS L.L.C.')`,
  ),
  1,
  "punctuation insensitive",
);
await login(admin);
await assert.rejects(
  () =>
    db.exec(
      `insert into cases(client_id,opponent_name) values('${client}','Beta Holdings LLC');`,
    ),
  /Possible conflict/,
);
await db.exec(
  `insert into cases(client_id,opponent_name,conflict_review_note) values('${client}','Beta Holdings LLC','Reviewed parties and documented informed decision.');`,
);
assert.equal(
  await scalar("select count(*)::int from case_conflict_reviews"),
  1,
);
await assert.rejects(
  () =>
    db.exec(
      `update cases set opponent_name='Beta Holdings L.L.C.' where opponent_name='Beta Holdings LLC';`,
    ),
  /fresh decision/,
);
await login(lawyer);
await db.exec(
  `select apply_court_workflow('${matter}','RDC tenancy intake',current_date,'${staff}');`,
);
assert.equal(await scalar("select count(*)::int from tasks"), 3);
await assert.rejects(
  () =>
    db.exec(
      `select apply_court_workflow('${matter}','RDC tenancy intake',current_date,'${staff}');`,
    ),
  /already exists/,
);
assert.equal(
  await scalar("select count(*)::int from tasks"),
  3,
  "no duplicate tasks",
);
assert.equal(
  await scalar(
    "select count(*)::int from tasks where extract(hour from due_at at time zone 'Asia/Dubai')=17",
  ),
  3,
);
await db.exec(
  `reset role;update app_user_access set is_active=false where user_id='${lawyer}';`,
);
await login(lawyer);
assert.equal(
  await scalar("select count(*)::int from get_my_practice_alerts()"),
  0,
);
await assert.rejects(
  () =>
    db.exec(
      `select apply_court_workflow('${matter}','RDC tenancy intake',current_date+1,'${staff}');`,
    ),
  /Active staff/,
);
await db.exec("reset role;");
for (const fn of [
  "get_my_practice_alerts()",
  "apply_court_workflow(uuid,text,date,uuid)",
  "check_case_conflicts(uuid,text,text,uuid)",
])
  assert.equal(
    await scalar(
      `select has_function_privilege('anon','public.${fn}','execute')`,
    ),
    false,
  );
assert.equal(
  await scalar(
    "select has_table_privilege('authenticated','case_conflict_reviews','insert')",
  ),
  false,
);
console.log(
  "Practice controls passed: alert escalation, acknowledgement ownership, rescheduling, closure, hearing timing, expiry RLS, conflict enforcement/audit, workflow deduplication and UAE dates, inactive/anonymous denial.",
);
await db.close();
