// Standalone component test. No user data, network, storage or server actions.
import { build } from "esbuild";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const { outputFiles } = await build({
  stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
    import {createRoot} from 'react-dom/client';
    import {ManualEditor} from './src/components/manual-editor';
    import {fromProfile} from './src/lib/resume/manual';
    const base=fromProfile(null,"classic");
    const role={company:"Same",title:"Engineer",start:"2020",end:"2024",details:"First\\n\\n**Repeated**\\n**Repeated**"};
    Object.assign(base,{name:"Demo",email:"demo@example.org",roles:[{company:"",title:"",start:"",end:"",details:""},role,role],
      projects:[{name:"Project A",stack:"JS",year:"2020",details:"Ship"}],
      education:[{school:"School A",degree:"BSc",dates:"2018",place:"City",gpa:"4"}],
      skills:[{label:"Tools",items:"A, B"}],coursework:"A\\nB",achievements:"Medal"});
    createRoot(document.getElementById("root")).render(<ManualEditor base={base} hasProfile/>);
  `},write:false,bundle:true,jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
  plugins:[{name:"navigation-stub",setup(b){
    b.onResolve({filter:/^next\/(navigation|link)$/},args=>({path:args.path,namespace:"stub"}));
    b.onLoad({filter:/.*/,namespace:"stub"},()=>({contents:"export function useRouter(){return {}};export default function Stub(){return null}"}));
  }}]
});
const browser=await chromium.launch();
try{
  const p=await browser.newPage();
  p.setDefaultTimeout(3000);
  await p.route("**/*",route=>route.abort());
  await p.setContent('<style>iframe{border:none;transform-origin:top left}body{width:780px}</style><div id="root"></div>');
  await p.addScriptTag({content:outputFiles[0].text});
  const frame=p.frameLocator("iframe");
  const check=async (selector,key,row="",line="")=>{
    await frame.locator(selector).last().click();
    const focus=await p.evaluate(line=>{
      const el=document.activeElement;
      const end=line ? el.value.lastIndexOf(line)+line.length : el.value.length;
      return [el.parentElement.dataset.field,el.parentElement.dataset.row||"",el.selectionStart===end,el.selectionEnd===end];
    },line);
    assert.deepEqual(focus,[key,row,true,true],selector);
  };
  for(const id of await p.locator("select option").evaluateAll(opts=>opts.map(o=>o.value))){
    await p.locator("select").selectOption(id);
    await frame.locator("h1[data-edit]").waitFor();
    await check("h1","name");
    await check(".contact a","email");
    await check("h2:first-of-type","school","0");
    await check('[data-edit="place"]',"place","0");
    await check('[data-edit="company"]',"company","2");
    await check('[data-edit="end"]',"end","2");
    await frame.locator("li b").first().click();
    assert.deepEqual(await p.evaluate(()=>[document.activeElement.selectionStart,document.activeElement.selectionEnd]),[19,19]);
    await check("li b","details","2","**Repeated**");
    assert.equal(await p.evaluate(()=>document.activeElement.selectionStart),32);
    await check('[data-edit="stack"]',"stack","0");
    await check(".cols li","coursework","","B");
    await check(".skill span:last-child","items","0");
    await check(".ach li","achievements","","Medal");
    console.log(id,"passed");
  }
} finally { await browser.close(); }
