import {requireAuthVersion} from './session-version.mjs';
import {execFile} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {verifySqlPassword,newSqlCredential} from './password-policy.mjs';
const script=fileURLToPath(new URL('./sql-personnel.ps1',import.meta.url));
export const SQL_ROLE_KIND=Object.freeze({Employee:'employee',AccountingManager:'head',AyandehManager:'head',HRManager:'hr_manager',ITManager:'head',SalesManager:'head',VisaManager:'head'});
const HEAD_SECTION=Object.freeze({AccountingManager:'Accounting',AyandehManager:'Ayandeh',HRManager:'HR',ITManager:'IT',SalesManager:'Sales',VisaManager:'Visa'});
export const SQL_ONLY_PASSWORD='SQL-CREDENTIAL-ONLY';
function sqlCall(mode,input={}){
  return new Promise((resolve,reject)=>{
    const child=execFile('powershell.exe',['-NoProfile','-NonInteractive','-File',script,'-Mode',mode],{encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024,windowsHide:true},(error,stdout)=>{
      if(error)return reject(Error('SQL personnel '+mode+' failed (check connectivity, execution policy and SQL permissions)'));
      try{resolve(JSON.parse(stdout.replace(/^\uFEFF/,'')));}catch{reject(Error('Invalid SQL personnel response'));}
    });
    child.stdin.on('error',()=>{});
    child.stdin.end(JSON.stringify(input));
  });
}
export const sqlPersonnel={
  async profiles(){return sqlCall('profiles');},
  async credential(username){return (await sqlCall('credential',{username})).credential;},
  async manageAccount(input) {
    const result = await sqlCall('manageAccount',input);
    if (result.changed !== 0 && result.changed !== 1)
      throw Error('Invalid SQL account response');
    return result.changed === 1;
  },

  async credentialVersioned(username) {
    const result = await sqlCall('credentialVersioned', {username});

    if (result.credential === null) return null;

    if (!result.credential) {
      throw Error('Invalid SQL credential response');
    }

    requireAuthVersion(result.credential.AuthVersion);

    return result.credential;
  },

  async changeVersioned(old, next) {
    const badgeNumber = requireAuthVersion(old.BadgeNumber);
    const expectedVersion = requireAuthVersion(old.AuthVersion);

    const result = await sqlCall('changeVersioned', {
      badgeNumber,
      expectedVersion,
      oldSalt: old.Salt,
      oldHash: old.PasswordHash,
      newSalt: next.Salt,
      newHash: next.PasswordHash
    });

    if (result.changed !== 0 && result.changed !== 1) {
      throw Error('Invalid SQL password change response');
    }

    return result.changed === 1;
  },

  async change(username,old,next){const r=await sqlCall('change',{username,oldSalt:old.Salt,oldHash:old.PasswordHash,oldIterations:old.Iterations,newSalt:next.Salt,newHash:next.PasswordHash});return r.changed===1;}
};
function str(v,max=100){if(typeof v!=='string'||!v.trim()||v.length>max||/[\x00-\x1f]/.test(v))throw Error('Invalid SQL personnel field');return v;}
export function validatePersonnel(payload){
  if(!Array.isArray(payload?.profiles)||!payload.profiles.length||!Array.isArray(payload.sections)||!payload.sections.length)throw Error('Invalid SQL personnel snapshot');
  const sections=new Map(),names=new Set(),users=new Set(),badges=new Set(),heads=new Set();
  for(const s of payload.sections){str(s.SectionCode,30);str(s.Name);if(sections.has(s.SectionCode)||names.has(s.Name))throw Error('Duplicate SQL section');sections.set(s.SectionCode,s.Name);names.add(s.Name);}
  for(const p of payload.profiles){
    if(!/^\d{1,19}$/.test(p.BadgeNumber)||badges.has(p.BadgeNumber))throw Error('Invalid or duplicate badge');badges.add(p.BadgeNumber);
    str(p.FirstName);str(p.LastName);str(p.Username,80);str(p.CompanyName);str(p.RoleName);str(p.SectionName);
    if(!Number.isSafeInteger(p.CompanyID)||p.CompanyID<1||users.has(p.Username.toLowerCase()))throw Error('Invalid company or duplicate username');users.add(p.Username.toLowerCase());
    if(sections.get(p.SectionCode)!==p.SectionName||!Object.hasOwn(SQL_ROLE_KIND,p.RoleCode)||typeof p.IsAccountEnabled!=='boolean'||typeof p.MustChangePassword!=='boolean')throw Error('Invalid SQL assignment');
    if(p.RoleCode!=='Employee'){if(HEAD_SECTION[p.RoleCode]!==p.SectionCode||heads.has(p.SectionCode))throw Error('Conflicting section manager');heads.add(p.SectionCode);}
  }
  return payload;
}
// SQLite holds workflow identity references only. SQL remains authoritative for
// imported personnel, credentials and account enablement. No passwords copied.
export function projectSqlPersonnel(db,payload){
  validatePersonnel(payload);
  db.exec('BEGIN IMMEDIATE');
  try{
    db.exec(`CREATE TABLE IF NOT EXISTS sql_personnel(user_id INTEGER PRIMARY KEY REFERENCES users(id),badge TEXT NOT NULL UNIQUE,company_id INTEGER NOT NULL,company_name TEXT NOT NULL,section_code TEXT NOT NULL,role_code TEXT NOT NULL); CREATE TABLE IF NOT EXISTS sql_section_map(section_code TEXT PRIMARY KEY,department_id INTEGER NOT NULL UNIQUE REFERENCES departments(id));`);
    const get=(q,...a)=>db.prepare(q).get(...a),run=(q,...a)=>db.prepare(q).run(...a),all=(q,...a)=>db.prepare(q).all(...a);
    const actor=get("SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.kind='admin' AND u.active=1 AND u.punch_id='SYSTEM-ADMIN'");
    if(!actor)throw Error('Isolated system administrator required');
    if(get("SELECT 1 FROM users u WHERE u.punch_id<>'SYSTEM-ADMIN' AND NOT EXISTS(SELECT 1 FROM sql_personnel p WHERE p.user_id=u.id) LIMIT 1"))throw Error('Existing non-SQL users require explicit migration');
    const badges=new Set(payload.profiles.map(p=>p.BadgeNumber));
    if(all('SELECT badge FROM sql_personnel').some(p=>!badges.has(p.badge)))throw Error('SQL employee missing: manual reconciliation required');
    const deps=new Map();
    for(const s of payload.sections){
      let map=get('SELECT department_id FROM sql_section_map WHERE section_code=?',s.SectionCode);
      if(!map){const existing=get('SELECT id FROM departments WHERE name=?',s.Name);if(existing)throw Error('Unmanaged department collision');const id=Number(run('INSERT INTO departments(name) VALUES (?)',s.Name).lastInsertRowid);run('INSERT INTO sql_section_map VALUES (?,?)',s.SectionCode,id);map={department_id:id};}
      else run('UPDATE departments SET name=? WHERE id=?',s.Name,map.department_id);
      deps.set(s.SectionCode,map.department_id);
    }
    // Missing sections must not be silently retained or removed.
    if(all('SELECT section_code FROM sql_section_map').some(s=>!deps.has(s.section_code)))throw Error('SQL section missing: manual reconciliation required');
    const heads=[];
    for(const p of payload.profiles){
      const kind=SQL_ROLE_KIND[p.RoleCode];let role=get('SELECT id,kind FROM roles WHERE name=?',p.RoleName);
      if(role&&role.kind!==kind)throw Error('Role collision');
      if(!role){role={id:Number(run('INSERT INTO roles(name,kind) VALUES (?,?)',p.RoleName,kind).lastInsertRowid)};}
      const dep=deps.get(p.SectionCode),old=get('SELECT user_id FROM sql_personnel WHERE badge=?',p.BadgeNumber);let id;
      if(!old){
        id=Number(run('INSERT INTO users(punch_id,first_name,last_name,email,username,password_hash,department_id,role_id,active,must_change_password) VALUES (?,?,?,?,?,?,?,?,1,?)',p.BadgeNumber,p.FirstName,p.LastName,`badge-${p.BadgeNumber}@example.invalid`,p.Username,SQL_ONLY_PASSWORD,dep,role.id,Number(p.MustChangePassword)).lastInsertRowid);
        run('INSERT INTO sql_personnel VALUES (?,?,?,?,?,?)',id,p.BadgeNumber,p.CompanyID,p.CompanyName,p.SectionCode,p.RoleCode);
      }else{
        id=old.user_id;
        const previous=get('SELECT username,department_id,role_id,must_change_password FROM users WHERE id=?',id);
        if(!previous)throw Error('Missing local projection');
        if(previous.username!==p.Username||previous.department_id!==dep||previous.role_id!==role.id||previous.must_change_password!==Number(p.MustChangePassword))run('DELETE FROM sessions WHERE user_id=?',id);
        run('UPDATE users SET first_name=?,last_name=?,username=?,department_id=?,role_id=?,password_hash=?,must_change_password=? WHERE id=?',p.FirstName,p.LastName,p.Username,dep,role.id,SQL_ONLY_PASSWORD,Number(p.MustChangePassword),id);
        run('UPDATE sql_personnel SET company_id=?,company_name=?,section_code=?,role_code=? WHERE user_id=?',p.CompanyID,p.CompanyName,p.SectionCode,p.RoleCode,id);
      }
      if(!p.IsAccountEnabled){run('INSERT OR IGNORE INTO account_login_blocks(user_id,actor_id) VALUES (?,?)',id,actor.id);run('DELETE FROM sessions WHERE user_id=?',id);}
      else run('DELETE FROM account_login_blocks WHERE user_id=?',id);
      if(kind!=='employee')heads.push([dep,id]);
    }
    for(const dep of deps.values())run('UPDATE departments SET head_user_id=NULL WHERE id=?',dep);
    for(const [dep,id] of heads)run('UPDATE departments SET head_user_id=? WHERE id=?',id,dep);
    db.exec('COMMIT');
    return {employees:payload.profiles.length,managers:heads.length,sections:deps.size,enabled:payload.profiles.filter(p=>p.IsAccountEnabled).length};
  }catch(e){db.exec('ROLLBACK');throw e;}
}
export function sqlIdentityMatches(row,identity,credential){return Boolean(identity&&credential&&credential.IsAccountEnabled&&credential.BadgeNumber===identity.badge&&credential.Username.toLowerCase()===row.username.toLowerCase()&&credential.SectionCode===identity.section_code&&credential.RoleCode===identity.role_code);}
export async function authenticateSqlUser(adapter,row,identity,password){const c=await adapter.credential(row.username);return sqlIdentityMatches(row,identity,c)&&await verifySqlPassword(password,c)?c:null;}
export async function changeSqlUserPassword(adapter,row,identity,current,next){
  const c=await authenticateSqlUser(adapter,row,identity,current);if(!c)return false;
  if(next===current)throw Object.assign(Error('رمز جدید باید با رمز فعلی متفاوت باشد'),{status:400});
  return adapter.change(row.username,c,await newSqlCredential(next));
}
