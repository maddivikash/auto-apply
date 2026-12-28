import { choose, DAY, render } from "@/lib/reminders";
import type { Application } from "@/lib/store";

export function reminderSamples() {
  const old = DAY, now = DAY*3;
  const app = (status:Application["status"], extra = {}) => ({id:"demo",status,updatedAt:new Date(old).toISOString(),
    questions:[],job:{title:"Product Engineer",company:"Northstar"},resumePdfUrl:"demo",...extra} as unknown as Application);
  const sample = (a?:Application, seen=0, profile:number|null=old) =>
    {
      const draft = choose(now,old,profile,a?[a]:[],seen,"",new Map())!;
      if (draft.url.includes("/a/demo")) {
        const link = new URL(draft.url);
        link.searchParams.set("sample",draft.key.split("-")[0]);
        draft.url = link.href;
      }
      return render(draft,"Sam");
    };
  return [
    sample(undefined,0,null),sample(),sample(app("ready",{questions:Array(3).fill({label:"Location",needsHuman:true,required:true})})),
    sample(app("ready")),sample(app("approved")),sample(app("approved"),old),sample(app("filled")),
    sample(app("code_required")),sample(app("failed")),sample(app("unsupported"))
  ];
}
