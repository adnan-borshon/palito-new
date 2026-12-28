import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { Browser, Page } from "playwright";
export interface BrowserVet {
  email: string;
  password: string;
}
export async function careBrowserJourney(
  farmer: Page,
  browser: Browser,
  vet: BrowserVet,
  farmerToken: string,
) {
  const load = async (page: Page, heading = /Farmer dashboard/) => {
    await page.bringToFront();
    await page.goto("http://localhost:3000/care");
    await page.getByRole("heading", { name: heading }).waitFor();
  };
  await farmer.bringToFront();
  await farmer.getByRole("button", { name: /Profile & language/ }).click();
  const name = farmer.getByLabel(/Display name/);
  await name.fill("Unsaved browser draft");
  const profileUrl = "http://127.0.0.1:4000/api/v1/me";
  const headers = { Authorization: `Bearer ${farmerToken}` };
  const initial = await (await fetch(profileUrl, { headers })).json();
  const remoteEdit = await fetch(profileUrl, {
    method: "PATCH", headers: { ...headers, "If-Match": initial.profileTag,
      "Idempotency-Key": randomUUID(), "Content-Type": "application/json" },
    body: JSON.stringify({ displayName: "Updated on phone", locale: "en" }),
  });
  assert.equal(remoteEdit.status, 200);
  const reload = farmer.getByRole("button", { name: /Discard draft and reload/ });
  await reload.waitFor({ timeout: 6000 });
  assert.equal(await name.inputValue(), "Unsaved browser draft");
  assert.ok(await name.isDisabled());
  await reload.click();
  await farmer.getByRole("button", { name: /Save profile/ }).waitFor();
  assert.equal(await name.inputValue(), "Updated on phone");
  const preference = farmer.getByLabel(/Preferred language/);
  assert.equal(await preference.inputValue(), "en");
  await name.fill("Browser farmer");
  await preference.selectOption("bn");
  await farmer.getByRole("button", { name: /Save profile/ }).click();
  await farmer.getByText(/Profile saved/).waitFor();
  const restored = await (await fetch(profileUrl, { headers })).json();
  assert.equal(restored.displayName, "Browser farmer");
  assert.equal(restored.locale, "bn");
  await farmer.getByRole("link", { name: /Inbox & support/ }).click();
  await farmer.getByRole("button", { name: /Unread only/ }).click();
  await farmer.getByRole("button", { name: /All messages/ }).waitFor();
  assert.equal(await farmer.getByRole("button", { name: /Add farm/ }).count(), 0);
  await farmer.getByRole("button", { name: /Notification preferences/ }).click();
  await farmer.getByRole("checkbox", { name: /In-app notifications/ }).waitFor();
  await farmer.getByRole("button", { name: /Close form/ }).click();
  await farmer.getByRole("button", { name: /Help & support/ }).click();
  await farmer.getByRole("button", { name: /Request help/ }).click();
  const question = "How do I change my notification preferences?";
  await farmer.getByRole("textbox", { name: /Describe the issue/ }).fill(question);
  await farmer.getByRole("checkbox", { name: /Share with Palito administrators/ }).check();
  await farmer.getByRole("button", { name: "সংরক্ষণ · Save", exact: true }).click();
  await farmer.getByText(question, { exact: true }).waitFor();
  await load(farmer);
  await farmer.getByRole("button", { name: /Help & support/ }).click();
  await farmer.getByText(question, { exact: true }).waitFor();
  await farmer.getByRole("button", { name: /Back to workspace/ }).click();
  await farmer
    .getByRole("button", { name: "খামার যোগ · Add farm", exact: true })
    .click();
  for (const [label, value] of [
    ["খামারের নাম · Farm name", "Browser M4 farm"],
    ["জেলা · District", "Dhaka"],
    ["ঠিকানা · Address", "Synthetic browser private address"],
    ["জমি · Area (acres)", "1.5"],
  ])
    await farmer.getByLabel(label!, { exact: true }).fill(value!);
  await farmer
    .getByRole("button", { name: "সংরক্ষণ · Save", exact: true })
    .click();
  await farmer
    .getByRole("heading", { name: "Browser M4 farm", exact: true })
    .waitFor();
  await farmer
    .getByRole("button", { name: "পশু নিবন্ধন · Register animal", exact: true })
    .click();
  for (const [label, value] of [
    ["পশুর নাম · Animal name", "Browser M4 animal"],
    ["জাত · Breed", "Synthetic"],
    ["জন্ম · Birth date (YYYY-MM-DD)", "2020-01-01"],
    ["ওজন · Weight (kg)", "200"],
    ["Estimate (poisha; 100 = BDT 1)", "1000000"],
    ["Tag (optional; generated if blank)", "BROWSER-M4"],
  ])
    await farmer.getByLabel(label!, { exact: true }).fill(value!);
  await farmer
    .getByRole("button", { name: "সংরক্ষণ · Save", exact: true })
    .click();
  await farmer
    .getByRole("heading", {
      name: "Browser M4 animal · BROWSER-M4",
      exact: true,
    })
    .waitFor();
  // Use the native client's bearer-token auth path against the same backend
  // that accepted the web client's cookie-authenticated animal registration.
  const api = "http://127.0.0.1:4000/api/v1";
  const bearer = { Authorization: `Bearer ${farmerToken}` };
  const animals = await fetch(`${api}/animals`, { headers: bearer });
  assert.equal(animals.status, 200);
  const animal = (await animals.json()).items.find(
    (row: { tag: string }) => row.tag === "BROWSER-M4",
  );
  assert.ok(animal);
  const updated = await fetch(`${api}/animals/${animal.id}`, {
    method: "PATCH",
    headers: {
      ...bearer,
      "Content-Type": "application/json",
      "If-Match": String(animal.version),
      "Idempotency-Key": randomUUID(),
    },
    body: JSON.stringify({
      name: "Browser M4 animal synced",
      breed: animal.breed,
      weightKg: animal.weightKg,
      estimateMinor: animal.estimateMinor,
    }),
  });
  assert.equal(updated.status, 200);
  // An active browser must see the bearer-authenticated edit without reload or focus events.
  await farmer.getByRole("heading", { name: "Browser M4 animal synced · BROWSER-M4", exact: true }).waitFor({ timeout: 5_000 });
  await farmer.getByRole("button", { name: "খামার ও পশু · Farms & animals", exact: true }).click();
  await farmer.getByRole("heading", { name: "Browser M4 animal synced · BROWSER-M4", exact: true }).waitFor();
  const context = await browser.newContext();
  const doctor = await context.newPage();
  try {
    await doctor.goto("http://localhost:3000/identity/staff");
    await doctor.getByLabel("Email", { exact: true }).fill(vet.email);
    await doctor.getByLabel("Password", { exact: true }).fill(vet.password);
    const challenge = doctor.waitForResponse(
      (r) => r.url().includes("mfaSignIn:start") && r.status() === 200,
    );
    await doctor.getByRole("button", { name: "Sign in", exact: true }).click();
    const info = await (await challenge).json();
    const codes = await (
      await fetch(
        `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/demo-palito/verificationCodes`,
      )
    ).json();
    const code = codes.verificationCodes.find(
      (v: { sessionInfo: string }) =>
        v.sessionInfo === info.phoneResponseInfo.sessionInfo,
    ).code;
    await doctor.getByLabel("SMS code", { exact: true }).fill(code);
    await doctor
      .getByRole("button", { name: "Verify MFA code", exact: true })
      .click();
    await doctor
      .getByText(
        "MFA verified. Accept your invitation or open your staff session.",
        { exact: true },
      )
      .waitFor();
    await doctor
      .getByRole("button", { name: "Open staff session", exact: true })
      .click();
    await doctor
      .getByText("স্বাগতম · Welcome, Synthetic care vet", { exact: true })
      .waitFor();
    await load(doctor, /Vet dashboard/);
    await doctor
      .getByRole("button", {
        name: "আমার সময়সূচি · My availability",
        exact: true,
      })
      .click();
    await doctor.getByRole("button", { name: /Add visit times/ }).click();
    const localTime = new Date(Math.ceil((Date.now() + 180000) / 60000) * 60000 + 6 * 3600000).toISOString();
    await doctor.getByLabel(/Date \(YYYY-MM-DD\)/).fill(localTime.slice(0, 10));
    await doctor.getByLabel(/Bangladesh time/).fill(localTime.slice(11, 16));
    await doctor.getByRole("checkbox", { name: /Publish these times/ }).check();
    await doctor
      .getByRole("button", { name: "সংরক্ষণ · Save", exact: true })
      .click();
    await doctor.getByText("সংরক্ষিত · Saved", { exact: true }).waitFor();
    await doctor.getByText("খালি · Open", { exact: true }).waitFor();
    await doctor.getByRole("button", { name: "Back to visits" }).click();
    await load(farmer);
    await farmer
      .getByRole("button", { name: "পশু চিকিৎসক · Find a vet", exact: true })
      .click();
    const vetCard = farmer.getByRole("article").filter({
      has: farmer.getByRole("heading", {
        name: "Synthetic care vet",
        exact: true,
      }),
    });
    await vetCard
      .getByRole("button", { name: "Available times", exact: true })
      .click();
    await farmer
      .getByRole("button", { name: "Book this time", exact: true })
      .click();
    await farmer
      .getByLabel("কারণ · Reason", { exact: true })
      .fill("Synthetic browser care request");
    await farmer.getByRole("checkbox").check();
    await farmer
      .getByRole("button", { name: "সংরক্ষণ · Save", exact: true })
      .click();
    const appointmentName = "ভিজিট · Appointment · Browser M4 animal synced · BROWSER-M4";
    const booked = farmer.getByRole("article").filter({
      has: farmer.getByRole("heading", { name: appointmentName, exact: true }),
    });
    await booked.getByText("REQUESTED", { exact: true }).waitFor();
    await load(doctor, /Vet dashboard/);
    await doctor
      .getByRole("button", { name: "Accept appointment", exact: true })
      .click();
    await doctor
      .getByLabel("সিদ্ধান্তের কারণ · Decision note", { exact: true })
      .fill("Synthetic accepted");
    await doctor.getByRole("checkbox", { name: /Confirm this decision/ }).check();
    await doctor
      .getByRole("button", { name: "সংরক্ষণ · Save", exact: true })
      .click();
    await doctor
      .getByRole("button", { name: "Start consultation", exact: true })
      .click();
    await doctor
      .getByRole("button", {
        name: "Sign consultation & prescription",
        exact: true,
      })
      .click();
    for (const [label, value] of [
      ["Clinical finding", "Synthetic browser finding"],
      ["Advice", "Synthetic browser advice"],
      [
        "Follow-up UTC (optional, e.g. 2030-01-01T10:00:00Z)",
        new Date(Date.now() + 86400000).toISOString(),
      ],
      ["Medicine 1 name", "Synthetic test item"],
      ["Medicine 1 dose", "Synthetic test dose"],
      ["Medicine 1 frequency", "Synthetic test frequency"],
      ["Medicine 1 days", "1"],
    ])
      await doctor.getByLabel(label!, { exact: true }).fill(value!);
    await doctor
      .getByRole("button", { name: "সংরক্ষণ · Save", exact: true })
      .click();
    await doctor
      .getByText("Synthetic browser advice", { exact: true })
      .waitFor();
    await load(farmer);
    await farmer
      .getByRole("heading", { name: "পরবর্তী চিকিৎসা · Follow-up · Browser M4 animal synced · BROWSER-M4", exact: true })
      .waitFor();
    await farmer.getByRole("button", { name: "প্রেসক্রিপশন · Prescriptions", exact: true }).click();
    await farmer.getByRole("button", { name: "প্রেসক্রিপশন দেখুন · View signed prescription", exact: true }).click();
    await farmer.getByText("Synthetic browser advice", { exact: true }).waitFor();
    const prescriptions = await fetch(`${api}/prescriptions`, { headers: bearer });
    assert.equal(prescriptions.status, 200);
    assert.ok((await prescriptions.json()).items.some(
      (row: { animalTag: string }) => row.animalTag === "BROWSER-M4",
    ));
    await farmer.getByRole("button", { name: "খামার ও পশু · Farms & animals", exact: true }).click();
    await farmer.getByRole("button", { name: "পাসপোর্ট · Passport", exact: true }).click();
    const png = await sharp({
      create: { width: 2, height: 2, channels: 3, background: "#447744" },
    })
      .png()
      .toBuffer();
    await farmer
      .getByLabel("পশুর ছবি · Upload animal photo (PNG / JPEG, up to 1 MiB)", {
        exact: true,
      })
      .setInputFiles({
        name: "synthetic.png",
        mimeType: "image/png",
        buffer: png,
      });
    await farmer
      .getByRole("button", { name: "View private image", exact: true })
      .waitFor();
    await farmer
      .getByRole("button", { name: "View private image", exact: true })
      .click();
    await farmer
      .getByAltText("Authorized private animal image", { exact: true })
      .waitFor();
    await farmer.getByRole("button", { name: "Close image", exact: true }).click();
    const photoBefore = (await (await fetch(`${api}/animals/${animal.id}/passport`, { headers: bearer })).json()).animal.photoFileId;
    assert.ok(photoBefore);
    await farmer.getByLabel("Upload clinical evidence (PNG / JPEG, up to 1 MiB)", { exact: true }).setInputFiles({
      name: "evidence.png", mimeType: "image/png", buffer: png,
    });
    await farmer.getByRole("heading", { name: "clinical-evidence", exact: true }).waitFor();
    const photoAfter = (await (await fetch(`${api}/animals/${animal.id}/passport`, { headers: bearer })).json()).animal.photoFileId;
    assert.equal(photoAfter, photoBefore);
    await farmer.goto("http://localhost:3000/finance");
    await farmer.getByRole("button", { name: /Check collateral & quote/ }).click();
    await farmer.getByRole("button", { name: "Request a bank valuation" }).click();
    const bankForm = farmer.locator("form").filter({ hasText: "Request a valuation" });
    await bankForm.getByLabel("ব্যাংক · Bank").selectOption({ label: "Sample bank" });
    await bankForm.getByRole("checkbox").check();
    await bankForm.getByRole("button", { name: /Submit/ }).click();
    await farmer.getByRole("button", { name: "Withdraw request" }).waitFor();
    await farmer.getByRole("button", { name: "Back to loans" }).click();
    await farmer.getByRole("button", { name: /Insurance & claims/ }).click();
    await farmer.getByRole("button", { name: /Apply for policy/ }).click();
    await farmer.getByRole("button", { name: "Choose this animal" }).click();
    const form = farmer.locator("form").filter({ hasText: "Apply for insurance" });
    await form.getByRole("heading", { name: /Browser M4 animal synced · BROWSER-M4/ }).waitFor();
    assert.doesNotMatch(await form.innerText(), /UUID/);
    await form.getByLabel("বীমা প্রতিষ্ঠান · Insurer").selectOption({ label: "Sample insurer" });
    await form.getByLabel("Coverage amount in poisha").fill("6000000");
    await form.getByLabel("Premium amount in poisha").fill("200000");
    const attachment = form.getByLabel("Optional private evidence");
    const evidenceId = await attachment.getByRole("option", { name: /Clinical evidence/ }).getAttribute("value");
    assert.ok(evidenceId);
    await attachment.selectOption(evidenceId);
    const consent = form.getByRole("checkbox");
    assert.equal(await consent.isChecked(), false);
    assert.equal(await form.evaluate(node => (node as HTMLFormElement).checkValidity()), false);
    await consent.check();
    const createdPolicy = farmer.waitForResponse(r => r.url().endsWith("/api/v1/policies") && r.request().method() === "POST");
    await form.getByRole("button", { name: /Submit/ }).click();
    const response = await createdPolicy;
    assert.equal(response.ok(), true);
    const policy = await response.json();
    assert.equal(policy.evidenceFileId, evidenceId);
    assert.equal(policy.animalId, animal.id);
    await farmer.getByRole("heading", { name: /Policy v1 · SUBMITTED/ }).waitFor();
    await load(farmer);
    await farmer
      .getByRole("button", { name: "Withdraw vet access", exact: true })
      .click();
    await farmer.getByRole("checkbox").check();
    await farmer
      .getByRole("button", { name: "সংরক্ষণ · Save", exact: true })
      .click();
    await farmer.getByText("সংরক্ষিত · Saved", { exact: true }).waitFor();
    await farmer.getByText(/Vet access for this appointment has ended/).waitFor();
    assert.equal(await farmer.getByRole("button", { name: "Withdraw vet access", exact: true }).count(), 0);
    await load(doctor, /Vet dashboard/);
    assert.equal(
      await doctor
        .getByRole("button", { name: "Patient passport", exact: true })
        .count(),
      0,
    );
  } finally {
    await context.close();
  }
}
