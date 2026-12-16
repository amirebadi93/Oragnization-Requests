import {useState} from "react";
import AttendancePrint from "./AttendancePrint";
import TimePicker from "./TimePicker";
import {formatJalali,formatJalaliTimestamp} from "../jalali";
import {statuses} from "../api";
import {reviewTypes,reviewPrintable,canExtendMission} from "../reviewFilters";
import S from "../Styles/Admin.module.css";
const punchTitles={entry:"ورود",exit:"خروج",both:"ورود و خروج"};
export default function AttendanceReviewDetails({request:r,employee,hr,busy,error,onClose,onDecision}){
 const [note,setNote]=useState(""),[extension,setExtension]=useState(r.endtime||""),[printing,setPrinting]=useState(false);
 const can=r.status==="pending_head"&&r.head_user_id===employee.id&&r.user_id!==employee.id||r.status==="pending_hr"&&hr&&(r.user_id!==employee.id||employee.kind==="hr_manager");
 const extend=canExtendMission(r,employee);
 const fields=[["نام پرسنل",r.employee_name],["واحد",r.department],["سمت",r.employee_position],["نوع درخواست",reviewTypes[r.kind]],["تاریخ",formatJalali(r.date)],...(r.punch_type?[["نوع فراموشی",punchTitles[r.punch_type]]]:[]),["ساعت شروع / ورود",r.starttime],["ساعت پایان / خروج",r.endtime],...(r.location?[["مکان مأموریت",r.location]]:[]),...(r.status==="approved"?[["ساعت تأییدشده",(r.approved_starttime||"—")+" / "+(r.approved_endtime||"—")]]:[]),["زمان ثبت",formatJalaliTimestamp(r.created_at)],["وضعیت",statuses[r.status]]];
 if(printing)return <AttendancePrint request={r} onClose={()=>setPrinting(false)}/>;
 return <div className={S.detailOverlay}><section className={S.detailDialog} role="dialog" aria-modal="true" aria-label="جزئیات درخواست">
  <header className={S.sectionTitle}><h2>جزئیات {reviewTypes[r.kind]}</h2><div className={S.detailHeaderActions}>{reviewPrintable(r,hr)&&<button type="button" className={S.closeDetails} disabled={busy} onClick={()=>setPrinting(true)}>چاپ فرم</button>}<button type="button" className={S.closeDetails} disabled={busy} onClick={onClose}>بستن</button></div></header>
  {error&&<p role="alert" className={S.error}>{error}</p>}
  {r.change_note&&<p className={S.lifecycleNotice}>{r.change_note}</p>}
  <dl className={S.detailGrid}>{fields.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v??"—"}</dd></div>)}</dl>
  <div className={S.historyItem}><h3>شرح علت و توضیحات</h3><p>{r.reason}</p></div>
  <div className={S.historyItem}><h3>ترددهای ثبت شده</h3>{r.punches.length?r.punches.map((p,i)=><p key={i}><bdi>{p.occurred_at.slice(11,16)}</bdi> — {p.source} — {punchTitles[p.direction]||"جهت نامشخص"}</p>):<p>بدون تردد</p>}</div>
  <div className={S.historyItem}><h3>سوابق بررسی</h3>{r.actions.length?r.actions.map(a=><div className={S.historyItem} key={a.id}><strong>{a.stage==="head"?"مدیر مستقیم":"منابع انسانی"} — {a.decision==="approve"?"تأیید":"رد"}</strong><p>{a.name} — {formatJalaliTimestamp(a.created_at)}</p>{a.note&&<p>{a.note}</p>}</div>):<p>هنوز بررسی نشده است</p>}</div>
  {can&&<div className={S.decision}>
   {extend&&<label>پایان مأموریت تأییدشده<TimePicker value={extension} onValueChange={setExtension} label="انتخاب پایان مأموریت"/><small>برای تغییر ساعت، تردد واقعی و توضیحات الزامی است.</small></label>}
   <label>توضیحات بررسی<textarea value={note} maxLength={1000} onChange={e=>setNote(e.target.value)}/></label>
   <div className={S.actions}><button type="button" disabled={busy||extend&&(!extension||extension<r.endtime||extension!==r.endtime&&!note.trim())} onClick={()=>onDecision("approve",note,extend?{approved_endtime:extension}:{})}>تأیید درخواست</button><button type="button" disabled={busy||!note.trim()} onClick={()=>onDecision("reject",note)}>رد درخواست</button></div>
  </div>}
 </section></div>;
}
