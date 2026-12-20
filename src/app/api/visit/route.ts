import { putDoc } from "@/lib/docs";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return new Response(null, { status: 400 });
  await putDoc(`visitors/${id}.json`, { at: Date.now() });
  return new Response(null, { status: 204 });
}
