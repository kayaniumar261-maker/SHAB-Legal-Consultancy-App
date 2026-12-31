import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const source = fs
  .readFileSync("supabase/functions/client-portal-download/index.ts", "utf8")
  .replace(/^import .*?;\n/, "");
let handler,
  auth = true,
  authorized = true,
  revokeAfterFetch = false,
  calls = 0,
  downloaded = 0;
const caller = {
  auth: {
    getUser: async () => ({
      data: { user: auth ? { id: "client" } : null },
      error: auth ? null : new Error("denied"),
    }),
  },
  rpc: async () => {
    calls++;
    return authorized && !(revokeAfterFetch && calls > 1)
      ? {
          data: {
            bucket: "legal-documents",
            path: "a.pdf",
            name: "approved.pdf",
          },
        }
      : { error: new Error("denied") };
  },
};
const service = {
  storage: {
    from: () => ({
      download: async () => {
        downloaded++;
        return { data: new Blob(["test PDF"]) };
      },
    }),
  },
};
const createClient = (_url, key) => (key === "secret" ? service : caller);
new Function(
  "createClient",
  "Deno",
  ts.transpile(source, { target: ts.ScriptTarget.ES2022 }),
)(createClient, {
  env: {
    get: (n) => (n === "SUPABASE_SERVICE_ROLE_KEY" ? "secret" : "public"),
  },
  serve: (fn) => {
    handler = fn;
  },
});
const request = () =>
  new Request("https://example.invalid", {
    method: "POST",
    headers: { Authorization: "Bearer test" },
    body: JSON.stringify({ id: "00000000-0000-4000-8000-000000000031" }),
  });
auth = false;
assert.equal((await handler(request())).status, 401);
assert.equal(downloaded, 0);
auth = true;
authorized = false;
assert.equal((await handler(request())).status, 403);
assert.equal(downloaded, 0);
authorized = true;
calls = 0;
let r = await handler(request());
assert.equal(r.status, 200);
assert.equal(r.headers.get("Cache-Control"), "no-store");
assert.equal(r.headers.get("Content-Type"), "application/octet-stream");
assert.ok(r.headers.get("Content-Disposition").startsWith("attachment"));
assert.equal(await r.text(), "test PDF");
calls = 0;
revokeAfterFetch = true;
assert.equal((await handler(request())).status, 403);
console.log(
  "PASS: download authentication, authorization, attachment/no-store and mid-request revocation.",
);
