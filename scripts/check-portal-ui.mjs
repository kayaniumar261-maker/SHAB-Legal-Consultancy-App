import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chromium } from "playwright";
const port = 4178;
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  {
    env: {
      ...process.env,
      VITE_SUPABASE_URL: "https://portal-test.supabase.co",
      VITE_SUPABASE_ANON_KEY: "test-public-key",
    },
    stdio: "ignore",
  },
);
let browser; let debugPage;
try {
  for (let n = 0; n < 100; n++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}`)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({
    headless: true,
    executablePath:
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || "/tmp/chromium",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage(); debugPage=page; page.on("pageerror", e=>console.error("PAGE",e.message));
  let role = "client";
  let calls = [];
  const clientId = "00000000-0000-4000-8000-000000000011";
  const user = {
    id: "00000000-0000-4000-8000-000000000002",
    email: "client@example.invalid",
    role: "authenticated",
    aud: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  const long = "CECEP Techand Ecology & Environment co. Ltd. العربية ".repeat(
    3,
  );
  const data = {
    clients: [{ id: clientId, name: long }],
    updates: [
      {
        id: "u",
        client_id: clientId,
        title: "Rental termination update",
        status: "In progress",
        summary: "Reviewed client update. " + long,
        published_at: new Date().toISOString(),
      },
    ],
    documents: [
      {
        id: "d",
        client_id: clientId,
        name: long + ".pdf",
        published_at: new Date().toISOString(),
      },
    ],
    invoices: [
      {
        id: "i",
        client_id: clientId,
        number: "INV-2026-0001",
        currency: "AED",
        total: 123456.78,
        paid: 1234,
        balance: 122222.78,
        credited: 0,
        status: "issued",
        issue_date: "2026-12-31",
        due_date: "2027-01-10",
      },
    ],
  };
  await page.route("https://portal-test.supabase.co/**", async (route) => {
    const url = route.request().url();
    let response = [];
    if (url.includes("/auth/v1/token")) {
      const enc = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
      response = {
        access_token:
          enc({ alg: "HS256" }) +
          "." +
          enc({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 }) +
          ".test",
        refresh_token: "test-refresh",
        expires_in: 3600,
        token_type: "bearer",
        user,
      };
    } else if (url.includes("/auth/v1/user")) response = user;
    else if (url.includes("shab_get_my_access_profile"))
      response =
        role === "admin"
          ? [
              {
                user_id: user.id,
                email: user.email,
                is_active: true,
                access_role: "administrator",
                full_name: "Test Admin",
              },
            ]
          : [];
    else if (url.includes("client_portal_request")) {
      const body = route.request().postDataJSON();
      calls.push(body);
      response =
        body.p_action === "manage"
          ? { members: [], updates: [], shares: [] }
          : ["read", "preview"].includes(body.p_action)
            ? data
            : { ok: true };
    } else if (url.includes("/rest/v1/clients"))
      response = [{ id: clientId, full_name: long }];
    else if (url.includes("/rest/v1/cases"))
      response = [
        {
          id: "00000000-0000-4000-8000-000000000021",
          case_number: "123/2026",
          case_type: "Rental",
        },
      ];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(response),
    });
  });
  await page.goto(`http://127.0.0.1:${port}/portal`);
  await page.getByLabel("Email address").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("heading", { name: "Rental termination update" })
    .waitFor();
  for (const width of [320, 375, 390, 430, 768, 1280])
    for (const dir of ["ltr", "rtl"]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate((dir) => (document.documentElement.dir = dir), dir);
      for (const label of ["Cases", "Documents", "Invoices"]) {
        await page
          .getByRole("button", { name: new RegExp("^" + label) })
          .click();
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth + 1,
          ),
          false,
          `${label} ${width} ${dir} overflow`,
        );
        for (const b of await page.locator(".portal-tabs button").all())
          assert.ok((await b.boundingBox()).height >= 44);
      }
    }
  role = "admin";
  await page.goto(`http://127.0.0.1:${port}/client-portal`);
  await page.getByLabel("Client", { exact: true }).selectOption(clientId);
  await page
    .getByRole("button", { name: "Approve email", exact: true })
    .waitFor();
  await page.getByLabel("Approved email").fill("approved@example.invalid");
  await page
    .getByRole("button", { name: "Approve email", exact: true })
    .click();
  await page
    .getByText("Saved. The client portal uses these permissions immediately.")
    .waitFor();
  assert.ok(
    calls.some(
      (c) => c.p_action === "member" && c.p_data.client_id === clientId,
    ),
  );
  await page
    .getByRole("button", { name: "Preview client view", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Client view preview", exact: true })
    .waitFor();
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1,
      ),
      false,
      `Admin ${width} overflow`,
    );
  }
  assert.equal(
    await page.getByText("Practice controls", { exact: true }).count(),
    0,
  );
  console.log(
    "PASS: actual portal login, client tabs, admin approval/preview, 320–1280px LTR/RTL layouts and Practice Controls removal.",
  );
} catch(e) { console.error(await debugPage?.locator("body").innerText()); throw e; } finally {
  await browser?.close();
  server.kill();
}
