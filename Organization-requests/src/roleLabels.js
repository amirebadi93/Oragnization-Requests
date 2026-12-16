const persianRoles = {
  "System Administrator": "مدیر سیستم",
  "HR Manager": "مدیر منابع انسانی",
  "HR Client": "کارشناس منابع انسانی",
  "Department Head": "مدیر واحد",
  "Employee": "پرسنل",
};
export function persianRole(name) {
  return Object.hasOwn(persianRoles, name) ? persianRoles[name] : name;
}
