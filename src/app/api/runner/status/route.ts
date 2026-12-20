import { userId } from "@/lib/auth";
import { runnerSeen } from "@/lib/runner-link";
import { getSettings } from "@/lib/store";

export async function GET() {
  const uid = await userId();
  if (!uid) return new Response(null, { status: 401 });
  const [seen, settings] = await Promise.all([runnerSeen(uid), getSettings(uid)]);
  return Response.json({ online: !!settings?.runnerToken && !!seen && Date.now() - seen.at < 3 * 60_000 }, { headers: { "Cache-Control": "no-store" } });
}
