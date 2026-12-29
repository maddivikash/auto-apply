import { createHmac, timingSafeEqual } from "node:crypto";

const secret = () => process.env.CLERK_SECRET_KEY || "";
function sign(value: string) { return createHmac("sha256", secret()).update(value).digest("base64url"); }
export function inviteCode(uid: string) {
  if (!secret() || !/^[\w-]+$/.test(uid)) return "";
  return `${uid}.${sign("invite:" + uid)}`;
}
export function parseInvite(code: string) {
  const [uid, signature, extra] = code.split(".");
  if (!secret() || !uid || !signature || extra || !/^[\w-]+$/.test(uid)) return null;
  const expected = Buffer.from(sign("invite:" + uid)); const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? uid : null;
}
export function referralCookie(code: string, now = Date.now()) {
  const value = `${code}.${now}`;
  return `${value}.${sign("visit:" + value)}`;
}
export function parseReferralCookie(cookie: string, now = Date.now()) {
  const parts = cookie.split(".");
  if (parts.length !== 4 || !secret()) return null;
  const value = parts.slice(0, 3).join("."); const expected = Buffer.from(sign("visit:" + value)); const actual = Buffer.from(parts[3]);
  const visited = Number(parts[2]); const referrer = parseInvite(parts.slice(0, 2).join("."));
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual) || !referrer || !Number.isSafeInteger(visited) || visited > now || now - visited > 30 * 86400000) return null;
  return { referrer, visited };
}

/** Only a newly created, verified account can earn a referral reward. */
export function eligibleReferral(referrer: string, visited: number, user: { id: string; createdAt: number; verified: boolean }) {
  return user.id !== referrer && user.verified && user.createdAt >= visited - 5000;
}

/** Keep the registration check independent of a disposable account ID. */
export function referralEmailKeys(addresses: string[]) {
  const key = process.env.REFERRAL_IDENTITY_SECRET || process.env.APP_SECRET || secret();
  if (!key) throw new Error("Missing referral identity key");
  const result = new Set<string>();
  for (const address of addresses) {
    const value = address.trim().toLowerCase();
    const at = value.lastIndexOf("@");
    if (at < 1 || at === value.length - 1) continue;
    let local = value.slice(0, at);
    let domain = value.slice(at + 1);
    // Gmail delivers these forms to the same inbox. Other domains can treat dots as distinct.
    if (domain === "gmail.com" || domain === "googlemail.com") {
      domain = "gmail.com";
      local = local.split("+")[0].replaceAll(".", "");
    }
    if (local) result.add("referrals/seen/" + createHmac("sha256", key)
      .update("signup:v1:" + local + "@" + domain).digest("hex"));
  }
  return [...result];
}
