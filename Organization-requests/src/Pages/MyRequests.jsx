import { useEffect, useRef, useState } from "react";
import { formatJalali } from "../jalali";
import {api,statuses} from "../api";
import Styles from "../Styles/Employee.module.css";
import AttendancePrint from "../Components/AttendancePrint";

const types={hourly:"مرخصی ساعتی",daily:"مرخصی روزانه",forgotten:"درخواست فراموشی تردد",mission:"درخواست مأموریت"};
function MyRequests({requests}){
 const [detail,setDetail]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const [print,setPrint]=useState(null);
 const detailRef=useRef(null);
 useEffect(()=>{if(detail)detailRef.current?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"});},[detail]);
 async function open(id){
  setBusy(true);setError("");
  try{setDetail(await api("/attendance/requests/"+id));}catch(e){setError(e.message)}finally{setBusy(false)}
 }
 const rows=[...requests].sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||""))||b.id-a.id);
 return <section className={Styles.page}>
 <h1>درخواست‌های من</h1>{error&&<p role="alert">{error}</p>}
 <div className={Styles.card}>
 {!rows.length?<p>هنوز درخواستی ثبت نشده است.</p>:<div className={Styles.tablewrap}><table className={Styles.table}>
 <thead><tr>{["نوع درخواست","تاریخ","ساعت","جانشین / مکان","وضعیت","عملیات"].map(x=><th key={x}>{x}</th>)}</tr></thead>
 <tbody>{rows.map(r=><tr key={(r.kind?"attendance:":"leave:")+r.id}>
 <td>{types[r.kind||r.type]}{r.paid_minutes!=null&&<small> — استحقاقی {r.paid_minutes} دقیقه، استعلاجی {r.sick_minutes} دقیقه، بدون حقوق {r.unpaid_minutes} دقیقه، افزایش سهمیه {r.extra_minutes} دقیقه</small>}</td><td>{formatJalali(r.date)}{r.type==="daily"&&r.enddate!==r.date?" تا "+formatJalali(r.enddate):""}</td>
 <td>{r.starttime||r.endtime?(r.starttime||"—")+" / "+(r.endtime||"—"):"—"}</td>
 <td>{r.location||r.replacement||"—"}</td><td>{r.status}</td>
 <td>{r.kind?<button type="button" className={Styles.secondarybutton} disabled={busy} onClick={()=>open(r.id)}>جزئیات</button>:"—"}</td></tr>)}</tbody>
 </table></div>}</div>
 {detail&&<div ref={detailRef} className={Styles.card+" "+Styles.attendanceDetails}>
 <h2>{types[detail.kind]}</h2><p>{detail.employee_name} — {detail.employee_position}</p>
 <p>{formatJalali(detail.date)} — {statuses[detail.status]}</p>
 <p>ساعت درخواستی: {detail.starttime||"—"} / {detail.endtime||"—"}</p>
 {detail.location&&<p>مکان: {detail.location}</p>}<p>شرح علت: {detail.reason}</p>
 {detail.status==="approved"&&<p>ساعت تأییدشده: {detail.approved_starttime||"—"} / {detail.approved_endtime||"—"}</p>}
 <h3>ترددهای ثبت شده</h3>{detail.punches.length?detail.punches.map((p,i)=><p key={i}>{p.occurred_at.slice(11)} — {p.source}</p>):<p>بدون تردد</p>}
 <h3>سوابق بررسی</h3>{detail.actions.length?detail.actions.map(a=><p key={a.id}>{a.name} — {a.stage==="head"?"مدیر مستقیم":"منابع انسانی"} — {a.decision==="approve"?"تأیید":"رد"} — {a.note}</p>):<p>هنوز بررسی نشده است</p>}
 {(detail.status==="approved"||detail.status==="rejected")&&<button type="button" className={Styles.secondarybutton} onClick={()=>setPrint(detail)}>چاپ فرم</button>}
 <button type="button" className={Styles.secondarybutton} onClick={()=>setDetail(null)}>بستن جزئیات</button></div>}
 {print&&<AttendancePrint key={print.id} request={print} onClose={()=>setPrint(null)}/>}
 </section>
}
export default MyRequests;
