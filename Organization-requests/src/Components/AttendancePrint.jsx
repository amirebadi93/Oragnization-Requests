import { persianRole } from "../roleLabels";
import { useState } from "react";
import { createPortal } from "react-dom";
import { formatJalali, formatJalaliTimestamp } from "../jalali";
import { statuses } from "../api";
import P from "../Styles/LeavePrint.module.css";
import S from "../Styles/AttendancePrint.module.css";

const fa = value => String(value ?? "").replace(/[0-9]/g, n => "۰۱۲۳۴۵۶۷۸۹"[Number(n)]);
const stamp = value => value ? formatJalaliTimestamp(value) : "—";
const day = value => stamp(value).split(/[،,\s]/)[0];
const kinds = {forgotten:"فرم فراموشی ثبت ساعت کاری",mission:"فرم مأموریت"};
const punchNames = {entry:"ورود",exit:"خروج",both:"ورود و خروج"};
const decision = a => a ? a.decision === "approve" ? "تأیید" : "رد" : "در انتظار بررسی";

export default function AttendancePrint({request:r,onClose}) {
  const [loaded,setLoaded]=useState(false),[error,setError]=useState(false);
  const mission=r.kind==="mission", w=mission?612:595.32, h=mission?378:415;
  const actions=r.actions||[];
  const head=actions.find(a=>a.stage==="head"), hr=actions.find(a=>a.stage==="hr");
  function field(key,value,x,y,width,opts={}) {
    if(value==null||value==="")return null;
    const valueString=String(value);
    const size=opts.size||Math.max(5,Math.min(10,width/(Math.max(1,valueString.length)*0.58)));
    return <span key={key} className={S.field} title={valueString} style={{left:x/w*100+"%",top:y/h*100+"%",width:width/w*100+"%",fontSize:size/w*100+"cqw",background:opts.clear?"white":undefined,textAlign:opts.align||"center",fontWeight:opts.bold?700:undefined}}>{valueString}</span>;
  }
  function mark(key,x,y,size=9) {
    return <span key={key} className={S.mark} style={{left:x/w*100+"%",top:y/h*100+"%",width:size/w*100+"%",fontSize:size/w*100+"cqw"}}>✓</span>;
  }
  const cover={clear:true};
  const fields=mission?[
    field("name",r.employee_name,431.6,107.5,69.2,cover),
    field("position",persianRole(r.employee_position),307.9,107.5,69.1,cover),
    field("date",formatJalali(r.date),195.3,108,30.7,{...cover,size:6.5}),
    field("start",fa(r.starttime),134.2,108,19.2,{...cover,size:6.5}),
    field("end",fa(r.endtime),73.4,108,19.3,{...cover,size:6.5}),
    field("location",r.location,295.9,137.5,203.5,cover),
    field("requested",day(r.created_at),449.1,161,59.6,cover),
    field("note",head?.note,213.4,271.5,251.6,cover),
    field("head",head?.name,67,300.5,57.6,cover),
    field("head-position",persianRole(head?.position),389.4,300.5,115.2,cover),
    head?.decision==="approve"?mark("approve",136.1,237,10):head?.decision==="reject"?mark("reject",263.6,237,10):null,
  ]:[
    field("name",r.employee_name,478.7,102.7,74.4,cover),
    field("position",persianRole(r.employee_position),361.3,102.7,74.4,cover),
    field("date",formatJalali(r.date),196.6,102.7,47.4,cover),
    field("requested",day(r.created_at),55,143,90),
    field("entry",fa(r.starttime),458.9,217.2,54.1,cover),
    field("exit",fa(r.endtime),318.1,217.2,54.1,cover),
    field("reason",r.reason,40,265,530,{align:"right"}),
    field("reviewed",day(head?.created_at),55,279,90),
    field("head-note",head?.note,192.2,342.5,285.1,cover),
    field("head",head?.name,310,364.5,150),
    field("head-position",persianRole(head?.position),55,365,125),
    field("repair-reject-label",head?.decision==="reject"?"تأیید نمی‌شود ☑":"تأیید نمی‌شود □",85,319.8,90,{clear:true,size:9.5,bold:true}),
    head?.decision==="approve"?mark("approve",387.2,320,7):null,
    r.punch_type==="entry"?mark("type-entry",490.2,192,7):r.punch_type==="exit"?mark("type-exit",392.7,192,7):r.punch_type==="both"?mark("type-both",268,192,7):null,
  ];
  return createPortal(<div className={P.overlay+" "+S.overlay} role="dialog" aria-modal="true" aria-label="پیش نمایش چاپ" onKeyDown={e=>{if(e.key==="Escape")onClose();}}>
    <div className={P.toolbar}><strong>پیش نمایش {kinds[r.kind]}</strong>
      <button type="button" disabled={!loaded||error} onClick={()=>window.print()}>چاپ فرم</button>
      <button type="button" onClick={onClose}>بستن</button>
    </div>
    {error&&<p role="alert" className={P.error}>قالب چاپ یافت نشد. فایل‌های forgotten.png و mission.png را در پوشه public/forms قرار دهید.</p>}
    <div className={P.previewScroll} data-scroll-table="" tabIndex={0} role="region" aria-label="پیش نمایش فرم"><article className={S.sheet}>
      <div className={S.template} style={{aspectRatio:w+"/"+h}}>
        <img src={import.meta.env.BASE_URL+"forms/"+r.kind+".png"} alt={kinds[r.kind]+" — نادیا پرواز"} onLoad={()=>setLoaded(true)} onError={()=>setError(true)}/>
        {loaded&&!error&&fields}
      </div>
      {loaded&&!error&&<section className={S.audit} dir="rtl">
        <h2>اطلاعات ثبت و بررسی الکترونیکی</h2>
        <div className={S.auditGrid}>
          <div>شماره درخواست: {fa(r.id)}</div><div>وضعیت نهایی: {statuses[r.status]||r.status}</div>
          <div>نام و نام خانوادگی: {r.employee_name}</div><div>سمت: {persianRole(r.employee_position)||"—"}</div>
          <div>تاریخ: {formatJalali(r.date)}</div><div>زمان ثبت: {stamp(r.created_at)}</div>
          {!mission&&<div>نوع فراموشی: {punchNames[r.punch_type]||"—"}</div>}
          <div>ساعت درخواستی: <bdi>{fa(r.starttime)||"—"} – {fa(r.endtime)||"—"}</bdi></div>
          {r.status==="approved"&&<div>ساعت تأییدشده: <bdi>{fa(r.approved_starttime)||"—"} – {fa(r.approved_endtime)||"—"}</bdi></div>}
        </div>
        {mission&&<p><b>مکان مأموریت: </b>{r.location||"—"}</p>}
        <p><b>شرح علت و توضیحات کارمند: </b>{r.reason||"—"}</p>
        {[["مدیر مستقیم",head],["منابع انسانی",hr]].map(([label,a])=><div key={label} className={S.action}>
          <strong>{label}: {a?decision(a):r.status==="rejected"?"انجام نشده":"در انتظار بررسی"}</strong>
          {a&&<><p>{a.name} — {persianRole(a.position)||"—"} — {stamp(a.created_at)}{a.self_approval?" — تأیید شخصی":""}</p>{a.note&&<p>توضیحات: {a.note}</p>}</>}
        </div>)}
        <small>این اطلاعات از سوابق سامانه پرسنلی استخراج شده‌اند. محل امضا برای امضای دستی خالی است.</small>
      </section>}
    </article></div>
  </div>,document.body);
}
