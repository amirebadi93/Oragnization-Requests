# A5 attendance import
Run from Organization-requests. Requires the existing Node SQLite backend schema.
- Synthetic test: node --test server/attendance/import.test.mjs
- Import: node server/attendance/import.mjs server/data/a5-snapshot.json
- HR_DB_PATH selects the target database. Default server/data/hr.sqlite. Existing database required.
- The exporter uses the installed A5 MySql.Data.dll on WEBAPP and a dedicated MySQL SELECT-only credential. Do not copy A5 credentials to development PCs or commit credentials/snapshots. Output directory must be protected. Date range uses A5 local wall-clock timestamps; no timezone conversion is performed. Confirm server/device time zone before reporting.
- Primary key is BadgeNumber + CheckTime. Raw flags are stored as JSON in raw_status. Direction remains unknown deliberately. Exact text badge matching includes inactive accounts to preserve historical links. Unmatched records are retained and can be linked on a later repeat import.
- Re-importing a date range updates source metadata and badge linkage, not duplicate rows. Deleted source records or edited primary keys are not automatically removed; reconciliation is a later task. Do not use this as payroll-grade reporting until reconciliation and attendance rules are tested.
- This is a manual importer; scheduler, dedicated account provisioning, access control for exported snapshots, UI, and calculated attendance are separate deployment steps.
