import { afterEach, describe, expect, test } from "@jest/globals";
import { careInitialView, type CareView } from "@palito/shared/care";
import {
  clearMobileSessionToken,
  resetMobileSessionMemoryForTests,
  saveMobileSessionToken,
} from "../lib/mobile-session";
import {
  clearMobileViewCache,
  readCachedCareView,
  writeCachedCareView,
} from "../lib/mobile-view-cache";

afterEach(() => {
  clearMobileViewCache();
  resetMobileSessionMemoryForTests();
});

describe("mobile-view-cache", () => {
  const sampleView: CareView = {
    ...careInitialView(false),
    profile: { userId: "farmer-1", displayName: "Karim", locale: "bn", memberships: [] },
    title: "খামারি ড্যাশবোর্ড · Farmer dashboard",
    busy: true,
    notice: "Temporary notice",
    cards: [{ id: "f1", title: "Shapla Farm", lines: ["Dhaka"], actions: [] }],
  };

  test("returns cached view scoped by userId and locale without busy or notice flags", () => {
    writeCachedCareView("farmer-1", "bn", "care:home", sampleView);
    const hit = readCachedCareView("farmer-1", "bn", "care:home");
    expect(hit).not.toBeNull();
    expect(hit?.cards).toHaveLength(1);
    expect(hit?.busy).toBe(false);
    expect(hit?.notice).toBe("");

    // Different user or locale never gets another account's view
    expect(readCachedCareView("farmer-2", "bn", "care:home")).toBeNull();
    expect(readCachedCareView("farmer-1", "en", "care:home")).toBeNull();
  });

  test("purges all cached views immediately when the session token changes or clears", async () => {
    writeCachedCareView("farmer-1", "bn", "care:home", sampleView);
    expect(readCachedCareView("farmer-1", "bn", "care:home")).not.toBeNull();

    await saveMobileSessionToken("new-token");
    expect(readCachedCareView("farmer-1", "bn", "care:home")).toBeNull();

    writeCachedCareView("farmer-1", "bn", "care:home", sampleView);
    await clearMobileSessionToken();
    expect(readCachedCareView("farmer-1", "bn", "care:home")).toBeNull();
  });
});
