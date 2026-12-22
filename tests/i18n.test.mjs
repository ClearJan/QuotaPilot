import test from "node:test";
import assert from "node:assert/strict";
import {
  currentPreference,
  language,
  message,
  preference,
  resolveLanguage,
  setLanguage,
  setSelfCheck,
  t,
} from "../src/i18n.ts";
import {
  age,
  duration,
  identity,
  label,
  primary,
  reset,
  sample,
  time,
  value,
} from "../src/domain.ts";
import { accountsFor } from "../src/accounts.ts";
import { dayLabel } from "../src/schedule.ts";

test("language follows the system unless a supported locale is chosen", () => {
  assert.equal(resolveLanguage("system", "zh-Hans-CN"), "zh");
  assert.equal(resolveLanguage("system", "zh-TW"), "zh");
  assert.equal(resolveLanguage("system", "fr-FR"), "en");
  assert.equal(resolveLanguage("en", "zh-CN"), "en");
  assert.equal(resolveLanguage("zh", "en-GB"), "zh");
  assert.equal(preference(null), "system");
  assert.equal(preference("unknown"), "system");
});

test("self-check uses Chinese without replacing a saved language", (ctx) => {
  ctx.after(() => {
    setSelfCheck(false);
    setLanguage("system");
  });
  setLanguage("en");
  assert.equal(t("设置"), "Settings");
  setSelfCheck(true);
  assert.equal(language(), "zh");
  assert.equal(t("设置"), "设置");
  setLanguage("zh");
  setSelfCheck(false);
  assert.equal(currentPreference(), "en");
  assert.equal(language(), "en");
});

test("localized labels never determine the selected action or alter user names", (ctx) => {
  ctx.after(() => setLanguage("system"));
  const d = sample();
  const actions = d.accounts.map((a) => primary(a, d)[0]);
  setLanguage("en");
  assert.deepEqual(
    d.accounts.map((a) => primary(a, d)[0]),
    actions,
  );
  const [work, agy, codex] = d.accounts;
  assert.equal(identity(work, d), "Work");
  assert.equal(
    accountsFor(d, work.synced, undefined, "development")[0].id,
    agy.id,
  );
  const custom = { ...work, sampleName: false };
  assert.equal(identity(custom, d), "工作主号");
  assert.deepEqual(primary(codex, d), ["restart", "Restart"]);
  codex.error = "请先登录 Codex";
  assert.equal(primary(codex, d)[0], "login");
  assert.equal(message(codex.error), "Sign in to Codex first");
  assert.equal(codex.error, "请先登录 Codex");
  assert.equal(
    message("provider-specific message"),
    "provider-specific message",
  );
  d.settings.privacy = true;
  assert.equal(identity(work, d), "Gemini · 01");
  assert.equal(accountsFor(d, work.synced, undefined, "development").length, 0);
});

test("quota units, reset dates, and elapsed times use the active language", (ctx) => {
  ctx.after(() => setLanguage("system"));
  const now = new Date(2026, 11, 30, 12).getTime() / 1000;
  const l = { label: "周", unit: "次", remaining: 1, reset: now + 5400 };
  setLanguage("en");
  assert.equal(value(l), "1 use");
  assert.equal(value({ ...l, remaining: 0 }), "0 uses");
  assert.equal(value({ ...l, remaining: 0.3, unit: "%" }), "<1%");
  assert.equal(label(l.label), "Weekly");
  assert.equal(reset(l, now), "In 1h 30m");
  assert.equal(dayLabel(now, now), "Today");
  assert.equal(dayLabel(now + 86400, now), "Tomorrow");
  assert.equal(dayLabel(now + 172800, now), "Jan 1, 2027");
  assert.equal(time(null), "Never synced");
  assert.equal(age(now, now), "just now");
  assert.equal(duration(0), "Soon");
  setLanguage("zh");
  assert.equal(value(l), "1次");
  assert.equal(label(l.label), "本周");
  assert.equal(reset(l, now), "1 小时 30 分钟后重置");
  assert.equal(dayLabel(now, now), "今天");
  assert.equal(time(null), "尚未同步");
  assert.equal(age(now, now), "刚刚");
  assert.equal(duration(0), "即将");
});

test("preview overrides are temporary and storage updates reach the tray", async (ctx) => {
  const stored = new Map([["quotapilot.language", "zh"]]);
  const mock = Object.assign(new EventTarget(), {
    location: { search: "?lang=en" },
    navigator: { language: "zh-CN" },
    localStorage: {
      getItem: (key) => stored.get(key),
      setItem: (key, val) => stored.set(key, val),
    },
  });
  globalThis.window = mock;
  ctx.after(() => {
    delete globalThis.window;
  });
  const ui = await import("../src/i18n.ts?preview");
  assert.equal(ui.language(), "en");
  assert.equal(stored.get("quotapilot.language"), "zh");
  const events = [];
  const stop = ui.subscribeLanguage(() => events.push(ui.language()));
  ui.setLanguage("system");
  assert.equal(stored.get("quotapilot.language"), "system");
  mock.dispatchEvent(
    Object.assign(new Event("storage"), {
      key: "quotapilot.language",
      newValue: "en",
    }),
  );
  stop();
  mock.dispatchEvent(
    Object.assign(new Event("storage"), {
      key: "quotapilot.language",
      newValue: "zh",
    }),
  );
  assert.deepEqual(events, ["zh", "en"]);
});
