import { NextResponse } from "next/server";
import { referralOwner } from "@/lib/docs";
import { inviteCode, parseInvite, referralCookie } from "@/lib/referral";

export async function GET(request: Request, { params }: { params: Promise<{code:string}> }) {
  const { code } = await params;
  const response = NextResponse.redirect(new URL("/sign-up", request.url));
  const owner = /^\d{8}$/.test(code) ? await referralOwner(code).catch(() => {
    console.error("Referral lookup unavailable");
    return null;
  }) : parseInvite(code);
  const signedCode = owner && inviteCode(owner);
  if (signedCode) response.cookies.set("lazyapply_referral", referralCookie(signedCode), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 86400 });
  return response;
}
