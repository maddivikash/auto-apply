/** The free trial and paid applications. */
export const FREE_APPLICATIONS = 3;

export type Plan = { region: string; price: string; unit: string; regular?: string; href?: string; sale?: string };

// The Christmas offer runs through January 15, 2027 (UTC).
export function getPlans(now = new Date()): Plan[] {
  const sale = now.getTime() < Date.parse("2027-01-16T00:00:00Z");
  return [{ region: "Worldwide", price: sale ? "$2.50" : "$5", unit: sale ? "$0.025" : "$0.05",
    ...(sale ? { regular: "$5", sale: "Christmas sale · Ends January 15, 2027 (UTC)", href: process.env.SPRINT_PAY_USD_SALE_URL }
      : { href: process.env.SPRINT_PAY_USD_URL }) }];
}
