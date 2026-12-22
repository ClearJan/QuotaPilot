import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const reader = readFileSync(
  new URL("../src-tauri/src/gemini-reader.js", import.meta.url),
  "utf8",
);
function page(
  innerText = "",
  pathname = "/usage",
  origin = "https://gemini.google.com",
  payload = "",
) {
  const url =
    origin + "/_/BardChatUi/graphql/schemas/GEMINI_WEB_GRAPHQL/executeQuery";
  class XHR {}
  const w = {
    XMLHttpRequest: XHR,
    URL,
    location: { origin, pathname, href: origin + pathname },
    fetch: async () => ({ url, clone: () => ({ text: async () => payload }) }),
    document: {
      body: { innerText },
      querySelectorAll: () => [
        {
          getAttribute: (k) =>
            k === "aria-label" ? "Google 账号 (alice@example.com)" : null,
        },
      ],
    },
  };
  w.top = w.window = w;
  runInNewContext(reader, w);
  return w;
}
test("localized text and identity with correct percentages", () => {
  const r = page(
    "Google AI Pro\n当前用量\n已使用 43%\n每周限额\n剩余 92%",
  ).__quotaPilotSummary();
  assert.equal(r.email, "alice@example.com");
  assert.equal(r.plan, "AI Pro");
  assert.equal(r.limits[0].remaining, 57);
  assert.equal(r.limits[1].remaining, 92);
});
test("does not turn unlabeled percentages, pricing or chat content into quota", () => {
  for (const s of [
    "Weekly usage\n42%",
    "Weekly\nSave 50% on upgrades",
    "5 小时\n已用 160%",
    "已用 25%",
  ]) {
    assert.equal(page(s).__quotaPilotSummary().limits.length, 0);
  }
  assert.equal(
    page("Weekly 85% used", "/app").__quotaPilotSummary().limits.length,
    0,
  );
  assert.equal(
    page("", "/usage", "https://accounts.google.com").__quotaPilotSummary,
    undefined,
  );
});
test("read only Gemini usage responses with XSSI, incremental chunks and nested timestamps", async () => {
  const payload =
    ")]}'\n{}\n" +
    JSON.stringify({
      data: {
        getUsageInfo: {
          pools: [
            {
              kind: "GXU_WEEKLY",
              usedFraction: 1,
              windowRefreshesAt: { seconds: 1900000000 },
            },
            {
              kind: "FIVE_HOURLY",
              gxu: { percentageUsed: 0.25, resetTime: 1900000000000 },
            },
          ],
        },
      },
    });
  const w = page(
    "每周 剩余 30%",
    "/u/0/usage",
    "https://gemini.google.com",
    payload,
  );
  await w.fetch();
  const result = w.__quotaPilotSummary().limits;
  assert.equal(result.length, 2);
  assert.equal(result.find((l) => l.label === "周").remaining, 0);
  assert.equal(result.find((l) => l.label === "5h").remaining, 75);
  assert.ok(result.every((l) => l.reset === 1900000000));
});
test("no stale usage outside usage view, ignore extra-usage data", async () => {
  const body = JSON.stringify({
    if_extra_usage_enabled: {
      getUsageInfo: { pools: [{ kind: "WEEKLY", usedFraction: 0.3 }] },
    },
  });
  const w = page(
    "5 hours\n9% left",
    "/usage",
    "https://gemini.google.com",
    body,
  );
  await w.fetch();
  assert.equal(w.__quotaPilotSummary().limits.length, 1);
  w.location.pathname = "/app";
  assert.equal(w.__quotaPilotSummary().limits.length, 0);
});
