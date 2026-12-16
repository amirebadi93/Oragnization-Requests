import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import S from "../Styles/TimePicker.module.css";
import E from "../Styles/Employee.module.css";

const pad = n => String(n).padStart(2, "0");
const hours = Array.from({length:12}, (_,i)=>pad(i+1));
const minutes = Array.from({length:60}, (_,i)=>pad(i));
const periods = ["AM","PM"];
function split(value) {
  const valid = /^([01]\d|2[0-3]):[0-5]\d$/.test(value || "");
  const [h,m] = (valid ? value : "10:00").split(":").map(Number);
  return [pad(h%12||12),pad(m),h>=12?"PM":"AM"];
}

export default function TimePicker({name,required=false,value,onValueChange,onFieldChange,error="",label="انتخاب ساعت"}) {
  const inputRef=useRef(null), triggerRef=useRef(null), popupRef=useRef(null);
  const id=useId();
  const [localValue,setLocalValue]=useState("");
  const current=value ?? localValue;
  const [open,setOpen]=useState(false),[position,setPosition]=useState({}),[draft,setDraft]=useState(["10","00","AM"]);
  useEffect(()=>{
    const el=inputRef.current,form=el?.form;
    if(!form)return;
    const reset=()=>{setLocalValue("");el.setCustomValidity("");setOpen(false);};
    form.addEventListener("reset",reset);
    return()=>form.removeEventListener("reset",reset);
  },[]);
  function show() {
    if(open){setOpen(false);return;}
    const r=triggerRef.current.getBoundingClientRect();
    const width=Math.min(300,window.innerWidth-24);
    const maxHeight=Math.max(48,Math.min(350,window.innerHeight-24));
    const above=r.bottom+8+maxHeight>window.innerHeight-12;
    const top=above?Math.max(12,r.top-maxHeight-8):r.bottom+8;
    setPosition({left:Math.max(12,Math.min(r.right-width,window.innerWidth-width-12)),top,width,maxHeight,"--picker-origin":above?"bottom right":"top right"});
    setDraft(split(inputRef.current.value));
    setOpen(true);
  }
  useEffect(()=>{
    if(!open)return;
    const root=popupRef.current;
    for(const col of root.querySelectorAll("[data-column]")){
      const selected=col.querySelector('[aria-selected="true"]');
      if(selected)col.scrollTop=selected.offsetTop-col.offsetTop-(col.clientHeight-selected.offsetHeight)/2;
    }
    root.querySelector('[aria-selected="true"]')?.focus({preventScroll:true});
    function outside(e){if(!root.contains(e.target)&&!triggerRef.current?.contains(e.target)&&e.target!==inputRef.current)setOpen(false);}
    function escape(e){if(e.key==="Escape"){e.preventDefault();setOpen(false);triggerRef.current?.focus({preventScroll:true});}}
    function viewport(e){if(!root.contains(e.target))setOpen(false);}
    document.addEventListener("pointerdown",outside);
    document.addEventListener("keydown",escape);
    window.addEventListener("resize",viewport);
    window.addEventListener("scroll",viewport,true);
    return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);window.removeEventListener("resize",viewport);window.removeEventListener("scroll",viewport,true);};
  },[open]);
  function choose(i,v){setDraft(old=>old.map((x,j)=>i===j?v:x));}
  function commit(){
    const next=pad(Number(draft[0])%12+(draft[2]==="PM"?12:0))+":"+draft[1];
    if(value===undefined)setLocalValue(next);
    inputRef.current.setCustomValidity("");
    onValueChange?.(next);
    onFieldChange?.(inputRef.current);
    setOpen(false);
    triggerRef.current?.focus({preventScroll:true});
  }
  function keyboard(e,options,i,index){
    const target=e.key==="ArrowDown"?Math.min(index+1,options.length-1):e.key==="ArrowUp"?Math.max(index-1,0):e.key==="Home"?0:e.key==="End"?options.length-1:null;
    if(target===null)return;
    e.preventDefault();
    choose(i,options[target]);
    const button=e.currentTarget.parentElement.children[target];
    button.focus({preventScroll:true});
    const wheel=button.parentElement;
    wheel.scrollTo({top:button.offsetTop-(wheel.clientHeight-button.offsetHeight)/2,behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  }
  return <span className={S.field}>
    <input ref={inputRef} name={name} type="text" inputMode="numeric" dir="ltr"
      pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]" maxLength={5} placeholder="HH:MM"
      required={required} value={current} aria-invalid={!!error} aria-describedby={error?id+"-error":undefined}
      onChange={e=>{
        const el=e.currentTarget;
        el.setCustomValidity(el.value&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(el.value)?"ساعت را به صورت HH:MM وارد کنید":"");
        if(value===undefined)setLocalValue(el.value);
        onValueChange?.(el.value);
        onFieldChange?.(el);
      }}
      className={S.input}/>
    <button ref={triggerRef} type="button" className={S.trigger} aria-label={label}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} onClick={show}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg>
    </button>
    {open&&createPortal(<div ref={popupRef} id={id} role="dialog" aria-label={label} dir="ltr" className={S.popup} style={position} onClick={e=>e.stopPropagation()}>
      <div className={S.preview}>{draft[0]}:{draft[1]} <small>{draft[2]}</small></div>
      <div className={S.columns}>
        {[hours,minutes,periods].map((options,i)=><div key={i} className={S.group}>
          <div className={S.caption}>{["Hour","Minute","AM / PM"][i]}</div>
          <div role="listbox" aria-label={["Hour","Minute","AM or PM"][i]} data-column className={S.wheel}>
            {options.map((v,index)=><button type="button" role="option" aria-selected={draft[i]===v}
              tabIndex={draft[i]===v?0:-1} key={v} className={S.option} onClick={()=>choose(i,v)}
              onKeyDown={e=>keyboard(e,options,i,index)}>{v}</button>)}
          </div>
        </div>)}
      </div>
      <div className={S.actions} dir="rtl"><button type="button" onClick={commit}>تأیید</button><button type="button" onClick={()=>{setOpen(false);triggerRef.current?.focus({preventScroll:true})}}>لغو</button></div>
    </div>,document.body)}
    {error&&<span id={id+"-error"} role="alert" className={E.fieldError}>{error}</span>}
  </span>;
}
