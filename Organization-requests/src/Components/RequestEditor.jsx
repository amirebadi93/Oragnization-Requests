import {useState} from "react";
import {formatJalali,jalaliToISO} from "../jalali";
import JalaliDateInput from "./JalaliDateInput";
import TimePicker from "./TimePicker";
import S from "../Styles/Employee.module.css";
export default function RequestEditor({request:r,busy,onSave,onClose,error}){
 const attendance=Boolean(r.kind);
 const [type,setType]=useState(r.kind||r.type),[date,setDate]=useState(formatJalali(r.date)),[enddate,setEnddate]=useState(formatJalali(r.enddate||r.date));
 const [start,setStart]=useState(r.starttime||""),[end,setEnd]=useState(r.endtime||""),[punch,setPunch]=useState(r.punch_type||"both");
 const [leaveType,setLeaveType]=useState(r.leavetype||"استحقاقی"),[replacement,setReplacement]=useState(r.replacement||""),[location,setLocation]=useState(r.location||""),[reason,setReason]=useState(r.reason||""),[localError,setLocalError]=useState("");
 const needsStart=type==="hourly"||type==="mission"||(type==="forgotten"&&punch!=="exit");
 const needsEnd=type==="hourly"||type==="mission"||(type==="forgotten"&&punch!=="entry");
 function submit(e){
  e.preventDefault();setLocalError("");
  try{
   const d=jalaliToISO(date),last=type==="daily"?jalaliToISO(enddate):d;
   if(last<d||(needsStart&&!start)||(needsEnd&&!end)||(needsStart&&needsEnd&&end<=start))throw Error("تاریخ یا ساعت نامعتبر است");
   onSave(attendance?{kind:type,date:d,punch_type:punch,starttime:start,endtime:end,location,reason}:{type,date:d,enddate:last,starttime:start,endtime:end,leavetype:leaveType,replacement});
  }catch(e){setLocalError(e.message)}
 }
 return <><h2>ویرایش درخواست</h2><p>ویرایش فقط پیش از اولین تأیید امکان‌پذیر است.</p>{(localError||error)&&<p role="alert" className={(localError||error)==="بازه زمانی مرخصی با درخواست در انتظار بررسی یا تأییدشده تداخل دارد"?S.leaveOverlapWarning:S.fieldError}>{localError||error}</p>}
 <form className={S.requestform} onSubmit={submit}>
 <label>نوع درخواست<select value={type} onChange={e=>setType(e.target.value)}>{Object.entries(attendance?{forgotten:"فراموشی تردد",mission:"مأموریت"}:{hourly:"مرخصی ساعتی",daily:"مرخصی روزانه"}).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
 <JalaliDateInput name="edit-date" label="تاریخ شروع" value={date} onChange={setDate}/>
 {type==="daily"&&<JalaliDateInput name="edit-end" label="تاریخ پایان" value={enddate} onChange={setEnddate}/>}
 {!attendance&&<label>نوع مرخصی<select value={leaveType} onChange={e=>setLeaveType(e.target.value)}>{["استحقاقی","استعلاجی","بدون حقوق"].map(v=><option key={v} value={v}>{v}</option>)}</select></label>}
 {type==="forgotten"&&<label>نوع تردد<select value={punch} onChange={e=>setPunch(e.target.value)}><option value="entry">ورود</option><option value="exit">خروج</option><option value="both">ورود و خروج</option></select></label>}
 {needsStart&&<label>ساعت شروع / ورود<TimePicker name="edit-start" value={start} onValueChange={setStart} required/></label>}
 {needsEnd&&<label>ساعت پایان / خروج<TimePicker name="edit-end-time" value={end} onValueChange={setEnd} required/></label>}
 {!attendance&&<label>همکار جانشین<input required maxLength={150} value={replacement} onChange={e=>setReplacement(e.target.value)}/></label>}
 {type==="mission"&&<label>مکان مأموریت<input required maxLength={500} value={location} onChange={e=>setLocation(e.target.value)}/></label>}
 {attendance&&<label>توضیحات<textarea required maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
 <div className={S.editRequestActions}><button type="submit" className={S.primarybutton} disabled={busy}>ذخیره تغییرات</button><button type="button" className={S.secondarybutton} disabled={busy} onClick={onClose}>انصراف</button></div>
 </form></>;
}
