import { NextResponse } from "next/server";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import connectDb from "@/database/mongodb/connect";
import { AiDeskSession } from "@/features/ai-attendance/desk-models";
import { AttendanceModel } from "@/database/mongodb/models/attendance";
import { UserModel } from "@/database/mongodb/models/user";
import { formatIndiaDateKey } from "@/shared/lib/india-time";

export async function GET(request: Request) {
  const session=await getCurrentSession();
  if(!session) return NextResponse.json({error:"Authentication required."},{status:401});
  const url=new URL(request.url), date=url.searchParams.get("date")??formatIndiaDateKey();
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({error:"Date must be YYYY-MM-DD."},{status:400});
  const leadership=["SUPER_ADMIN","MANAGER"].includes(session.user.role);
  await connectDb();
  const sessions=await AiDeskSession.find({dateKey:date,...(!leadership?{userId:session.user.id}:{})}).lean();
  const [attendance,users]=await Promise.all([AttendanceModel.find({_id:{$in:sessions.map(s=>s.attendanceId)}}).lean(),UserModel.find({_id:{$in:sessions.map(s=>s.userId)}},{fullName:1}).lean()]);
  const rows=sessions.map(s=>{const a=attendance.find(a=>a._id.toString()===s.attendanceId);const total=a?.checkOutAt?Math.max(0,Math.floor((a.checkOutAt.getTime()-a.checkInAt.getTime())/1000)):null;const reviewedAfterCheckout=!!a?.checkOutAt && s.reviews.some(review=>!!review.at && review.at>=a.checkOutAt!);const incompleteCoverage=!!a && (s.consentAt.getTime()-a.checkInAt.getTime()>45000 || !s.state.lastSeenAt || (!!a.checkOutAt && a.checkOutAt.getTime()-s.state.lastSeenAt>45000));const needsReview=!!s.state.requiresReview||s.state.breakStartedAt!==null||(incompleteCoverage&&!reviewedAfterCheckout);return {employee:users.find(u=>u._id.toString()===s.userId)?.fullName??"Employee",date,desk:s.deskId,totalSeconds:total,confirmedBreakSeconds:s.state.breakSeconds,netSeconds:total!==null&&!needsReview?Math.max(0,total-s.state.breakSeconds):null,status:needsReview?"REVIEW_REQUIRED":total===null?"IN_PROGRESS":"ESTIMATED",source:"AI_DESK_PRESENCE"};});
  if(url.searchParams.get("format")==="csv") {const escape=(v:unknown)=>'"'+String(v??"").replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';const keys=["employee","date","desk","totalSeconds","confirmedBreakSeconds","netSeconds","status","source"] as const;const csv=[keys.join(","),...rows.map(r=>keys.map(k=>escape(r[k])).join(","))].join("\r\n");return new Response(csv,{headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="ai-attendance-${date}.csv"`,"Cache-Control":"private, no-store"}});}
  return NextResponse.json({rows},{headers:{"Cache-Control":"private, no-store"}});
}
