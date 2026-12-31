"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useLayoutEffect, useState } from "react";
import { ArrowDown, ArrowUp, Download, FileUp, ListChecks, Plus, Trash2 } from "lucide-react";
import { TEMPLATES, type TemplateId } from "@/lib/resume/templates";
import { type Manual, manualHtml } from "@/lib/resume/manual";
import { bindPreview, type Target } from "@/lib/resume/preview-targets";
import { ResumeFrame } from "./resume-frame";

const groups={
  education:{school:"School",degree:"Degree",place:"Location",dates:"Dates",gpa:"GPA"},
  roles:{company:"Company",title:"Job title",start:"Start",end:"End",details:"Highlights"},
  projects:{name:"Project",stack:"Tools",year:"Year",details:"Highlights"},
  skills:{label:"Category",items:"Skills, separated by commas"}
};
const labels={education:"education entry",roles:"role",projects:"project",skills:"skill group"};
const tabs={contact:"Contact",roles:"Experience",education:"Education",projects:"Projects",skills:"Skills",more:"More"};
type Group=keyof typeof groups;
type Tab=keyof typeof tabs;
type Row=Record<string,string>;

function field(key:string,label:string,value:string,change:(s:string)=>void,multi=false,row?:number){
  return <label key={key} data-field={key} data-row={row} className={`block text-[13px] text-muted ${multi||key==="items"?"col-span-full":""}`}>{label}
    {multi?<textarea className="field mt-1.5 text-fg" rows={Math.max(4,Math.min(12,value.split("\n").length+1))}
      placeholder="One item per line" value={value} onChange={e=>change(e.target.value)} />:
      <input className="field mt-1.5 text-fg" value={value} onChange={e=>change(e.target.value)} />}
  </label>;
}

export function ManualEditor({base,initial,hasProfile,save,download,upload,details}:{
  upload:React.ReactNode;details:React.ReactNode;
  base:Manual;initial:Manual|null;hasProfile:boolean;save:(d:Manual|null)=>Promise<void>;download:(d:Manual)=>Promise<Uint8Array>
}){
  const router=useRouter();
  const [tool,setTool]=useState<"upload"|"details"|null>(hasProfile||initial?null:"upload");
  const [leave,setLeave]=useState(false);
  const [draft,set]=useState(initial??base);
  const [saved,remember]=useState(initial);
  const [tab,select]=useState<Tab>("contact");
  const [busy,run]=useState("");
  const [notice,say]=useState("");
  const [height,measure]=useState(0);
  const [view,preview]=useState(false);
  const deferred=useDeferredValue(draft);
  const html=useMemo(()=>manualHtml(deferred),[deferred]);
  const editor=useRef<HTMLFieldSetElement>(null);
  const [target,focusTarget]=useState<Target|null>(null);
  function jump(next:Target) {
    if(busy || deferred!==draft)return;
    select(next.tab);
    preview(false);
    focusTarget({...next});
  }
  useLayoutEffect(()=>{
    if(!target)return;
    const row=target.row===undefined?"":`[data-row="${target.row}"]`;
    const control=editor.current?.querySelector(`[data-field="${target.field}"]${row}`)?.querySelector("input,textarea");
    if(!(control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement))return;
    control.focus({preventScroll:true});
    if(target.line!==undefined && control instanceof HTMLTextAreaElement){
      const lines=control.value.split("\n");
      if(lines[target.line]===undefined)return;
      const start=lines.slice(0,target.line).reduce((sum,line)=>sum+line.length+1,0);
      const end=start+lines[target.line].length;
      control.setSelectionRange(end,end);
      // Measure wrapped text up to the caret, including empty lines.
      const mirror=control.cloneNode(false) as HTMLTextAreaElement;
      mirror.style.cssText=`position:absolute;visibility:hidden;height:0;min-height:0;width:${control.clientWidth}px;overflow:hidden;pointer-events:none`;
      mirror.value=control.value.slice(0,end);
      control.after(mirror);
      control.scrollTop=mirror.scrollHeight-control.clientHeight/2;
      mirror.remove();
    }else{
      const end=control.value.length;
      control.setSelectionRange(end,end);
      if(control instanceof HTMLTextAreaElement)control.scrollTop=control.scrollHeight;
      else control.scrollLeft=control.scrollWidth;
    }
    control.scrollIntoView({block:"center",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  },[target]);
  const dirty=JSON.stringify(draft)!==JSON.stringify(saved??base);
  useEffect(()=>{
    if(!dirty)return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  function change(patch:Partial<Manual>){set({...draft,...patch});say("");}
  async function action(kind:"save"|"download"|"delete"){
    if(kind==="delete"&&!confirm("Delete the saved draft and discard edits? Your profile and applications will stay unchanged."))return;
    run(kind);say("");
    try{
      if(kind==="download"){
        const data=await download(draft);
        const url=URL.createObjectURL(new Blob([new Uint8Array(data)],{type:"application/pdf"}));
        const a=document.createElement("a");a.href=url;
        a.download=(draft.name.trim().replace(/[^\p{L}\p{N}-]+/gu,"_")||"Resume")+".pdf";
        document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
      }else{
        const next=kind==="save"?draft:null;
        await save(next);remember(next);set(next??base);say(next?"Draft saved.":"Draft deleted.");
      }
    }catch{say("Couldn’t "+kind+". Your edits are still here. Please retry.");}
    finally{run("");}
  }
  function entries(group:Group){
    const rows:Row[]=draft[group];
    const update=(next:Row[])=>change({[group]:next});
    function move(i:number,j:number){
      const next=rows.slice();[next[i],next[j]]=[next[j],next[i]];update(next);
    }
    return <>
      {rows.map((row,i)=><div key={i} className="space-y-3 border-b border-line pb-5">
        <div className="flex items-center gap-1">
          <strong className="mr-auto text-sm">{row.company||row.school||row.name||row.label||tabs[group]}</strong>
          <button className="btn-quiet" aria-label="Move up" disabled={!i} onClick={()=>move(i,i-1)}><ArrowUp size={15}/></button>
          <button className="btn-quiet" aria-label="Move down" disabled={i===rows.length-1} onClick={()=>move(i,i+1)}><ArrowDown size={15}/></button>
          <button className="btn-quiet" aria-label={"Remove "+labels[group]} onClick={()=>{
            if(!Object.values(row).some(Boolean)||confirm("Remove this "+labels[group]+" from the draft?"))update(rows.filter((_,j)=>i!==j));
          }}><Trash2 size={15}/></button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">{Object.entries(groups[group]).map(([key,label])=>
          field(key,label,row[key],v=>update(rows.map((r,j)=>j===i?{...r,[key]:v}:r)),key==="details",i))}</div>
      </div>)}
      <button className="btn-ghost" onClick={()=>update([...rows,Object.fromEntries(Object.keys(groups[group]).map(k=>[k,""]))])}><Plus size={15}/> Add {labels[group]}</button>
    </>;
  }
  return <div className="space-y-5">
    <Link href="/profile" className="text-sm text-accent" onClick={e=>{if(dirty){e.preventDefault();setLeave(true);}}}>← Profile</Link>
    {leave && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="manual-leave-title" className="w-full max-w-md rounded-xl bg-surface p-6 shadow-xl">
        <h2 id="manual-leave-title" className="text-lg font-semibold">Save your changes?</h2>
        <p className="mt-2 text-sm text-muted">You have unsaved edits to your resume.</p>
        {notice && <p role="status" className="mt-2 text-sm text-danger">{notice}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button className="btn-quiet" disabled={!!busy} onClick={()=>setLeave(false)}>Keep editing</button>
          <button className="btn-ghost" disabled={!!busy} onClick={()=>router.push("/profile")}>Discard and leave</button>
          <button className="btn-primary" disabled={!!busy} onClick={async()=>{run("save");say("");try{await save(draft);remember(draft);router.push("/profile");}catch{say("Couldn’t save your draft. Please try again.");run("");}}}>{busy ? "Saving…" : "Save and leave"}</button>
        </div>
      </div>
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-[26px] font-medium tracking-tight">Edit my resume</h1>
        <p className="text-sm text-muted">This draft is separate from your profile and job applications.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <span role="status" className="text-xs text-muted">{notice||(dirty?"Unsaved changes":saved?"Saved draft":hasProfile?"From profile":"New draft")}</span>
        <button className="btn-ghost" disabled={!!busy||(!dirty&&!!saved)} onClick={()=>action("save")}>{busy==="save"?"Saving…":"Save draft"}</button>
        <button className="btn-primary" disabled={!!busy||!draft.name.trim()} onClick={()=>action("download")}><Download size={15}/>{busy==="download"?"Preparing…":"Download PDF"}</button>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex min-w-0 items-center gap-2 text-sm">Template
        <select disabled={!!busy} className="field" value={draft.template} onChange={e=>change({template:e.target.value as TemplateId})}>
          {TEMPLATES.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      <button className="btn-ghost lg:hidden" onClick={()=>preview(!view)}>{view?"Edit details":"Preview"}</button>
      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        <button type="button" className="btn-ghost !px-3 !text-[13px] aria-expanded:bg-accent-soft aria-expanded:text-accent" aria-expanded={tool==="upload"} aria-controls="import" onClick={()=>setTool(tool==="upload"?null:"upload")}><FileUp size={15}/>Upload resume</button>
        {hasProfile&&<button type="button" className="btn-quiet !px-2 !text-[13px] aria-expanded:bg-accent-soft aria-expanded:text-accent" aria-expanded={tool==="details"} aria-controls="application-details" onClick={()=>setTool(tool==="details"?null:"details")}><ListChecks size={15}/>Application details</button>}
      </div>
      {!draft.name.trim()&&<span className="text-xs text-muted">Enter a name to download.</span>}
    </div>
    <section id="import" aria-label="Import resume" hidden={tool!=="upload"} className="panel p-4">{upload}</section>
    {hasProfile&&<section id="application-details" aria-label="Application details" hidden={tool!=="details"} className="panel p-4">{details}</section>}
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
      <fieldset ref={editor} disabled={!!busy} className={`panel-pad min-w-0 space-y-5 ${view?"hidden lg:block":""}`}>
        <nav className="flex flex-wrap gap-1" aria-label="Resume sections">
          {(Object.keys(tabs) as Tab[]).map(k=><button key={k} aria-pressed={tab===k} onClick={()=>select(k)}
            className={`rounded-lg px-3 py-2 text-sm ${tab===k?"bg-accent-soft text-accent":"text-muted hover:bg-surface-2"}`}>{tabs[k]}</button>)}
        </nav>
        {tab==="contact"?<div className="grid gap-3 sm:grid-cols-2">
          {(["name","email","phone","linkedin","github","website"] as const).map(k=>field(k,({name:"Full name",email:"Email",phone:"Phone",linkedin:"LinkedIn",github:"GitHub",website:"Website"})[k],draft[k],v=>change({[k]:v})))}
        </div>:tab==="more"?<>
          {field("achievements","Achievements",draft.achievements,v=>change({achievements:v}),true)}
          {field("coursework","Coursework",draft.coursework,v=>change({coursework:v}),true)}
        </>:entries(tab)}
        <div className="flex flex-wrap gap-3 border-t border-line pt-4 text-xs text-muted">
          {dirty&&<button onClick={()=>{set(saved??base);say("");}}>Discard edits</button>}
          {hasProfile&&<button onClick={()=>{if(confirm("Replace these edits with your current profile? Save to keep the new draft.")){set(base);say("");}}}>Reload from profile</button>}
          {saved&&<button className="ml-auto text-danger" onClick={()=>action("delete")}>Delete draft</button>}
        </div>
      </fieldset>
      <div className={`min-w-0 space-y-2 lg:sticky lg:top-5 ${view?"":"hidden lg:block"}`}>
        <div className="flex justify-between text-xs text-muted"><span className="font-medium text-accent">Click any detail to edit</span><span>{height>1?"Scroll to see more · PDF keeps all content":"Letter size"}</span></div>
        <ResumeFrame html={html} title="My resume" className="rounded-lg border border-line shadow-sm" interactive onReady={doc=>bindPreview(doc,deferred,jump)} onMeasure={measure}/>
      </div>
    </div>
  </div>;
}
