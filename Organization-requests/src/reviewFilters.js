// Derive filter choices only from the requests the reviewer is authorized to see.
// IDs, rather than display names, keep employees with identical names distinct.
export function requestFilterOptions(rows,department="all"){
 const departments=new Map(),employees=new Map();
 for(const r of rows){
  if(r.department_id!=null)departments.set(String(r.department_id),r.department||String(r.department_id));
  if((department==="all"||String(r.department_id)===department)&&r.user_id!=null)
   employees.set(String(r.user_id),r.employee_name||String(r.user_id));
 }
 const options=m=>[...m].map(([value,label])=>({value,label})).sort((a,b)=>a.label.localeCompare(b.label,"fa")||a.value.localeCompare(b.value));
 return {departments:options(departments),employees:options(employees)};
}
export function filterReviewRequests(rows,{status="all",department="all",person="all",order="desc"}={}){
 const direction=order==="asc"?1:-1;
 return rows.filter(r=>(status==="all"||r.status===status)&&(department==="all"||String(r.department_id)===department)&&(person==="all"||String(r.user_id)===person))
 .sort((a,b)=>direction*(String(a.date||"").localeCompare(String(b.date||""))||String(a.starttime||a.endtime||"").localeCompare(String(b.starttime||b.endtime||""))||a.id-b.id));
}
