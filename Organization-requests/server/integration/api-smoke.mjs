import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
const entry=fileURLToPath(new URL('../index.mjs',import.meta.url));
export async function withTestServer(env,fn){
  const child=spawn(process.execPath,[entry],{env:{...process.env,...env,HR_PORT:'0',NODE_ENV:'development',HR_ORIGIN:'http://localhost:5173'},stdio:['ignore','pipe','pipe'],windowsHide:true});
  let out='',err='';child.stderr.on('data',d=>err=(err+d).slice(-4096));
  const exited=once(child,'exit');
  try{
    const port=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Integration API startup timed out')),90000);
      child.once('error',e=>{clearTimeout(timer);reject(e);});
      child.once('exit',code=>{clearTimeout(timer);reject(Error('Integration API stopped: '+code+' '+err));});
      child.stdout.on('data',data=>{out+=data;const m=/HR API listening on loopback:(\d+)/.exec(out);if(m){clearTimeout(timer);resolve(Number(m[1]));}});
    });
    const api=(path,method='GET',body,cookie)=>fetch(`http://127.0.0.1:${port}/api${path}`,{method,headers:{Origin:'http://localhost:5173',...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
    return await fn(api);
  }finally{if(child.exitCode===null&&child.signalCode===null)child.kill();await exited.catch(()=>{});}
}
