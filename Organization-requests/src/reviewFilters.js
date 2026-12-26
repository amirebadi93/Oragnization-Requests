// Derive filter choices only from the requests the reviewer is authorized to see.
// IDs, rather than display names, keep employees with identical names distinct.
export function requestFilterOptions(rows, department = "all") {
  const departments = new Map(),
    employees = new Map();
  for (const r of rows) {
    if (r.department_id != null)
      departments.set(
        String(r.department_id),
        r.department || String(r.department_id),
      );
    if (
      (department === "all" || String(r.department_id) === department) &&
      r.user_id != null
    )
      employees.set(String(r.user_id), r.employee_name || String(r.user_id));
  }
  const options = (m) =>
    [...m]
      .map(([value, label]) => ({ value, label }))
      .sort(
        (a, b) =>
          a.label.localeCompare(b.label, "fa") ||
          a.value.localeCompare(b.value),
      );
  return { departments: options(departments), employees: options(employees) };
}
export function filterReviewRequests(
  rows,
  {
    status = "all",
    department = "all",
    person = "all",
    order = "desc",
    type = "all",
  } = {},
) {
  const direction = order === "asc" ? 1 : -1;
  return rows
    .filter(
      (r) =>
        (type === "all" || reviewType(r) === type) &&
        (status === "all" || r.status === status) &&
        (department === "all" || String(r.department_id) === department) &&
        (person === "all" || String(r.user_id) === person),
    )
    .sort(
      (a, b) =>
        direction *
        (String(a.date || "").localeCompare(String(b.date || "")) ||
          String(a.starttime || a.endtime || "").localeCompare(
            String(b.starttime || b.endtime || ""),
          ) ||
          a.id - b.id ||
          reviewKey(a).localeCompare(reviewKey(b))),
    );
}

export const reviewTypes = {
  hourly: "مرخصی ساعتی",
  daily: "مرخصی روزانه",
  forgotten: "فراموشی تردد",
  mission: "مأموریت",
};
export const reviewType = (r) => r.kind || r.type;
export const reviewKey = (r) => (r.kind ? "attendance:" : "leave:") + r.id;
export const reviewPath = (r, detail = false) =>
  r.kind
    ? "/attendance/requests/" + r.id
    : "/review/" + r.id + (detail ? "/details" : "");
export const reviewPrintable = (r, hr) =>
  r.kind
    ? ["approved", "rejected"].includes(r.status)
    : Boolean(hr) && r.status === "approved";

// An assigned HR manager can finalize both stages with a single approval.
export function canExtendMission(r, employee) {
  if (r.kind !== "mission") return false;
  if (r.status === "pending_head")
    return (
      employee.kind === "hr_manager" &&
      r.head_user_id === employee.id &&
      r.user_id !== employee.id
    );
  return (
    r.status === "pending_hr" &&
    ["admin", "hr_manager", "hr_client"].includes(employee.kind) &&
    (r.user_id !== employee.id || employee.kind === "hr_manager")
  );
}
