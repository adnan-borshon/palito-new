import { test } from "node:test";
import assert from "node:assert/strict";
import {
  narrate,
  parseVoiceCommand,
  banglaDigits,
  dictatedNumber,
} from "../src/bangla-voice.ts";

test("spoken guidance excludes input values and discloses the sandbox", () => {
  const base = {
    title: "ঋণ",
    notice: "",
    cards: [],
    busy: false,
    actions: [],
    disclosure: "sandbox",
  };
  assert.match(narrate({ ...base, form: null }), /পরীক্ষামূলক/);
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
});

test("missing optional API copy cannot interrupt the rest of the readback", () => {
  const text = narrate({
    title: "খামার", notice: "", busy: false, form: null, actions: [],
    cards: [{ id: "farm", title: "ফার্ম", actions: [], lines: [undefined as unknown as string, "ঢাকা"] }],
  });
  assert.match(text, /ঢাকা/);
  assert.doesNotMatch(text, /undefined/);
});

test("Bangla voice navigation handles punctuation without interpreting save commands", () => {
  assert.equal(parseVoiceCommand("আমার গরুগুলো   দেখাও।"), "animals");
  assert.equal(parseVoiceCommand("নতুন বাছুর যোগ করো"), "calf");
  assert.equal(parseVoiceCommand("কোন গরুর টিকা বাকি আছে?"), "vaccines");
  assert.equal(
    parseVoiceCommand("নতুন বাছুর যোগ করো এবং সংরক্ষণ করো"),
    undefined,
  );
  assert.equal(parseVoiceCommand("টাকা পাঠাও"), undefined);
  assert.equal(dictatedNumber(banglaDigits("12.45")), "12.45");
  assert.equal(dictatedNumber("৩ বা ৪"), undefined);
});
