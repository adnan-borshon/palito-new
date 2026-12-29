// Run against a local Next production build. All API traffic stays inside Playwright.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";
const cwd = new URL("../../frontend/web/", import.meta.url);
const next = createRequire(new URL("package.json", cwd)).resolve(
  "next/dist/bin/next",
);
const origin = "http://127.0.0.1:3198";
const mediaUrl = process.env.PALITO_LOCAL_LIVEKIT_URL;
const mediaOrigin = mediaUrl?.replace(/^ws:/, "http:");
if (mediaUrl && !/^ws:\/\/127\.0\.0\.1:[1-9]\d{3,4}$/.test(mediaUrl)) {
  throw Error("The local media check requires a loopback LiveKit server.");
}
const server = spawn(
  process.execPath,
  [next, "start", "-H", "127.0.0.1", "-p", "3198"],
  { cwd, windowsHide: true, stdio: "inherit" },
);
let browser;
const screenshots = process.env.PALITO_SCREENSHOT_DIR;
try {
  if (screenshots) await mkdir(screenshots, { recursive: true });
  for (let i = 0; i < 90; i++) {
    if (server.exitCode !== null) throw Error("Next failed to start");
    if (
      await fetch(origin + "/identity").then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    await delay(500);
  }
  browser = await chromium.launch({
    channel:
      process.env.PALITO_BROWSER ||
      (process.platform === "win32" ? "msedge" : undefined),
    args: mediaUrl ? [
      "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--allow-loopback-in-peer-connection",
    ] : [],
  });
  for (const width of [320, 375, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let vet = false;
    let videoEnabled = false;
    let videoAllowed = true;
    const mediaRoom = randomUUID();
    let advisoryStatus;
    let advisorySubmissions = 0;
    let openUrgentTime = false;
    let disconnected = false;
    const farmUpdates = [];
    const advisory = () => ({
      id: "advisory", status: advisoryStatus, createdAt: "2026-12-15T03:00:00Z",
      guidanceText: advisoryStatus === "COMPLETED" ? "Contact a veterinarian." : "Your request is queued.",
      uncertaintyNote: "Veterinary advisory.",
    });
    const fixturesFor = (target, isVet) => target.route("**/*", async route => {
      const vet = isVet();
      const url = new URL(route.request().url());
      if (url.origin === mediaOrigin) return route.continue();
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/v1/")) return route.continue();
      if (disconnected) return route.abort("internetdisconnected");
      if (url.pathname === "/api/v1/farms/second-farm" && route.request().method() === "PATCH") {
        farmUpdates.push(route.request().postDataJSON());
        return route.fulfill({ json: { id: "second-farm", version: 3 } });
      }
      if (videoEnabled && url.pathname === "/api/v1/consultations/video-visit/video" &&
        route.request().method() === "POST") {
        assert.equal(route.request().headers()["x-csrf-token"], "fixture-csrf");
        if (!videoAllowed) return route.fulfill({ status: 409, json: {} });
        const token = new AccessToken("devkey", "secret", { identity: vet ? "veterinarian" : "farmer", ttl: 60 });
        token.addGrant({
          room: mediaRoom, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: false,
          canPublishSources: [TrackSource.CAMERA, TrackSource.MICROPHONE],
        });
        return route.fulfill({ json: {
          roomId: mediaRoom, serverUrl: mediaUrl, token: await token.toJwt(),
          closesAt: new Date(Date.now() + 120_000).toISOString(),
        } });
      }
      if (videoEnabled && url.pathname === `/api/v1/consultations/video-visit/video/${mediaRoom}`) {
        return route.fulfill({ status: videoAllowed ? 200 : 409, json: { allowed: videoAllowed } });
      }
      if (url.pathname === "/api/v1/ai/requests" && route.request().method() === "POST") {
        advisorySubmissions++;
        const data = route.request().postDataJSON();
        if (vet || data.providerConsentVersion !== "openai-advisory-v1" || data.animalId !== "animal" ||
            data.promptText !== "Reduced appetite" || route.request().headers()["x-csrf-token"] !== "fixture-csrf") {
          errors.push("Invalid advisory submission");
          return route.fulfill({ status: 400, json: {} });
        }
        advisoryStatus = "QUEUED";
        return route.fulfill({ json: advisory() });
      }
      if (route.request().method() !== "GET") {
        errors.push("Unexpected write");
        return route.abort();
      }
      if (process.env.DEBUG_PILOT) console.log(url.pathname);
      const fixtures = {
        "/me": {
          profileTag: "current", locale: "bn", capabilities: vet ? [] : ["profile:rename"],
          userId: vet ? "vet" : "owner",
          displayName: vet ? "ডা. রাইসা রহমান" : "মো. জামাল হোসেন",
          memberships: vet ? [{ role: "VET", organizationId: "org" }] : [],
          features: {
            voice: true,
            alerts: true,
            vaccines: true,
            calves: true,
            partnerships: true,
            vetAdvisory: true,
            consultationVideo: videoEnabled,
            appointmentBooking: true,
          },
        },
        "/me/support-requests": { items: [], nextCursor: null },
        "/farms": { items: [
          { id: "farm", name: "রূপসা খামার · Rupsha Farm", district: "Dhaka", address: "Savar", areaAcres: "1.0", version: 1 },
          { id: "second-farm", name: "Second farm", district: "Rangpur", address: "Road 12", areaAcres: "2.0", version: 2 },
        ], nextCursor: null },
        "/animals": { items: [{
          id: "animal", farmId: "farm", name: "সোনালি", tag: "RUP-01", breed: "Local", species: "cattle",
          status: "ACTIVE", weightKg: "240", estimateMinor: "20000000", birthDate: "2022-01-12", version: 1,
        }], nextCursor: null },
        "/sync/revisions": { userId: vet ? "vet" : "owner", access: "fixture-scope", revision: advisoryStatus ?? "fixture-revision" },
        "/sessions/csrf": { csrfToken: "fixture-csrf" },
        "/vets/me/availability": { version: 4, items: [
          { id: "booked", status: "BOOKED", startsAt: new Date(Date.now() + 3_600_000).toISOString() },
          { id: "open", status: "OPEN", startsAt: new Date(Date.now() + 7_200_000).toISOString() },
        ] },
        "/animals/animal/urgent-slots": { windowMinutes: 15, items: openUrgentTime ? [
          { id: "near", startsAt: new Date(Date.now() + 600_000).toISOString(), vetName: "Local veterinarian", district: "Dhaka" },
        ] : [] },
        "/ai/requests": { items: advisoryStatus ? [advisory()] : [] },
        "/appointments": { items: videoEnabled ? [{
          id: "video-visit", animalId: "animal", farmerId: "owner", vetId: "vet",
          status: "ACCEPTED", mode: "video", reason: "Review animal health", version: 1,
          startsAt: new Date().toISOString(),
        }] : [], nextCursor: null },
        "/notifications": { items: [{id:"notice", title:"বার্তা", body:"পরীক্ষামূলক বিজ্ঞপ্তি", category:"CARE_REMINDER", createdAt:"2026-12-15T03:00:00Z",readAt:null}], nextCursor:null, unreadCount:1 },
        "/local-areas": {
          current: { area: "savar.dhaka", version: 1 },
          items: [{ code: "savar.dhaka", upazila: "Savar", district: "Dhaka" }],
        },
        "/partnerships": {
          me: { status: null, district: "Dhaka" },
          pending: [],
          items: [],
        },
      };
      return route.fulfill({
        json: fixtures[url.pathname.slice(7)] ?? {
          items: [],
          nextCursor: null,
        },
      });
    });
    await fixturesFor(page, () => vet);
    await page.addInitScript(() => {
      window.readback = [];
      window.confirm=()=>true;
      window.SpeechRecognition=class {
        start(){
          if(this.lang!=="bn-BD")throw new Error("Unexpected language");
          this.onresult({results:[[{transcript:window.nextPhrase}]]});
          this.onend();
        }
      };
      Object.defineProperty(window, "speechSynthesis", {
        value: {
          getVoices: () => [{ lang: "bn-BD", localService: true }],
          cancel() {},
          speak(line) {
            window.readback.push(line.text);
            line.onend?.();
          },
        },
      });
      window.SpeechSynthesisUtterance = class {
        constructor(text) {
          this.text = text;
        }
      };
    });
    const click = (name) => page.getByRole("button", { name }).first().click();
    const fits = async (target = page) => {
      const problems = await target.evaluate(async () => {
        await document.fonts.ready;
        const issues = [];
        if (document.documentElement.scrollWidth > innerWidth) issues.push("Document overflow");
        for (const el of document.querySelectorAll("button, a[href], input, select, textarea, [role=tab]")) {
          const rect = el.getBoundingClientRect();
          if (!rect.width || !rect.height || getComputedStyle(el).visibility === "hidden") continue;
          const description = el.getAttribute("aria-label") || el.innerText || el.name || el.id || el.tagName;
          if (rect.left < -1 || rect.right > innerWidth + 1)
            issues.push("Clipped control " + description);
          if (!el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby") &&
              !el.innerText?.trim() && !el.labels?.length && !el.querySelector("img[alt]"))
            issues.push("Unlabelled " + description);
          if (el.closest(".identity-controls, .palito-workspace")) {
            const target = el.type === "checkbox" ? el.labels?.[0]?.getBoundingClientRect() ?? rect : rect;
            if (target.height < 43.9) issues.push("Small target " + description);
          }
        }
        return issues;
      });
      assert.deepEqual(problems, [], "Control checks at " + width + " " + target.url() + " " + problems.join(", "));
    };
    for (const path of ["/demo", "/pilot-demo", "/farmer/home"]) {
      assert.equal((await page.request.get(origin + path)).status(), 404);
    }
    const signedOut = route => route.fulfill({ status: 401, json: {} });
    await page.route("**/api/v1/me", signedOut);
    await page.goto(origin + "/identity");
    await page.getByLabel(/মোবাইল নম্বর|Phone/).waitFor();
    assert.equal(await page.getByRole("link", { name: /অ্যাকাউন্ট নিরাপত্তা|Account security/i }).count(), 0);
    await fits();
    await click(/অ্যাকাউন্ট তৈরি করুন|Create account/);
    await page.getByLabel(/আপনার নাম|Name/).fill("Identity check");
    await fits();
    await click(/অ্যাকাউন্ট সক্রিয় করুন|Activate existing account/);
    await page.getByLabel(/অ্যাক্টিভেশন কোড|Activation code/).waitFor();
    assert.equal(await page.getByLabel(/আপনার নাম|Name/).count(), 0);
    await page.getByLabel(/মোবাইল নম্বর|Phone/).fill("123");
    await page.getByRole("checkbox").check();
    assert.ok(await page.getByRole("button", { name: /কোড পাঠান|Send code/ }).isDisabled());
    await fits();
    await click(/^সাইন ইন$|^Sign in$/);
    await page.getByLabel(/মোবাইল নম্বর|Phone/).press("Enter");
    await page.getByRole("status").filter({ hasText: /সঠিক মোবাইল নম্বর দিন|Bangladesh/ }).waitFor();
    await page.getByRole("link", { name: /স্টাফ সাইন ইন|Staff invitation/ }).click();
    await page.getByLabel("Password", { exact: true }).waitFor();
    await fits();
    await click(/Get help signing in/);
    await page.getByRole("heading", { name: /Recover staff/ }).waitFor();
    assert.equal(await page.getByLabel("Password", { exact: true }).count(), 0);
    await fits();
    await click(/Back to sign-in/);
    await click(/I have a new invitation/);
    await page.getByRole("heading", { name: /Create an invited/ }).waitFor();
    await fits();
    await page.unroute("**/api/v1/me", signedOut);

    // Signed-in farmer at /identity lands directly on /care dashboard (never a sparse My Account hub)
    await page.goto(origin + "/identity");
    await page.waitForURL("**/care");
    await page.getByRole("button", { name: /রোগের সতর্কতা|Disease alerts/ }).first().waitFor();

    // Open in-dashboard Profile & Account Security via /profile (clicking bottom-left profile card on desktop or icon on mobile)
    await page.goto(origin + "/profile");
    await click(/প্রোফাইল ও ভাষা সম্পাদনা|Edit profile & language/);
    await page.getByLabel(/প্রদর্শিত নাম|Display name/).fill("আমার খামার");
    await page.getByLabel(/পছন্দের ভাষা|Preferred language/).selectOption("en");
    await fits();
    await click(/বাতিল|Cancel/);

    // Switch to in-dashboard Account Security tab (stays inside dashboard shell, never shows Back to sign-in)
    await page.getByRole("tab", { name: /অ্যাকাউন্ট নিরাপত্তা|Account Security/ }).click();
    await click(/বর্তমান ফোন যাচাই করুন|Verify existing phone/);
    await page.getByLabel(/বর্তমান ফোন নম্বর|Existing phone/).waitFor();
    assert.equal(await page.getByRole("link", { name: /Back to sign-in/i }).count(), 0);
    await fits();
    await click(/বাতিল|Cancel/);
    await click(/সহায়তা টিমের মাধ্যমে ফোন পুনরুদ্ধার|Request assisted phone recovery/);
    await page.getByRole("button", { name: /পুনরুদ্ধার অনুরোধ পাঠান|Send recovery request/ }).waitFor();
    await fits();
    await click(/বাতিল|Cancel/);
    await page.getByRole("button", { name: /বর্তমান ফোন যাচাই করুন|Verify existing phone/ }).waitFor();
    const staffInbox = await browser.newPage({ viewport: { width, height: 820 } });
    staffInbox.on("pageerror", error => errors.push(error.message));
    const caseId = randomUUID();
    const noticeId = randomUUID();
    let openedReply = false;
    let marked = false;
    const staffCalls = [];
    try {
      await fixturesFor(staffInbox, () => false);
      await staffInbox.route("**/api/v1/**", route => {
        const request = route.request();
        const path = new URL(request.url()).pathname.slice("/api/v1".length);
        staffCalls.push(path);
        const answer = json => route.fulfill({ json });
        if (path === "/me") return answer({ userId: "officer", displayName: "Bank officer", locale: "en",
          profileTag: "current", capabilities: ["profile:read"], memberships: [{ role: "BANK_STAFF" }] });
        if (path === "/sessions/csrf") return answer({ csrfToken: "staff-csrf" });
        if (path === "/sync/revisions") return answer({ userId: "officer", revision: String(marked), access: "staff" });
        if (path === "/notifications") return answer({ unreadCount: marked ? 0 : 1, nextCursor: null,
          items: marked ? [] : [{ id: noticeId, category: "SYSTEM", title: "Support replied", body: "Open the reply",
            linkKind: "support_request", linkId: caseId, createdAt: new Date().toISOString(), readAt: null }] });
        if (path === "/me/support-requests/" + caseId) {
          openedReply = true;
          return answer({ id: caseId, message: "Private help request", reply: "Private answer",
            createdAt: new Date().toISOString(), answeredAt: new Date().toISOString() });
        }
        if (path === "/notifications/read" && request.method() === "POST") {
          assert.equal(openedReply, true);
          assert.equal(request.headers()["x-csrf-token"], "staff-csrf");
          assert.deepEqual(request.postDataJSON(), { ids: [noticeId] });
          marked = true;
          return answer({ markedCount: 1, unreadCount: 0 });
        }
        errors.push("Unexpected staff inbox call " + path);
        return route.fulfill({ status: 403, json: {} });
      });
      await staffInbox.goto(origin + "/identity");
      await staffInbox.waitForURL("**/inbox");
      await staffInbox.getByRole("tab", { name: /Unread only/ }).click();
      await staffInbox.getByRole("tab", { name: /All messages/ }).waitFor();
      await fits(staffInbox);
      await staffInbox.getByRole("button", { name: /Read reply/ }).click();
      await staffInbox.getByText("Private answer", { exact: true }).waitFor();
      await fits(staffInbox);
      await staffInbox.getByRole("tab", { name: /Back to inbox/ }).click();
      await staffInbox.getByText(/No unread messages/).waitFor();
      assert.equal(marked, true);
      assert.ok(!staffCalls.some(path => /^\/(farms|animals|loans|appointments|policies)/.test(path)));
    } finally {
      await staffInbox.close();
    }
    await page.goto(origin + "/finance");
    await page.getByRole("status").filter({ hasText: /সেবা সাময়িকভাবে বন্ধ|service is unavailable/ }).waitFor();
    assert.equal(await page.getByRole("note").count(), 0);
    await fits();
    const care = async () => {
      const res = await page.goto(origin + "/care");
      assert.match(res.headers()["permissions-policy"], /microphone=\(self\)/);
      await page
        .getByRole("button", { name: /রোগের সতর্কতা|Disease alerts/ })
        .first()
        .waitFor().catch(async error => {
          console.error(errors, (await page.locator("body").innerText()).slice(0,800));
          throw error;
        });
    };
    await care();
    const farmerOverview = page.getByRole("region", { name: /সারসংক্ষেপ|Care overview/ });
    assert.equal(await farmerOverview.getByText(/^(1|১)$/).count(), 1);
    assert.equal(await farmerOverview.getByText(/^(2|২)$/).count(), 1);
    assert.equal(await page.getByRole("navigation", { name: /কর্মক্ষেত্র নেভিগেশন|Palito workspaces/ }).getByRole("link", { name: /আর্থিক সেবা|Financial Services/ }).count(), 0);
    await fits();
    const urgentButton = page.getByRole("button", { name: /জরুরি ভিজিট|Urgent Visit/ });
    const bounds = await urgentButton.boundingBox();
    assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 568,
      "Urgent visit must be visible without scrolling on a short phone");
    await urgentButton.click();
    await page.getByText(/কোনো জরুরি স্লট খালি নেই|No immediate urgent slot open/).waitFor();
    assert.ok(await page.getByRole("button", { name: /নিকটতম সাধারণ ভিজিট খুঁজুন|Find Earliest Vet Slot/ }).isVisible());
    openUrgentTime = true;
    await click(/আবার যাচাই করুন|Recheck urgent slots/);
    await click(/এই সময় বেছে নিন|Select this slot/);
    await page.getByRole("textbox", { name: /জরুরি লক্ষণ|Describe urgent symptoms/ }).fill("Urgent visit request");
    await fits();
    await page.getByRole("button", { name: "Close dialog" }).click();

    // Switch to Farms & Herd tab (where Farms & Animals live with filters — no duplication on Overview!)
    await page.getByRole("tab", { name: /খামার ও পশু|Farms & Herd/ }).click();
    const editFarm = page.getByRole("button", { name: /^খামার সম্পাদনা$|^Edit farm$/ });
    const farmName = page.getByRole("textbox", { name: /খামারের নাম|Farm name/ });
    await editFarm.nth(0).click();
    await farmName.fill("First farm draft");
    disconnected = true;
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await page.getByRole("alert").filter({ hasText: /সংযোগ বিচ্ছিন্ন|Sync paused/ }).waitFor();
    assert.equal(await farmName.isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: /সংরক্ষণ করুন|Save/ }).isDisabled(), true);
    disconnected = false;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.getByRole("alert").filter({ hasText: /সংযোগ বিচ্ছিন্ন|Sync paused/ }).waitFor({ state: "hidden" });
    assert.equal(await farmName.inputValue(), "First farm draft");
    assert.equal(await farmName.isEditable(), true);
    assert.deepEqual(farmUpdates, []);
    await click(/বন্ধ করুন|Close form/);
    await editFarm.nth(1).click();
    assert.equal(await farmName.inputValue(), "Second farm");
    await farmName.fill("Updated second farm");
    await click(/সংরক্ষণ করুন|Save/);
    await page.getByRole("status").filter({ hasText: /সংরক্ষিত|Saved/ }).waitFor();
    assert.deepEqual(farmUpdates, [{ name: "Updated second farm", district: "Rangpur", address: "Road 12", areaAcres: "2.0" }]);
    if (screenshots) await page.screenshot({ path: join(screenshots, "farmer-" + width + ".png"), fullPage: true });
    await page.getByRole("tab", { name: /প্রধান পাতা|Overview/ }).click();
    await click(/বাংলা কণ্ঠ|Voice/);
    await page.evaluate(()=>{window.nextPhrase="আমার নতুন বিজ্ঞপ্তিগুলো পড়ে শোনাও"});
    await click(/নির্দেশ বলুন|Speak command/);
    await page.waitForFunction(()=>window.readback.some(line=>line.includes("পরীক্ষামূলক বিজ্ঞপ্তি")));
    await care();
    await click(/^সহায়তা$|Help & support/);
    await click(/সহায়তা চান|Request help/);
    await page.getByRole("textbox", { name: /সমস্যা লিখুন|Describe the issue/ }).fill("Check sync");
    await page.getByRole("checkbox", { name: /পাঠাতে সম্মত|Share with Palito administrators/ }).check();
    await fits();
    await click(/বন্ধ করুন|Close form/);
    await care();
    await click(/বাছুর যোগ করুন|Add calf/);
    await page.getByLabel(/^মা$|^Mother$/).waitFor();
    await fits();
    await click(/বন্ধ করুন|Close form/);
    await click(/রোগের সতর্কতা|Disease alerts/);
    await page.getByText(/Savar/).first().waitFor();
    assert.equal(
      await page.getByRole("button", { name: /সতর্কতা দিন|সতর্কতা জারি|Issue alert/ }).count(),
      0,
    );
    await care();
    await click(/স্থানীয় বিনিয়োগ|Partnerships/);
    await click(/প্রস্তাব দিন|New proposal/);
    await page.locator("input#field-title").waitFor();
    await page.evaluate(()=>{window.nextPhrase="আমার প্রকল্প"});
    await click(/বলুন — প্রকল্প/);
    assert.equal(await page.locator("input#field-title").inputValue(),"আমার প্রকল্প");
    await fits();
    await care();
    await click(/এআই পশু পরিচর্যা|Veterinary advisory/);
    await click(/লক্ষণ লিখুন|Describe signs/);
    await page.getByRole("textbox", { name: /পশুর লক্ষণ|Animal signs/ }).fill("Reduced appetite");
    const form = page.locator("dialog form");
    const submit = form.getByRole("button", { name: /সংরক্ষণ করুন|Save/ });
    await submit.click();
    assert.equal(advisorySubmissions, 0);
    await form.getByRole("checkbox").check();
    await submit.click();
    await page.getByRole("heading", { name: /অপেক্ষায়|সারিবদ্ধ|Queued/ }).waitFor();
    advisoryStatus = "COMPLETED";
    await page.getByRole("heading", { name: /পরামর্শ প্রস্তুত|Guidance ready/ }).waitFor();
    assert.equal(advisorySubmissions, 1);
    assert.ok(await page.getByRole("button", { name: /পশু চিকিৎসক|পশুচিকিৎসক খুঁজুন|Find a vet/ }).isVisible());
    await fits();
    if (mediaUrl) {
      videoEnabled = true;
      const partner = await browser.newPage({ viewport: { width, height: 820 } });
      partner.on("pageerror", error => errors.push(error.message));
      await fixturesFor(partner, () => true);
      try {
        const response = await page.goto(origin + "/care");
        assert.match(response.headers()["permissions-policy"], /camera=\(self\)/);
        await partner.goto(origin + "/care");
        await click(/Join video consultation/);
        await partner.getByRole("button", { name: /Join video consultation/ }).click();
        await page.getByText("সংযুক্ত · Connected", { exact: true }).waitFor();
        await partner.getByRole("button", { name: /Turn camera on/ }).click();
        await partner.getByRole("button", { name: /Turn microphone on/ }).click();
        await page.waitForFunction(() => {
          const stream = document.querySelector('[aria-label="Remote video"] video');
          return stream?.videoWidth > 0 && !stream.paused;
        });
        await page.locator('[aria-label="Remote video"] audio').waitFor({ state: "attached" });
        await partner.getByRole("button", { name: /Leave call/ }).click();
        await partner.getByRole("heading", { name: /Vet dashboard/ }).waitFor();
        await partner.getByRole("button", { name: /Join video consultation/ }).click();
        await partner.getByText("সংযুক্ত · Connected", { exact: true }).waitFor();
        videoAllowed = false;
        await page.getByRole("heading", { name: /Farmer dashboard/ }).waitFor();
        await partner.getByRole("heading", { name: /Vet dashboard/ }).waitFor();
        const roomService = new RoomServiceClient(mediaOrigin, "devkey", "secret");
        for (let attempt = 0; attempt < 20; attempt++) {
          if ((await roomService.listParticipants(mediaRoom)).length === 0) break;
          await delay(250);
        }
        assert.deepEqual(await roomService.listParticipants(mediaRoom), []);
        console.log("Passed local LiveKit audio, video, rejoin and access withdrawal at width", width);
      } catch (error) {
        console.error("Media check status", {
          farmer: (await page.locator("body").innerText()).slice(0, 250),
          veterinarian: (await partner.locator("body").innerText()).slice(0, 250),
        });
        throw error;
      } finally {
        await partner.close();
        videoEnabled = false;
        await care();
      }
    }
    vet = true;
    await care();
    const vetOverview = page.getByRole("region", { name: /সারসংক্ষেপ|Care overview/ });
    await vetOverview.getByText(/নতুন অনুরোধ|Visit requests/).waitFor();
    assert.equal(await page.getByRole("button", { name: /এআই পশু পরিচর্যা|Veterinary advisory/ }).count(), 0);
    assert.equal(await page.getByRole("tab", { name: /খামার ও পশু|Farms & Herd/ }).count(), 0);
    assert.equal(await vetOverview.getByText(/সক্রিয় পশু|Active animals/).count(), 0);
    await fits();
    if (screenshots) await page.screenshot({ path: join(screenshots, "vet-" + width + ".png"), fullPage: true });
    await page.getByRole("tab", { name: /আমার সময়সূচি|My Schedule/ }).click();
    await page.getByText(/সংরক্ষিত|Booked/).waitFor();
    assert.equal(await page.getByRole("button", { name: /সময় সরান|Withdraw time/ }).count(), 1);
    await click(/সময় যোগ করুন|Add visit times/);
    await page.getByLabel(/শুরুর সময়|Bangladesh time/).fill("17:30");
    await page.getByLabel(/পরপর ভিজিট|Consecutive visits/).selectOption("3");
    await fits();
    await click(/বন্ধ করুন|Close form/);
    await page.getByRole("tab", { name: /রোগের সতর্কতা|Disease Alerts/ }).click();
    await click(/সতর্কতা দিন|সতর্কতা জারি|Issue alert/);
    await page.getByLabel(/এলাকা|Reach/).waitFor();
    await fits();

    let adminAllowed = true;
    let adminRevision = 1;
    await page.route("**/api/v1/sync/revisions?workspace=operations", (route) => {
      if (disconnected) return route.abort("internetdisconnected");
      if (!adminAllowed) return route.fulfill({ status: 403, json: {} });
      return route.fulfill({ json: { userId: vet ? "vet" : "owner", access: "admin", revision: String(adminRevision) } });
    });
    await page.route("**/api/v1/staff/organizations", (route) => route.fulfill({ json: [
      { id: "clinic-one", name: "First clinic", kind: "CLINIC" },
      { id: "clinic-two", name: "Second clinic", kind: "CLINIC" },
    ] }));
    await page.route("**/api/v1/staff/recovery-requests", (route) => route.fulfill({ json: [] }));
    await page.route("**/api/v1/staff/organizations/clinic-one/memberships", (route) => route.fulfill({ json: [{
      id: "member-one", role: "VET", status: "ACTIVE",
      user: { id: "vet", displayName: adminRevision === 1 ? "First clinic staff" : "Updated clinic staff", status: "ACTIVE" },
    }] }));
    await page.route("**/api/v1/me", route => route.fulfill({ json: {
      userId: "vet", displayName: "Platform administrator",
      memberships: [{ role: "ADMIN", organizationId: "platform" }], features: {},
    } }));
    await page.route("**/api/v1/admin/system-health", route => route.fulfill({ json: {
      deploymentTier: "test", workerEnabled: true, outbox: {},
    } }));
    await page.route("**/api/v1/admin/outbox/dead-letter?*", route => route.fulfill({ json: { items: [], nextCursor: null } }));
    await page.route("**/api/v1/admin/support-requests?*", route => route.fulfill({ json: {
      items: [{ id: "12345678", message: "How can I view my requests?", createdAt: new Date().toISOString() }],
      nextCursor: null,
    } }));
    await page.goto(origin + "/operations");
    await page.getByRole("tab", { name: /সহায়তা|Support inbox/ }).click();
    await click(/উত্তর দিন: 12345678|Reply to 12345678/);
    await page.getByRole("textbox", { name: /অনুরোধকারীকে উত্তর দিন|Reply to the requester/ }).fill("Open Help & support.");
    await page.getByRole("checkbox").check();
    await fits();
    await click(/বন্ধ করুন|Close form/);
    await page.goto(origin + "/identity/admin");
    await click(/সংস্থা ও পর্যালোচনা তালিকা আনুন|Load organizations and review queue/);
    const organization = page.getByLabel(/^প্রতিষ্ঠান$|^Organization$/);
    await organization.selectOption("clinic-one");
    await click(/স্টাফ তালিকা আনুন|Load staff/);
    await page.getByRole("heading", { name: "First clinic staff" }).waitFor();
    assert.equal(await page.getByRole("button", { name: /সদস্যপদ বাতিল|Revoke membership/ }).isEnabled(), true);
    const draft = page.getByLabel(/আমন্ত্রিত ইমেইল|Invitee email/);
    await draft.fill("review@palito.example");
    adminRevision++;
    await page.getByRole("heading", { name: "Updated clinic staff" }).waitFor();
    disconnected = true;
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await page.getByRole("alert").filter({ hasText: "Sync paused" }).waitFor();
    assert.equal(await draft.isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: /আমন্ত্রণ তৈরি করুন|Create invitation/ }).isDisabled(), true);
    disconnected = false;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.getByRole("alert").filter({ hasText: "Sync paused" }).waitFor({ state: "hidden" });
    assert.equal(await draft.inputValue(), "review@palito.example");
    await organization.selectOption("clinic-two");
    assert.equal(await draft.inputValue(), "");
    await page.getByRole("heading", { name: /স্টাফ অনুমোদনের অবস্থা · Second clinic|Staff approval status · Second clinic/ }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "Updated clinic staff" }).count(), 0);
    assert.equal(await page.getByRole("button", { name: /সদস্যপদ বাতিল|Revoke membership/ }).count(), 0);
    await fits();
    adminAllowed = false;
    await page.getByRole("alert").filter({ hasText: "Administrator access has changed" }).waitFor();
    assert.equal(await draft.count(), 0);

    assert.deepEqual(errors, []);
    await page.close();
    console.log("Passed identity flows, control layout and labels, route isolation, farm edits, urgent booking, staff inbox, support forms, advisory sync, vet controls and organization switching at width", width);
  }
} finally {
  await browser?.close();
  server.kill();
}
