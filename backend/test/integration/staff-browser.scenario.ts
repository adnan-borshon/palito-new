import assert from "node:assert/strict";
import type { Browser, Page } from "playwright";

const web = "http://localhost:3000";
const staffPassword = "Synthetic-emulator-password-only-123!";

async function signIn(page: Page, email: string) {
  await page.goto(`${web}/identity/staff`);
  assert.equal(await page.getByLabel("SMS code", { exact: true }).count(), 0);
  assert.equal(await page.getByLabel("Invitation token", { exact: true }).count(), 0);
  await page.getByRole("button", { name: "Get help signing in" }).click();
  assert.equal(await page.getByLabel("Password", { exact: true }).count(), 0);
  await page.getByRole("button", { name: "Back to sign-in" }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(staffPassword);
  const challenge = page.waitForResponse((response) =>
    response.url().includes("mfaSignIn:start") && response.ok(),
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const { phoneResponseInfo } = await (await challenge).json();
  const codes = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/demo-palito/verificationCodes`,
  );
  assert.equal(codes.status, 200);
  const { verificationCodes } = await codes.json();
  const record = verificationCodes.find((entry: { sessionInfo: string }) =>
    entry.sessionInfo === phoneResponseInfo.sessionInfo,
  );
  assert.ok(record);
  await page.getByLabel("SMS code", { exact: true }).fill(String(record.code).replace(/\d/g, digit => "০১২৩৪৫৬৭৮৯"[Number(digit)]!));
  assert.equal(await page.getByLabel("Password", { exact: true }).count(), 0);
  await page.getByRole("button", { name: "Verify MFA code", exact: true }).click();
  await page.getByText("MFA verified. Accept your invitation or open your staff session.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Open staff session", exact: true }).click();
  await page.getByRole("navigation", { name: "Verified dashboards" }).waitFor();
}

async function assertFitsPhone(page: Page) {
  const width = await page.evaluate(() => ({
    viewport: window.innerWidth,
    page: document.documentElement.scrollWidth,
  }));
  assert.ok(width.page <= width.viewport + 1, "Dashboard must fit a narrow phone viewport");
}

export async function staffBrowserJourney(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const page = await context.newPage();
  try {
    await page.goto(web);
    await page.waitForURL("**/identity");
    await page.getByRole("heading", { name: "পালিতো · Palito sign-in" }).waitFor();
    assert.equal(await page.getByRole("link", { name: /Try the demo|Pilot preview/ }).count(), 0);
    for (const path of ["/demo", "/pilot-demo", "/farmer/home"]) {
      assert.equal((await context.request.get(web + path)).status(), 404);
    }
    await page.getByRole("button", { name: /Create account/ }).focus();
    await page.keyboard.press("Tab");
    assert.equal(await page.getByLabel("ফোন · Phone (+880)", { exact: true }).evaluate((input) =>
      input === document.activeElement), true);
    await assertFitsPhone(page);

    await signIn(page, "bank@palito.example");
    await page.getByRole("link", { name: /Bank & insurance workspace/ }).click();
    await page.getByRole("heading", { name: /Bank dashboard/ }).waitFor();
    await page.getByRole("button", { name: /Loan applications/ }).click();
    await page.getByRole("heading", { name: /Bank dashboard.*SUBMITTED/ }).waitFor();
    await assertFitsPhone(page);
    await page.getByRole("button", { name: /Valuation requests/ }).click();
    const pending = page.getByRole("article").filter({ hasText: "BROWSER-M4" });
    assert.doesNotMatch(await pending.innerText(), /Synthetic browser advice|Private address/);
    await pending.getByRole("button", { name: "Assess animal" }).click();
    const assessment = page.locator("form").filter({ hasText: "Draft valuation" });
    await assessment.getByLabel(/Assessed value/).fill("10000000");
    await assessment.getByLabel(/Proposed value/).fill("9000000");
    await assessment.getByLabel(/Inspection & valuation notes/).fill("Inspected animal and tag");
    await assessment.getByLabel(/Valid through/).fill("2030-01-01");
    await assessment.getByRole("checkbox").check();
    await assertFitsPhone(page);
    await assessment.getByRole("button", { name: /Submit/ }).click();
    await page.getByRole("heading", { name: /Collateral & risk.*BROWSER-M4/ }).waitFor();
    await page.getByRole("heading", { name: /Valuation v1 · DRAFT/ }).waitFor();
    assert.equal(await page.getByRole("button", { name: /Approve valuation/ }).count(), 0);
    await assertFitsPhone(page);

    await page.goto(`${web}/operations`);
    await page.getByRole("status").filter({ hasText: /Check sign-in and access/ }).waitFor();
    assert.equal(await page.getByRole("button", { name: /Users & access/ }).count(), 0);

    await signIn(page, "insurer@palito.example");
    await page.getByRole("link", { name: /Bank & insurance workspace/ }).click();
    await page.getByRole("heading", { name: /Insurer dashboard/ }).waitFor();
    const submitted = page.getByRole("article").filter({ hasText: "BROWSER-M4" });
    await submitted.getByRole("button", { name: /Approve policy/ }).click();
    const policy = page.locator("form").filter({ hasText: "Approve insurance policy" });
    await policy.getByLabel("Decision note").fill("Reviewed coverage");
    await policy.getByRole("checkbox").check();
    await policy.getByRole("button", { name: /Submit/ }).click();
    await submitted.getByRole("heading", { name: /APPROVED_AWAITING_PREMIUM/ }).waitFor();
    await page.getByRole("button", { name: "দাবি · Claims", exact: true }).click();
    await page.getByRole("heading", { name: /Insurer dashboard.*claims/ }).waitFor();
    await assertFitsPhone(page);

    await signIn(page, "admin@palito.example");
    await page.getByRole("link", { name: /Administration dashboard/ }).click();
    await page.getByRole("heading", { name: /System health/ }).waitFor();
    await page.getByRole("button", { name: "শিক্ষামূলক কন্টেন্ট · Content", exact: true }).click();
    await page.getByRole("button", { name: /New draft/ }).click();
    for (const [label, value] of [
      ["Slug", "release-smoke-content"],
      ["বাংলা শিরোনাম · Bangla title", "খামার পরিচর্যা"],
      ["English title", "Farm care"],
      ["বাংলা লেখা · Bangla text", "নমুনা লেখা"],
      ["English text", "Sample article text"],
    ] as const) {
      await page.getByLabel(label, { exact: true }).fill(value);
    }
    await page.getByRole("button", { name: "সংরক্ষণ · Save", exact: true }).click();
    const article = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "খামার পরিচর্যা · Farm care" }) });
    await article.getByText(/DRAFT/).waitFor();
    await article.getByRole("button", { name: /Publish/ }).click();
    const publication = page.locator("form").filter({ hasText: "Publish · খামার পরিচর্যা" });
    await publication.getByRole("checkbox").check();
    await publication.getByRole("button", { name: /Save/ }).click();
    await article.getByText(/PUBLISHED/).waitFor();
    await assertFitsPhone(page);
    await page.reload();
    await page.getByRole("button", { name: "শিক্ষামূলক কন্টেন্ট · Content", exact: true }).click();
    await article.getByText(/PUBLISHED/).waitFor();

    await page.route("**/api/v1/admin/content?*", (route) => route.fulfill({ status: 503, body: "" }));
    await page.getByRole("button", { name: "শিক্ষামূলক কন্টেন্ট · Content", exact: true }).click();
    await page.getByRole("status").filter({ hasText: /service is unavailable/ }).waitFor();
    await page.unroute("**/api/v1/admin/content?*");
    await page.getByRole("button", { name: /Refresh administration/ }).click();
    await article.getByText(/PUBLISHED/).waitFor();

    await page.getByRole("button", { name: /Users & access/ }).click();
    await page.getByRole("button", { name: "Farmer account activation" }).click();
    await page.getByRole("button", { name: "Reserve farmer account" }).click();
    await page.getByLabel("Farmer name", { exact: true }).fill("Browser pending farmer");
    await page.getByLabel("Registered phone (+880)", { exact: true }).fill("০১৭০০০০০০৮৭");
    await page.getByRole("checkbox", { name: /I verified ownership/ }).check();
    await page.getByRole("button", { name: /সংরক্ষণ · Save/ }).click();
    const pendingFarmer = page.getByRole("article").filter({ hasText: "Browser pending farmer" });
    await pendingFarmer.getByText(/Phone ending 0087/).waitFor();
    await pendingFarmer.getByRole("button", { name: "Request farmer activation" }).click();
    await page.getByLabel("Support case reference").fill("REVIEW-87");
    await page.getByRole("checkbox", { name: /another administrator/i }).check();
    await page.getByRole("button", { name: /সংরক্ষণ · Save/ }).click();
    await pendingFarmer.getByText(/REVIEW-87 · PENDING/).waitFor();
    assert.equal(await pendingFarmer.getByRole("button", { name: "Approve farmer activation" }).count(), 0);
    await pendingFarmer.getByRole("button", { name: "Cancel farmer activation" }).click();
    await page.getByRole("checkbox", { name: "Confirm this change" }).check();
    await page.getByRole("button", { name: /সংরক্ষণ · Save/ }).click();
    await page.getByText(/REVIEW-87 · CANCELLED/).waitFor();
    await page.getByRole("button", { name: "Back to users" }).click();
    await page.getByRole("button", { name: /Staff organizations/ }).click();
    const clinic = page.getByRole("article").filter({ has: page.getByText("CLINIC", { exact: true }) }).first();
    await clinic.getByRole("button", { name: "View staff" }).click();
    await page.getByRole("button", { name: "Invite staff" }).click();
    await page.getByLabel("Invitee email").fill("invited-vet@palito.example");
    await page.getByRole("checkbox", { name: /I checked the organization/ }).check();
    await page.getByRole("button", { name: /সংরক্ষণ · Save/ }).click();
    const invitation = page.getByLabel("One-time code", { exact: true });
    assert.equal((await invitation.inputValue()).length, 64);
    await assertFitsPhone(page);
    await page.getByRole("button", { name: "Hide code" }).click();
    await invitation.waitFor({ state: "detached" });
  } finally {
    await context.close();
  }
}
