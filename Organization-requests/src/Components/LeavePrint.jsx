import { persianRole } from '../roleLabels';
import {useState} from 'react';
import {createPortal} from 'react-dom';
import {formatJalali,formatJalaliTimestamp} from '../jalali';
import P from '../Styles/LeavePrint.module.css';
const fa=x=>x==null?'':String(x).replace(/[0-9]/g,n=>'۰۱۲۳۴۵۶۷۸۹'[Number(n)]);
export default function LeavePrint({request:r,onClose}){
 const daily=r.type==='daily',w=daily?595.32:595.2,h=daily?841.92:841.8;
 const [loaded,setLoaded]=useState(false),[error,setError]=useState(false);
 const approver=r.actions?.findLast(a=>a.stage==='hr'&&a.decision==='approve');
 const src='/forms/'+(daily?'daily':'hourly')+'.png';
 function text(key,value,x,y,width,clear=false){
  if(value==null||value==='')return null;
  const size=Math.max(5,Math.min(9,width/(String(value).length*.65)));
  return <span key={key} className={P.field} style={{left:x/w*100+'%',top:y/h*100+'%',width:width/w*100+'%',fontSize:size/w*100+'cqw',background:clear?'white':'transparent'}}>{value}</span>
 }
 function check(key,x,y){return <span key={key} className={P.check} style={{left:x/w*100+'%',top:y/h*100+'%',width:8/w*100+'%',height:10/h*100+'%'}}>✓</span>}
 // Keep the original A4 coordinates; crop only the unused white page area.
 const cropTop=daily?45:17;
 const shift=daily?28.4:0;
 const fields=[
 text('name',r.employee_name,daily?409.5:404.7,118.3+shift,daily?97:101,true),
 text('position',persianRole(r.employee_position),daily?272.2:267.4,118.3+shift,97,true),
 text('start',daily?formatJalali(r.date):fa(r.starttime),daily?78.1:76.3,118.3+shift,daily?61.8:53,true),
 text('end',daily?formatJalali(r.enddate):fa(r.endtime),daily?445.9:451.8,133.7+shift,daily?61.8:53,true),
 text('duration',daily?fa(r.days):formatJalali(r.date),daily?381.6:369.6,133.7+shift,daily?35.4:61.8,true),
 text('requestdate',formatJalaliTimestamp(r.created_at).split(/[،,\s]/)[0],100,156.8+shift,100),
 text('replacement',r.replacement,405,210.4+(daily?28.8:0),101,true),
 text('covered',r.employee_name,242.5,210.4+(daily?28.8:0),88,true),
 text('approver',approver?.name,300,320.1+(daily?28.8:0),175),
 text('approverposition',persianRole(approver?.position),75,320.6+(daily?28.8:0),126),
 check('approved',daily?357.8:357.4,daily?306.1:277.3)
 ];
 if(!daily&&r.leavetype){fields.push(text('leaveType','نوع مرخصی درخواستی: '+r.leavetype,50,370,495,true));}
 if(r.paid_minutes!=null){fields.push(text('allocation','تفکیک کل درخواست (دقیقه): استحقاقی '+fa(r.paid_minutes)+'، استعلاجی '+fa(r.sick_minutes)+'، بدون حقوق '+fa(r.unpaid_minutes)+'، افزایش سهمیه '+fa(r.extra_minutes),50,daily?410:381,495,true));}
 if(r.usage&&(r.usage.present_minutes>0||r.usage.overlap_minutes>0)){const u=r.usage;fields.push(text('usage',(u.attendance_verified?'کارکرد واقعی':'تطبیق اولیه')+' (دقیقه): درخواست '+fa(u.requested_minutes)+'، حضور '+fa(u.present_minutes)+'، هم‌پوشانی '+fa(u.overlap_minutes||0)+'، مصرف '+fa(u.used_minutes)+'، بازگشت '+fa(u.refund_minutes-u.grant_reversed_minutes),50,daily?421:392,495,true));fields.push(text('usageAllocation','مصرف واقعی: استحقاقی '+fa(u.paid_minutes)+'، استعلاجی '+fa(u.sick_minutes)+'، بدون حقوق '+fa(u.unpaid_minutes)+'، افزایش سهمیه '+fa(u.extra_minutes),50,daily?432:403,495,true));}
 if(daily&&!(r.paid_minutes!=null&&((r.sick_minutes>0&&r.leavetype!=='استعلاجی')||(r.unpaid_minutes>0&&r.leavetype!=='بدون حقوق')))){const x={'استعلاجی':444.3,'استحقاقی':357.4,'بدون حقوق':261.8}[r.leavetype];if(x!=null)fields.push(check('category',x,213.9))}
 return createPortal(<div className={P.overlay+" "+P.leaveOverlay} role="dialog" aria-modal="true" aria-label="پیش نمایش چاپ"><div className={P.toolbar}><strong>پیش نمایش فرم مرخصی — A5 افقی</strong><button disabled={!loaded||error} onClick={()=>window.print()}>چاپ فرم</button><button onClick={onClose}>بستن</button></div>{error&&<p className={P.error}>فایل قالب چاپ یافت نشد. پوشه public/forms را اضافه کنید.</p>}<div className={P.previewScroll} data-scroll-table="" tabIndex={0} role="region" aria-label="پیش نمایش فرم"><div className={P.leaveSheet}><article className={P.paper} style={{aspectRatio:w+'/'+h,top:-(cropTop/w*210/148)*100+"%"}}><img src={src} alt="فرم اصلی نادیا پرواز" onLoad={()=>setLoaded(true)} onError={()=>setError(true)}/>{fields}</article></div></div></div>,document.body)
}
