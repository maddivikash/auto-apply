import { applicationMail, rewardMail, requestMail, testMail } from "@/lib/application-mail";
import type { Application } from "@/lib/store";
import { reminderSamples } from "@/lib/reminder-samples";

export function GET() {
  const app = {id:"demo",url:"https://example.com/jobs/123",job:{title:"Product Engineer",company:"Northstar",location:"Bengaluru, India"},
    submittedAt:"2026-12-29T10:00:00Z",filledScreenshotUrl:"demo",questions:[{label:"When can you start?",needsHuman:true,required:true}]} as unknown as Application;
  const sender = "Lazy Apply <hello@lazyapply.online>";
  const mails = [
    ...(["submitted","filled","ready","code","unsupported"] as const).map(kind=>({...applicationMail(kind,app),from:sender})),
    {...rewardMail(),from:"Lazy Apply <reminder@lazyapply.online>"},
    {...requestMail({name:"Sam",email:"sam@example.com"}),from:sender}, {...testMail(sender),from:sender},
    ...reminderSamples()
  ];
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Lazy Apply · Email templates</title><style>
*{box-sizing:border-box}body{margin:0;font:15px system-ui;color:#152d2d;background:#fafbf9}header,main,.tools{display:flex;align-items:center;gap:14px}
header{border-bottom:1px solid #dfe6e2;background:white;padding:20px 5%;font-size:18px;font-weight:650;letter-spacing:-.6px}
header b{background:#103733;color:#a7ead8;font-size:14px;padding:9px;border-radius:10px}header span{font-size:14px;letter-spacing:0;color:#62716c;font-weight:400}
main{max-width:1160px;margin:32px auto;align-items:start;padding:0 24px;gap:36px}aside{width:260px;flex-shrink:0}h1{font-size:24px;letter-spacing:-.8px;margin:4px 0 20px}
button,select{cursor:pointer;border:none;font:inherit;font-size:14px;color:#3d5450;background:transparent;padding:11px;border-radius:8px}
nav button{width:100%;text-align:left;margin:2px 0}button:hover{background:#eef2ef}button[aria-pressed=true]{background:#dbf1ea;color:#005e55;font-weight:600}
small{font:12px monospace;color:#647b75;margin-right:12px}section{flex:1;min-width:0;width:100%}.tools{gap:4px;margin-bottom:14px}.tools a{font-size:14px;color:#09695d;margin-left:auto}
iframe{width:100%;height:735px;display:block;border:0;background:#f4f2ed;border-radius:12px;margin:auto}
article{border:1px solid #dce3df;background:white;border-radius:14px;padding:16px}h2{font-size:17px;margin:0 0 5px;letter-spacing:-.3px}p{font-size:13px;color:#60746f;margin:0 0 16px}select{display:none}
@media(max-width:760px){main{display:block;margin:15px auto;padding:0 10px}aside,select{width:100%}select{display:block;border:1px solid #dce3df;margin-bottom:12px}nav{display:none}h1{font-size:21px;margin-bottom:10px}article{padding:9px}.tools button{padding:8px}iframe{height:820px}}
</style></head><body><header><b>LA</b> Lazy Apply <span>/ &nbsp; Email previews</span></header>
<main><aside><h1>Email templates</h1><nav></nav><select aria-label="Select template"></select></aside>
<section><div class="tools"><button id="desktop">Desktop</button><button id="mobile">Mobile</button><a id="save">Download HTML ↓</a></div>
<article><h2></h2><p>Lazy Apply &lt;reminder@lazyapply.online&gt;</p><iframe title="Email preview" sandbox=""></iframe></article>
<p style="margin-top:12px">Sample data only. Links are disabled in the preview.</p></section></main>
<script>
const mails=${JSON.stringify(mails).replaceAll("<","\\u003c")};
const names=['Application submitted','Form filled','Resume ready','Employer verification','Unsupported posting','Referral reward','Trial request','Delivery test','Upload resume','First application','Missing answers','Review resume','Connect runner','Restart runner','Submit form','Verification code','Failed application','Unsupported link'];
const q=s=>document.querySelector(s),frame=q('iframe'),select=q('select'),save=q('#save');
function show(i){
 const m=mails[i];q('h2').textContent=m.subject;q('article p').textContent=m.from;select.selectedIndex=i;
 document.querySelectorAll('nav button').forEach((b,n)=>b.setAttribute('aria-pressed',String(n===i)));
 frame.srcdoc=m.html.replace(/href=/g,'data-href=');
 if(save.href)URL.revokeObjectURL(save.href);
 save.href=URL.createObjectURL(new Blob([m.html],{type:'text/html'}));save.download=names[i].toLowerCase().replaceAll(' ','-')+'.html';
}
names.forEach((n,i)=>{const b=document.createElement('button');b.innerHTML='<small>'+String(i+1).padStart(2,'0')+'</small>'+n;
 b.onclick=()=>show(i);q('nav').append(b);select.add(new Option(n,i))});
select.onchange=()=>show(select.selectedIndex);
function size(m){frame.style.maxWidth=m?'375px':'100%';q('#mobile').setAttribute('aria-pressed',String(m));q('#desktop').setAttribute('aria-pressed',String(!m))}
q('#mobile').onclick=()=>size(true);q('#desktop').onclick=()=>size(false);size(false);show(0)
</script></body></html>`,{headers:{"Content-Type":"text/html; charset=utf-8","X-Robots-Tag":"noindex"}});
}
