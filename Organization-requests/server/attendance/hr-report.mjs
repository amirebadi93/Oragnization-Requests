import {attendanceMonth} from "./report.mjs";
import {monthKey} from "./calculate.mjs";
import {dateRange} from "./coverage.mjs";
import {today} from "../leave.mjs";
const fail=(message)=>{throw Object.assign(new Error(message),{status:400})};
export function hrReport(db,b,asOf=today()){
 const days=dateRange(b.start,b.end,93);
 if(b.end>asOf)fail("تاریخ آینده قابل گزارش نیست");
 if(!["daily","monthly"].includes(b.mode))fail("نوع گزارش نامعتبر است");
 const monthKeys=[...new Set(days.map(monthKey))];
 if(b.mode==="monthly"&&monthKeys.length!==1)fail("گزارش ماهانه باید در یک ماه شمسی باشد");
 if(typeof b.all!=="boolean")fail("پرسنل را انتخاب کنید");
 const users=db.prepare("SELECT u.id,u.first_name||' '||u.last_name AS name,u.department_id,d.name AS department,u.active FROM users u LEFT JOIN departments d ON d.id=u.department_id WHERE u.punch_id<>'SYSTEM-ADMIN' ORDER BY u.last_name,u.first_name,u.id").all();
 let selected=users.filter(u=>!b.department||u.department_id===Number(b.department));
 if(!b.all){
  if(!Array.isArray(b.ids)||!b.ids.length||b.ids.some(id=>!Number.isSafeInteger(id)||id<1))fail("پرسنل را انتخاب کنید");
  const ids=new Set(b.ids);
  selected=selected.filter(u=>ids.has(u.id));
  if(selected.length!==ids.size)fail("پرسنل انتخاب شده نامعتبر است");
 }
 if(selected.length*days.length>20000)fail("بازه یا تعداد پرسنل را کاهش دهید");
 const result=[];
 for(const user of selected){
  const months=monthKeys.map(key=>attendanceMonth(db,user.id,key,asOf));
  const rows=months.flatMap(m=>m.rows).filter(r=>r.date>=b.start&&r.date<=b.end&&r.employed!==false);
  if(b.mode==="daily")for(const row of rows)result.push({user,...row});
  else{
   const completed=rows.filter(r=>r.state!=="ongoing");
   const sum=k=>completed.reduce((n,r)=>n+(r[k]??0),0);
   const provisional=!months[0].employment||completed.some(r=>r.state!=="off"&&r.finalAbsence===null);
   result.push({user,required:sum("required"),presence:sum("presence"),leave:sum("leave"),mission:sum("mission"),overtime:sum("overtime"),late:sum("late"),allowance:sum("allowance"),estimatedAbsence:sum("estimatedAbsence"),finalAbsence:provisional?null:sum("finalAbsence"),provisional,unknownDays:completed.filter(r=>r.state==="unknown").length,absentDays:completed.filter(r=>r.state==="absent").length,unverifiedDays:completed.filter(r=>r.state!=="off"&&r.coverage!=="verified").length,incompleteDays:completed.filter(r=>r.incomplete).length,ongoing:rows.some(r=>r.state==="ongoing")});
  }
 }
 if(b.mode==="daily")result.sort((a,b)=>a.date.localeCompare(b.date)||a.user.name.localeCompare(b.user.name,"fa"));
 return {mode:b.mode,start:b.start,end:b.end,asOf,rows:result,employeeCount:selected.length};
}
