import { z } from "zod";
import type { Profile } from "../profile/types";
import { resumeHtml, TEMPLATE_IDS, type TemplateId } from "./templates";

const str = z.string().max(50000);
export const Manual = z.object({
  template:z.enum(TEMPLATE_IDS),
  name:str, phone:str, email:str, linkedin:str, github:str, website:str,
  education:z.array(z.object({school:str,degree:str,place:str,dates:str,gpa:str})),
  roles:z.array(z.object({company:str,title:str,start:str,end:str,details:str})),
  projects:z.array(z.object({name:str,stack:str,year:str,details:str})),
  skills:z.array(z.object({label:str,items:str})),
  achievements:str, coursework:str
});
export type Manual = z.infer<typeof Manual>;

export function fromProfile(p:Profile | null, template:TemplateId):Manual {
  return Manual.parse({
    template, name:p?.name ?? "",phone:p?.phone ?? "",email:p?.email ?? "",
    linkedin:p?.linkedin ?? "",github:p?.github ?? "",website:p?.website ?? "",
    education:p?.education ?? [],roles:p?.roles.map(r=>({...r,details:r.bullets.map(b=>b.text).join("\n")})) ?? [],
    projects:p?.projects.map(x=>({...x,details:x.bullets.join("\n")})) ?? [],
    skills:Object.entries(p?.skills ?? {}).map(([label,v])=>({label,items:v.join(", ")})),
    achievements:p?.achievements.join("\n") ?? "",coursework:p?.coursework.join("\n") ?? ""
  });
}

const split = (s:string, separator="\n") => s.split(separator).map(v=>v.trim()).filter(Boolean);
const filled = (row:Record<string,string>) => Object.values(row).some(v=>v.trim());
export function manualHtml(d:Manual) {
  const education=d.education.filter(filled);
  const roles=d.roles.filter(filled).map(r=>({...r,groups:[{heading:r.title,bullets:split(r.details)}]}));
  const resume={roles,projects:d.projects.filter(filled).map(x=>({...x,bullets:split(x.details)})),
    skills:d.skills.filter(filled).map(g=>({label:g.label,items:split(g.items,",")})),
    achievements:split(d.achievements),coursework:split(d.coursework)};
  const profile:Profile={...d,education,gender:"",location:"",roles:[],projects:[],skills:{},achievements:[],coursework:[]};
  // The application renderer trims to a page. Manual exports preserve all entered content.
  let html=resumeHtml(resume,profile,1,d.template);
  if (!education.length) html=html.replace("<h2>Education</h2>","");
  if (!roles.length) html=html.replace("<h2>Professional Experience</h2>","");
  return html.replace("</style></head>",`
  .page{overflow-wrap:anywhere}.contact span{white-space:normal}
  .row>*{min-width:0}h2,.row,.co,.grp{break-after:avoid}li,.skill{break-inside:avoid}
  @media print{ @page {size:Letter;margin:0.4in 0} .page{padding-top:0!important;padding-bottom:0!important;min-height:0} }
  </style></head>`);
}
