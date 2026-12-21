// Read production SQL only. Persist a projection, not credentials, in the
// explicitly named local integration database. No live SQL writes or activation.
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {sqlPersonnel,projectSqlPersonnel,SQL_ONLY_PASSWORD} from './sql-personnel.mjs';
import {verifySqlPassword} from './password-policy.mjs';
import {readSqlAttendance,importSqlAttendance} from './sql-attendance.mjs';
import {withTestServer} from './api-smoke.mjs';
const dbPath=resolve('server/data/hr-sql-integration-test.sqlite');
if(!existsSync(dbPath))throw Error('Existing isolated test database not found');
const initialPassword=readFileSync(0,'utf8').trim();
if(!initialPassword)throw Error('Initial password required on standard input');
const payload=await sqlPersonnel.profiles();
assert.equal(payload.profiles.length,25,'Employee count changed');
assert.equal(payload.sections.length,9,'Section count changed');
assert.equal(payload.profiles.filter(p=>p.RoleCode!=='Employee').length,6,'Manager count changed');
assert(payload.profiles.every(p=>!p.IsAccountEnabled&&p.MustChangePassword),'Live account status changed: stop for inspection');
const expected={AccountingManager:'5',AyandehManager:'23',HRManager:'652',ITManager:'381',SalesManager:'393',VisaManager:'230'};
for(const [role,badge] of Object.entries(expected))assert.equal(payload.profiles.find(p=>p.RoleCode===role)?.BadgeNumber,badge,'Manager mapping changed');
// Verify each existing SQL password without printing or persisting its hash.
// Four concurrent read-only connections keep this bounded.
let verified=0;
for(let i=0;i<payload.profiles.length;i+=4){
  await Promise.all(payload.profiles.slice(i,i+4).map(async p=>{
    const c=await sqlPersonnel.credential(p.Username);
    if(!c||c.BadgeNumber!==p.BadgeNumber||c.IsAccountEnabled||!c.MustChangePassword||!await verifySqlPassword(initialPassword,c))throw Error('Initial SQL credential verification failed for badge '+p.BadgeNumber);
    verified++;
  }));
}
const {rows,badges}=await readSqlAttendance();
assert.deepEqual([...badges].sort(),payload.profiles.map(p=>p.BadgeNumber).sort(),'SQL employee snapshot changed');
let summary;
const db=new DatabaseSync(dbPath);
try{
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  assert.equal(db.prepare("SELECT count(*) n FROM users WHERE punch_id='SYSTEM-ADMIN' AND username='testadmin' AND active=1").get().n,1,'Not the isolated test administrator');
  const result=projectSqlPersonnel(db,payload);
  assert.equal(result.enabled,0);
  const first=importSqlAttendance(db,rows),second=importSqlAttendance(db,rows);
  assert.equal(second.inserted,0);assert.equal(second.updated,0);
  assert.equal(db.prepare('SELECT count(*) n FROM users WHERE password_hash=?').get(SQL_ONLY_PASSWORD).n,25);
  assert.equal(db.prepare('SELECT count(*) n FROM account_login_blocks').get().n,25);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  summary={Personnel:result,ExistingSQLPasswordsVerified:verified,ProductionAccountsActivated:0,TestAttendanceFirstImport:first,TestAttendanceSecondImport:second,TestDatabaseIntegrity:'ok',LiveDatabaseWrites:0};
}finally{db.close();}

await withTestServer({HR_SQL_PERSONNEL:'1',HR_DB_PATH:dbPath},async api=>{const denied=await api('/login','POST',{username:payload.profiles.find(p=>p.BadgeNumber==='381').Username,password:initialPassword});assert.equal(denied.status,401,'Disabled SQL account unexpectedly accepted');assert.equal(denied.headers.get('set-cookie'),null);});
console.log(JSON.stringify({...summary,DisabledAccountHTTPTest:'PASS'},null,2));
