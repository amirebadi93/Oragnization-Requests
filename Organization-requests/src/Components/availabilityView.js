// Keep the operational board focused on unavailable employees and planned leave.
export const availabilityStatus = r => r.state==="not_arrived"?"not_arrived":r.state==="exited"?"exited":r.leave.length?"on_leave":null;
export function availabilityRows(rows,department="",filter="all"){
 return rows.filter(r=>{
  if(department&&r.department!==department)return false;
  const status=availabilityStatus(r);
  return filter==="all"?status!==null:filter==="leave"?r.leave.length>0:filter==="missing"?status==="not_arrived":filter==="exited"?status==="exited":false;
 });
}
