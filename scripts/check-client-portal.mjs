import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";
const sql = fs.readFileSync(
  "supabase/migrations/20261231000143_client_portal_and_retire_practice_controls.sql",
  "utf8",
);
const db = new PGlite();
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const admin = id(1),
  a = id(2),
  b = id(3),
  unverified = id(4),
  recycled = id(5),
  ca = id(11),
  cb = id(12),
  matter = id(21),
  doc = id(31),
  invoice = id(41);
await db.exec(`create role anon;create role authenticated;create schema auth;create schema shab_private;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth to authenticated;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,banned_until timestamptz);
create table public.app_user_access(user_id uuid,email text,is_active boolean);
create function public.shab_is_administrator() returns boolean language sql stable as $$select auth.uid()='${admin}'::uuid$$;
create table clients(id uuid primary key,full_name text);
create table cases(id uuid primary key,client_id uuid);
create table documents(id uuid primary key,client_id uuid,case_id uuid,name text,is_confidential boolean,is_archived boolean,storage_bucket text,storage_path text);
create table invoices(id uuid primary key,client_id uuid,invoice_number text,issue_date date,due_date date,status text,currency text,total_amount numeric,paid_amount numeric,balance_amount numeric,credited_amount numeric,notes text);
insert into auth.users values('${admin}','admin@example.invalid',now(),null,null),('${a}','a@example.invalid',now(),null,null),('${b}','b@example.invalid',now(),null,null),('${unverified}','unverified@example.invalid',null,null,null);
insert into app_user_access values('${admin}','admin@example.invalid',true);
insert into clients values('${ca}','Client A'),('${cb}','Client B');
insert into cases values('${matter}','${ca}');
insert into documents values('${doc}','${ca}','${matter}','Public-approved.pdf',false,false,'legal-documents','private/path.pdf');
insert into invoices values('${invoice}','${ca}','INV-1',current_date,current_date+7,'issued','AED',100,20,80,0,'INTERNAL SECRET');`);
await db.exec(
  sql.slice(sql.indexOf("-- Portal data")).replace(/commit;\s*$/, ""),
);
const login = async (user, role = "authenticated") =>
  db.exec(
    `reset role;set role ${role};select set_config('request.jwt.claim.sub','${user}',false)`,
  );
const call = async (action, data = {}) =>
  (
    await db.query("select public.client_portal_request($1,$2::jsonb) result", [
      action,
      JSON.stringify(data),
    ])
  ).rows[0].result;
await login(admin);
await call("member", { client_id: ca, email: "A@example.invalid" });
await call("member", { client_id: cb, email: "b@example.invalid" });
await assert.rejects(
  () => call("member", { client_id: ca, email: "admin@example.invalid" }),
  /separate client account/,
);
await assert.rejects(
  () =>
    call("publish", {
      client_id: cb,
      case_id: matter,
      title: "Wrong",
      status: "Open",
      summary: "Wrong client",
    }),
  /belong/,
);
await call("publish", {
  client_id: ca,
  case_id: matter,
  title: "Reviewed update",
  status: "In progress",
  summary: "Approved information",
});
await call("share", { client_id: ca, kind: "document", record_id: doc });
await call("share", { client_id: ca, kind: "invoice", record_id: invoice });
await assert.rejects(
  () => call("share", { client_id: cb, kind: "invoice", record_id: invoice }),
  /this client/,
);
const manage = await call("manage", { client_id: ca });
await db.exec(
  `reset role;insert into app_user_access values('${a}','a@example.invalid',false);`,
);
await assert.rejects(
  () =>
    db.exec(`update app_user_access set is_active=true where user_id='${a}'`),
  /cannot be activated/,
);
await login(a);
const read = await call("read", { client_id: cb });
assert.equal(read.clients[0].id, ca);
assert.equal(read.updates.length, 1);
assert.equal(read.invoices[0].balance, 80);
assert.equal(read.documents.length, 1);
assert.ok(!JSON.stringify(read).includes("INTERNAL SECRET"));
assert.ok(!JSON.stringify(read).includes("private/path"));
await assert.rejects(() => call("unknown"), /Unsupported action/);
const shared = read.documents[0].id;
assert.equal((await call("download", { id: shared })).path, "private/path.pdf");
await assert.rejects(() => call("preview", { client_id: cb }), /Administrator/);
await assert.rejects(
  () => call("member", { client_id: cb, email: "a@example.invalid" }),
  /Administrator/,
);
await assert.rejects(
  () => db.query("select * from shab_private.portal_members"),
  /permission denied/,
);
await assert.rejects(
  () => db.query("update shab_private.portal_shares set active=true"),
  /permission denied/,
);
await login(b);
assert.equal((await call("read")).documents.length, 0);
assert.equal((await call("read")).updates.length, 0);
await assert.rejects(() => call("download", { id: shared }), /unavailable/);
await login(unverified);
await assert.rejects(() => call("read"), /verified email/);
await login("", "anon");
await assert.rejects(() => call("read"), /permission denied/);
await db.exec(
  `reset role;update documents set is_confidential=true where id='${doc}';`,
);
await login(admin);
await assert.rejects(
  () => call("share", { client_id: ca, kind: "document", record_id: doc }),
  /non-confidential/,
);
await login(a);
assert.equal((await call("read")).documents.length, 0);
await assert.rejects(() => call("download", { id: shared }), /unavailable/);
await db.exec(
  `reset role;update documents set is_confidential=false,is_archived=true where id='${doc}';`,
);
await login(a);
assert.equal((await call("read")).documents.length, 0);
await db.exec(
  `reset role;update documents set is_archived=false,client_id='${cb}' where id='${doc}';`,
);
await login(a);
assert.equal((await call("read")).documents.length, 0);
await db.exec(
  `reset role;update documents set client_id='${ca}' where id='${doc}';update cases set client_id='${cb}' where id='${matter}';`,
);
await login(a);
assert.equal((await call("read")).documents.length, 0);
assert.equal((await call("read")).updates.length, 0);
await login(admin);
await call("revoke_member", { client_id: ca, id: manage.members[0].id });
await login(a);
await assert.rejects(() => call("read"), /No active/);
await assert.rejects(() => call("download", { id: shared }), /No active/);
await login(admin);
await call("member", { client_id: ca, email: "a@example.invalid" });
await db.exec(
  `reset role;update auth.users set email='changed@example.invalid' where id='${a}';insert into auth.users values('${recycled}','a@example.invalid',now(),null,null);`,
);
await login(a);
await assert.rejects(() => call("read"), /No active/);
await login(recycled);
await assert.rejects(() => call("read"), /No active/);
// Every legacy finance function rewritten by this migration checks administrator role before data access.
const financial =
  sql
    .slice(0, sql.indexOf("-- Portal data"))
    .match(
      /CREATE OR REPLACE FUNCTION[\s\S]*?\$function\$[\s\S]*?\$function\$/g,
    ) || [];
assert.equal(financial.length, 13);
for (const f of financial)
  assert.match(
    f,
    /begin\s+if auth.uid\(\) is null or not public.shab_is_administrator\(\)/i,
  );
assert.match(sql, /disable trigger case_conflict_screen/);
console.log(
  "PASS: client isolation, explicit publishing, confidential/archived/changed-owner denial, verified identity, revocation, recycled email denial, staff/anonymous separation and 13 finance guards.",
);
await db.close();
