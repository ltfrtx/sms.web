/* Cross-tab and upgrade tests: fictional credentials and responses only. */
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{chromium,webkit}=require('playwright');
const root=path.resolve(process.env.BETTERSMS_SITE||path.join(__dirname,'..')),pub=path.join(root,'public'),site=fs.readFileSync(path.join(pub,'index.html'));
const BASE='http://127.0.0.1:4173',KEY='betterSmsIpadApiKeyV14',DATA='betterSmsIpadLocalV15',TUT='betterSmsIpadTutorialV1',A='FICTIONAL_RACE_KEY_A',B='FICTIONAL_RACE_KEY_B';
const meta={api_version:'1',scope:'class',mode:'read',class_name:'FICTIONAL',from:'2026-09-01',to:'2026-12-31'};
const entry={id:1,handin_date:'2026-10-30',class_name:'FICTIONAL',subject:'CSD',details:'fictional retained task',estimated_completion_minutes:15,teacher_code:'DEMO'};
const quizEntry={id:2,exam_date:'2026-10-30',class_name:'FICTIONAL',subject:'CSD',title:'fictional retained quiz',notes:'',event_type:'unverified',quiz_group:'',teacher_code:'DEMO'};
const hwBody={...meta,homework:[entry],reminders:[]},quizBody={...meta,quizzes:[quizEntry]};
let statusHW=200,statusQ=200,requests=[];
const server=http.createServer((req,res)=>{const u=new URL(req.url,BASE);if(u.pathname==='/api/school'){const kind=u.searchParams.get('kind');requests.push({kind,auth:req.headers.authorization});assert.ok(['homework','quiz'].includes(kind));assert.ok([`Bearer ${A}`,`Bearer ${B}`].includes(req.headers.authorization));let status=kind==='homework'?statusHW:statusQ;res.writeHead(status,{'content-type':'application/json'});return res.end(status===200?JSON.stringify(kind==='homework'?hwBody:quizBody):'{}');}if(u.pathname.endsWith('.png')){res.writeHead(200,{'content-type':'image/png'});return res.end(fs.readFileSync(path.join(pub,path.basename(u.pathname))));}res.writeHead(200,{'content-type':'text/html;charset=utf-8'});res.end(site);});
const profile={mathGroup:'Gp1',x1:'PHY',x2:'CHEM',x3:'ICT',dateFilter:'ALL',customDate:'',theme:'light',motionStyle:'slide',motionSpeed:'normal',lowPerformance:false};
const item={date:'2026-10-30',dateISO:'2026-10-30',subject:'CSD',content:'fictional retained task',teacher:'DEMO',time:'15 分鐘',apiId:1,apiClassName:'FICTIONAL',apiSource:true};
const base={version:1,profile,records:{source:{kind:'api',from:'2026-10-01',to:'2026-12-30',firstDay:false,stale:false,notice:''},homework:[item],reminders:[],updatedAt:'2026-10-20T00:00:00.000Z'},quiz:null,detention:null,checks:{},decisions:{}};
function deep(x){return JSON.parse(JSON.stringify(x));}
async function native(p,id,value){await p.locator(id).evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));},value);}
async function idle(p){await p.waitForFunction(()=>document.querySelector('#sync-loading').hidden,{timeout:15000});}
async function putSeed(p,obj,key=null){await p.evaluate(({obj,key,DATA,KEY,TUT})=>{localStorage.setItem(TUT,'done');if(obj===null)localStorage.removeItem(DATA);else localStorage.setItem(DATA,typeof obj==='string'?obj:JSON.stringify(obj));if(key===null)localStorage.removeItem(KEY);else localStorage.setItem(KEY,key);},{obj,key,DATA,KEY,TUT});}
async function run(name,engine){
 statusHW=statusQ=200;requests=[];
 const browser=await engine.launch({headless:true,args:name==='chromium'?['--no-sandbox']:[]}),ctx=await browser.newContext({viewport:{width:834,height:1112},locale:'zh-HK',timezoneId:'Asia/Hong_Kong',reducedMotion:'reduce'});
 await ctx.addInitScript(()=>{const Native=Date,fixed=new Native('2026-10-29T04:00:00Z').getTime();window.Date=class extends Native{constructor(...a){super(...(a.length?a:[fixed]));}static now(){return fixed;}};addEventListener('storage',e=>{if(window.__blockFictionalEvents&&(e.key===null||e.key==='betterSmsIpadApiKeyV14'||e.key==='betterSmsIpadLocalV15'))e.stopImmediatePropagation();},true);});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===BASE?r.continue():r.abort());
 const one=await ctx.newPage(),two=await ctx.newPage(),errors=[];for(const p of [one,two])p.on('pageerror',e=>errors.push(String(e)));
 try{
  await one.goto(BASE);await putSeed(one,base,null);await one.reload();await two.goto(BASE);
  await two.evaluate(({KEY,A})=>localStorage.setItem(KEY,A),{KEY,A});await one.waitForFunction(k=>localStorage.getItem(k)==='FICTIONAL_RACE_KEY_A',KEY);
  // Another tab changes a check and selected subject while this request waits.
  let release,arrived;let held=new Promise(r=>release=r),started=new Promise(r=>arrived=r);
  let hold=async route=>{arrived();await held;try{await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(hwBody)});}catch(_){}};
  await one.route('**/api/school?kind=homework',hold);await one.locator('#open-sync').click();await started;assert.equal(await one.locator('#sync-loading').isVisible(),true);
  await two.locator('[data-record-index="0"] input').check();await two.locator('#profile-button').click();await native(two,'#profile-x1','HIST');
  await two.waitForFunction(k=>{const v=JSON.parse(localStorage.getItem(k));return v.profile.x1==='HIST'&&Object.keys(v.checks).length>0;},DATA);
  release();await idle(one);await one.unroute('**/api/school?kind=homework',hold);let state=JSON.parse(await one.evaluate(k=>localStorage.getItem(k),DATA));assert.equal(state.profile.x1,'HIST');assert.ok(Object.values(state.checks).some(Boolean));assert.ok(Object.values(state.decisions).some(v=>v.value===true));assert.equal(state.records.homework[0].content,'fictional retained task');
  await one.locator('#tab-homework').click();assert.equal(await one.locator('[data-record-index="0"] input').isChecked(),true);
  // Key changes while first response is held, even when storage events are lost.
  held=new Promise(r=>release=r);started=new Promise(r=>arrived=r);hold=async route=>{arrived();await held;try{await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(hwBody)});}catch(_){}};
  await one.evaluate(()=>window.__blockFictionalEvents=true);await one.route('**/api/school?kind=homework',hold);const before=await one.evaluate(k=>localStorage.getItem(k),DATA);let seen=[];one.on('request',r=>{const u=new URL(r.url());if(u.pathname==='/api/school')seen.push(u.searchParams.get('kind'));});
  await one.locator('#open-sync').click();await started;await two.evaluate(({KEY,B})=>localStorage.setItem(KEY,B),{KEY,B});release();await idle(one);assert.equal(await one.evaluate(k=>localStorage.getItem(k),DATA),before);assert.deepEqual(seen.slice(-1),['homework']);await one.unroute('**/api/school?kind=homework',hold);await one.evaluate(()=>window.__blockFictionalEvents=false);
  // A changed Key during an async rate lock must never be sent at all.
  await two.evaluate(({KEY,A})=>localStorage.setItem(KEY,A),{KEY,A});await one.evaluate(()=>{window.__blockFictionalEvents=true;Object.defineProperty(navigator,'locks',{configurable:true,value:{request:async(_name,_options,op)=>{await new Promise(r=>window.__releaseRate=r);return op();}}});});
  let n=seen.length;await one.locator('#open-sync').click();await one.waitForFunction(()=>typeof window.__releaseRate==='function');await two.evaluate(k=>localStorage.removeItem(k),KEY);await one.evaluate(()=>window.__releaseRate());await idle(one);assert.equal(seen.length,n);assert.equal(await one.evaluate(k=>localStorage.getItem(k),DATA),before);await one.evaluate(()=>{window.__blockFictionalEvents=false;delete navigator.locks;delete window.__releaseRate;});
  // Older responses cannot replace a different records payload from a second tab.
  await two.evaluate(({KEY,A})=>localStorage.setItem(KEY,A),{KEY,A});held=new Promise(r=>release=r);started=new Promise(r=>arrived=r);hold=async route=>{arrived();await held;try{await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(hwBody)});}catch(_){}};
  await one.route('**/api/school?kind=homework',hold);await one.locator('#open-sync').click();await started;
  await two.evaluate(k=>{const v=JSON.parse(localStorage.getItem(k));v.records.homework[0].content='fictional newer other-tab record';v.records.updatedAt='2026-10-29T05:00:00Z';localStorage.setItem(k,JSON.stringify(v));},DATA);
  release();await idle(one);await one.unroute('**/api/school?kind=homework',hold);state=JSON.parse(await one.evaluate(k=>localStorage.getItem(k),DATA));assert.equal(state.records.homework[0].content,'fictional newer other-tab record');
  // Corrupt original data is never overwritten and auto sync is not sent.
  await putSeed(two,'{fictional corrupt',A);n=requests.length;await two.reload();await two.waitForTimeout(700);assert.equal(requests.length,n);assert.equal(await two.evaluate(k=>localStorage.getItem(k),DATA),'{fictional corrupt');await two.locator('#open-about').click();await two.locator('#theme-button').click();await two.waitForTimeout(300);assert.equal(await two.evaluate(k=>localStorage.getItem(k),DATA),'{fictional corrupt');await two.locator('[data-close="about-dialog"]').click();
  // Existing SMS records are archived locally before auto API replacement; old ticks remain.
  const legacy=deep(base);legacy.records={source:{kind:'sms',from:'2026-10-01',to:'',firstDay:false,stale:false,notice:''},homework:[{date:'2026-10-30',dateISO:'2026-10-30',subject:'CSD',content:'fictional old SMS',teacher:'DEMO',time:'10 分鐘'}],reminders:[],updatedAt:'2026-10-20T00:00:00Z'};legacy.checks={'fictional-legacy-key':true};
  await putSeed(two,legacy,A);await two.reload();await idle(two);state=JSON.parse(await two.evaluate(k=>localStorage.getItem(k),DATA));assert.equal(state.records.source.kind,'api');assert.equal(state.legacyRecords.homework[0].content,'fictional old SMS');assert.equal(state.checks['fictional-legacy-key'],true);assert.match(await two.locator('[data-warning-group="legacy-archive"]').textContent(),/舊資料|先前/);
  // A failed quiz does not discard the old quiz while valid homework may update.
  statusQ=503;const oldQuiz={kind:'quiz',month:'2026-10',days:Array.from({length:31},(_,i)=>({date:`2026-10-${String(i+1).padStart(2,'0')}`,schoolDay:'',closure:'',holiday:false,nonSchool:false,weekend:false,events:[]})),events:[{date:'2026-10-30',subject:'CSD',title:'fictional old quiz',category:'',notes:'',author:''}],sourceKind:'sms',notice:''};
  state.quiz=oldQuiz;await putSeed(two,state,A);await two.reload();await idle(two);state=JSON.parse(await two.evaluate(k=>localStorage.getItem(k),DATA));assert.equal(state.quiz.events[0].title,'fictional old quiz');assert.match(await two.locator('[data-warning-group="api-quiz"]').textContent(),/保留原有資料/);statusQ=200;
  assert.deepEqual(errors,[]);console.log(`PASS ${name}: IDB-serialized cross-tab checks/profile merge, missed Key events, delayed rate lock, stale response rejection, corrupt-state guard, SMS archive, partial quiz failure.`);
 }finally{await ctx.close();await browser.close();}
}
(async()=>{await new Promise((r,j)=>{server.once('error',j);server.listen(4173,'127.0.0.1',r);});try{if(process.env.ONLY!=='webkit')await run('chromium',chromium);if(process.env.ONLY!=='chromium')await run('webkit',webkit);console.log('PASS: all network blocked except local fictional server.');}finally{server.close();}})().catch(e=>{console.error(e.stack||e);server.close();process.exitCode=1;});
