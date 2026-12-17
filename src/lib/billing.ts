import { createHmac } from "node:crypto";
import { PLANS } from "./plans";

function reference(uid: string, secret: string) {
  return uid + "-" + createHmac("sha256", secret).update("credits:" + uid).digest("hex");
}

export function accountPlans(uid: string) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  return PLANS.map(plan => {
    const id = plan.price.startsWith("₹") ? process.env.STRIPE_INR_LINK_ID : process.env.STRIPE_USD_LINK_ID;
    if (!secret || !id || !plan.href) return { ...plan, href: undefined };
    const url = new URL(plan.href);
    url.searchParams.set("client_reference_id", reference(uid, secret));
    return { ...plan, href: url.href };
  });
}

export function paymentUser(ref: string, secret: string) {
  const uid = ref.slice(0, -65);
  return /^[\w-]+$/.test(uid) && reference(uid, secret) === ref ? uid : null;
}
