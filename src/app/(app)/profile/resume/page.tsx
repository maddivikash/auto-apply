import { requireUserId } from "@/lib/auth";
import { getProfile, getSettings } from "@/lib/store";
import { getDoc, putDoc, delDoc } from "@/lib/docs";
import { Settings } from "@/lib/profile/types";
import { launchBrowser } from "@/lib/browser";
import { Manual, fromProfile, manualHtml } from "@/lib/resume/manual";
import { ManualEditor } from "@/components/manual-editor";

export const maxDuration = 60;
export const dynamic = "force-dynamic";
const key = (uid:string) => `users/${uid}/manual-resume.json`;

async function save(input:Manual|null) {
  "use server";
  const uid=await requireUserId();
  if(input===null) return delDoc(key(uid));
  if(JSON.stringify(input).length>300000) throw Error("Draft too large");
  await putDoc(key(uid), Manual.parse(input));
}
async function download(input:Manual) {
  "use server";
  await requireUserId();
  if(JSON.stringify(input).length>300000) throw Error("Draft too large");
  const html=manualHtml(Manual.parse(input));
  const browser=await launchBrowser();
  try {
    const page=await browser.newPage({javaScriptEnabled:false});
    await page.setContent(html,{waitUntil:"load",timeout:20000});
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    const pdf=await page.pdf({format:"Letter",preferCSSPageSize:true,printBackground:true});
    return new Uint8Array(pdf);
  } finally {await browser.close();}
}

export default async function ResumePage(){
  const uid=await requireUserId();
  const [profile,settings,draft]=await Promise.all([getProfile(uid),getSettings(uid),getDoc(key(uid))]);
  const base=fromProfile(profile,Settings.parse(settings ?? {}).resumeTemplate);
  const saved=Manual.safeParse(draft);
  return <ManualEditor base={base} initial={saved.success?saved.data:null} hasProfile={!!profile} save={save} download={download} />;
}
