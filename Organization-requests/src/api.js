export async function api(path, method = "GET", data) {
  const r = await fetch("/api" + path, {
    method,
    credentials: "same-origin",
    headers: data === undefined ? {} : { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const result = await r.json();
  if (!r.ok)
    throw Object.assign(new Error(result.error || "خطای سرور"), {
      status: r.status,
    });
  return result;
}
export const statuses = {
  pending_head: "در انتظار تایید مدیر واحد",
  pending_hr: "در انتظار تایید منابع انسانی",
  approved: "تایید شده",
  rejected: "رد شده",
  withdrawn: "لغو شده توسط پرسنل",
  revoked: "لغو خودکار به دلیل حضور",
};
export const displayRequest = (r) => ({
  ...r,
  status: statuses[r.status] || r.status,
});
