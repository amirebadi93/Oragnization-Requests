import {useEffect} from "react";
// Shared breakpoint and keyboard dismissal for both workspaces.
export default function useMobileMenu(open,setOpen,id){
 useEffect(()=>{
  if(!open)return;
  const query=window.matchMedia("(max-width: 1024px)");
  if(!query.matches)return;
  const trigger=document.activeElement,drawer=document.getElementById(id);
  document.body.setAttribute("data-mobile-menu-open","");
  drawer?.querySelector("button")?.focus({preventScroll:true});
  const resize=()=>{if(!query.matches)setOpen(false);};
  const key=e=>{
   if(e.key==="Escape"){e.preventDefault();setOpen(false);return;}
   if(e.key!=="Tab"||!drawer)return;
   const targets=[...drawer.querySelectorAll('button:not(:disabled),a[href]')].filter(el=>el.getClientRects().length);
   if(!targets.length)return;
   const first=targets[0],last=targets.at(-1),active=document.activeElement;
   if(!drawer.contains(active)||e.shiftKey&&active===first||!e.shiftKey&&active===last){
    e.preventDefault();(e.shiftKey?last:first).focus();
   }
  };
  query.addEventListener("change",resize);
  document.addEventListener("keydown",key);
  return()=>{
   document.body.removeAttribute("data-mobile-menu-open");
   query.removeEventListener("change",resize);
   document.removeEventListener("keydown",key);
   if(query.matches&&trigger instanceof HTMLElement&&trigger.isConnected)trigger.focus({preventScroll:true});
  };
 },[open,setOpen,id]);
}
