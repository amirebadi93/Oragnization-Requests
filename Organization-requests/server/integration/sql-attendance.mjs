import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { invalidateChangedCoverage } from '../attendance/coverage.mjs';

const exec = promisify(execFile);
export const SQL_SOURCE = 'ZK-SQL';
export async function readSqlAttendance() {
  const { stdout } = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', fileURLToPath(new URL('./read-sql-attendance.ps1', import.meta.url))], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 180000, windowsHide: true });
  const payload = JSON.parse(stdout.replace(/^\uFEFF/, ''));
  if (!Array.isArray(payload.rows) || !Array.isArray(payload.badges)) throw Error('Invalid SQL response');
  return payload;
}

export function normalizeSqlRow(row) {
  const {RecordKey:key, EmployeeID:badge, DeviceTime:time, MachineNumber:machine, AttendanceMode:mode, VerifyMode:verify, WorkCode:work, Source:source, InvalidRaw:invalid} = row;
  if (typeof badge !== 'string' || !badge.length || badge.length > 64 || /[|\r\n]/.test(badge)) throw Error('Invalid employee ID');
  if (typeof time !== 'string' || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time)) throw Error('Invalid device time');
  const date = new Date(time.replace(' ', 'T') + 'Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0,19).replace('T',' ') !== time) throw Error('Invalid device date');
  if (![machine,mode,verify,work].every(x=>Number.isInteger(x)&&x>=-2147483648&&x<=2147483647)) throw Error('Invalid device codes');
  if (!['LIVE','HISTORICAL'].includes(source) || typeof invalid !== 'string') throw Error('Invalid device source');
  const expected = Buffer.from([machine,badge,time,mode,verify,work].join('|'),'utf8').toString('base64');
  if (key !== expected || key.length > 256) throw Error('Invalid record key');
  // Preserve unknown direction and raw validity. Historical records lack a validity flag.
  const flag = invalid === '' ? null : /^-?\d+$/.test(invalid) && Number.isSafeInteger(Number(invalid)) ? Number(invalid) : 1;
  return {key,badge,time,device:String(machine),raw:JSON.stringify({Invalid:flag,InvalidRaw:invalid,AttendanceMode:mode,VerifyMode:verify,WorkCode:work,Source:source})};
}

// A projection only: SQL is the raw attendance source of truth. Never remove raw rows,
// assume a complete day, or alter leave balances from an unverified snapshot.
export function importSqlAttendance(db, rows) {
  if (!Array.isArray(rows) || rows.length>1000000) throw Error('Invalid attendance array');
  const records = rows.map(normalizeSqlRow);
  if (new Set(records.map(r=>r.key)).size !== records.length) throw Error('Duplicate SQL record keys');
  const result={received:records.length,inserted:0,updated:0,unchanged:0,matched:0,unmatched:0};
  const find=db.prepare('SELECT id,user_id,raw_status FROM attendance_events WHERE source=? AND source_event_key=?');
  const user=db.prepare('SELECT id FROM users WHERE punch_id=?');
  const insert=db.prepare("INSERT INTO attendance_events(user_id,punch_id,occurred_at,direction,device_id,source,source_event_key,raw_status) VALUES (?,?,?,'unknown',?,?,?,?)");
  const update=db.prepare('UPDATE attendance_events SET user_id=?,raw_status=?,imported_at=CURRENT_TIMESTAMP WHERE id=?');
  const dates=new Set();
  db.exec('BEGIN IMMEDIATE');
  try {
    if(db.prepare("SELECT 1 FROM attendance_events WHERE source='A5' LIMIT 1").get()) throw Error('Existing A5 records require explicit reconciliation before SQL import');
    for (const r of records) {
      const uid=user.get(r.badge)?.id ?? null;
      result[uid===null?'unmatched':'matched']++;
      const old=find.get(SQL_SOURCE,r.key);
      if(!old){insert.run(uid,r.badge,r.time,r.device,SQL_SOURCE,r.key,r.raw); result.inserted++; dates.add(r.time.slice(0,10));}
      else if(old.user_id!==uid||old.raw_status!==r.raw){update.run(uid,r.raw,old.id);result.updated++;dates.add(r.time.slice(0,10));}
      else result.unchanged++;
    }
    invalidateChangedCoverage(db,dates);
    if(result.inserted||result.updated) db.prepare("INSERT INTO audit_log(actor_id,action,target) VALUES (NULL,'attendance.sql_projection',?)").run(JSON.stringify(result));
    db.exec('COMMIT');
    return result;
  }catch(e){db.exec('ROLLBACK');throw e;}
}
