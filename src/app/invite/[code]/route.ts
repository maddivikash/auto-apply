import { NextResponse } from "next/server";
import { parseInvite, referralCookie } from "@/lib/referral";

export async function GET(request: Request, { params }: { params: Promise<{code:string}> }) {
  const { code } = await params;
  const response = NextResponse.redirect(new URL("/sign-up", request.url));
  if (parseInvite(code)) response.cookies.set("lazyapply_referral", referralCookie(code), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 86400 });
  return response;
}
