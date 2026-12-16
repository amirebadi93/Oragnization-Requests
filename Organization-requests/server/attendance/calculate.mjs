// Pure attendance policy engine. All dates and punches are Tehran wall-clock values.
export const MONTHLY_GRACE = 45;
const calendar = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
  year: "numeric",
  month: "numeric",
  timeZone: "UTC",
});
function day(date) {
  const d = new Date(date + "T00:00:00Z");
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(+d) ||
    d.toISOString().slice(0, 10) !== date
  )
    throw new Error("Invalid date");
  return d;
}
export function monthKey(date) {
  const p = Object.fromEntries(
    calendar.formatToParts(day(date)).map((x) => [x.type, x.value]),
  );
  return p.year + "-" + p.month.padStart(2, "0");
}
export function schedule(date, holidays = []) {
  const weekday = day(date).getUTCDay();
  return holidays.includes(date) || weekday === 5
    ? null
    : [600, weekday === 4 ? 840 : 1080];
}
function minute(s) {
  if (
    typeof s !== "string" ||
    !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(s)
  )
    throw new Error("Invalid time");
  return Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
}
function merge(intervals) {
  const out = [];
  for (const [a, b] of intervals
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
const sum = (intervals) => merge(intervals).reduce((s, [a, b]) => s + b - a, 0);
const clip = (intervals, [a, b]) =>
  intervals
    .map(([x, y]) => [Math.max(x, a), Math.min(y, b)])
    .filter(([x, y]) => y > x);
function intervals(items, date, kind, shift) {
  return items
    .filter(
      (q) =>
        q.status === "approved" &&
        q.date <= date &&
        (q.enddate ?? q.date) >= date,
    )
    .map((q) => {
      if (kind === "leave" && q.type === "daily") return shift;
      const a = minute(q.starttime),
        b = minute(q.endtime);
      if (b <= a) throw new Error("Invalid approved interval");
      return [a, b];
    })
    .filter(Boolean);
}
export function calculateDay({
  date,
  events = [],
  leaves = [],
  missions = [],
  holidays = [],
}) {
  const shift = schedule(date, holidays);
  const punches = events
    .filter((e) => e.occurred_at.slice(0, 10) === date && !e.invalid)
    .map((e) => {
      const time = e.occurred_at.slice(11);
      return {
        time,
        minute: minute(time),
        direction: e.direction ?? "unknown",
      };
    })
    .sort((a, b) => a.time.localeCompare(b.time));
  const byTime=new Map();
  let conflicting=false;
  for(const p of punches){
    const old=byTime.get(p.time);
    if(old&&old.direction!=="unknown"&&p.direction!=="unknown"&&old.direction!==p.direction)conflicting=true;
    if(!old||old.direction==="unknown")byTime.set(p.time,p);
  }
  const distinct=[...byTime.values()];
  const first = distinct[0],
    last = distinct.at(-1);
  // A5 directions are unreliable; explicit correction directions are retained.
  const incomplete =
    conflicting || distinct.length === 1 ||
    (distinct.length > 1 &&
      (first.direction === "exit" || last.direction === "entry"));
  const presence =
    distinct.length >= 2 && !incomplete ? [[first.minute, last.minute]] : [];
  const required = shift ? shift[1] - shift[0] : 0;
  const leave = intervals(leaves, date, "leave", shift),
    mission = intervals(missions, date, "mission", shift);
  const inShift = shift ? clip(presence, shift) : [];
  const leaveIn = shift ? clip(leave, shift) : [],
    missionIn = shift ? clip(mission, shift) : [];
  const covered = sum([...inShift, ...leaveIn, ...missionIn]);
  const leaveCredit = sum([...inShift, ...leaveIn]) - sum(inShift);
  const missionCredit = covered - sum([...inShift, ...leaveIn]);
  const lateWindow =
    shift && first && !incomplete && presence.length
      ? [shift[0], Math.min(first.minute, shift[1])]
      : null;
  // Do not automatically excuse a late return after a mission.
  const arrivalWindow=lateWindow&&[lateWindow[0],Math.min(lateWindow[1],...missionIn.filter(([a])=>a<lateWindow[1]).map(([a])=>a))];
  const late=arrivalWindow&&arrivalWindow[1]>arrivalWindow[0]
    ? arrivalWindow[1]-arrivalWindow[0]-sum(clip(leaveIn,arrivalWindow))
    : 0;
  return {
    date,
    required,
    entry: first?.direction === "exit" ? null : (first?.time ?? null),
    exit:
      distinct.length > 1
        ? last.time
        : first?.direction === "exit"
          ? first.time
          : null,
    presence: incomplete ? null : sum(presence),
    leave: leaveCredit,
    mission: missionCredit,
    approvedLeaveMinutes:sum(leaveIn),
    approvedMissionMinutes:sum(missionIn),
    late: incomplete ? null : late,
    absence: incomplete ? null : Math.max(0, required - covered),
    overtime: incomplete ? null : sum(presence) - sum(inShift),
    incomplete,
    punchCount: distinct.length,
  };
}
// Supply the entire Persian month (or all days through the requested end date)
// before slicing a report to a custom date range.
export function summarizeDays(days, grace = MONTHLY_GRACE) {
  if (!Number.isInteger(grace) || grace < 0)
    throw new Error("Invalid allowance");
  const used = new Map(),
    seen = new Set(),
    rows = [];
  for (const d of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    if (seen.has(d.date)) throw new Error("Duplicate report date");
    seen.add(d.date);
    const key = monthKey(d.date),
      prior = used.get(key) ?? 0;
    const allowance = d.incomplete
      ? 0
      : Math.min(Math.max(0, grace - prior), d.late, d.absence);
    used.set(key, prior + allowance);
    rows.push({
      ...d,
      allowance,
      finalAbsence: d.absence === null ? null : d.absence - allowance,
    });
  }
  const totals = {
    required: 0,
    presence: 0,
    leave: 0,
    mission: 0,
    late: 0,
    absence: 0,
    allowance: 0,
    finalAbsence: 0,
    overtime: 0,
    incompleteDays: 0,
  };
  for (const d of rows) {
    for (const k of Object.keys(totals))
      if (k !== "incompleteDays") totals[k] += d[k] ?? 0;
    if (d.incomplete) totals.incompleteDays++;
  }
  return { rows, totals, provisional: totals.incompleteDays > 0 };
}
