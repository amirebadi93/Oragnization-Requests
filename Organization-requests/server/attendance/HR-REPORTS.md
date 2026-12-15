# HR reporting and attendance coverage
The HR Report Added branch uses additive SQLite tables employment_periods and attendance_coverage.
- HR daily: selected employees, department, 1–93 days, seven columns. Monthly: one row per employee, one Persian month; calculations use the entire month before filtering dates.
- Current day is visible but excluded from monthly totals. Missing employment/coverage, invalid or incomplete punches, unresolved requests and uncertain prior allowance prevent a final deficit. Provisional estimates are not payroll deductions.
- Admin/HR Manager may set actual employment start/end (one contiguous period per employee) and verify full-day source coverage; HR Client can read reports. System bootstrap account excluded. Current department is used; department history and rehire periods are not yet modeled.
- A5 raw imports remain supported. To record a completed day, run the updated exporter with -FullDaySnapshot and midnight Start/End (exclusive, Tehran wall-clock), then import the JSON with the existing importer. Empty complete-day exports are valid. Do not mark the current day complete.
- Snapshot extraction does not establish that devices uploaded everything. Manager must confirm after checking device data and reconciliation. Changed imports invalidate coverage; identical snapshots retain confirmation. Stale A5 records are retained and block confirmation until investigated; no automatic deletion. HR corrections never write back to A5.
- Print opens an isolated landscape report preview. XLSX uses numeric elapsed times and text cells for user input, with final unknown deficits blank.
- Actual scheduling, deployment, full device connectivity verification and credential persistence remain separate deployment tasks.
