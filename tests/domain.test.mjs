import test from "node:test";
import assert from "node:assert/strict";
import {
  sample,
  addMode,
  needsConfirmation,
  tips,
  seconds,
  stale,
  ordered,
  value,
  primary,
  origin,
  shared,
  selection,
  identity,
  reset,
  duration,
} from "../src/domain.ts";
test("expired, reset and failed snapshots stay distinct from valid 0%", () => {
  const a = sample().accounts[0],
    now = seconds();
  const l = a.pools[0].limits[0];
  l.remaining = 0;
  assert.equal(value(l), "0%");
  assert.equal(stale(a, now, 5), false);
  assert.equal(stale(a, now + 901, 5), true);
  l.reset = now;
  assert.equal(stale(a, now, 5), true);
  assert.equal(reset(l, now), "已到重置时间");
  l.reset = null;
  assert.equal(reset(l, now), "重置时间未知");
  a.error = "HTTP 429";
  assert.equal(stale(a, now, 5), true);
});
test("short rolling window outranks a weekly window, weekly-only is not padded", () => {
  const p = sample().accounts[0].pools[0];
  p.limits.reverse();
  assert.equal(ordered(p)[0].label, "5h");
  assert.equal(p.limits[0].label, "周");
  p.limits.pop();
  assert.deepEqual(
    ordered(p).map((l) => l.label),
    ["周"],
  );
  assert.equal(ordered(undefined).length, 0);
});
test("native accounts restart the original client and require save confirmation by default", () => {
  const d = sample(),
    [g, a, c, g2, c2, a2] = d.accounts;
  assert.equal(primary(g, d)[1], "打开网页");
  assert.equal(primary(g2, d)[1], "切换");
  for (const account of [a, c, c2, a2]) {
    assert.deepEqual(primary(account, d), ["restart", "重启切号"]);
    assert.equal(
      origin(account, d),
      account.source === "managed" ? "独立配置" : "本机默认",
    );
    assert.match(tips(account.service, d, account), /保存/);
  }
  assert.equal(needsConfirmation("restart", d), true);
  assert.equal(needsConfirmation("switch", d), false);
  d.settings.quickRestart = true;
  assert.equal(needsConfirmation("restart", d), false);
  assert.equal(primary(c2, d)[0], "restart");
  c2.error = "请先登录 Codex";
  assert.equal(primary(c2, d)[0], "login");
});
test("unavailable clients do not silently open the web or CLI", () => {
  const d = sample(),
    [, a, c, , c2, a2] = d.accounts;
  d.desktop.antigravity = false;
  d.desktop.codex = false;
  for (const x of [a, c, c2, a2]) assert.equal(primary(x, d)[0], "unavailable");
  d.settings.codexDesktop = false;
  assert.deepEqual(primary(c2, d), ["switch", "新开 CLI"]);
  assert.equal(primary(a2, d)[0], "unavailable");
  d.installed.codex = false;
  assert.equal(primary(c2, d)[0], "unavailable");
});
test("Antigravity web and shared Google profiles remain separate from desktop restarts", () => {
  const d = sample(),
    [g, , , , , a] = d.accounts;
  a.source = "web";
  d.installed.antigravity = false;
  assert.deepEqual(primary(a, d), ["switch", "切换网页"]);
  assert.equal(origin(a, d), "独立网页");
  a.profile = g.profile;
  assert.equal(shared(a, d), true);
  assert.equal(origin(g, d), "关联网页");
});
test("account creation distinguishes desktop and web modes", () => {
  assert.deepEqual(addMode("antigravity", "managed"), {
    web: false,
    managed: true,
    desktopProfile: true,
  });
  assert.deepEqual(addMode("antigravity", "web"), {
    web: true,
    managed: true,
    desktopProfile: false,
  });
  for (const service of ["codex", "antigravity"])
    assert.deepEqual(addMode(service, "system"), {
      web: false,
      managed: false,
      desktopProfile: false,
    });
  assert.deepEqual(addMode("codex", "managed"), {
    web: false,
    managed: true,
    desktopProfile: false,
  });
  assert.deepEqual(addMode("gemini", "managed"), {
    web: true,
    managed: false,
    desktopProfile: false,
  });
});
test("service selections are independent and privacy ignores the alias", () => {
  const d = sample();
  d.accounts[0].active = false;
  d.accounts[3].active = true;
  d.settings.privacy = true;
  assert.equal(selection(d, "gemini").id, "4");
  assert.equal(selection(d, "codex").id, "3");
  assert.equal(identity(d.accounts[3], d), "Gemini · 02");
});
test("short remaining values never round to zero or full", () => {
  const l = sample().accounts[0].pools[0].limits[0];
  assert.equal(value({ ...l, remaining: 0.1 }), "<1%");
  assert.equal(value({ ...l, remaining: 99.9 }), ">99%");
  assert.equal(value({ ...l, remaining: 1000, unit: "次" }), "1000次");
  assert.equal(duration(3601), "1 小时 1 分钟");
});
