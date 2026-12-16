import { useEffect, useRef, useState } from "react";
import { formatJalali } from "../jalali";
import {api,statuses} from "../api";
import Styles from "../Styles/Employee.module.css";
import AttendancePrint from "../Components/AttendancePrint";
import LeavePrint from "../Components/LeavePrint";
import RequestDetails from "../Components/RequestDetails";
import RequestEditor from "../Components/RequestEditor";
import SuccessToast from "../Components/SuccessToast";

const types={hourly:"مرخصی ساعتی",daily:"مرخصی روزانه",forgotten:"درخواست فراموشی تردد",mission:"درخواست مأموریت"};
function MyRequests({requests,onChanged}){
 const [detail,setDetail]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const [print,setPrint]=useState(null),[leaveDetail,setLeaveDetail]=useState(null),[leavePrint,setLeavePrint]=useState(null);
 const [editing,setEditing]=useState(null),[message,setMessage]=useState("");
 const detailRef=useRef(null),editRef=useRef(null);
 useEffect(()=>{if(editing)editRef.current?.scrollIntoView({block:"start"});},[editing]);
 useEffect(()=>{if(detail)detailRef.current?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"});},[detail]);
 async function open(id,printing=false){
  setBusy(true);setError("");
  try{const r=await api("/attendance/requests/"+id);if(printing){if(!["approved","rejected"].includes(r.status))throw new Error("درخواست هنوز نهایی نشده است");setPrint(r)}else setDetail(r);}catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function openLeave(id,printing=false){
  setBusy(true);setError("");
  try{const r=await api("/review/"+id+"/details");if(printing){if(r.status!=="approved")throw new Error("فقط فرم مرخصی تایید شده قابل چاپ است");setLeavePrint(r)}else setLeaveDetail(r)}catch(e){setError(e.message)}finally{setBusy(false)}
 }
 async function change(r,fields){
   setBusy(true);setError("");setMessage("");
   try{
     const path=(r.kind?"/attendance/requests/":"/requests/")+r.id;
     const saved=await api(fields?path:path+"/withdraw",fields?"PATCH":"POST",{...(fields||{}),expected_revision:r.revision??0});
     onChanged(saved);setEditing(null);setDetail(null);setLeaveDetail(null);setMessage(fields?"ویرایش درخواست ذخیره شد":"درخواست لغو شد");
   }catch(e){setError(e.message)}finally{setBusy(false)}
 }
 const rows=[...requests].sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||""))||b.id-a.id);
 return <section className={Styles.page}>
 <h1>درخواست‌های من</h1>{error&&!editing&&<p role="alert">{error}</p>}{message&&<SuccessToast message={message} onClose={setMessage}/>}
 {editing&&<div ref={editRef} className={Styles.card}><RequestEditor key={(editing.kind?"attendance":"leave")+editing.id} request={editing} busy={busy} onSave={fields=>change(editing,fields)} onClose={()=>{setEditing(null);setError("")}} error={error}/></div>}
 <div className={Styles.card}>
 {!rows.length?<p>هنوز درخواستی ثبت نشده است.</p>:<div className={Styles.tablewrap} data-scroll-table="" tabIndex={0} role="region" aria-label="جدول اطلاعات"><table data-record-table="" role="table" className={`${Styles.table} ${Styles.personalRequestsTable}`}>
 <thead role="rowgroup"><tr role="row">{["نوع درخواست","تاریخ","ساعت","جانشین / مکان","وضعیت","عملیات"].map(x=><th role="columnheader" key={x}>{x}</th>)}</tr></thead>
 <tbody role="rowgroup">{rows.map(r=><tr role="row" key={(r.kind?"attendance:":"leave:")+r.id}>
 <td role="cell" data-label="نوع درخواست"><div className="record-value">{types[r.kind||r.type]}{!r.kind&&r.leavetype&&<small> — {r.leavetype}</small>}</div></td><td role="cell" data-label="تاریخ"><div className="record-value">{formatJalali(r.date)}{r.type==="daily"&&r.enddate!==r.date?" تا "+formatJalali(r.enddate):""}</div></td>
 <td role="cell" data-label="ساعت"><div className="record-value">{r.starttime||r.endtime?(r.starttime||"—")+" / "+(r.endtime||"—"):"—"}</div></td>
 <td role="cell" data-label="جانشین / مکان"><div className="record-value">{r.location||r.replacement||"—"}</div></td><td role="cell" data-label="وضعیت"><div className="record-value">{statuses[r.status]||r.status}</div></td>
 <td role="cell" data-label="عملیات" data-action-cell=""><div className={Styles.requestRowActions}><button type="button" className={`${Styles.secondarybutton} ${Styles.requestDetailsButton}`} disabled={busy} onClick={()=>r.kind?open(r.id):openLeave(r.id)}>مشاهده جزئیات</button>{(r.status==="approved"||(r.kind&&r.status==="rejected"))&&<button type="button" className={`${Styles.secondarybutton} ${Styles.requestPrintButton}`} disabled={busy} onClick={()=>r.kind?open(r.id,true):openLeave(r.id,true)}>چاپ</button>}{r.status==="pending_head"&&<button type="button" className={Styles.secondarybutton+" "+Styles.requestEditButton} disabled={busy} onClick={()=>{setError("");setEditing(r)}}>ویرایش</button>}{["pending_head","pending_hr"].includes(r.status)&&<button type="button" className={Styles.secondarybutton+" "+Styles.requestWithdrawButton} disabled={busy} onClick={()=>{if(confirm("درخواست لغو شود؟ سوابق آن حفظ خواهد شد."))change(r,null)}}>لغو</button>}</div></td></tr>)}</tbody>
 </table></div>}</div>
 {detail&&<div ref={detailRef} className={Styles.card+" "+Styles.attendanceDetails}>
 <h2>{types[detail.kind]}</h2><p>{detail.employee_name} — {detail.employee_position}</p>
 <p>{formatJalali(detail.date)} — {statuses[detail.status]}</p>{detail.change_note&&<p>{detail.change_note}</p>}
 <p>ساعت درخواستی: {detail.starttime||"—"} / {detail.endtime||"—"}</p>
 {detail.location&&<p>مکان: {detail.location}</p>}<p>شرح علت: {detail.reason}</p>
 {detail.status==="approved"&&<p>ساعت تأییدشده: {detail.approved_starttime||"—"} / {detail.approved_endtime||"—"}</p>}
 <h3>ترددهای ثبت شده</h3>{detail.punches.length?detail.punches.map((p,i)=><p key={i}>{p.occurred_at.slice(11)} — {p.source}</p>):<p>بدون تردد</p>}
 <h3>سوابق بررسی</h3>{detail.actions.length?detail.actions.map(a=><p key={a.id}>{a.name} — {a.stage==="head"?"مدیر مستقیم":"منابع انسانی"} — {a.decision==="approve"?"تأیید":"رد"} — {a.note}</p>):<p>هنوز بررسی نشده است</p>}
 {(detail.status==="approved"||detail.status==="rejected")&&<button type="button" className={Styles.secondarybutton} onClick={()=>setPrint(detail)}>چاپ فرم</button>}
 <button type="button" className={Styles.secondarybutton} onClick={()=>setDetail(null)}>بستن جزئیات</button></div>}
 {leaveDetail&&<RequestDetails key={leaveDetail.id} request={leaveDetail} readOnly hr busy={busy} onClose={()=>setLeaveDetail(null)}/>}
 {leavePrint&&<LeavePrint key={leavePrint.id} request={leavePrint} onClose={()=>setLeavePrint(null)}/>}
 {print&&<AttendancePrint key={print.id} request={print} onClose={()=>setPrint(null)}/>}
 </section>
}
export default MyRequests;
