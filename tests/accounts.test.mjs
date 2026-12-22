import test from "node:test";
import assert from "node:assert/strict";
import { sample, seconds, identity, selection } from "../src/domain.ts";
import {
  accountsFor,
  matchesAccount,
  status,
  nextLimit,
} from "../src/accounts.ts";

test("favorites sort first without changing the active account or privacy indices", () => {
  const d = sample(),
    now = seconds();
  const original = d.accounts.slice(),
    target = original[3];
  target.favorite = true;
  assert.equal(accountsFor(d, now)[0], target);
  assert.deepEqual(accountsFor(d, now, "gemini", "", "favorite"), [target]);
  assert.equal(selection(d, "gemini"), original[0]);
  assert.deepEqual(d.accounts, original);
  d.settings.privacy = true;
  assert.equal(identity(accountsFor(d, now)[0], d), "Gemini · 02");
  assert.equal(
    accountsFor(d, now, "gemini", "", "all", "current")[0],
    original[0],
  );
});

test("multi-term queries find providers and accounts without exposing hidden identity", () => {
  const d = sample(),
    now = seconds(),
    a = d.accounts[1];
  assert.deepEqual(accountsFor(d, now, undefined, "反重力  ALEX.dev "), [a]);
  assert.equal(matchesAccount(a, d, "开发 ultra"), true);
  assert.equal(accountsFor(d, now, "gemini", "agy").length, 0);
  d.settings.privacy = true;
  for (const q of ["alex.dev", a.email, a.alias])
    assert.equal(matchesAccount(a, d, q), false);
  assert.deepEqual(accountsFor(d, now, undefined, "01 AGY"), [a]);
});

test("low balance uses all windows in the displayed pool, not stale data or unit counts", () => {
  const d = sample(),
    now = seconds(),
    a = d.accounts[1];
  assert.deepEqual(accountsFor(d, now, undefined, "", "low"), [d.accounts[3]]);
  a.pools[1].limits[0].remaining = d.settings.threshold;
  assert.equal(status(a, d, now), "ok");
  a.displayPool = a.pools[1].name;
  assert.equal(status(a, d, now), "low");
  a.pools[1].limits[0].unit = "次";
  a.pools[1].limits[0].remaining = 1;
  assert.equal(status(a, d, now), "ok");
  a.pools[1].limits[0].remaining = 0;
  assert.equal(status(a, d, now), "low");
  a.error = "429";
  assert.equal(status(a, d, now), "stale");
  assert.deepEqual(accountsFor(d, now, "antigravity", "", "stale"), [a]);
  assert.deepEqual(accountsFor(d, now, "antigravity", "", "low"), []);
  a.error = null;
  a.pools = [];
  assert.equal(status(a, d, now), "stale");
});

test("reset sort considers weekly limits, ignores expired and unknown snapshots", () => {
  const d = sample(),
    now = seconds(),
    [a, b, c] = d.accounts;
  a.pools[0].limits[1].reset = now + 20;
  b.pools[0].limits[0].reset = now - 1;
  c.pools[0].limits.forEach((l) => (l.reset = null));
  assert.equal(nextLimit(a, now).label, "周");
  assert.equal(nextLimit(c, now), undefined);
  const rows = accountsFor(d, now, undefined, "", "all", "reset");
  assert.equal(rows[0], a);
  assert.deepEqual(rows.slice(-2), [b, c]);
});
test("remaining sort uses the most restrictive percentage, with unknown results last", () => {
  const d = sample(),
    now = seconds();
  d.accounts[2].error = "offline";
  d.accounts[1].pools[0].limits[1].remaining = 1;
  const rows = accountsFor(d, now, undefined, "", "all", "remaining");
  assert.equal(rows[0], d.accounts[5]);
  assert.equal(rows.at(-2), d.accounts[1]);
  assert.equal(rows.at(-1), d.accounts[2]);
});
