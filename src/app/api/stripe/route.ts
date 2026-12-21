import Stripe from "stripe";
import { paymentUser } from "@/lib/billing";
import { grantPurchase } from "@/lib/docs";

export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return new Response(null, { status: 503 });
  let event: Stripe.Event;
  try {
    event = Stripe.webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature") || "", secret);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const s = event.data.object;
    const uid = paymentUser(s.client_reference_id || "", secret);
    const valid = (s.currency === "usd" && s.amount_total === 250 && s.payment_link === process.env.STRIPE_USD_SALE_LINK_ID)
      || (s.currency === "usd" && s.amount_total === 500 && s.payment_link === process.env.STRIPE_USD_LINK_ID)
      || (s.currency === "inr" && s.amount_total === 25000 && s.payment_link === process.env.STRIPE_INR_LINK_ID);
    if (uid && valid && s.payment_link && s.mode === "payment" && s.payment_status === "paid" &&
        (s.livemode || process.env.NODE_ENV !== "production")) {
      await grantPurchase(uid, s.id);
    }
  }
  return Response.json({ received: true });
}
