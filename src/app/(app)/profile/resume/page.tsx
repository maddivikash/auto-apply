import { FileUp } from "lucide-react";
import { ResumeImport } from "@/components/resume-import";
import { SubmitButton } from "@/components/submit-button";
import { ProfileEditor } from "@/components/profile-editor";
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
  return <div className="space-y-5">
    <div className="panel divide-y divide-line">
      <details id="import" open={!profile} className="p-5">
        <summary className="cursor-pointer text-sm font-semibold">Upload resume</summary>
        <div className="mt-4">
        <ResumeImport reviewAfterSave={!!profile} className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <label className="flex flex-1 cursor-pointer items-center gap-3 rounded-[var(--radius-ctl)] border border-line bg-surface-2/60 px-3 py-2 text-[13.5px] text-muted hover:border-line-strong">
              <FileUp size={16} className="shrink-0 text-faint" />
              <input type="file" name="resume" accept=".pdf,.txt,.md" multiple required aria-label="Resume files, up to four" className="min-w-0 w-full flex-1 text-fg file:mr-3 file:rounded-md file:border-0 file:bg-surface file:px-2.5 file:py-1 file:text-[12.5px] file:font-medium file:text-fg" />
            </label>
            <SubmitButton pending="Reading, about a minute per file">{profile ? "Import" : "Save profile and continue"}</SubmitButton>
          </div>
          {profile && (
            <fieldset className="flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
              <legend className="sr-only">How to apply the import</legend>
              <label className="flex items-center gap-2"><input type="radio" name="mode" value="merge" defaultChecked className="accent-[var(--fg)]" />Add to my profile <span className="text-muted">(keeps everything, adds new facts)</span></label>
              <label className="flex items-center gap-2"><input type="radio" name="mode" value="replace" className="accent-[var(--fg)]" />Replace my profile</label>
            </fieldset>
          )}
        </ResumeImport>
        <p className="mt-2.5 text-[12.5px] text-muted">PDF or plain text, up to four files totaling 5 MB. Several versions of your resume are combined into one profile with every bullet, project and skill from all of them, nothing twice. Tailoring then picks from the full set.</p>
        </div>
      </details>
      {profile && <details className="p-5">
        <summary className="cursor-pointer text-sm font-semibold">Application details · Experience, education and skills</summary>
        <p className="my-4 text-sm text-muted">These details are used to tailor applications. Use Reload from profile in the editor to copy them into an existing draft.</p>
        <ProfileEditor key={JSON.stringify(profile)} initial={profile} />
      </details>}
    </div>
    <ManualEditor base={base} initial={saved.success?saved.data:null} hasProfile={!!profile} save={save} download={download} />
  </div>;
}
