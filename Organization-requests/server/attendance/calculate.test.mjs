import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateDay,
  summarizeDays,
  schedule,
  monthKey,
} from "./calculate.mjs";
const date = "2026-12-13";
const event = (time, d = date, direction = "unknown") => ({
  occurred_at: d + " " + time + ":00",
  direction,
});
const punches = (a, b, d = date) => [event(a, d), event(b, d)];
const day = (a, b, d = date, extra = {}) =>
  calculateDay({ date: d, events: punches(a, b, d), ...extra });
const leave = (a, b) => ({
  date,
  enddate: date,
  type: "hourly",
  starttime: a,
  endtime: b,
  status: "approved",
});
const mission = (a, b) => ({
  date,
  starttime: a,
  endtime: b,
  status: "approved",
});
test("schedule and holidays", () => {
  assert.deepEqual(schedule(date), [600, 1080]);
  assert.deepEqual(schedule("2026-12-17"), [600, 840]);
  assert.equal(schedule("2026-12-18"), null);
  assert.equal(schedule(date, [date]), null);
});
test("late and overtime stay separate; breaks included", () => {
  const r = day("10:20", "18:30");
  assert.equal(r.presence, 490);
  assert.equal(r.late, 20);
  assert.equal(r.absence, 20);
  assert.equal(r.overtime, 30);
});
test("approved leave covers only uncovered scheduled time", () => {
  const r = day("11:00", "18:00", date, {
    leaves: [leave("10:00", "11:30"), leave("10:30", "11:00")],
  });
  assert.equal(r.leave, 60);
  assert.equal(r.absence, 0);
  assert.equal(r.late, 0);
});
test("mission discrepancy requires explicit coverage", () => {
  const r = day("12:35", "18:00", date, {
    missions: [mission("10:00", "12:00")],
  });
  assert.equal(r.mission, 120);
  assert.equal(r.absence, 35);
  assert.equal(r.late, 0);
  assert.equal(
    day("12:35", "18:00", date, { missions: [mission("10:00", "12:35")] })
      .absence,
    0,
  );
});
test("single punch is incomplete and summary provisional", () => {
  const r = calculateDay({ date, events: [event("10:00")] });
  assert.equal(r.incomplete, true);
  assert.equal(r.absence, null);
  assert.equal(summarizeDays([r]).provisional, true);
});
test("monthly allowance accumulated and resets on Persian month boundary", () => {
  const a = day("10:30", "18:00", "2026-12-13");
  const b = day("10:30", "18:00", "2026-12-14");
  const c = day("10:30", "18:00", "2026-12-22");
  assert.notEqual(monthKey(a.date), monthKey(c.date));
  const r = summarizeDays([a, b, c]);
  assert.deepEqual(
    r.rows.map((x) => x.allowance),
    [30, 15, 30],
  );
  assert.equal(r.totals.finalAbsence, 15);
});
test("full day leave, no punches, and pending leave", () => {
  const q = { date, enddate: date, type: "daily", status: "approved" };
  assert.equal(calculateDay({ date, leaves: [q] }).absence, 0);
  assert.equal(
    calculateDay({ date, leaves: [{ ...q, status: "pending_hr" }] }).absence,
    480,
  );
});
