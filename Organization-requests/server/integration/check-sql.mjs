import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { readSqlAttendance, importSqlAttendance } from './sql-attendance.mjs';
// Deliberately isolated: real SQL reads, temporary in-memory SQLite writes only.
const {rows,badges}=await readSqlAttendance();
const db=new DatabaseSync(':memory:');
try {
  db.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));
  const role=db.prepare("SELECT id FROM roles WHERE kind='employee'").get().id;
  const insert=db.prepare('INSERT INTO users(punch_id,first_name,last_name,email,username,password_hash,role_id,active) VALUES (?,?,?,?,?,?,?,0)');
  for(const badge of badges){if(!/^-?\d{1,19}$/.test(badge))throw Error('Invalid SQL badge');insert.run(badge,'آزمایشی','آزمایشی',`test-${badge}@example.invalid`,`test-${badge}`,'disabled-test-only',role);}
  const first=importSqlAttendance(db,rows);
  const second=importSqlAttendance(db,rows);
  if(first.inserted!==rows.length||second.inserted!==0||second.updated!==0)throw Error('Idempotence check failed');
  console.log(JSON.stringify({SQL_Employees:badges.length,SQL_Attendance:rows.length,TestFirstImport:first,TestSecondImport:second,LiveDatabaseChanges:0},null,2));
}finally{db.close();}
