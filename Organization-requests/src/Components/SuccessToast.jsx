import { useEffect } from "react";
import { createPortal } from "react-dom";
import S from "../Styles/SuccessToast.module.css";
export default function SuccessToast({message,onClose}){
  useEffect(()=>{
    const timer=window.setTimeout(()=>onClose(""),5000);
    return ()=>window.clearTimeout(timer);
  },[message,onClose]);
  return createPortal(<aside className={S.toast} dir="rtl">
    <span className={S.icon} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4 4L19 6"/></svg></span>
    <div role="status" aria-live="polite" className={S.content}><strong>عملیات موفق</strong><span>{message}</span></div>
    <button className={S.close} type="button" aria-label="بستن پیام" onClick={()=>onClose("")}>×</button>
  </aside>,document.body);
}
