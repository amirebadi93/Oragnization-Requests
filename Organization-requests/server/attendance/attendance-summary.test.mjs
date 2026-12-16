import test from "node:test";
import assert from "node:assert/strict";
import {dailySummary} from "../../src/Components/attendanceSummary.js";
const row=(extra={})=>({state:"recorded",punchCount:2,presence:480,incomplete:false,late:0,required:480,leaves:[],missions:[],corrections:[],...extra});
const q=status=>({status});
test("daily summary uses short attendance labels and retains delay before grace",()=>{
 assert.equal(dailySummary(row()),"حاضر");
 assert.equal(dailySummary(row({late:8,allowance:8,finalAbsence:0})),"حاضر، تأخیر ۸ دقیقه");
 assert.equal(dailySummary(row({late:25,corrections:[q("approved")]})),"حاضر، تأخیر ۲۵ دقیقه");
 assert.equal(dailySummary(row({state:"absent",punchCount:0,presence:0})),"غایب");
 assert.equal(dailySummary(row({state:"off",punchCount:0,required:0})),"تعطیل");
 assert.equal(dailySummary(row({state:"outside",employed:false})),"خارج از دوره همکاری");
});
test("daily summary groups requests and shows partial coverage without duplicate prose",()=>{
 assert.equal(dailySummary(row({state:"absent",punchCount:0,missions:[q("approved"),q("approved")],approvedMissionMinutes:360,mission:360})),"غایب، مأموریت تأییدشده: 6:00");
 assert.equal(dailySummary(row({state:"excused",punchCount:0,leaves:[q("approved")],approvedLeaveMinutes:480,leave:480})),"مرخصی تأییدشده: 8:00");
 assert.equal(dailySummary(row({leaves:[q("approved")],approvedLeaveMinutes:240,leave:120})),"حاضر، مرخصی تأییدشده: 4:00 (پوشش 2:00)");
 assert.equal(dailySummary(row({state:"absent",punchCount:0,leaves:[q("pending_hr"),q("pending_hr"),q("rejected"),q("withdrawn"),q("revoked")],missions:[q("pending_head")]})),"غایب، مرخصی در انتظار منابع انسانی، مرخصی رد شده، مأموریت در انتظار مدیر واحد");
});
test("current day and uncertain punches do not claim completed presence or absence",()=>{
 assert.equal(dailySummary(row({state:"ongoing",punchCount:0,required:null,scheduledMinutes:480})),"ورود ثبت نشده، روز جاری");
 assert.equal(dailySummary(row({state:"ongoing",punchCount:1,incomplete:true,punches:[{direction:"entry"}]})),"ورود ثبت شده، روز جاری");
 assert.equal(dailySummary(row({state:"ongoing",punchCount:1,incomplete:true,punches:[{direction:"unknown"}]})),"تردد ناقص، روز جاری");
 assert.equal(dailySummary(row({state:"incomplete",punchCount:1,incomplete:true,corrections:[q("pending_hr")]})),"تردد ناقص، فراموشی تردد در انتظار منابع انسانی");
 assert.equal(dailySummary(row({state:"ongoing",punchCount:0,required:null,scheduledMinutes:480,approvedCoverageMinutes:480,leaves:[q("approved")],approvedLeaveMinutes:480})),"مرخصی تأییدشده: 8:00، روز جاری");
 assert.equal(dailySummary(row({state:"ongoing",punchCount:2,arrivalDelay:10})),"حاضر، تأخیر ۱۰ دقیقه، روز جاری");
});
