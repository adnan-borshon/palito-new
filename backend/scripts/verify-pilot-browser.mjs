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
    await page.getByLabel(/ফোন · Phone/).waitFor();
    assert.equal(await page.getByRole("link", { name: "Account security" }).count(), 0);
    await fits();
    await click(/Create account/);
    await page.getByLabel(/নাম · Name/).fill("Identity check");
    await fits();
    await click(/Activate existing account/);
    await page.getByLabel(/Activation code/).waitFor();
    assert.equal(await page.getByLabel(/নাম · Name/).count(), 0);
    await page.getByLabel(/ফোন · Phone/).fill("123");
    await page.getByRole("checkbox").check();
    assert.ok(await page.getByRole("button", { name: /Send code/ }).isDisabled());
    await fits();
    await click(/সাইন ইন · Sign in/);
    await page.getByLabel(/ফোন · Phone/).press("Enter");
    await page.getByRole("status").filter({ hasText: /Bangladesh/ }).waitFor();
    await page.getByRole("link", { name: /Staff invitation/ }).click();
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
    await page.goto(origin + "/identity");
    await click(/Profile & language/);
    await page.getByLabel(/Display name/).fill("আমার খামার");
    await page.getByLabel(/Preferred language/).selectOption("en");
    await fits();
    await click(/Cancel/);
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
      await staffInbox.getByRole("link", { name: /Inbox & support/ }).click();
      await staffInbox.getByRole("button", { name: /Unread only/ }).click();
      await staffInbox.getByRole("button", { name: /All messages/ }).waitFor();
      await fits(staffInbox);
      await staffInbox.getByRole("button", { name: /Read reply/ }).click();
      await staffInbox.getByText("Private answer", { exact: true }).waitFor();
      await fits(staffInbox);
      await staffInbox.getByRole("button", { name: /Back to inbox/ }).click();
      await staffInbox.getByText(/No unread messages/).waitFor();
      assert.equal(marked, true);
      assert.ok(!staffCalls.some(path => /^\/(farms|animals|loans|appointments|policies)/.test(path)));
    } finally {
      await staffInbox.close();
    }
    await page.getByRole("link", { name: "Account security" }).click();
    await click(/Verify existing phone/);
    await page.getByLabel("Existing phone").waitFor();
    await fits();
    await click(/Cancel/);
    await click(/Request assisted phone recovery/);
    await page.getByRole("button", { name: "Send recovery request" }).waitFor();
    await fits();
    await click(/Cancel/);
    await page.getByRole("button", { name: /Verify existing phone/ }).waitFor();
    await page.goto(origin + "/finance");
    await page.getByRole("status").filter({ hasText: /service is unavailable/ }).waitFor();
    assert.doesNotMatch(await page.locator("main").innerText(), /sandbox|preview|demo/i);
    assert.equal(await page.getByRole("note").count(), 0);
    await fits();
    const care = async () => {
      const res = await page.goto(origin + "/care");
      assert.match(res.headers()["permissions-policy"], /microphone=\(self\)/);
      await page
        .getByRole("button", { name: /Disease alerts/ })
        .first()
        .waitFor().catch(async error => {
          console.error(errors, (await page.locator("body").innerText()).slice(0,800));
          throw error;
        });
    };
    await care();
    const farmerOverview = page.getByRole("region", { name: "Care overview" });
    assert.equal(await farmerOverview.getByText("1", { exact: true }).count(), 1);
    assert.equal(await farmerOverview.getByText("2", { exact: true }).count(), 1);
    assert.equal(await page.getByRole("navigation", { name: "Palito workspaces" }).getByRole("link", { name: /Finance sandbox|Financial services/ }).count(), 0);
    await fits();
    const urgentButton = page.getByRole("button", { name: /Urgent visit/ });
    const bounds = await urgentButton.boundingBox();
    assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 568,
      "Urgent visit must be visible without scrolling on a short phone");
    await urgentButton.click();
    await click(/Check urgent times/);
    await page.getByText(/No matching vet has an open time/).waitFor();
    assert.equal(await page.getByRole("button", { name: /Request urgent visit/ }).count(), 0);
    openUrgentTime = true;
    await click(/Request urgent visit/);
    await page.getByRole("heading", { name: /RUP-01 · Local veterinarian/ }).waitFor();
    await page.getByRole("textbox", { name: /কারণ · Reason/ }).fill("Urgent visit request");
    await fits();
    await click(/Close form/);
    await click(/Back to visits/);
    await click(/প্রধান পাতা · Home/);
    const editFarm = page.getByRole("button", { name: "Edit farm", exact: true });
    const farmName = page.getByRole("textbox", { name: /Farm name/ });
    await editFarm.nth(0).click();
    await farmName.fill("First farm draft");
    disconnected = true;
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await page.getByRole("alert").filter({ hasText: "Sync paused" }).waitFor();
    assert.equal(await farmName.isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: /সংরক্ষণ · Save/ }).isDisabled(), true);
    disconnected = false;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.getByRole("alert").filter({ hasText: "Sync paused" }).waitFor({ state: "hidden" });
    assert.equal(await farmName.inputValue(), "First farm draft");
    assert.equal(await farmName.isEditable(), true);
    assert.deepEqual(farmUpdates, []);
    assert.equal(await editFarm.nth(1).isDisabled(), true);
    await click(/Close form/);
    await editFarm.nth(1).click();
    assert.equal(await farmName.inputValue(), "Second farm");
    await farmName.fill("Updated second farm");
    await click(/সংরক্ষণ · Save/);
    await page.getByRole("status").filter({ hasText: "Saved" }).waitFor();
    assert.deepEqual(farmUpdates, [{ name: "Updated second farm", district: "Rangpur", address: "Road 12", areaAcres: "2.0" }]);
    if (screenshots) await page.screenshot({ path: join(screenshots, "farmer-" + width + ".png"), fullPage: true });
    await page.evaluate(()=>{window.nextPhrase="আমার নতুন বিজ্ঞপ্তিগুলো পড়ে শোনাও"});
    await click(/নির্দেশ বলুন/);
    await page.waitForFunction(()=>window.readback.some(line=>line.includes("পরীক্ষামূলক বিজ্ঞপ্তি")));
    await care();
    await click(/Help & support/);
    await click(/Request help/);
    await page.getByRole("textbox", { name: /Describe the issue/ }).fill("Check sync");
    await page.getByRole("checkbox", { name: /Share with Palito administrators/ }).check();
    await fits();
    await click(/Close form/);
    await click(/Back to workspace/);
    await click(/Add calf/);
    await page.getByLabel(/Mother/).waitFor();
    await fits();
    await click(/Close form/);
    await click(/Disease alerts/);
    await page.getByText(/Savar/).first().waitFor();
    assert.equal(
      await page.getByRole("button", { name: /Issue alert/ }).count(),
      0,
    );
    await care();
    await click(/Partnerships/);
    await click(/New proposal/);
    await page.locator("input#field-title").waitFor();
    await page.evaluate(()=>{window.nextPhrase="আমার প্রকল্প"});
    await click(/বলুন — প্রকল্প/);
    assert.equal(await page.locator("input#field-title").inputValue(),"আমার প্রকল্প");
    await fits();
    await care();
    await click(/Veterinary advisory/);
    await click(/Describe signs/);
    await page.getByRole("textbox", { name: /Animal signs/ }).fill("Reduced appetite");
    const form = page.locator("form").filter({ hasText: "Request veterinary advisory" });
    const submit = form.getByRole("button", { name: /Save/ });
    await submit.click();
    assert.equal(advisorySubmissions, 0);
    await page.getByRole("checkbox", { name: /I agree to send/ }).check();
    await submit.click();
    await page.getByRole("heading", { name: /Queued/ }).waitFor();
    advisoryStatus = "COMPLETED";
    await page.getByRole("heading", { name: /Guidance ready/ }).waitFor();
    assert.equal(advisorySubmissions, 1);
    assert.ok(await page.getByRole("button", { name: /Find a vet/ }).isVisible());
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
    const vetOverview = page.getByRole("region", { name: "Care overview" });
    await vetOverview.getByText(/Visit requests/).waitFor();
    assert.equal(await page.getByRole("button", { name: /Veterinary advisory/ }).count(), 0);
    assert.equal(await vetOverview.getByText(/Active animals/).count(), 0);
    await fits();
    if (screenshots) await page.screenshot({ path: join(screenshots, "vet-" + width + ".png"), fullPage: true });
    await click(/My availability/);
    await page.getByText(/· Booked/).waitFor();
    assert.equal(await page.getByRole("button", { name: /Withdraw time/ }).count(), 1);
    await click(/Add visit times/);
    await page.getByLabel(/Bangladesh time/).fill("17:30");
    await page.getByLabel(/Consecutive visits/).selectOption("3");
    await fits();
    await click(/Close form/);
    await click(/Back to visits/);
    await click(/প্রধান পাতা · Home/);
    await click(/Disease alerts/);
    await click(/Issue alert/);
    await page.getByLabel(/Reach/).waitFor();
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
    await click(/Support inbox/);
    await click(/Reply to 12345678/);
    await page.getByRole("textbox", { name: /Reply to the requester/ }).fill("Open Help & support.");
    await page.getByRole("checkbox", { name: /Send this final reply/ }).check();
    await fits();
    await click(/Close form/);
    await page.goto(origin + "/identity/admin");
    await click(/Load organizations and review queue/);
    const organization = page.getByLabel("Organization", { exact: true });
    await organization.selectOption("clinic-one");
    await click(/Load staff/);
    await page.getByRole("heading", { name: "First clinic staff" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Revoke membership" }).isEnabled(), true);
    const draft = page.getByLabel("Invitee email");
    await draft.fill("review@palito.example");
    adminRevision++;
    await page.getByRole("heading", { name: "Updated clinic staff" }).waitFor();
    disconnected = true;
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await page.getByRole("alert").filter({ hasText: "Sync paused" }).waitFor();
    assert.equal(await draft.isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "Create invitation" }).isDisabled(), true);
    disconnected = false;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.getByRole("alert").filter({ hasText: "Sync paused" }).waitFor({ state: "hidden" });
    assert.equal(await draft.inputValue(), "review@palito.example");
    await organization.selectOption("clinic-two");
    assert.equal(await draft.inputValue(), "");
    await page.getByRole("heading", { name: "Staff approval status · Second clinic" }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "Updated clinic staff" }).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Revoke membership" }).count(), 0);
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
