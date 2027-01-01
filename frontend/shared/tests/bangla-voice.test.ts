import { test } from "node:test";
import assert from "node:assert/strict";
import {
  narrate,
  narrateEnglish,
  narrateCardForFarmer,
  getFarmerPageVoiceGuide,
  parseVoiceCommand,
  banglaDigits,
  dictatedNumber,
  inferVoiceFieldKind,
  voiceCommandExamples,
} from "../src/bangla-voice.ts";

test("spoken guidance excludes input values and discloses the sandbox", () => {
  const base = {
    title: "ঋণ · Lending",
    notice: "",
    cards: [],
    busy: false,
    actions: [],
    disclosure: "sandbox",
  };
  assert.match(narrate({ ...base, form: null }), /পরীক্ষামূলক/);
  assert.match(narrateEnglish({ ...base, form: null }), /Sandbox mode/);
  assert.doesNotMatch(
    narrate({
      ...base,
      form: {
        id: 1,
        title: "Draft",
        fields: [{ key: "private", value: "never-read", label: "Amount" }],
        submit: async () => {},
      },
    }),
    /never-read/,
  );
  assert.doesNotMatch(
    narrateEnglish({
      ...base,
      form: {
        id: 1,
        title: "Draft",
        fields: [{ key: "private", value: "never-read", label: "Amount" }],
        submit: async () => {},
      },
    }),
    /never-read/,
  );
});

test("missing optional API copy and privateLines stay safe across Bangla and English readback", () => {
  const view = {
    title: "খামার · Farm",
    notice: "",
    busy: false,
    form: null,
    actions: [],
    cards: [
      { id: "farm", title: "ফার্ম · Farm", actions: [], lines: [undefined as unknown as string, "ঢাকা · Dhaka"] },
      { id: "secret", title: "সহায়তা · Support", privateLines: true, actions: [], lines: ["secret-note"] },
    ],
  };
  const text = narrate(view);
  assert.match(text, /ঢাকা/);
  assert.doesNotMatch(text, /undefined/);
  assert.doesNotMatch(text, /secret-note/);

  const en = narrateEnglish(view);
  assert.match(en, /Dhaka/);
  assert.doesNotMatch(en, /undefined/);
  assert.doesNotMatch(en, /secret-note/);
});

test("Bangla and English voice navigation handles fuzzy phrasing without interpreting save commands", () => {
  assert.equal(parseVoiceCommand("আমার গরুগুলো   দেখাও।"), "animals");
  assert.equal(parseVoiceCommand("নতুন বাছুর যোগ করো"), "calf");
  assert.equal(parseVoiceCommand("কোন গরুর টিকা বাকি আছে?"), "vaccines");
  assert.equal(parseVoiceCommand("show my visits please"), "visits");
  assert.equal(parseVoiceCommand("find a vet near me"), "findVet");
  assert.equal(parseVoiceCommand("open pharmacy"), "pharmacy");
  assert.equal(parseVoiceCommand("জরুরি ডাক্তার দরকার"), "urgent");
  assert.equal(
    parseVoiceCommand("নতুন বাছুর যোগ করো এবং সংরক্ষণ করো"),
    undefined,
  );
  assert.equal(parseVoiceCommand("টাকা পাঠাও"), undefined);
  assert.equal(parseVoiceCommand("approve loan and save"), undefined);
  assert.equal(dictatedNumber(banglaDigits("12.45")), "12.45");
  assert.equal(dictatedNumber("৩৫০ কেজি"), "350");
  assert.equal(dictatedNumber("1,250 BDT"), "1250");
  assert.equal(dictatedNumber("পাঁচ"), "5");
  assert.equal(dictatedNumber("৩ বা ৪"), undefined);
  assert.ok(voiceCommandExamples.length >= 10);
});

test("narrateCardForFarmer and getFarmerPageVoiceGuide produce clean farmer audio and skip privateLines", () => {
  const spoken = narrateCardForFarmer({
    title: "ভিজিট · Appointment · Shapla · DH-2401",
    lines: ["ACCEPTED", "ডা. রাইসা রহমান · Dr. Raisa Rahman", "Balance: BDT 15000.00"],
  });
  assert.ok(spoken);
  assert.match(spoken.bn, /ভিজিট/);
  assert.match(spoken.bn, /১৫০০০/);
  assert.ok(!spoken.bn.includes("Appointment"));
  assert.ok(!spoken.bn.includes("Dr. Raisa Rahman"));
  assert.match(spoken.en, /Shapla/);
  assert.ok(!spoken.en.includes("ডা. রাইসা রহমান"));

  const walletSpoken = narrateCardForFarmer({
    title: "স্যান্ডবক্স ওয়ালেট · Sandbox ledger balance: BDT 15000.00",
    lines: ["Account: USER_WALLET:00000000-0000-4000-8000-000000000001 · Withdrawable: No"],
  });
  assert.ok(walletSpoken);
  assert.match(walletSpoken.bn, /১৫০০০/);
  assert.match(walletSpoken.bn, /টাকা/);
  assert.ok(!walletSpoken.bn.includes("Sandbox"));

  assert.equal(
    narrateCardForFarmer({
      title: "উত্তর এসেছে · Answered",
      privateLines: true,
      lines: ["Private support text"],
    }),
    null,
  );

  const guide = getFarmerPageVoiceGuide("inbox");
  assert.match(guide.bn, /স্পিকার আইকনে/);
  assert.match(guide.en, /speaker icon/i);

  const walletGuide = getFarmerPageVoiceGuide("finance:wallet");
  assert.match(walletGuide.bn, /ওয়ালেট/);
  assert.match(walletGuide.en, /Palito Wallet/i);

  const loansGuide = getFarmerPageVoiceGuide("finance:loans");
  assert.match(loansGuide.bn, /কৃষি ঋণ/);
  assert.match(loansGuide.en, /loan/i);
});

test("inferVoiceFieldKind and upgraded dictatedNumber handle farm fields, fractions, thousands, and lakhs", () => {
  assert.equal(
    inferVoiceFieldKind("name", { label: "খামারের নাম · Farm name" }),
    "farm_name",
  );
  assert.equal(
    inferVoiceFieldKind("name", { label: "পশুর নাম · Animal name" }),
    "animal_name",
  );
  assert.equal(inferVoiceFieldKind("district"), "district");
  assert.equal(inferVoiceFieldKind("address"), "address");
  assert.equal(inferVoiceFieldKind("shippingAddress"), "address");
  assert.equal(inferVoiceFieldKind("breed"), "breed");
  assert.equal(inferVoiceFieldKind("areaAcres", { numeric: true }), "numeric");
  assert.equal(inferVoiceFieldKind("weightKg", { numeric: true }), "numeric");
  assert.equal(
    inferVoiceFieldKind("estimateMinor", { isCurrency: true }),
    "currency_bdt",
  );
  assert.equal(inferVoiceFieldKind("observations"), "symptoms");
  assert.equal(inferVoiceFieldKind("reason"), "symptoms");
  assert.equal(inferVoiceFieldKind("title"), "text");

  assert.equal(dictatedNumber("দেড় একর"), "1.5");
  assert.equal(dictatedNumber("আড়াই একর"), "2.5");
  assert.equal(dictatedNumber("সাড়ে তিন একর"), "3.5");
  assert.equal(dictatedNumber("সাড়ে ৩"), "3.5");
  assert.equal(dictatedNumber("তিনশো বিশ কেজি"), "320");
  assert.equal(dictatedNumber("পঞ্চাশ হাজার টাকা"), "50000");
  assert.equal(dictatedNumber("দুই লাখ টাকা"), "200000");
  assert.equal(dictatedNumber("দেড় লাখ"), "150000");
  assert.equal(dictatedNumber("এক লাখ পঞ্চাশ হাজার"), "150000");
  assert.equal(dictatedNumber("সাড়ে ২ হাজার"), "2500");
  assert.equal(dictatedNumber("৩ বা ৪"), undefined);
  assert.equal(dictatedNumber("আমার ওজন ৩২০"), undefined);
});
