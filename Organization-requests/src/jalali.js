// Use the browser's Persian calendar for both conversion and display.
const calendar = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "UTC",
});
const display = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "UTC",
});
const timestamp = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Tehran",
});
function parts(d) {
  const p = Object.fromEntries(
    calendar.formatToParts(d).map((x) => [x.type, x.value]),
  );
  return [Number(p.year), Number(p.month), Number(p.day)];
}
export function jalaliToISO(value) {
  const normalized = String(value ?? "")
    .trim()
    .replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)))
    .replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)));
  const m = normalized.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  const invalid = () => {
    throw new Error("تاریخ شمسی نامعتبر است؛ نمونه: ۱۴۰۵/۰۹/۲۲");
  };
  if (!m) invalid();
  const [y, mo, d] = m.slice(1).map(Number);
  if (y < 1300 || y > 1600 || mo < 1 || mo > 12 || d < 1 || d > 31) invalid();
  const start = Date.UTC(y + 621, 0, 1),
    end = Date.UTC(y + 622, 3, 1);
  const target = y * 10000 + mo * 100 + d;
  let lo = 0,
    hi = Math.floor((end - start) / 86400000);
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2),
      dt = new Date(start + mid * 86400000);
    const [py, pm, pd] = parts(dt),
      n = py * 10000 + pm * 100 + pd;
    if (n === target) return dt.toISOString().slice(0, 10);
    if (n < target) lo = mid + 1;
    else hi = mid - 1;
  }
  invalid();
}
export function formatJalali(value) {
  if (!value) return "—";
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) ? display.format(d) : "—";
}
export function formatJalaliTimestamp(value) {
  if (!value) return "—";
  const d = new Date(
    value.replace(" ", "T") + (/(?:Z|[+-]\d\d:\d\d)$/.test(value) ? "" : "Z"),
  );
  return Number.isFinite(d.getTime()) ? timestamp.format(d) : "—";
}
