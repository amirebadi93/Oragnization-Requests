# Responsive design review — Nadia HR
Branch: Responsive-Design
Base: HR-Report-Added at c96447105a2d8b1372e3464831127f6ed2e53e64

## Project checkpoint — 2026-12-16
Functional demo testing is complete, including the 17 Azar mission extension (original 10:00–12:00, approved end 13:00).
Live A5 integration is paused until the attendance vendor provides its automatic punch registration solution. Resume by verifying the vendor's output and timestamp/direction semantics, read-only connection and complete-day evidence before setting up the 5-minute synchronization.
Continue using the isolated demo database for UI testing (server/data/hr-demo-reconciliation-20261216-161639-fresh.sqlite); never seed the production A5 database. Stable branch remains HR-Report-Added. No database/API/approval logic changes are part of this responsive branch.
Pending after A5: synchronization, security and performance, backups, IIS, domain and SSL.

## Design choices
- Existing RTL dark/glass style retained.
- Both workspaces use collapsible navigation at widths up to 1024 CSS px. Escape and backdrop dismiss the drawer.
- Phone record lists use labeled cards at 600px and below; dense reporting and legacy tables retain all columns with local horizontal scrolling.
- Mobile input targets, dialogs, calendar/time pickers, toasts, login, profile and security screens adapted.
- Screen print previews remain scrollable, preserving existing paper coordinate geometry and print rules.

## Verification to run locally (not executed on the Windows server by this commit)
1. npm run lint; npm run build; node --test ./server/attendance/*.test.mjs
2. DevTools device widths: 320, 375, 390, 430, 600, 768, 820, 1024, 1280 and desktop 1440. Test portrait and landscape, including a short landscape viewport.
3. Logged out: login validation, recovery and forced password screen if applicable.
4. Employee: dashboard, each of four request forms, calendar and clock pickers, validation, personal request list, details/edit/withdraw/print, attendance report/month arrows/detail, leave balance, profile.
5. Department head: company-wide availability cards, both tables, filters, drawer and workspace switch.
6. Admin/HR: unified review filters, all request details/approval/mission extension/print, personnel add/edit/login block, departments, roles, leave balance/holiday settings, coverage and employment settings, HR daily/monthly reports and Excel/print.
7. At every viewport, check no page-wide horizontal overflow: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1. Intentionally scroll wide report/preview containers and verify all columns remain reachable.
8. Verify actual print preview A5 leave and A4 attendance/HR reports unchanged. Check Chrome/Edge plus real mobile Safari/Android if available.
9. Do not merge until user approves responsive screens. No production deployment until security, backups, A5 integration, IIS and SSL are verified.
