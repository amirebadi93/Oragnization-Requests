import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {withTestServer} from './api-smoke.mjs';
test('isolated HTTP API enforces first login, denies nine-character passwords and accepts ten',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'nadiahr-api-test-'));
  try{await withTestServer({HR_SQL_PERSONNEL:'0',HR_DB_PATH:join(dir,'test.sqlite'),HR_BOOTSTRAP_EMAIL:'admin@example.invalid',HR_BOOTSTRAP_USERNAME:'test-admin',HR_BOOTSTRAP_PASSWORD:'initial-test-password'},async api=>{
    const login=await api('/login','POST',{username:'test-admin',password:'initial-test-password'});assert.equal(login.status,200);assert.equal((await login.json()).must_change_password,1);const cookie=login.headers.get('set-cookie').split(';')[0];
    assert.equal((await api('/leave/balance','GET',undefined,cookie)).status,403);
    assert.equal((await api('/password','POST',{current:'initial-test-password',password:'123456789'},cookie)).status,400);
    assert.equal((await api('/password','POST',{current:'initial-test-password',password:'initial-test-password'},cookie)).status,400);
    const change=await api('/password','POST',{current:'initial-test-password',password:'abcdefghij'},cookie);assert.equal(change.status,200);assert.equal((await change.json()).must_change_password,0);
    assert.equal((await api('/login','POST',{username:'test-admin',password:'initial-test-password'})).status,401);
    assert.equal((await api('/login','POST',{username:'test-admin',password:'abcdefghij'})).status,200);
    assert.equal((await api('/me')).status,401);
  });}finally{rmSync(dir,{recursive:true,force:true});}
});
