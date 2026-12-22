import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const source = readFileSync(
  new URL("../src-tauri/src/antigravity-reader.js", import.meta.url),
  "utf8",
);
function page({
  text = "",
  email = "test@example.org",
  host = "https://antigravity.google.com",
  tab = "Usage",
  settings = false,
  chat = false,
} = {}) {
  const clicks = [];
  function element(innerText, attrs = {}) {
    return {
      innerText,
      getAttribute: (k) => attrs[k],
      getClientRects: () => [{}],
      closest: (sel) => (sel.startsWith("aside") ? {} : null),
      matches: () => true,
      querySelector: () => (chat ? {} : null),
      querySelectorAll: () => [],
      click: () => clicks.push(innerText),
    };
  }
  const panel = element(text);
  const usage = element(tab, { "aria-selected": "true" });
  const account = element("Account");
  const open = element("Settings");
  const who = element("Profile", { "aria-label": "Google Account " + email });
  const document = {
    querySelectorAll(sel) {
      if (sel.startsWith("button,"))
        return settings ? [open] : [account, usage];
      if (sel.startsWith('[role="dialog"]')) return settings ? [] : [panel];
      if (sel.startsWith('[aria-label*="Google Account"'))
        return email ? [who] : [];
      return [];
    },
  };
  const window = {};
  window.top = window;
  runInNewContext(source, {
    window,
    document,
    location: { origin: host, pathname: "/" },
  });
  const read = (nav = true) =>
    JSON.parse(JSON.stringify(window.__quotaPilotAG(nav)));
  return { read, clicks, window };
}
test("Antigravity displays explicit remaining values by model, including zero", () => {
  const { read } = page({
    text: "Usage\nGemini Pro\n5-hour limit\n75% remaining\nResets in 2h 12m\nWeekly limit\n20% used\nClaude / GPT\nWeekly\n0% left",
  });
  const { pools, email } = read();
  assert.equal(email, "test@example.org");
  assert.deepEqual(
    pools.map((p) => [p.name, p.limits.map((l) => [l.label, l.remaining])]),
    [
      [
        "Gemini Pro",
        [
          ["5h", 75],
          ["周", 80],
        ],
      ],
      ["Claude / GPT", [["周", 0]]],
    ],
  );
  assert.ok(Math.abs(pools[0].limits[0].reset - Date.now() / 1000 - 7920) < 2);
});
test("Chinese quota labels, weekly-only, repeated labels and ambiguous percents", () => {
  const { read } = page({
    tab: "模型",
    text: "模型\nGemini\n5 小时 已用 33.5%\n每周 剩余 10％\n2小时10分钟后重置\nClaude\n本周 已使用 1%\nGPT\n每周 23%\n5h 62% remaining\n5h 20% remaining",
  });
  const { pools } = read();
  assert.deepEqual(
    pools.map((p) => p.limits.map((l) => l.remaining)),
    [[66.5, 10], [99]],
  );
  assert.ok(Math.abs(pools[0].limits[1].reset - Date.now() / 1000 - 7800) < 2);
});
test("Antigravity ignores ambiguous, billing and chat content", () => {
  for (const text of [
    "Usage\nWeekly Limit 44%",
    "5-hour 101% remaining",
    "Weekly 10% remaining 90% used",
    "Weekly 33% used and remaining",
    "Weekly\nCredits\n13% remaining",
  ]) {
    assert.deepEqual(page({ text }).read().pools, []);
  }
  assert.deepEqual(
    page({ text: "Weekly 88% remaining", chat: true }).read().pools,
    [],
  );
  assert.equal(
    page({ host: "https://example.com" }).window.__quotaPilotAG,
    undefined,
  );
});
test("opening a workspace never navigates it, probes limit navigation and require a visible identity", () => {
  const { read, clicks } = page({ settings: true, email: "" });
  assert.deepEqual(read(false), { email: null, pools: [] });
  assert.deepEqual(clicks, []);
  read();
  read();
  assert.deepEqual(clicks, ["Settings"]);
  const probe = page({ text: "Usage\n5h 60% left", email: "" });
  assert.equal(probe.read().email, null);
  assert.deepEqual(probe.clicks, ["Account"]);
});

test("A settings pane with conflicting account addresses is never attributed", () => {
  const { read } = page({
    text: "Account\nother@example.com\nUsage\nWeekly 99% left",
  });
  assert.deepEqual(read(), { email: null, pools: [], ambiguous: true });
});
