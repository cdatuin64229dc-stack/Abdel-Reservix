// Local customer UI test with simulated account and reservation services.
// From the project root (Node 22+):
// npm install --no-save --package-lock=false playwright@1.62.1
// npx playwright install chromium
// node tests/customer-workflow.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createStoreServer } from "../tools/serve.mjs";
const server = createStoreServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;
function mockSDK() {
  let user = null;
  const rows = [],
    calls = (window.testCalls = []);
  const customer = {
    id: "test",
    email: "buyer@example.test",
    name: "Example Buyer",
    verified: true,
    role: "customer",
    phone: "09000000000",
    email_confirmed_at: new Date().toISOString(),
  };
  const auth = { onAuthStateChange() {} };
  for (const method of [
    "signUp",
    "verifyOtp",
    "signInWithPassword",
    "signOut",
    "resetPasswordForEmail",
    "updateUser",
    "resend",
  ]) {
    auth[method] = async (input) => {
      calls.push([method, input?.type]);
      if (method === "verifyOtp" && input.token !== "012345")
        return { error: { message: "Invalid code" } };
      if (["verifyOtp", "signInWithPassword"].includes(method)) user = customer;
      if (method === "signOut") user = null;
      return { data: { user, session: user ? { user } : null } };
    };
  }
  async function rpc(name, args) {
    const products = photographedCatalog.map((p) => ({
      ...p,
      available: true,
      stock: 10,
      remaining: 10,
      used: 0,
    }));
    const today = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Manila",
    }).format(new Date());
    const used = rows.reduce((sum, r) => sum + r.quantity, 0);
    const values = {
      abdel_bootstrap: { user, products, bookingCount: rows.length },
      abdel_catalog: products,
      abdel_reservation_allowance: {
        limit: 5,
        used,
        remaining: 5 - used,
        reset_at: new Date(Date.now() + 3600000).toISOString(),
      },
      abdel_my_reservation_penalty: { status: "Active" },
      abdel_pickup_window: {
        today,
        days: 3,
        latest: new Date(Date.parse(today) + 259200000)
          .toISOString()
          .slice(0, 10),
      },
      abdel_reservations: rows,
    };
    if (name === "abdel_reserve") {
      if (!user) throw Error("Missing session");
      calls.push([name, args]);
      rows.push({
        id: "AD-TEST-12345678",
        item: args.p_item,
        quantity: args.p_quantity,
        pickup: args.p_pickup,
        unitPrice: args.p_quoted_price,
        status: "Pending",
        created_at: new Date().toISOString(),
      });
      return { data: null };
    }
    if (name in values) return { data: values[name] };
    if (name.includes("notification")) return { data: [] };
    throw Error("Unmocked RPC " + name);
  }
  window.supabase = { createClient: () => ({ auth, rpc }) };
}
let browser, page;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
  });
  page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(3500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== base || route.request().method() !== "GET")
      return route.abort();
    if (url.pathname === "/assets/js/vendor/supabase.js")
      return route.fulfill({
        contentType: "application/javascript",
        body: "(" + mockSDK.toString() + ")()",
      });
    return route.continue();
  });
  await page.goto(base);
  const click = (s) => page.locator(s).first().click();
  const submit = () => click("#dialog form button[type=submit]");
  const fill = (key, value) => page.fill("#dialog [name=" + key + "]", value);
  const email = "buyer@example.test",
    password = "Example!123";
  await click("#storeAccountButton");
  await click(".auth-tabs button.secondary");
  for (const [k, v] of Object.entries({
    name: "Example Buyer",
    phone: "09000000000",
    email,
    password,
    confirm: password,
  }))
    await fill(k, v);
  await submit();
  await fill("token", "012345");
  await submit();
  await click("#storeLogout");
  console.log("PASS registration, email code and sign-out");
  await click('button:has-text("Forgot password")');
  await fill("email", email);
  await submit();
  await fill("token", "012345");
  await submit();
  await fill("password", password + "b");
  await fill("confirm", password + "b");
  await submit();
  await page.getByText("Password updated.", { exact: false }).waitFor();
  console.log("PASS recovery and new password form");
  await fill("email", email);
  await fill("password", password + "b");
  await submit();
  await page.waitForSelector("#storeLogout");
  await page.keyboard.press("Escape");
  console.log("PASS sign-in");
  await click("#products .card button");
  await click('#dialog button:has-text("Reserve this item")');
  const date = await page.locator("[name=pickup]").getAttribute("min");
  await fill("pickup", date);
  await fill("quantity", "2");
  await submit();
  await page.waitForSelector("#reservationList");
  const calls = await page.evaluate(() => window.testCalls);
  assert.deepEqual(
    calls.map((c) => c[0]),
    [
      "signUp",
      "verifyOtp",
      "signOut",
      "resetPasswordForEmail",
      "verifyOtp",
      "updateUser",
      "signOut",
      "signInWithPassword",
      "abdel_reserve",
    ],
  );
  assert.equal(calls[1][1], "email");
  assert.equal(calls[4][1], "recovery");
  const first = await page.evaluate(() => photographedCatalog[0]);
  assert.deepEqual(calls.at(-1)[1], {
    p_item: first.id,
    p_quantity: 2,
    p_pickup: date,
    p_quoted_price: first.price,
  });
  assert.match(await page.innerText("#reservationList"), /12345678/);
  assert.deepEqual(errors, []);
  console.log(
    "PASS two-unit reservation, selected date, product, price and reference. Simulated services only.",
  );
} catch (e) {
  console.error(
    await page
      ?.locator("#dialog")
      .innerText({ timeout: 500 })
      .catch(() => ""),
  );
  throw e;
} finally {
  await browser?.close();
  server.close();
}
