export const formatMinutes = (m) => {
  const a = Math.abs(m),
    f = (n) => n.toLocaleString("fa-IR");
  return (
    (m < 0 ? "−" : "") +
    f(Math.floor(a / 480)) +
    " روز و " +
    f(Math.floor((a % 480) / 60)) +
    " ساعت و " +
    f(a % 60) +
    " دقیقه"
  );
};
export const leaveKinds = {
  accrual: "سهمیه ماهانه (سابق)",
  reset: "بازنشانی سهمیه ماهانه",
  carryover: "سقف انتقال سالانه",
  deduction: "مرخصی تایید شده",
  adjustment: "اصلاح منابع انسانی",
  opening: "مانده اولیه",
};
export const historyRows = (data) => [
  ...data.transactions.map(t=>t.event_key?.startsWith("reset:")?{...t,kind:"reset"}:t),
  {
    effective_date: data.effective_date,
    kind: "opening",
    minutes: data.opening_minutes,
    note: "ثبت مانده اولیه",
  },
];
