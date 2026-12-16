PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS roles(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK(kind IN ('admin','hr_manager','hr_client','head','employee')));
INSERT OR IGNORE INTO roles(name,kind) VALUES ('System Administrator','admin'),('HR Manager','hr_manager'),('HR Client','hr_client'),('Department Head','head'),('Employee','employee');
CREATE TABLE IF NOT EXISTS departments(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, head_user_id INTEGER REFERENCES users(id));
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, punch_id TEXT NOT NULL UNIQUE, first_name TEXT NOT NULL, last_name TEXT NOT NULL, email TEXT NOT NULL COLLATE NOCASE UNIQUE, username TEXT NOT NULL COLLATE NOCASE UNIQUE, password_hash TEXT NOT NULL, department_id INTEGER REFERENCES departments(id), role_id INTEGER NOT NULL REFERENCES roles(id), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), must_change_password INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS password_resets(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL, used_at TEXT);
CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), department_id INTEGER NOT NULL REFERENCES departments(id), head_user_id INTEGER NOT NULL REFERENCES users(id), employee_name TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('daily','hourly')), date TEXT NOT NULL, enddate TEXT NOT NULL, starttime TEXT, endtime TEXT, days INTEGER, leavetype TEXT NOT NULL, replacement TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending_head' CHECK(status IN ('pending_head','pending_hr','approved','rejected')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS request_actions(id INTEGER PRIMARY KEY, request_id INTEGER NOT NULL REFERENCES requests(id), actor_id INTEGER NOT NULL REFERENCES users(id), stage TEXT NOT NULL CHECK(stage IN ('head','hr')), decision TEXT NOT NULL CHECK(decision IN ('approve','reject')), self_approval INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY, actor_id INTEGER REFERENCES users(id), action TEXT NOT NULL, target TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS attendance_events(id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), punch_id TEXT NOT NULL, occurred_at TEXT NOT NULL, direction TEXT NOT NULL DEFAULT 'unknown' CHECK(direction IN ('entry','exit','unknown')), device_id TEXT, source TEXT NOT NULL DEFAULT 'A5', source_event_key TEXT NOT NULL, raw_status TEXT, imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(source,source_event_key));
CREATE INDEX IF NOT EXISTS attendance_user_date ON attendance_events(user_id,occurred_at);
CREATE INDEX IF NOT EXISTS attendance_badge_date ON attendance_events(punch_id,occurred_at);
CREATE INDEX IF NOT EXISTS requests_status_date ON requests(status,created_at);
CREATE INDEX IF NOT EXISTS requests_owner ON requests(user_id,created_at);

-- Additive leave ledger migration. Existing requests are not rewritten.
CREATE TABLE IF NOT EXISTS leave_accounts(user_id INTEGER PRIMARY KEY REFERENCES users(id), effective_date TEXT NOT NULL, opening_minutes INTEGER NOT NULL, actor_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS leave_transactions(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES leave_accounts(user_id), effective_date TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('accrual','carryover','deduction','adjustment')), minutes INTEGER NOT NULL, event_key TEXT NOT NULL UNIQUE, request_id INTEGER UNIQUE REFERENCES requests(id), actor_id INTEGER REFERENCES users(id), note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS leave_transactions_user_date ON leave_transactions(user_id,effective_date);
CREATE TABLE IF NOT EXISTS holidays(date TEXT PRIMARY KEY, name TEXT NOT NULL, actor_id INTEGER NOT NULL REFERENCES users(id));
CREATE TABLE IF NOT EXISTS request_leave_cost(request_id INTEGER PRIMARY KEY REFERENCES requests(id), minutes INTEGER NOT NULL CHECK(minutes>0), workdays INTEGER NOT NULL CHECK(workdays>0));

-- Attendance requests are separate from the paid leave ledger.
CREATE TABLE IF NOT EXISTS attendance_requests(
 id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),
 department_id INTEGER NOT NULL REFERENCES departments(id),head_user_id INTEGER NOT NULL REFERENCES users(id),
 employee_name TEXT NOT NULL,employee_position TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('forgotten','mission')),
 date TEXT NOT NULL,punch_type TEXT CHECK(punch_type IN ('entry','exit','both')),
 starttime TEXT,endtime TEXT,location TEXT,reason TEXT NOT NULL,
 approved_starttime TEXT,approved_endtime TEXT,
 status TEXT NOT NULL DEFAULT 'pending_head' CHECK(status IN ('pending_head','pending_hr','approved','rejected')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS attendance_request_actions(
 id INTEGER PRIMARY KEY,request_id INTEGER NOT NULL REFERENCES attendance_requests(id),
 actor_id INTEGER NOT NULL REFERENCES users(id),stage TEXT NOT NULL CHECK(stage IN ('head','hr')),
 decision TEXT NOT NULL CHECK(decision IN ('approve','reject')),note TEXT NOT NULL DEFAULT '',
 self_approval INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(request_id,stage)
);
CREATE INDEX IF NOT EXISTS attendance_requests_owner ON attendance_requests(user_id,date);
CREATE INDEX IF NOT EXISTS attendance_requests_head ON attendance_requests(head_user_id,status);

CREATE TABLE IF NOT EXISTS employment_periods(user_id INTEGER PRIMARY KEY REFERENCES users(id),start_date TEXT NOT NULL,end_date TEXT,actor_id INTEGER NOT NULL REFERENCES users(id),updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,CHECK(end_date IS NULL OR end_date>=start_date));
CREATE TABLE IF NOT EXISTS attendance_coverage(date TEXT PRIMARY KEY,imported_at TEXT NOT NULL,verified INTEGER NOT NULL DEFAULT 0 CHECK(verified IN(0,1)),note TEXT,actor_id INTEGER REFERENCES users(id),verified_at TEXT,snapshot_hash TEXT NOT NULL DEFAULT '',snapshot_complete INTEGER NOT NULL DEFAULT 1 CHECK(snapshot_complete IN(0,1)),stale_count INTEGER NOT NULL DEFAULT 0 CHECK(stale_count>=0));

CREATE TABLE IF NOT EXISTS leave_allocations(request_id INTEGER PRIMARY KEY REFERENCES requests(id),paid_minutes INTEGER NOT NULL CHECK(paid_minutes>=0),sick_minutes INTEGER NOT NULL CHECK(sick_minutes>=0),unpaid_minutes INTEGER NOT NULL CHECK(unpaid_minutes>=0),extra_minutes INTEGER NOT NULL CHECK(extra_minutes>=0),actor_id INTEGER NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS leave_policy(id INTEGER PRIMARY KEY CHECK(id=1),effective_date TEXT NOT NULL);

-- Login suspension is distinct from employee deactivation and employment history.
CREATE TABLE IF NOT EXISTS account_login_blocks(user_id INTEGER PRIMARY KEY REFERENCES users(id),actor_id INTEGER NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE IF NOT EXISTS request_changes(id INTEGER PRIMARY KEY,category TEXT NOT NULL CHECK(category IN ('leave','attendance')),request_id INTEGER NOT NULL,revision INTEGER NOT NULL,action TEXT NOT NULL CHECK(action IN ('edited','withdrawn','revoked')),actor_id INTEGER REFERENCES users(id),note TEXT NOT NULL,before_json TEXT NOT NULL,after_json TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(category,request_id,revision));

-- Actual usage is separate from original approved leave and allocations.
CREATE TABLE IF NOT EXISTS leave_usage(request_id INTEGER PRIMARY KEY REFERENCES requests(id),requested_minutes INTEGER NOT NULL CHECK(requested_minutes>0),present_minutes INTEGER NOT NULL CHECK(present_minutes>=0),used_minutes INTEGER NOT NULL CHECK(used_minutes>=0),paid_minutes INTEGER NOT NULL CHECK(paid_minutes>=0),sick_minutes INTEGER NOT NULL CHECK(sick_minutes>=0),unpaid_minutes INTEGER NOT NULL CHECK(unpaid_minutes>=0),extra_minutes INTEGER NOT NULL CHECK(extra_minutes>=0),refund_minutes INTEGER NOT NULL CHECK(refund_minutes>=0),grant_reversed_minutes INTEGER NOT NULL CHECK(grant_reversed_minutes>=0),revision INTEGER NOT NULL CHECK(revision>0),evidence_json TEXT NOT NULL,reconciled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,CHECK(requested_minutes=present_minutes+used_minutes),CHECK(used_minutes=paid_minutes+sick_minutes+unpaid_minutes),CHECK(extra_minutes<=paid_minutes));

-- Historical duplicate leave intervals are retained separately from approvals.
CREATE TABLE IF NOT EXISTS leave_overlap(request_id INTEGER PRIMARY KEY REFERENCES requests(id),minutes INTEGER NOT NULL CHECK(minutes>0),intervals_json TEXT NOT NULL,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
