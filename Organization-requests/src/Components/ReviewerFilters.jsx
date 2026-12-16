import {requestFilterOptions} from "../reviewFilters";
import S from "../Styles/Admin.module.css";
import E from "../Styles/Employee.module.css";
export default function ReviewerFilters({rows,department,person,onDepartmentChange,onPersonChange,order,onOrderChange}){
 const options=requestFilterOptions(rows,department);
 return <>
  <select className={E.attendanceSelect+" "+S.reviewSelect} aria-label="واحد سازمانی" value={department} onChange={e=>{onDepartmentChange(e.target.value);onPersonChange("all")}}>
   <option value="all">همه واحدها</option>
   {options.departments.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}
  </select>
  <select className={E.attendanceSelect+" "+S.reviewSelect} aria-label="پرسنل" value={person} onChange={e=>onPersonChange(e.target.value)}>
   <option value="all">همه پرسنل</option>
   {options.employees.map(x=><option key={x.value} value={x.value}>{x.label}{options.employees.filter(y=>y.label===x.label).length>1?" — "+x.value:""}</option>)}
  </select>
  <select className={E.attendanceSelect+" "+S.reviewSelect} aria-label="ترتیب تاریخ درخواست" value={order} onChange={e=>onOrderChange(e.target.value)}>
   <option value="desc">تاریخ درخواست — جدیدترین</option>
   <option value="asc">تاریخ درخواست — قدیمی‌ترین</option>
  </select>
  <button type="button" className={S.resetReviewFilters} onClick={()=>{onDepartmentChange("all");onPersonChange("all");onOrderChange("desc")}}>پاک کردن فیلتر واحد و پرسنل</button>
 </>;
}
