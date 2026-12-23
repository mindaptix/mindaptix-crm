import { NextResponse } from "next/server";
import { getCurrentSession } from "@/features/auth/lib/auth-session";
import connectDb from "@/database/mongodb/connect";
import { AiDeskSession } from "@/features/ai-attendance/desk-models";
import { DAILY_BREAK_LIMIT_SECONDS, emptyDeskState } from "@/features/ai-attendance/break-engine";
import { withdrawBreakLimit } from "@/features/ai-attendance/desk-service";

export async function PATCH(request: Request) {
  const session=await getCurrentSession();
  if(!session) return NextResponse.json({error:"Authentication required."},{status:401});
  if(session.user.role!=="SUPER_ADMIN") return NextResponse.json({error:"Super Admin access required."},{status:403});
  let body;
  try {body=await request.json();} catch {return NextResponse.json({error:"Invalid JSON."},{status:400});}
  if(!/^[a-f0-9]{24}$/i.test(body?.sessionId) || !Number.isInteger(body.breakSeconds) || body.breakSeconds<0 || body.breakSeconds>86400 || typeof body.reason!=="string" || body.reason.trim().length<10 || body.reason.length>1000) return NextResponse.json({error:"Provide a session, reviewed total break seconds (0–86400), and a reason of 10–1000 characters."},{status:400});
  await connectDb();
  const current=await AiDeskSession.findById(body.sessionId).lean();
  if(!current) return NextResponse.json({error:"Session not found."},{status:404});
  const result=await AiDeskSession.updateOne({_id:current._id,revision:current.revision},{$set:{state:{...emptyDeskState(),breakSeconds:body.breakSeconds,events:current.state.events??[]}},$push:{reviews:{actorId:session.user.id,reason:body.reason.trim(),breakSeconds:body.breakSeconds,at:new Date()}},$inc:{revision:1}});
  if(!result.modifiedCount) return NextResponse.json({error:"Session changed. Refresh and review again."},{status:409});
  if(current.breakLimitNotifiedAt && body.breakSeconds<DAILY_BREAK_LIMIT_SECONDS) await withdrawBreakLimit(current._id,current.userId,current.dateKey);
  return NextResponse.json({ok:true});
}
