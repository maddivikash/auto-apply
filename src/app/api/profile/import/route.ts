import { userId, userEmail } from "@/lib/auth";
import { getProfile, saveProfile, getSettings, saveSettings } from "@/lib/store";
import { Profile, Settings } from "@/lib/profile/types";
import { pdfToText, textToProfile } from "@/lib/profile/import";
import { mergeProfiles } from "@/lib/profile/merge";
import { seedAnswersFromProfile } from "@/lib/profile/seed";

export const maxDuration = 300;

export async function POST(req: Request) {
  if (req.headers.get("sec-fetch-site") === "cross-site" || req.headers.get("x-resume-import") !== "1") {
    return new Response(null, { status: 403 });
  }
  const uid = await userId();
  if (!uid) return new Response(null, { status: 401 });
  const data = await req.formData();
  const files = data.getAll("resume").filter((file): file is File => file instanceof File && file.size > 0);
  if (!files.length || files.length > 4) return new Response(null, { status: 400 });
  if (files.reduce((sum, file) => sum + file.size, 0) > 5 * 1024 * 1024) return new Response(null, { status: 413 });
  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      const send = (stage: string, detail = "") => controller.enqueue(encoder.encode(JSON.stringify({ stage, detail }) + "\n"));
      let saved = false;
      try {
        send("extract");
        const texts = await Promise.all(files.map(async file =>
          file.type === "application/pdf" || /\.pdf$/i.test(file.name)
            ? pdfToText(new Uint8Array(await file.arrayBuffer())) : file.text()));
        if (texts.some(text => text.trim().length < 200)) {
          send("error", "There isn’t enough readable text. Try a text-based PDF or plain text file.");
          return;
        }
        send("analyze");
        const [parsed, previous, email] = await Promise.all([
          Promise.all(texts.map(text => textToProfile(text))),
          data.get("mode") === "replace" ? null : getProfile(uid),
          userEmail()
        ]);
        const base = previous ? Profile.parse(previous) : parsed.shift()!;
        const profile = parsed.reduce(mergeProfiles, base);
        if (!profile.email && email) profile.email = email;
        const count = (n: number, label: string) => n + " " + label + (n === 1 ? "" : "s");
        const summary = [count(profile.roles.length, "role"), count(profile.projects.length, "project"),
          count(new Set(Object.values(profile.skills).flat()).size, "skill")].join(" · ");
        send("save", summary);
        await saveProfile(uid, profile);
        saved = true;
        await seedAnswersFromProfile(uid, profile, email);
        send("saved", summary);
      } catch {
        if (!req.signal.aborted) send("error", saved ? "Profile saved, but your answers could not be updated. Review your profile before applying." : "We couldn’t process your resume. Check that the file contains readable text and retry.");
      } finally {
        if (!req.signal.aborted) controller.close();
      }
    }
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "private, no-store, no-transform" } });
}

// A fixed URL keeps country selection working when a release lands during an upload.
export async function PATCH(req: Request) {
  if (req.headers.get("sec-fetch-site") === "cross-site" || req.headers.get("x-search-country") !== "1") {
    return new Response(null, { status: 403 });
  }
  const uid = await userId();
  if (!uid) return new Response(null, { status: 401 });
  const body = await req.json().catch(() => null);
  const country = typeof body?.country === "string" ? body.country.trim() : "";
  if (!country || country.length > 60) return new Response(null, { status: 400 });
  const current = Settings.parse(await getSettings(uid) ?? {});
  await saveSettings(uid, { ...current, searchCountry: country });
  return Response.json({ country });
}
