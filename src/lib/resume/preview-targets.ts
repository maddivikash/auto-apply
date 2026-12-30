import type { Manual } from "./manual";

export type Target = {
  tab: "contact" | "education" | "roles" | "skills" | "projects" | "more";
  field: string;
  row?: number;
  line?: number;
};

function visible<T extends Record<string,string>>(rows:T[]) {
  return rows.map((value,row)=>({value,row})).filter(({value})=>Object.values(value).some(s=>s.trim()));
}

// The manual renderer omits blank rows and blank lines. Keep original indexes,
// even for duplicate entries and bullets containing bold markup.
export function bindPreview(doc:Document, draft:Manual, jump:(target:Target)=>void) {
  const style=doc.createElement("style");
  style.textContent=`[data-edit]{cursor:pointer;border-radius:3px}
    [data-edit]:hover,[data-edit]:focus-visible{background:#dcf6ee;outline:2px solid #0d8276;outline-offset:1px}
    [data-edit] a{cursor:pointer}`;
  doc.head.append(style);
  function bind(el:Element|null|undefined,target:Target) {
    if(!el)return;
    el.setAttribute("data-edit",target.field);
    el.setAttribute("role","button");
    el.setAttribute("tabindex","0");
    el.setAttribute("title","Edit in resume");
    el.addEventListener("click",event=>{event.preventDefault();jump(target);});
    el.addEventListener("keydown",event=>{
      const key=(event as KeyboardEvent).key;
      if(key==="Enter"||key===" "){event.preventDefault();jump(target);}
    });
  }
  // Some templates combine two editable values in one text node.
  function pair(el:Element,first:string,separator:string,left:Target,right:Target) {
    const second=el.textContent?.slice(first.length+separator.length) ?? "";
    const a=doc.createElement("span"),b=doc.createElement("span");
    a.textContent=first;b.textContent=second;
    el.replaceChildren(a,separator,b);
    if(first)bind(a,left);
    if(second)bind(b,right);
  }
  function bullets(el:Element,raw:string,target:Target) {
    const list=el.querySelectorAll("li");
    let index=0;
    raw.split("\n").forEach((s,line)=>{if(s.trim())bind(list[index++],{...target,line});});
  }
  bind(doc.querySelector("h1"),{tab:"contact",field:"name"});
  const contact=doc.querySelectorAll(".contact > span");
  let index=0;
  for(const field of ["phone","email","linkedin","github","website"] as const){
    if(!draft[field])continue;
    const el=contact[index++];
    el?.querySelector("a")?.removeAttribute("href");
    bind(el,{tab:"contact",field});
  }
  const blocks=doc.querySelectorAll(".page > .sub");
  let block=0;
  const headings=doc.querySelectorAll(".page > h2");
  let heading=0;
  for(const tab of ["education","roles","projects"] as const){
    const rows=visible(draft[tab] as Record<string,string>[]);
    if(!rows.length)continue;
    const first={education:"school",roles:"company",projects:"name"}[tab];
    bind(headings[heading++],{tab,row:rows[0].row,field:first});
    for(const {value:v,row} of rows){
      const el=blocks[block++];
      if(!el)continue;
      const target=(field:string)=>({tab,row,field});
      const [left,right]=el.querySelectorAll(".row:first-child > span");
      if(tab==="education"){
        if(v.place)pair(left,v.school,", ",target("school"),target("place"));
        else bind(left,target("school"));
        bind(right,target("dates"));
        bind(el.querySelector("i:first-child"),target("degree"));
        bind(el.querySelector("i:last-child"),target("gpa"));
      }else if(tab==="roles"){
        const company=el.querySelector(".co");
        if(company){bind(left,target("title"));bind(company,target("company"));}
        else pair(left,v.company,", ",target("company"),target("title"));
        pair(right,v.start," – ",target("start"),target("end"));
        bullets(el,v.details,target("details"));
      }else{
        bind(left.querySelector(".b"),target("name"));
        bind(left.querySelector("i"),target("stack"));
        bind(right,target("year"));
        bullets(el,v.details,target("details"));
      }
    }
  }
  function more(field:"coursework"|"achievements",selector:string){
    const el=doc.querySelector(selector);
    if(!el)return;
    const target={tab:"more" as const,field};
    bind(headings[heading++],target);
    bullets(el,draft[field],target);
  }
  more("coursework",".cols");
  const skills=visible(draft.skills);
  if(skills.length)bind(headings[heading++],{tab:"skills",field:"label",row:skills[0].row});
  const groups=doc.querySelectorAll(".skill");
  skills.forEach(({row},i)=>{
    const el=groups[i];
    if(!el)return;
    bind(el.querySelector(".b"),{tab:"skills",row,field:"label"});
    const items=doc.createElement("span");
    items.textContent=el.lastChild?.textContent?.trim() ?? "";
    el.lastChild?.replaceWith(" ",items);
    if(items.textContent)bind(items,{tab:"skills",row,field:"items"});
  });
  more("achievements",".ach");
}
