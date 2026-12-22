import assert from "node:assert/strict";
import test from "node:test";
import { sample, seconds } from "../src/domain.ts";
import { dayLabel, eventsFor } from "../src/schedule.ts";

test("schedule includes every group and window without reordering account data", () => {
  const d = sample();
  const now = seconds();
  const a = d.accounts[1];
  a.displayPool = a.pools[0].name;
  a.pools[1].limits[0].remaining = 0;
  a.pools[1].limits[0].unit = "次";
  const before = structuredClone(d);
  const events = eventsFor(d, now);
  assert.equal(events.length, 13);
  assert.equal(events[0].account, a);
  assert.equal(events[0].pool, a.pools[1]);
  assert.equal(events[0].limit, a.pools[1].limits[0]);
  assert.ok(events.every((e, i) => !i || e.at >= events[i - 1].at));
  assert.deepEqual(
    eventsFor(d, now, "codex"),
    events.filter((e) => e.account.service === "codex"),
  );
  assert.deepEqual(d, before);
});

test("schedule ignores failed, unsynced, outdated and due snapshots", () => {
  const d = sample();
  const now = seconds();
  const [failed, pending, old, due, unknown, invalid] = d.accounts;
  failed.error = "429";
  pending.synced = null;
  old.synced = now - 901;
  due.pools[0].limits[0].reset = now;
  unknown.pools = [];
  invalid.pools[0].limits[0].reset = null;
  invalid.pools[0].limits[1].reset = Number.MAX_SAFE_INTEGER;
  assert.deepEqual(eventsFor(d, now), []);
});

test("schedule preserves distinct simultaneous resets and never projects a later one", () => {
  const d = sample();
  const now = seconds();
  const [a] = d.accounts;
  d.accounts = [a];
  const [short, week] = a.pools[0].limits;
  short.reset = week.reset = now + 60;
  assert.deepEqual(
    eventsFor(d, now).map((e) => e.limit),
    [short, week],
  );
  assert.deepEqual(eventsFor(d, now + 60), []);
  a.synced = now + 65;
  week.reset = now + 120;
  assert.deepEqual(
    eventsFor(d, now + 65).map((e) => e.limit),
    [week],
  );
});

test("dates use local calendar boundaries across midnight, new year and DST", () => {
  const local = (month, day, hour) =>
    new Date(2026, month - 1, day, hour).getTime() / 1000;
  const now = local(12, 31, 22);
  assert.equal(dayLabel(local(12, 31, 23), now), "今天");
  assert.equal(dayLabel(local(12, 32, 0), now), "明天");
  assert.equal(dayLabel(local(12, 33, 0), now), "2027年1月2日");
  assert.equal(dayLabel(local(3, 9, 0), local(3, 8, 23)), "明天");
  assert.equal(dayLabel(local(3, 9, 0), local(3, 7, 23)), "3月9日");
  assert.equal(dayLabel(local(11, 2, 0), local(11, 1, 0)), "明天");
});
