# Nadia HR foundation
Development requires Node 22.13+ (node:sqlite). Use two terminals in Organization-requests.
PowerShell:
```powershell
$env:HR_BOOTSTRAP_EMAIL = 'your-admin-email@example.com'
$env:HR_BOOTSTRAP_PASSWORD = Read-Host 'Temporary administrator password'
node server/index.mjs
```
In another terminal: npm ci; npm run dev -- --port 5173 --strictPort
Open http://localhost:5173 (not 127.0.0.1 unless HR_ORIGIN is changed).
Initial username admin (override HR_BOOTSTRAP_USERNAME). Change password on first login. Remove bootstrap environment values after initialization. The database is server/data/hr.sqlite by default; set HR_DB_PATH to a protected persistent folder for deployment.
Set NODE_ENV=production and HR_ORIGIN=https://your-actual-host before IIS deployment. Proxy /api to 127.0.0.1:3001; serve Vite dist and configure SPA fallback excluding /api. No direct public Node listener. Certificate hostname coverage and SMTP must be verified before deployment. Never commit credentials or live database.
Roles are named templates, not arbitrary permission matrices. Admin and HR Manager create departments and roles, HR Client manages ordinary employees; all HR roles review and print. Head approvals are assigned to a specific person when submitted; HR self-approval is recorded. Heads cannot submit a request if they are their own assigned approver; alternate approver workflow still needed. Admin bootstrap account needs a department assignment workflow before personal requests. Deactivation preserves history and revokes sessions. Punch IDs immutable; attendance schema allows unknown direction and unmapped badge events; A5 import not implemented.
Known limitations: initial version, not production-tested; password recovery email delivery/reset endpoint not implemented, only admin temporary-password reset and mandatory change; no final print template, no leave balance calculation, no attendance import, no automatic alternate head reassignment. Gregorian dates used in this iteration. No live employee data.

## Monthly leave policy
All active personnel, including HR managers, automatically receive a 1200-minute opening allowance if no account exists. Existing accounts and ledger entries are preserved. Each subsequent Persian month credits another 1200 minutes, carrying forward the previous balance. At the Persian year boundary, unused balance is capped at 4320 minutes (72 hours) before the new month's credit. The briefly published monthly reset policy is superseded; any reset entries are reversed by idempotent compensating ledger entries. Credits are generated lazily before balance reads and paid-leave approvals. As previously implemented, deductions are charged on final approval date rather than the scheduled leave date. Multi-month request allocations by leave date are not implemented.
