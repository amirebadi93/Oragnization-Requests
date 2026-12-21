import {randomBytes, scryptSync, pbkdf2, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const derive=promisify(pbkdf2);
export const MIN_PASSWORD=10;
export const MAX_PASSWORD=128;
export const SQL_ITERATIONS=600000;
export const passwordValid=p=>typeof p==='string'&&p.length>=MIN_PASSWORD&&p.length<=MAX_PASSWORD;
export function localPasswordHash(p){const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(p,salt,64).toString('hex');}
export function verifyLocalPassword(p,h){
  if(typeof p!=='string'||p.length>MAX_PASSWORD||typeof h!=='string'||!/^[a-f0-9]{32}:[a-f0-9]{128}$/i.test(h))return false;
  const [salt,value]=h.split(':');return timingSafeEqual(Buffer.from(value,'hex'),scryptSync(p,salt,64));
}
export function validSqlCredential(c){return c?.Algorithm==='PBKDF2-SHA256'&&c.Iterations===SQL_ITERATIONS&&/^[a-f0-9]{64}$/i.test(c.Salt||'')&&/^[a-f0-9]{64}$/i.test(c.PasswordHash||'');}
export async function verifySqlPassword(p,c){
  if(typeof p!=='string'||p.length>MAX_PASSWORD||!validSqlCredential(c))return false;
  const actual=await derive(p,Buffer.from(c.Salt,'hex'),c.Iterations,32,'sha256');
  return timingSafeEqual(actual,Buffer.from(c.PasswordHash,'hex'));
}
export async function newSqlCredential(p){if(!passwordValid(p))throw Error('Invalid password length');const salt=randomBytes(32);return {Algorithm:'PBKDF2-SHA256',Iterations:SQL_ITERATIONS,Salt:salt.toString('hex'),PasswordHash:(await derive(p,salt,SQL_ITERATIONS,32,'sha256')).toString('hex')};}
