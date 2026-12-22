// Run against a local Next production build. All API traffic stays inside Playwright.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { strict as assert } from "node:assert";
const cwd = new URL("../../frontend/web/", import.meta.url);
const next = createRequire(new URL("package.json", cwd)).resolve(
  "next/dist/bin/next",
);
const origin = "http://127.0.0.1:3198";
const server = spawn(
  process.execPath,
  [next, "start", "-H", "127.0.0.1", "-p", "3198"],
  { cwd, windowsHide: true, stdio: "inherit" },
);
let browser;
try {
  for (let i = 0; i < 90; i++) {
    if (server.exitCode !== null) throw Error("Next failed to start");
    if (
      await fetch(origin + "/pilot-demo").then(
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
  });
  for (const width of [375, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let vet = false;
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/v1/")) return route.continue();
      if (route.request().method() !== "GET") {
        errors.push("Unexpected write");
        return route.abort();
      }
      if (process.env.DEBUG_PILOT) console.log(url.pathname);
      const fixtures = {
        "/me": {
          userId: vet ? "vet" : "owner",
          memberships: vet ? [{ role: "VET", organizationId: "org" }] : [],
          features: {
            voice: true,
            alerts: true,
            vaccines: true,
            calves: true,
            partnerships: true,
          },
        },
        "/farms": { items: [{ id: "farm", name: "Sample", district: "Dhaka", address: "Synthetic farm", areaAcres: "1.0", version: 1 }], nextCursor: null },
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
    const fits = async () =>
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        "Overflow at " + width + " " + page.url(),
      );
    await page.goto(origin + "/pilot-demo");
    for (const tab of [
      /Calf passport/,
      /Vaccine card/,
      /Disease alerts/,
      /Partnerships/,
    ]) {
      await click(tab);
      const action = page.locator("article button");
      const before = await action.textContent();
      await action.click();
      assert.notEqual(await action.textContent(), before);
      await click(/আবার শুনুন/);
      await fits();
    }
    assert.ok(
      await page.evaluate(
        () => window.readback.filter((t) => /[অ-হ]/.test(t)).length >= 4,
      ),
    );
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
    await page.evaluate(()=>{window.nextPhrase="আমার নতুন বিজ্ঞপ্তিগুলো পড়ে শোনাও"});
    await click(/নির্দেশ বলুন/);
    await page.waitForFunction(()=>window.readback.some(line=>line.includes("পরীক্ষামূলক বিজ্ঞপ্তি")));
    await care();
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
    vet = true;
    await care();
    await click(/Disease alerts/);
    await click(/Issue alert/);
    await page.getByLabel(/Reach/).waitFor();
    await fits();
    assert.deepEqual(errors, []);
    await page.close();
    console.log("Passed preview, speech mock, farmer and vet at width", width);
  }
} finally {
  await browser?.close();
  server.kill();
}
