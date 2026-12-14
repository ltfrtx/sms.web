/* Better.SMS iPad: local-first, no tracking or cloud account. */
(() => {
 'use strict';
 const $=id=>document.getElementById(id),D=globalThis.BetterSMSDateUtils,S=globalThis.BetterSMSSubjectFilter,
  A=globalThis.BetterSMSAnalysis,AU=globalThis.BetterSMSAnalysisUI,B=globalThis.BetterSMSCompletionBridge,API=globalThis.BetterSMSApiClient,
  C=globalThis.BetterSMSCalendarUI,P=globalThis.BetterSMSCalendarParser,M=globalThis.BetterSMSMotion;
 const SMS='https://sms.twghlkss.edu.hk',KEY='betterSmsIpadLocalV15',PRIOR_KEY='betterSmsIpadLocalV1',MIGRATION='betterSmsIpadMigrationV15',RATE='betterSmsIpadRateV1',API_KEY='betterSmsIpadApiKeyV14';
 const cleanMap=()=>Object.create(null),today=()=>D.toDateKey(new Date()),currentMonth=()=>today().slice(0,7);
 const defaultProfile=()=>({mathGroup:'ALL',x1:'ALL',x2:'ALL',x3:'ALL',dateFilter:'ALL',customDate:'',theme:'light',motionStyle:'glass',motionSpeed:'normal',lowPerformance:false,viewMode:'tabs',syncFrom:'',developerMode:false});
 const emptyState=()=>({version:1,profile:defaultProfile(),records:null,quiz:null,detention:null,legacyRecords:null,checks:cleanMap(),decisions:cleanMap(),completionReview:false,priorVersionFingerprint:'none'});
 const issues=new Map(),TABS=['homework','reminders','analysis','calendar'];
 let state=emptyState(),tab='homework',calendarKind='detention',viewMonth=currentMonth(),preview=null,busy=false,storageGuard=false,apiController=null;
 let storage=globalThis.BetterSMSStorageCoordinator.create(),baseline=null,lastKnownRaw=null,pendingWrites=0,saveTail=Promise.resolve(),tutorial=null;
 let previewRecordsSnapshot,previewQuizSnapshot,previewStoragePresent=false,previewGeneration=null,lastDiagnostics={status:'尚未同步'},queuedQuizMonth='',queuedRefresh=false;
 // Only in-memory snapshots; the Key is never added to app state or exports.
 let activeApiKey='',previewApiKey='';
 let datePicker=null,subjectPicker=null,globalMotion=null,glassNavs=[];
 const el=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=String(text);return x;};
 const validDate=x=>typeof x==='string'&&!!D.fromDateKey(x),validMonth=x=>typeof x==='string'&&P.validMonth(x);
 const text=(x,max=20000)=>{if(typeof x!=='string'||x.length>max)throw Error('資料欄位格式不符，資料未更新。');return x;};
 const plain=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
 function issue(key,label,message,severity='warning',action){if(message)issues.set(key,{label,text:message,severity,action});else issues.delete(key);renderStatus();}
 function notify(message){$('live').textContent=message;}
 function showIssue(key,label,message,severity='error',action){
  issue(key,label,message,severity,action);notify(`${label}：${message} 詳情亦可在頂部狀態查看。`);
  const modal=document.querySelector('dialog[open] .dialog-status');
  if(modal){modal.hidden=false;modal.textContent=`${label}：${message}`;
   const button=el('button','text-button status-reveal','查看頂部狀態');button.type='button';
   button.addEventListener('click',event=>{event.stopPropagation();const dialog=modal.closest('dialog');if(dialog)closeDialog(dialog.id);$('status-details').open=true;$('status-summary').focus();});modal.append(button);
  }
  $('status-details').open=true;
 }
 function countItems(){return state.records?state.records.homework.length+state.records.reminders.length:0;}
 function normalizeProfile(raw){
  const r=plain(raw)?raw:{},p=defaultProfile();
  if(r.mathGroup==='ALL'||Object.hasOwn(S.MATH,r.mathGroup))p.mathGroup=r.mathGroup;
  for(const k of ['x1','x2','x3'])if(r[k]==='ALL'||Object.hasOwn(S.ELECTIVES[k],r[k]))p[k]=r[k];
  if(['ALL','TODAY','TOMORROW','NEXT_SCHOOL_DAY','NEXT_7_DAYS','NEXT_WEEK','CUSTOM'].includes(r.dateFilter))p.dateFilter=r.dateFilter;
  if(validDate(r.customDate))p.customDate=r.customDate;if(p.dateFilter==='CUSTOM'&&!p.customDate)p.dateFilter='ALL';
  if(r.theme==='dark')p.theme='dark';
  p.motionStyle=M?M.validStyle(r.motionStyle==null?'glass':r.motionStyle):'glass';p.motionSpeed=M?M.validSpeed(r.motionSpeed):'normal';p.lowPerformance=r.lowPerformance===true;
  p.viewMode=r.viewMode==='stacked'?'stacked':'tabs';if(validDate(r.syncFrom))p.syncFrom=r.syncFrom;p.developerMode=r.developerMode===true;return p;
 }
 function normalizeRecord(row,source,doneAllowed=false){
  if(!plain(row))throw Error('項目格式不符，資料未更新。');
  const date=text(row.date,100),dateISO=typeof row.dateISO==='string'?row.dateISO:'',subject=text(row.subject,300),content=text(row.content,20000),
   teacher=text(typeof row.teacher==='string'?row.teacher:'',300),time=text(typeof row.time==='string'?row.time:'',300);
  if(!date||!subject.trim()||(dateISO&&!validDate(dateISO)))throw Error('項目的日期或科目不符，資料未更新。');
  const item={date,dateISO,subject,content,teacher,time};
  if(source==='api'){
   if(row.apiSource!==true||!Number.isSafeInteger(row.apiId)||typeof row.apiClassName!=='string'||!row.apiClassName.trim()||row.apiClassName.length>300||!validDate(dateISO))
    throw Error('API 項目身分不完整，資料未更新。');
   Object.assign(item,{apiSource:true,apiId:row.apiId,apiClassName:row.apiClassName});
  } else if(row.apiSource===true) throw Error('資料來源標記不一致，資料未更新。');
  if(doneAllowed){if(typeof row.done!=='boolean')throw Error('完成狀態格式不符，資料未更新。');item.done=row.done;}
  return item;
 }
 function normalizeRows(rows,source,doneAllowed=false){
  if(!Array.isArray(rows)||rows.length>4000)throw Error('資料數量或清單格式不符，資料未更新。');
  const out=rows.map(x=>normalizeRecord(x,source,doneAllowed));
  if(source==='api'){const ids=new Set();for(const row of out){if(ids.has(row.apiId))throw Error('API 項目 ID 重複，資料未更新。');ids.add(row.apiId);}}
  return out;
 }
 function normalizeSource(raw){
  if(!plain(raw)||!['sms','api','demo'].includes(raw.kind)||!validDate(raw.from))throw Error('來源或日期範圍不符，資料未更新。');
  const out={kind:raw.kind,from:raw.from,to:'',firstDay:false,stale:Boolean(raw.stale),notice:''};
  if(raw.kind==='api'){
   if(!validDate(raw.to)||raw.to<raw.from)throw Error('API 範圍不符，資料未更新。');out.to=raw.to;out.firstDay=raw.firstDay===true;
  }
  if(typeof raw.notice==='string'&&raw.notice.length<=1000)out.notice=raw.notice;
  if(typeof raw.className==='string'&&raw.className.length<=300)out.className=raw.className;
  return out;
 }
 function normalizeCalendar(raw,kind){
  if(!plain(raw)||raw.kind!==kind||!validMonth(raw.month)||!Array.isArray(raw.days)||raw.days.length>50)throw Error('月曆格式或月份不符，資料未更新。');
  const month=raw.month,seen=new Set(),days=raw.days.map(d=>{
   if(!plain(d)||!validDate(d.date)||d.date.slice(0,7)!==month||seen.has(d.date))throw Error('月曆日期不完整或重複，資料未更新。');
   seen.add(d.date);let events=[];
   if(kind==='detention'){
    if(!Array.isArray(d.events)||d.events.length>100)throw Error('留堂項目格式不符，資料未更新。');
    events=d.events.map(e=>{if(!plain(e))throw Error('留堂項目格式不符，資料未更新。');return {status:text(e.status||'unknown',100),label:text(e.label||'',500),detail:text(e.detail||'',2000)};});
   }
   return {date:d.date,schoolDay:text(d.schoolDay||'',100),closure:text(d.closure||'',500),holiday:Boolean(d.holiday),nonSchool:Boolean(d.nonSchool),weekend:Boolean(d.weekend),events};
  });
  if(seen.size!==P.daysInMonth(month))throw Error('月曆日期不完整，資料未更新。');
  if(kind==='quiz'){
   if(!Array.isArray(raw.events)||raw.events.length>4000)throw Error('小測清單格式不符，資料未更新。');
   const events=raw.events.map(e=>{if(!plain(e)||!validDate(e.date)||e.date.slice(0,7)!==month)throw Error('小測日期不符，資料未更新。');
    const item={date:e.date,subject:text(e.subject,300),title:text(e.title,2000),category:text(e.category||'',300),notes:text(e.notes||'',10000),author:text(e.author||'',500)};
    if(e.apiSource===true){item.apiSource=true;item.apiId=e.apiId;item.apiType=text(e.apiType||'',300);item.apiGroup=text(e.apiGroup||'',300);item.apiTeacherCode=text(e.apiTeacherCode||'',300);}
    return item;});
   return {kind,month,days,events,sourceKind:raw.sourceKind==='api'?'api':'sms',notice:text(raw.notice||'',2000)};
  }
  if(typeof raw.incomplete!=='boolean'||(raw.statedTotal!==null&&(!Number.isInteger(raw.statedTotal)||raw.statedTotal<0))||!Number.isInteger(raw.parsedTotal)||raw.parsedTotal<0)
   throw Error('留堂完整性或數量不符，資料未更新。');
  const total=days.reduce((n,d)=>n+d.events.length,0);
  if(total!==raw.parsedTotal)throw Error('留堂數量不一致，資料未更新。');
  // Never trust a flag claiming completeness when the counts do not support it.
  const incomplete=raw.incomplete||raw.statedTotal===null||raw.statedTotal!==total||days.some(d=>d.events.some(e=>e.status==='unknown'||!e.label));
  return {kind,month,days,summary:text(raw.summary||'',1000),statedTotal:raw.statedTotal,parsedTotal:total,incomplete};
 }
 // Schema 1 remains readable from the 1.4.1 key. The current version writes
 // to a separate key so an already-open old tab cannot overwrite new records.
 function decodeState(raw){
  if(raw===null)return emptyState();
  if(typeof raw!=='string'||raw.length>8_000_000)throw Error('local data too large');
  const v=JSON.parse(raw);if(!plain(v)||v.version!==1)throw Error('local data version');
  const next=emptyState();next.profile=normalizeProfile(v.profile);next.completionReview=v.completionReview===true;
  if(typeof v.priorVersionFingerprint==='string'&&/^(?:none|[0-9]+:[0-9a-f]{16})$/.test(v.priorVersionFingerprint))next.priorVersionFingerprint=v.priorVersionFingerprint;
  function records(rawRecords){const source=normalizeSource(rawRecords.source);return {source,homework:normalizeRows(rawRecords.homework,source.kind),reminders:normalizeRows(rawRecords.reminders,source.kind),updatedAt:typeof rawRecords.updatedAt==='string'?rawRecords.updatedAt:''};}
  if(v.records)next.records=records(v.records);if(v.legacyRecords)next.legacyRecords=records(v.legacyRecords);
  if(v.quiz)next.quiz=normalizeCalendar(v.quiz,'quiz');if(v.detention)next.detention=normalizeCalendar(v.detention,'detention');
  if(plain(v.checks))for(const [k,value] of Object.entries(v.checks))if(k.length<=25000&&value===true)next.checks[k]=true;
  if(plain(v.decisions))for(const [k,value] of Object.entries(v.decisions))if(k.length<=25000&&plain(value)&&typeof value.value==='boolean'&&Number.isSafeInteger(value.at)&&value.at>=0)next.decisions[k]={value:value.value,at:value.at};
  return next;
 }
 const clone=value=>JSON.parse(JSON.stringify(value));
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function storageWarning(message){issues.set('storage',{label:'此裝置儲存',text:message,severity:'error'});}
 // A small non-cryptographic fingerprint detects accidental writes by a
 // still-open pre-1.5 tab. It is not an integrity or security check.
 function priorFingerprint(raw){
  if(raw===null)return 'none';let a=2166136261,b=0x9e3779b9;
  for(let i=0;i<raw.length;i++){const c=raw.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,2246822519);}
  return `${raw.length}:${(a>>>0).toString(16).padStart(8,'0')}${(b>>>0).toString(16).padStart(8,'0')}`;
 }
 function readStored(){
  const currentRaw=localStorage.getItem(KEY),previousRaw=localStorage.getItem(PRIOR_KEY),marker=localStorage.getItem(MIGRATION);
  // With no migration/deletion marker, initialize from the previous version.
  // The previous key is never rewritten by this version.
  const migrating=currentRaw===null&&marker===null&&previousRaw!==null;
  const raw=currentRaw!==null?currentRaw:(migrating?previousRaw:null),value=decodeState(raw);
  if(currentRaw===null)value.priorVersionFingerprint=migrating?priorFingerprint(previousRaw):'none';
  return {raw,currentRaw,previousRaw,marker,state:value};
 }
 function generationChanged(before,after){return before!==after&&!(before===null&&after==='done');}
 function writeStored(value){
  const written=JSON.stringify(value);if(written.length>8_000_000)throw Error('資料超出安全大小限制，沒有更新。');
  localStorage.setItem(KEY,written);if(localStorage.getItem(KEY)!==written)throw Error('未能確認資料已儲存。');
  // This marker contains no records or Key. In particular, after a clear it
  // prevents an old tab from silently re-importing its stale copy.
  if(localStorage.getItem(MIGRATION)===null){localStorage.setItem(MIGRATION,'done');if(localStorage.getItem(MIGRATION)!=='done')throw Error('資料已寫入，但未能確認舊版遷移標記。');}
  return written;
 }
 function updatePriorWarning(stored){
  if((stored.currentRaw!==null||stored.marker!==null)&&priorFingerprint(stored.previousRaw)!==state.priorVersionFingerprint){
   issues.set('prior-version',{label:'舊版分頁',text:'偵測到舊版資料在遷移後有變更。新版和舊版互不覆寫，但不會自動合併；請關閉舊版分頁，下載資料副本並逐項核對。',severity:'warning'});
  }else issues.delete('prior-version');
 }
 function restore(){
  try{const stored=readStored();state=stored.state;lastKnownRaw=stored.raw;baseline=clone(state);updatePriorWarning(stored);}
  catch(_){storageGuard=true;baseline=clone(state);storageWarning('無法讀取已儲存資料；為免覆寫原有內容，目前不會儲存變更。請先下載資料副本並檢查，再決定是否清除此裝置資料。');}
 }
 function changes(before,after){
  const result={profile:{},checks:{},decisions:{},branches:{}};
  for(const key of new Set([...Object.keys(before.profile),...Object.keys(after.profile)]))if(!same(before.profile[key],after.profile[key]))result.profile[key]=after.profile[key];
  for(const field of ['checks','decisions'])for(const key of new Set([...Object.keys(before[field]),...Object.keys(after[field])]))if(!same(before[field][key],after[field][key]))result[field][key]=Object.hasOwn(after[field],key)?after[field][key]:null;
  for(const key of ['records','quiz','detention','legacyRecords','completionReview'])if(!same(before[key],after[key]))result.branches[key]={before:before[key],after:after[key]};
  return result;
 }
 function syncStateFromResult(result){
  if(!result||pendingWrites||storageGuard)return;
  try{
   // An external event may have arrived while pendingWrites suppressed it.
   // Re-read before updating the screen, without losing uncommitted edits.
   const stored=readStored(),next=stored.raw===result.raw?result.state:stored.state;
   const changed=!same(state,next);state=next;baseline=clone(state);lastKnownRaw=stored.raw;updatePriorWarning(stored);
   if(changed){if($('motion-style'))renderMotionControls();if($('content'))render();}else renderStatus();
  }catch(_){storageGuard=true;storageWarning('未能重新讀取此裝置資料；目前不再儲存變更。請下載資料副本並檢查。');renderStatus();}
 }
 function save(){
  if(storageGuard){storageWarning('原有資料或儲存功能無法確認；目前只在本頁暫存變更。請下載資料副本，檢查並重新整理。');renderStatus();return Promise.resolve(false);}
  let observedMarker;try{observedMarker=localStorage.getItem(MIGRATION);}catch(_){storageGuard=true;storageWarning('無法讀取儲存狀態；目前只在本頁暫存變更。');renderStatus();return Promise.resolve(false);}
  const before=baseline||clone(state),after=clone(state),patch=changes(before,after),knownPresent=lastKnownRaw!==null;
  baseline=clone(after);pendingWrites++;
  // Do not allow a later successful write to hide an earlier failed one.
  const task=saveTail.then(async()=>{
   if(storageGuard)throw Error('先前的變更未能確認，已停止後續儲存。');
   return storage.run(()=>{
    if(storageGuard)throw Error('先前的變更未能確認，已停止後續儲存。');
    let stored;try{stored=readStored();}catch(_){throw Object.assign(Error('儲存的資料無法讀取，為免覆寫已停止。'),{code:'CORRUPT'});}
    if(generationChanged(observedMarker,stored.marker)||(stored.raw===null&&knownPresent))throw Object.assign(Error('其他分頁已清除資料，沒有重新寫回舊資料。'),{code:'CLEARED'});
    const latest=stored.state;
    for(const [key,value] of Object.entries(patch.profile))latest.profile[key]=value;
    for(const field of ['checks','decisions'])for(const [key,value] of Object.entries(patch[field])){if(value===null)delete latest[field][key];else latest[field][key]=value;}
    for(const [key,change] of Object.entries(patch.branches)){
     if(!same(latest[key],change.before))throw Object.assign(Error('另一分頁已更新資料，本次舊變更未覆寫。'),{code:'CONFLICT'});
     latest[key]=change.after;
    }
    return {state:latest,raw:writeStored(latest)};
   });
  }).then(result=>{pendingWrites--;if(!storageGuard)issues.delete('storage');syncStateFromResult(result);return true;}).catch(error=>{
   pendingWrites--;storageGuard=true;
   storageWarning(`${String(error.message||'無法確認儲存變更。')} 部分變更可能只在本頁；請先下載資料副本，關閉其他分頁後檢查及重新整理。`);renderStatus();return false;
  });
  saveTail=task;return task;
 }
 // Used immediately before a read and again in the serialized commit. A
 // delayed storage event cannot cause old records or an old Key to win.
 function currentSnapshot(){
  if(storageGuard)throw Error('此裝置資料或儲存功能無法確認，已停止同步。');
  let stored;try{stored=readStored();}catch(_){storageGuard=true;throw Error('此裝置資料無法讀取，為免覆寫已停止同步。');}
  return {records:JSON.stringify(stored.state.records),quiz:JSON.stringify(stored.state.quiz),raw:stored.raw,marker:stored.marker};
 }
 async function safeSnapshot(){
  try{return await storage.run(currentSnapshot);}
  catch(_){storageGuard=true;storageWarning('無法確認儲存或分頁協調功能；沒有開始讀取 API，現有資料未改。請檢查瀏覽器儲存權限並重新整理。');throw Error('此瀏覽器未能安全協調儲存；沒有開始同步。');}
 }
 function refreshExternalState(){
  if(pendingWrites||storageGuard)return;
  try{const stored=readStored();updatePriorWarning(stored);if(stored.raw===lastKnownRaw){renderStatus();return;}
   state=stored.state;baseline=clone(state);lastKnownRaw=stored.raw;updatePriorWarning(stored);
   if(stored.raw===null&&apiController&&!apiController.signal.aborted)apiController.abort();
   renderMotionControls();render();
  }catch(_){storageGuard=true;storageWarning('其他分頁的資料無法讀取，為免覆寫已停止儲存。');renderStatus();}
 }
 function effectiveRows(kind){
  if(!state.records)return [];
  const data=kind==='homework'?state.records.homework:state.records.reminders;
  return data.map((item,index)=>({item,index,decision:S.evaluate(item,state.profile)})).filter(x=>x.decision.visible&&D.matchesDateFilter(x.item,state.profile.dateFilter,new Date(),state.profile.customDate));
 }
 function done(item,kind){return B.isCompleted(item,kind,state.checks,state.decisions);}
 function profileSummary(){const p=state.profile,parts=[];if(p.mathGroup!=='ALL')parts.push(p.mathGroup.toUpperCase());for(const k of ['x1','x2','x3'])if(p[k]!=='ALL')parts.push(`${k.toUpperCase()} ${p[k]==='TH'?'THS':p[k]==='CHIS'?'CHIST':p[k]}`);return parts.length?parts.join(' · '):'全部科目';}
 const dateNames={ALL:'全部已載入',TODAY:'今天',TOMORROW:'明天',NEXT_SCHOOL_DAY:'下個上學日（平日估算）',NEXT_7_DAYS:'未來 7 天',NEXT_WEEK:'下星期',CUSTOM:'指定日期'};
 function filterSummary(){return `${dateNames[state.profile.dateFilter]||'全部已載入'}${state.profile.dateFilter==='CUSTOM'?` ${state.profile.customDate}`:''} · ${profileSummary()}`;}
 function context(item){const x=String(item.content||item.title||'').replace(/\s+/g,' ').trim();return [item.date||item.dateISO,item.subject,x.length>90?`${x.slice(0,90)}…`:x].filter(Boolean).join(' · ');}
 function groups(){
  const out=[];for(const [key,v] of issues)out.push({key,label:v.label,items:[v]});
  const rec=state.records;
  if(state.legacyRecords)out.push({key:'legacy-archive',label:'先前 SMS 舊資料',items:[{text:'先前 SMS 功課與提醒仍保存在此裝置，可從設定下載資料副本；完成勾選未必能與 API 對照，請核對。'}]});
  else if(rec&&rec.source.kind==='api'&&B.hasLegacyTrue(state.checks))out.push({key:'legacy-checks',label:'先前完成勾選',items:[{text:'先前的非 API 勾選仍保留，但未必能與 API 項目對照；請逐項核對。'}]});
  if(state.completionReview)out.push({key:'completion-review',label:'完成勾選',items:[{text:'部分曾勾選的 API 項目與更新後資料未能對應；舊勾選仍保留，請核對內容及班別。'}]});
  if((rec||state.quiz)&&['x1','x2','x3'].some(key=>state.profile[key]!=='ALL'))out.push({key:'filter-limits',label:'選科篩選',items:[{text:'X 組別未能確認時請核對 SMS。'}]});
  if((rec||state.quiz)&&state.profile.dateFilter==='NEXT_SCHOOL_DAY')out.push({key:'school-day',label:'日期篩選',items:[{text:'下個上學日只按平日估算，請核對學校假期。'}]});
  if(rec){const source=rec.source,items=[];
   if(source.kind==='api')items.push({text:source.firstDay?'API 首日資料可能不完整，未列出不代表沒有；請與 SMS 網頁核對。其他日期的 API 完整性尚未核實。':'API 完整性尚未核實，未列出不代表沒有；請與 SMS 網頁核對。'});
   if(source.kind==='demo')items.push({text:'目前顯示虛構示範，不是實際 SMS 紀錄。'});
   if(source.kind==='sms')items.push({text:'這是先前在此裝置儲存的 SMS 舊資料；本版不能從 SMS 網頁更新，請以 SMS 原頁核對。'});
   const range=D.getFilterRange(state.profile.dateFilter,new Date(),state.profile.customDate);
   if(source.kind==='api'&&range&&((range.start&&D.toDateKey(range.start)<source.from)||(range.end&&D.toDateKey(range.end)>source.to)))items.push({text:'目前資料未涵蓋完整所選日期，請調整日期或同步後核對 SMS。'});
   if(source.stale)items.push({text:'此資料可能不是最新狀態，請重新載入並核對 SMS。',severity:'warning'});
   if(source.notice)items.push({text:source.notice});
   if(items.length)out.push({key:'source',label:'資料來源',items});
   for(const [kind,label] of [['homework','功課'],['reminders','提醒']]){
    const items=effectiveRows(kind).filter(x=>x.decision.warning).map(x=>({context:context(x.item),text:x.decision.warning,action:()=>navigateRecord(kind,x.index)}));
    if(items.length)out.push({key:kind,label,items});
   }
   const pending=effectiveRows('homework').filter(x=>!done(x.item,'homework'));
   const unknown=pending.filter(x=>A.parseMinutes(x.item.time)===null);
   if(unknown.length)out.push({key:'analysis',label:'時間分析',items:[{text:`有 ${unknown.length} 項時間未能辨識，未計入總時數；完成時間並非完整估算。`},
    ...unknown.map(x=>({context:context(x.item),text:'預計時間未能辨識，未計入估算。',action:()=>navigateRecord('homework',x.index)}))]});
  }
  const quiz=state.quiz;if(quiz&&quiz.month===viewMonth){const items=[];
   if(quiz.sourceKind==='api')items.push({text:quiz.notice||'API 小測完整性、類型、組別及老師欄位尚未核實，請核對 SMS。'});
   else items.push({text:'這是先前在此裝置儲存的小測舊資料，不會自動更新；請使用 API 重讀並與 SMS 原頁核對。'});
   quiz.events.forEach((event,index)=>{const d=C.quizDecision(event,state.profile);if(!d.visible)return;
    const warning=String(d.warning||'').replace('API 測驗類型、組別與老師欄位尚未核實，請核對 SMS','').replace(/^[；;\s]+|[；;\s]+$/g,'');
    if(warning)items.push({context:context(event),text:warning,action:()=>navigateCalendar('quiz',index)});});
   if(items.length)out.push({key:'quiz',label:`小測・${quiz.month}`,items});
  }
  const detention=state.detention;if(detention&&detention.month===viewMonth){const items=[];
   if(detention.incomplete)items.push({text:'未能確認留堂紀錄完整，資料可能不完整；請到 SMS 原頁核對。',severity:'error'});
   items.push({text:'這是先前保留的留堂舊資料。學校唯讀 API 不提供個人留堂，不能在本版更新；狀態及詳情請以 SMS 原頁為準。'});
   out.push({key:'detention',label:`留堂・${detention.month}`,items});
  }
  return out.sort((a,b)=>Number(b.items.some(x=>x.severity==='error'))-Number(a.items.some(x=>x.severity==='error')));
 }
 function renderStatus(){
  if(!$('status-label'))return;const r=state.records,source=r&&r.source;
  $('sync-loading').hidden=!busy;$('open-sync').disabled=busy;
  const status=busy?'正在同步':!r?'尚未載入':source.kind==='api'?'本機・API':source.kind==='demo'?'示範資料':'本機・SMS 舊資料';
  const all=groups(),count=all.reduce((n,g)=>n+g.items.length,0),hasError=all.some(g=>g.items.some(x=>x.severity==='error'));
  $('status-label').textContent=status;$('status-details').dataset.state=busy?'busy':hasError?'error':r?'ok':'empty';
  $('status-details').dataset.level=hasError?'error':count?'warning':'none';$('status-icon').hidden=!count;$('status-count').textContent=count>99?'99+':String(count||'');
  $('status-summary').setAttribute('aria-label',`資料狀態：${status}；${count?`有 ${count} 項提示${hasError?'，包括錯誤':''}`:'目前沒有警告'}，查看詳情`);
  $('status-detail').textContent=busy?'正在同步，現有資料會保留至新資料成功更新。':r?'目前顯示此裝置上已儲存或暫存的資料。':'尚未載入資料。';
  $('status-updated').textContent=`最後更新：${r&&r.updatedAt?formatDateTime(r.updatedAt):'—'}`;
  $('status-range').textContent=source?source.kind==='api'?`API 顯示日期：${source.from} 至 ${source.to}（完整性未核實）`:`載入範圍：${source.from} 起`:'載入範圍：—';
  const host=$('warning-groups'),oldScroll=$('status-details').querySelector('.status-popover').scrollTop;host.replaceChildren();
  if(count){host.append(el('div','warning-heading','需要留意'));for(const group of all){const section=el('section','warning-group');section.dataset.warningGroup=group.key;section.append(el('h3','',group.label));const list=el('ul');
   for(const item of group.items){const li=el('li',item.severity==='error'?'error':'');if(item.context)li.append(el('span','warning-context',item.context));li.append(el('span','',item.text));
    if(typeof item.action==='function'){const button=el('button','warning-link','前往項目');button.type='button';button.addEventListener('click',()=>{$('status-details').open=false;item.action();});li.append(document.createElement('br'),button);}
    if(group.key==='detention'){const link=el('a','warning-link','開啟 SMS 留堂月曆 ↗');link.href=`${SMS}/student/detention-calendar.php?month=${encodeURIComponent(viewMonth)}`;link.target='_blank';link.rel='noopener noreferrer';li.append(document.createElement('br'),link);}
    list.append(li);}section.append(list);host.append(section);}}
  $('status-details').querySelector('.status-popover').scrollTop=oldScroll;
 }
 function formatDateTime(s){try{return new Date(s).toLocaleString('zh-HK',{dateStyle:'medium',timeStyle:'short'});}catch(_){return s;}}
 function navTab(){return tab==='quiz'||tab==='detention'?'calendar':tab;}
 function setTab(name,focus=false){
  if(name==='calendar')name=calendarKind;
  if(!['homework','reminders','analysis','quiz','detention'].includes(name))return;
  if(state.profile.viewMode==='stacked'&&name==='reminders')name='homework';
  const previous=navTab();tab=name;if(name==='quiz'||name==='detention')calendarKind=name;render();const current=navTab();
  if(previous!==current&&M)M.play($('content'),{style:state.profile.motionStyle,speed:state.profile.motionSpeed,direction:TABS.indexOf(current)>TABS.indexOf(previous)?1:-1,id:'better-sms-tab'});
  if(focus){const b=document.querySelector(`[data-tab="${current}"]`);if(b)b.focus({preventScroll:true});}
  if(name==='quiz'&&(!state.quiz||state.quiz.month!==viewMonth)&&!busy)void syncQuiz(viewMonth);
 }
 const SPEEDS=['slow','normal','fast'],SPEED_LABELS={slow:'慢',normal:'中',fast:'快'};
 function renderMotionControls(){
  const p=state.profile,html=document.documentElement;html.dataset.motionStyle=p.motionStyle;html.dataset.motionSpeed=p.motionSpeed;html.dataset.lowPerformance=String(p.lowPerformance);
  $('low-performance').checked=p.lowPerformance;$('motion-style').value=p.motionStyle;$('dev-mode-toggle').checked=p.developerMode;$('dev-diagnostics').hidden=!p.developerMode;$('dev-copy').hidden=!p.developerMode;document.querySelectorAll('input[name="view-mode"]').forEach(input=>{input.checked=input.value===p.viewMode;});
  if(subjectPicker)subjectPicker.refresh($('motion-style'));
  const slider=$('motion-speed'),position=SPEEDS.indexOf(p.motionSpeed);slider.value=String(position);slider.setAttribute('aria-valuetext',SPEED_LABELS[p.motionSpeed]);slider.style.setProperty('--motion-progress',`${position*50}%`);
  slider.disabled=p.motionStyle==='off';$('motion-speed-control').classList.toggle('is-disabled',slider.disabled);$('motion-speed-value').textContent=SPEED_LABELS[p.motionSpeed];$('motion-preview-frame').dataset.motionStyle=p.motionStyle;
  for(const nav of glassNavs)nav.refresh();
  const reduced=M&&M.reducedMotion();
  if(p.lowPerformance||p.motionStyle==='off'||reduced)issues.delete('motion');
  $('motion-status').textContent=p.lowPerformance?'低性能模式已開啟：動態暫停，玻璃外觀及原有設定保留。':p.motionStyle==='off'?'已關閉分頁及介面動態。':reduced?'系統已設定減少動態效果。':p.motionStyle==='glass'?'介面動態共用速度；可拖動目前分頁或左右滑動內容。':'分頁及介面動態共用速度，並跟隨系統的減少動態設定。';
 }
 function previewMotion(){
  if(!M)return;const p=state.profile,result=M.play($('motion-preview-card'),{style:p.motionStyle,speed:p.motionSpeed,direction:1,id:'better-sms-motion-preview'});
  const labels={glass:'液態玻璃',slide:'左右滑動',fade:'柔和淡入'};
  $('motion-status').textContent=p.lowPerformance?'低性能模式已開啟：動態暫停，玻璃外觀及原有設定保留。':result.played?`預覽：${labels[p.motionStyle]}。`:result.reason==='off'?'已關閉分頁及介面動態。':result.reason==='reduced'?'系統已設定減少動態效果。':'預覽未播放。';
  if(!p.lowPerformance&&!result.played&&!['off','reduced'].includes(result.reason))issues.set('motion',{label:'設定・動態預覽',text:'這個瀏覽器未能播放預覽。',severity:'warning'});else issues.delete('motion');renderStatus();
 }
 function navigateRecord(kind,index){setTab(kind);const target=[...$('content').querySelectorAll('[data-record-index]')].find(n=>n.dataset.recordIndex===String(index)&&n.dataset.recordKind===kind);if(target){target.scrollIntoView({block:'center'});const focus=target.querySelector('input');if(focus)focus.focus({preventScroll:true});}}
 function navigateCalendar(kind,index){setTab(kind);const target=[...$('content').querySelectorAll('[data-calendar-index]')].find(n=>n.dataset.calendarIndex===String(index));if(target){target.scrollIntoView({block:'center'});target.focus({preventScroll:true});}}
 function countLabel(value){return value==null?'—':String(value);}
 function renderHeader(hw,rem){
  const pending=hw.filter(x=>!done(x.item,'homework')).length,rpending=rem.filter(x=>!done(x.item,'reminders')).length;
  const quiz=state.quiz&&state.quiz.month===viewMonth?state.quiz.events.filter(e=>C.quizDecision(e,state.profile).visible).length:null;
  const detention=state.detention&&state.detention.month===viewMonth&&!state.detention.incomplete?state.detention.parsedTotal:null;
  $('nav-homework-count').textContent=state.records?hw.length:'—';$('nav-reminders-count').textContent=state.records?rem.length:'—';
  const titles={homework:['功課','功課清單'],reminders:['提醒','提醒清單'],quiz:['月曆・小測','小測'],detention:['月曆・留堂','留堂'],analysis:['時間分析','時間分析']};
  const title=titles[tab],total=tab==='homework'?hw.length:tab==='reminders'?rem.length:tab==='analysis'?pending:tab==='quiz'?quiz:detention;
  $('header-page').textContent=title[0];$('section-title').textContent=title[1];$('total-count').textContent=total==null||(!state.records&&['homework','reminders','analysis'].includes(tab))?'—':`${total} 項`;
  $('filter-summary').textContent=filterSummary();$('clear-filter').hidden=state.profile.dateFilter==='ALL';
  $('custom-date').value=state.profile.customDate;
  $('math-group').value=state.profile.mathGroup;for(const k of ['x1','x2','x3'])$(`profile-${k}`).value=state.profile[k];
  document.querySelectorAll('[data-date-filter]').forEach(b=>{const active=b.dataset.dateFilter===state.profile.dateFilter;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
  if(subjectPicker)for(const id of ['math-group','profile-x1','profile-x2','profile-x3'])subjectPicker.refresh($(id));
  if(datePicker)datePicker.refresh($('custom-date'));
  const stacked=state.profile.viewMode==='stacked';$('tab-reminders').hidden=stacked;$('list-tabs').dataset.stacked=String(stacked);$('homework-tab-label').textContent=stacked?'功課＋提醒':'功課';
  document.querySelectorAll('[data-tab]').forEach(b=>{const active=b.dataset.tab===navTab();b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  document.documentElement.dataset.theme=state.profile.theme;$('theme-button').textContent=state.profile.theme==='dark'?'☀ 切換至淺色':'☾ 切換至深色';
  for(const nav of glassNavs)nav.refresh();
 }
 function empty(title,description,actions){const wrap=el('div','empty-state');wrap.append(el('strong','',title));if(description)wrap.append(el('p','',description));
  const row=el('div','empty-actions');for(const [label,fn,style] of actions||[]){const b=el('button',`button ${style||'secondary'}`,label);b.type='button';b.addEventListener('click',fn);row.append(b);}wrap.append(row);return wrap;}
 function renderRecords(rows,kind,host=$('content')){if(!state.records){host.append(empty('還沒有載入資料','透過唯讀 API 載入，或先看看虛構示範。',[['同步資料',()=>openDialog('sync-dialog'),'primary'],['試用示範',loadDemo,'soft']]));return;}
  if(!rows.length){host.append(empty(`已載入資料中沒有符合條件的${kind==='homework'?'功課':'提醒'}`,'可調整日期與選科，或到 SMS 原頁核對。',[['日期與選科',()=>openProfile(),'soft']]));return;}
  const sorted=kind==='homework'?rows.slice().sort((a,b)=>Number(done(a.item,kind))-Number(done(b.item,kind))||a.index-b.index):rows,rendered=[];
  for(const {item,index} of sorted){const card=el('article',`record-card${done(item,kind)?' done':''}`);card.dataset.recordIndex=String(index);card.dataset.recordKind=kind;
   const check=el('input');check.type='checkbox';check.checked=done(item,kind);check.setAttribute('aria-label',`標記${kind==='homework'?'功課':'提醒'}完成：${item.subject} ${item.date} ${item.content.slice(0,60)}`);
   const body=el('div','record-body'),head=el('div','record-head');head.append(el('span','record-subject',item.subject),el('span','record-date',item.date));
   if(done(item,kind))head.append(el('span','completion-badge','✓ 已完成'));body.append(head,el('p','record-content',item.content||'（沒有內容）'));const meta=el('div','record-meta');meta.append(el('span','',`◷ ${item.time||'時間未明'}`),el('span','',`◌ ${item.teacher||'未標示'}`));const badge=S.mathBadge(item);if(badge)meta.append(el('span','math-group-badge',badge));body.append(meta);card.append(check,body);host.append(card);
   const entry={item,index,card,check};rendered.push(entry);
   check.addEventListener('change',()=>{
    const checked=check.checked,positions=new Map(),animate=kind==='homework'&&M&&M.validStyle(state.profile.motionStyle)!=='off'&&!M.reducedMotion();
    if(animate)for(const row of rendered){const r=row.card.getBoundingClientRect();positions.set(row.card,{top:r.top,left:r.left,right:r.right,bottom:r.bottom});M.cancel(row.card,'better-sms-ui-homework-reorder');}
    B.setCompleted(item,kind,checked,state.checks,state.decisions,Date.now());save();
    for(const row of rendered){const completed=done(row.item,kind);row.check.checked=completed;row.card.classList.toggle('done',completed);let badge=row.card.querySelector('.completion-badge');if(completed&&!badge){badge=el('span','completion-badge','✓ 已完成');row.card.querySelector('.record-head').append(badge);}else if(!completed&&badge)badge.remove();}
    if(kind==='homework'){
     const focused=host.contains(document.activeElement)?document.activeElement:null,top=window.scrollY;
     const order=rendered.slice().sort((a,b)=>Number(done(a.item,kind))-Number(done(b.item,kind))||a.index-b.index);
     order.forEach((row,i)=>{if(host.children[i]!==row.card)host.insertBefore(row.card,host.children[i]||null);});
     if(focused&&document.activeElement!==focused&&focused.isConnected)focused.focus({preventScroll:true});window.scrollTo(0,top);
     if(animate){const vw=window.innerWidth||document.documentElement.clientWidth,vh=window.innerHeight||document.documentElement.clientHeight;
      const near=r=>r.bottom>-vh&&r.top<vh*2&&r.right>-vw&&r.left<vw*2;
      for(const row of rendered){const first=positions.get(row.card),last=row.card.getBoundingClientRect();if(!first||(!near(first)&&!near(last)))continue;
       const dx=first.left-last.left,dy=first.top-last.top;if(Math.abs(dx)>.5||Math.abs(dy)>.5)M.playUI(row.card,{id:'homework-reorder',frames:[{transform:`translate(${dx}px,${dy}px)`},{transform:'translate(0,0)'}]});}
     }
    }
    renderHeader(effectiveRows('homework'),effectiveRows('reminders'));renderStatus();notify(checked?'已標記完成。':'已取消完成。');
   });
  }
 }
 function calendarToolbar(kind){
  const box=el('div','calendar-toolbar'),mode=el('div','calendar-mode');mode.setAttribute('role','group');mode.setAttribute('aria-label','選擇月曆');
  for(const [key,label] of [['detention','留堂月曆'],['quiz','小測月曆']]){const button=el('button','',label);button.id=`calendar-${key}`;button.type='button';button.setAttribute('aria-pressed',String(key===kind));button.addEventListener('click',()=>setTab(key));mode.append(button);}box.append(mode);
  const controls=el('div','calendar-month-controls'),prev=el('button','button secondary','‹'),input=el('input'),next=el('button','button secondary','›');
  prev.type=next.type='button';prev.setAttribute('aria-label','上個月');next.setAttribute('aria-label','下個月');input.id='calendar-month';input.type='month';input.value=viewMonth;input.setAttribute('aria-label','選擇月曆月份');
  function choose(month){if(!validMonth(month)){showIssue('calendar-date','月曆','請選擇有效月份。');return;}viewMonth=month;$('capture-month').value=month;issues.delete('calendar-date');if(datePicker)datePicker.close(false,true);render();if(kind==='quiz'&&(!state.quiz||state.quiz.month!==month))void syncQuiz(month);}
  prev.addEventListener('click',()=>choose(C.moveMonth(viewMonth,-1)));next.addEventListener('click',()=>choose(C.moveMonth(viewMonth,1)));input.addEventListener('change',()=>choose(input.value));controls.append(prev,input,next);
  if(kind==='quiz'){const b=el('button','button secondary','重新載入');b.type='button';b.addEventListener('click',()=>void syncQuiz(viewMonth));controls.append(b);}
  else{const a=el('a','button soft','開啟 SMS 留堂原頁 ↗');a.href=`${SMS}/student/detention-calendar.php?month=${encodeURIComponent(viewMonth)}`;a.target='_blank';a.rel='noopener noreferrer';controls.append(a);}
  box.append(controls);return box;
 }
 function showCalendarDetail(date,event,kind){
  $('calendar-event-title').textContent=kind==='quiz'?'小測詳情':'留堂舊資料詳情';const body=$('calendar-event-body');body.replaceChildren();
  const pairs=kind==='quiz'?[['日期',date],['科目',event.subject],['標題',event.title],['說明',event.notes],['來源',event.apiSource?'API（類型、組別及老師欄位未核實）':'SMS 舊資料'],['老師代號（未核實）',event.apiTeacherCode],['組別（未核實）',event.apiGroup],['類型（未核實）',event.apiType]]:[['日期',date],['項目',event.label],['詳情',event.detail],['提示','這是舊資料，請到 SMS 原頁核對。']];
  for(const [label,value] of pairs)if(value){const row=el('p');row.append(el('strong','',`${label}：`),document.createTextNode(String(value)));body.append(row);}openDialog('calendar-event-dialog');
 }
 function renderCalendar(kind){
  const host=$('content');host.append(calendarToolbar(kind));const data=state[kind],available=Boolean(data&&data.month===viewMonth),monthData=available?data:null;
  const notice=el('p','calendar-notice',kind==='quiz'?(available?'API 資料及小測欄位的完整性尚未核實；請核對 SMS。':'此月份尚未載入；可按重新載入使用唯讀 API。'):'個人留堂不能透過網站 API 更新，請到 SMS 原頁核對。');host.append(notice);
  const events=kind==='quiz'&&monthData?monthData.events.map((event,index)=>({event,index,decision:C.quizDecision(event,state.profile)})).filter(x=>x.decision.visible):[];
  const days=new Map((monthData?monthData.days:[]).map(day=>[day.date,day])),grid=el('div','calendar-grid');grid.setAttribute('aria-label',`${viewMonth} 月曆`);
  for(const name of ['日','一','二','三','四','五','六'])grid.append(el('div','calendar-weekday',name));
  for(const date of C.gridDates(viewMonth)){
   const cell=el('div',`calendar-cell${date.slice(0,7)!==viewMonth?' outside':''}${date===today()?' today':''}`),number=el('span','calendar-day-number',String(Number(date.slice(-2))));cell.append(number);
   if(date.slice(0,7)===viewMonth){
    if(kind==='quiz')for(const item of events.filter(x=>x.event.date===date)){const b=el('button','calendar-event',`${item.event.subject} · ${item.event.title}`);b.type='button';b.addEventListener('click',()=>showCalendarDetail(date,item.event,'quiz'));cell.append(b);}
    else for(const event of (days.get(date)?.events||[])){const b=el('button','calendar-event',event.label||'留堂');b.type='button';b.addEventListener('click',()=>showCalendarDetail(date,event,'detention'));cell.append(b);}
   }grid.append(cell);
  }host.append(grid);
  if(kind==='quiz'){
   host.append(el('h2','calendar-agenda-title','本月小測'));
   if(!available||!events.length)host.append(empty(!available?'此月份尚未載入':'API 回傳中未找到符合目前科目的測驗',!available?'選擇月份後，可透過唯讀 API 嘗試讀取。':'未列出不代表沒有，請與 SMS 原頁核對。'));
   for(const {event,index} of events){const card=el('article','calendar-card');card.dataset.calendarIndex=String(index);card.tabIndex=-1;const detail=el('div');detail.append(el('strong','',`${event.subject} · ${event.title}`),el('p','',[event.category,event.notes].filter(Boolean).join(' · ')));
    const fields=event.apiSource?[['老師',event.apiTeacherCode],['組別',event.apiGroup],['類型',event.apiType]].filter(([,v])=>v):[];
    if(fields.length){const more=el('details','quiz-raw'),list=el('dl');more.append(el('summary','','API 原始欄位（未核實）'));for(const [label,value] of fields)list.append(el('dt','',label),el('dd','',value));more.append(list);detail.append(more);}card.append(el('span','calendar-date',event.date),detail);host.append(card);
   }
  }else if(available){const rows=monthData.days.flatMap(day=>day.events.map(event=>({date:day.date,event})));if(!rows.length)host.append(empty(monthData.incomplete?'未能確認完整數量':'舊資料中沒有可辨識的留堂項目','請以 SMS 原頁核對。'));for(const {date,event} of rows){const card=el('article','calendar-card'),detail=el('div');detail.append(el('strong','',event.label||'留堂'),el('p','',event.detail||''));card.append(el('span','calendar-date',date),detail);host.append(card);}}
 }
 function renderAnalysis(hw){
  const host=$('content'),pending=hw.filter(x=>!done(x.item,'homework')).map(x=>({...x.item,__warningIndex:x.index}));
  if(AU)AU.render(host,pending,{dataAvailable:Boolean(state.records),dataIncomplete:Boolean(state.records&&state.records.source.kind==='api'),centralWarnings:true});
  else host.append(empty('時間分析暫時不可用','請重新整理後再試。'));
 }
 function render(){const hw=effectiveRows('homework'),rem=effectiveRows('reminders');renderHeader(hw,rem);if(tab!=='analysis')$('content').replaceChildren();if(datePicker)datePicker.prune();
  if((tab==='homework'||tab==='reminders')&&state.profile.viewMode==='stacked'){
   for(const [kind,rows,label] of [['homework',hw,'功課'],['reminders',rem,'提醒']]){const section=el('section','stacked-list'),heading=el('h2','list-heading',`${label} · ${state.records?rows.length:'—'}`),list=el('div','stacked-list');section.append(heading,list);$('content').append(section);renderRecords(rows,kind,list);}
  }else if(tab==='homework'||tab==='reminders')renderRecords(tab==='homework'?hw:rem,tab);
  else if(tab==='analysis')renderAnalysis(hw);else renderCalendar(tab);
  if(datePicker&&$('calendar-month')){try{datePicker.attach('calendar-month');}catch(_){/* Native month field remains available. */}}renderStatus();
 }
 function closePickersIn(d){if(datePicker&&d.contains($('better-sms-date-picker')))datePicker.close(false,true);if(subjectPicker&&d.contains($('better-sms-subject-picker')))subjectPicker.close(false,true);}
 function openDialog(id){const d=$(id);if(d.open)return;const hint=d.querySelector('.dialog-status');if(hint){hint.hidden=true;hint.textContent='';}
  if(datePicker)datePicker.refreshAll();if(subjectPicker)subjectPicker.refreshAll();
  if(typeof d.showModal==='function')d.showModal();else d.setAttribute('open','');
  if(M)M.playUI(d,{id:'dialog-open',factor:.78,frames:[{opacity:.55},{opacity:1}]});
 }
 function closeDialog(id){const d=$(id);closePickersIn(d);if(typeof d.close==='function'&&d.open)d.close();else d.removeAttribute('open');}
 function openProfile(){ $('profile-dialog').open=true;$('profile-button').focus({preventScroll:true}); }
 function previewDraft(draft,keySnapshot='',snapshot=null){
  if(!snapshot){try{snapshot={records:JSON.stringify(state.records),quiz:JSON.stringify(state.quiz),raw:lastKnownRaw,marker:localStorage.getItem(MIGRATION)};}catch(_){showIssue('storage','此裝置儲存','無法讀取儲存狀態，沒有更新資料。');return;}}
  preview=draft;previewApiKey=keySnapshot;previewRecordsSnapshot=snapshot.records;previewQuizSnapshot=snapshot.quiz;previewStoragePresent=snapshot.raw!==null;previewGeneration=snapshot.marker;closeDialog('sync-dialog');$('preview-list').replaceChildren();
  const meta=$('preview-meta');meta.replaceChildren();
  $('preview-description').textContent='請確認以下是你自己的資料；確認後會取代此裝置目前顯示的功課與提醒。';
  meta.append(el('p','',`來源：${draft.source.kind==='api'?'唯讀 API':'虛構示範'} · 起始日期：${draft.source.from}`),el('p','',`功課 ${draft.homework.length} 項 · 提醒 ${draft.reminders.length} 項`));
  for(const row of [...draft.homework,...draft.reminders].slice(0,6))$('preview-list').append(el('div','preview-item',`${row.date} · ${row.subject} · ${row.content}`));
  if(draft.quiz)meta.append(el('p','',`亦會更新 ${draft.quiz.month} 的小測。`));
  if(draft.quizFailed)meta.append(el('p','','小測未更新，原有小測資料會保留；原因可在頂部狀態查看。'));
  openDialog('preview-dialog');
 }
 function err(code,message){return Object.assign(Error(message),{code});}
 async function commitDraft(draft,keySnapshot,expectedRecords,expectedQuiz,expectedPresent,expectedMarker,valid=()=>true){
  if(storageGuard){showIssue('storage','此裝置儲存','原有資料無法讀取，為免覆寫已停止更新。');return false;}
  pendingWrites++;
  try{
   const result=await storage.run(()=>{
    if(storageGuard)throw err('STORAGE','此裝置資料或儲存功能無法確認，已停止更新。');
    if(!valid())throw err('CANCELLED','已取消本次更新。');
    if(keySnapshot&&!sameApiKey(keySnapshot))throw err('KEY_CHANGED','Key 已更換、刪除或無法讀取；沒有更新資料。');
    let stored;try{stored=readStored();}catch(_){throw err('CORRUPT','此裝置資料無法讀取，為免覆寫已停止更新。');}
    if(generationChanged(expectedMarker,stored.marker)||(expectedPresent&&stored.raw===null))throw err('DATA_CHANGED','另一分頁已清除資料，沒有重新寫回。');
    const latest=stored.state;
    if(JSON.stringify(latest.records)!==expectedRecords)throw err('DATA_CHANGED','另一分頁已更新或清除資料；沒有以較舊的同步結果覆寫。');
    const previous=latest.records,source=normalizeSource(draft.source),hw=normalizeRows(draft.homework,source.kind),rem=normalizeRows(draft.reminders,source.kind);
    let preservedLegacy=false;
    if(previous&&previous.source.kind==='sms'&&source.kind!=='sms'){
     if(latest.legacyRecords&&!same(latest.legacyRecords,previous))throw err('ARCHIVE','已有不同的舊 SMS 資料副本；為免覆寫，請先下載資料副本並核對。');
     if(!latest.legacyRecords)latest.legacyRecords=clone(previous);preservedLegacy=true;
    }
    const oldClass=recordClassName(previous);
    const classChanged=Boolean(oldClass&&source.className&&!sameClass(oldClass,source.className));
    if(classChanged)source.notice='API 班別與先前資料不同；請核對 Key 和 SMS。原有完成勾選保留，不會跨班別套用。';
    if(previous&&previous.source.kind==='api'&&source.kind==='api'&&
      (B.changedCompletedApi(previous.homework,hw,'homework',latest.checks,latest.decisions,source.from,source.to)||
       B.changedCompletedApi(previous.reminders,rem,'reminders',latest.checks,latest.decisions,source.from,source.to)))latest.completionReview=true;
    latest.records={source,homework:hw,reminders:rem,updatedAt:new Date().toISOString()};
    let quizConflict=false;if(draft.quiz){if(JSON.stringify(latest.quiz)===expectedQuiz)latest.quiz=draft.quiz;else quizConflict=true;}
    if(!valid()||(keySnapshot&&!sameApiKey(keySnapshot)))throw err('KEY_CHANGED','Key 已變更或本次更新已取消，沒有覆寫資料。');
    return {state:latest,raw:writeStored(latest),preservedLegacy,classChanged,quizConflict};
   });
   pendingWrites--;if(storageGuard){renderStatus();return false;}issues.delete('storage');syncStateFromResult(result);
   if(result.preservedLegacy)issues.set('source-switch',{label:'完成勾選',text:'SMS 舊功課與提醒已保留於此裝置的資料副本；與 API 的完成勾選不保證自動對照，請逐項核對。',severity:'warning'});
   if(result.classChanged)issues.set('class-switch',{label:'API 班別',text:'API 班別與先前資料不同；請核對 Key 和 SMS，原有勾選保留且不會跨班別套用。',severity:'warning'});
   if(result.quizConflict)issues.set('api-quiz',{label:'API 小測',text:'另一分頁已更新小測；保留較新的資料，本次沒有覆寫。',severity:'warning'});
   render();notify('已更新並保存在此裝置。');return true;
  }catch(error){pendingWrites--;if(!['DATA_CHANGED','KEY_CHANGED','ARCHIVE','CANCELLED'].includes(error.code))storageGuard=true;
   if(error.code==='KEY_CHANGED')invalidateApiKeyWork();
   if(error.code!=='CANCELLED')showIssue(error.code==='DATA_CHANGED'?'sync-conflict':'storage','同步及資料保護',`${String(error.message||'未能確認新資料已儲存。')} 請檢查資料及下載副本；不要先清除資料。`);
   if(!storageGuard)refreshExternalState();return false;
  }
 }
 async function confirmPreview(){if(!preview)return;
  if(preview.source.kind==='api'&&!sameApiKey(previewApiKey)){invalidateApiKeyWork();return;}
  const draft=preview,key=previewApiKey,records=previewRecordsSnapshot,quiz=previewQuizSnapshot;
  const saved=await commitDraft(draft,key,records,quiz,previewStoragePresent,previewGeneration,()=>preview===draft);
  if(saved&&preview===draft){preview=null;previewApiKey='';closeDialog('preview-dialog');}
 }
 function rowForBackup(item,kind){const out={date:item.date,dateISO:item.dateISO||'',subject:item.subject,content:item.content,teacher:item.teacher||'',time:item.time||'',done:done(item,kind)};
  if(item.apiSource)Object.assign(out,{apiSource:true,apiId:item.apiId,apiClassName:item.apiClassName});return out;}
 function exportBackup(){
  let currentRaw=null,previousRaw=null;try{currentRaw=localStorage.getItem(KEY);previousRaw=localStorage.getItem(PRIOR_KEY);}catch(_){/* decoded in-memory data can still be saved */}
  if(!state.records&&!state.quiz&&!state.detention&&!state.legacyRecords&&currentRaw===null&&previousRaw===null){showIssue('backup','資料副本','尚未有可下載的功課、提醒或月曆資料。');return;}
  let previousVersionSnapshot=null,unreadablePreviousStorage=null;
  if(previousRaw!==null){try{previousVersionSnapshot=decodeState(previousRaw);}catch(_){unreadablePreviousStorage=previousRaw;}}
  let unreadableCurrentStorage=null;if(currentRaw!==null){try{decodeState(currentRaw);}catch(_){unreadableCurrentStorage=currentRaw;}}
  const archived=state.legacyRecords?{source:state.legacyRecords.source,updatedAt:state.legacyRecords.updatedAt,
   homework:state.legacyRecords.homework.map(x=>rowForBackup(x,'homework')),reminders:state.legacyRecords.reminders.map(x=>rowForBackup(x,'reminders'))}:null;
  const data={format:'BetterSMS-iPad-backup-only',version:1,createdAt:new Date().toISOString(),source:state.records?state.records.source:null,
   homework:state.records?state.records.homework.map(x=>rowForBackup(x,'homework')):[],reminders:state.records?state.records.reminders.map(x=>rowForBackup(x,'reminders')):[],
   profile:state.profile,quiz:state.quiz,detention:state.detention,legacyRecords:archived,
   completionState:{checks:state.checks,decisions:state.decisions,reviewNeeded:state.completionReview},previousVersionSnapshot,unreadablePreviousStorage,unreadableCurrentStorage};
  try{const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=`BetterSMS-iPad-${today()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);issues.delete('backup');renderStatus();notify('資料副本已準備下載；本版不能匯入或還原此副本。');}
  catch(_){showIssue('backup','備份','未能建立備份檔案，請重試。');}
 }
 // The key is deliberately separate from exported state and is accessed only
 // at an explicitly allowed origin. It is plaintext browser storage, not a vault.
 function allowedApiOrigin(){return Array.isArray(globalThis.BETTERSMS_TRUSTED_ORIGINS)&&globalThis.BETTERSMS_TRUSTED_ORIGINS.includes(location.origin);}
 function validApiKey(value){return typeof value==='string'&&value.length>0&&value.length<=4096&&!/[^\x21-\x7e]/.test(value)&&!/^Bearer\s/i.test(value);}
 function readApiKey(){
  if(!allowedApiOrigin())return {status:'untrusted',value:''};
  try{const value=localStorage.getItem(API_KEY);if(value===null)return {status:'none',value:''};
   return validApiKey(value)?{status:'saved',value}:{status:'invalid',value:''};
  }catch(_){return {status:'unavailable',value:''};}
 }
 function sameApiKey(snapshot){
  if(!snapshot)return false;const current=readApiKey(),same=current.status==='saved'&&current.value===snapshot;current.value='';return same;
 }
 function invalidateApiKeyWork(){
  const running=Boolean(apiController&&!apiController.signal.aborted),waiting=Boolean(preview&&preview.source.kind==='api');
  if(running)apiController.abort();
  if(waiting){preview=null;previewApiKey='';closeDialog('preview-dialog');}
  if(running||waiting)showIssue('api-key','API Key','Key 已更換、刪除或無法讀取；已取消本次讀取／預覽，請重新同步。');
 }
 function refreshApiKeyStatus(){
  const key=readApiKey();
  $('api-key-status').textContent=key.status==='saved'?'已在此瀏覽器儲存。':key.status==='none'?'尚未設定。':
   key.status==='invalid'?'已儲存的 Key 格式不符，請更換或刪除。':key.status==='untrusted'?'此網址未獲允許使用 Key。':'無法讀取此瀏覽器的 Key。';
  $('api-token').placeholder=key.status==='saved'?'輸入新 Key 以更換':'只輸入 Key，不加 Bearer';
  $('api-token').disabled=busy;$('save-api-key').disabled=busy;$('delete-api-key').disabled=busy||key.status==='none';$('api-sync').disabled=busy;
  key.value='';
 }
 function saveApiKey(){
  if(busy)return false;
  const input=$('api-token');
  if(!allowedApiOrigin()){input.value='';showIssue('api','唯讀 API','此網址未經允許，沒有儲存或傳送權杖；請從正式網站開啟。');refreshApiKeyStatus();return false;}
  if(!validApiKey(input.value)){input.setAttribute('aria-invalid','true');showIssue('api-key','API Key','請輸入 Key 本身，不要包含 Bearer、換行或空白。');return false;}
  try{localStorage.setItem(API_KEY,input.value);if(localStorage.getItem(API_KEY)!==input.value)throw Error('write not verified');}
  catch(_){showIssue('api-key','API Key','無法確認 Key 已儲存；請檢查瀏覽器儲存權限並重試。沒有傳送 Key。');refreshApiKeyStatus();return false;}
  input.value='';input.removeAttribute('aria-invalid');issues.delete('api-key');issues.delete('api');refreshApiKeyStatus();renderStatus();notify('API Key 已儲存在此瀏覽器。');return true;
 }
 function deleteApiKey(){
  if(busy)return;
  if(!allowedApiOrigin()){showIssue('api','唯讀 API','此網址未經允許，沒有讀取或刪除權杖；請從正式網站開啟。');return;}
  try{localStorage.removeItem(API_KEY);if(localStorage.getItem(API_KEY)!==null)throw Error('delete not verified');}
  catch(_){showIssue('api-key','API Key','無法確認 Key 已刪除，請檢查瀏覽器儲存權限並重試。');refreshApiKeyStatus();return;}
  $('api-token').value='';$('api-token').removeAttribute('aria-invalid');issues.delete('api-key');issues.delete('api');refreshApiKeyStatus();renderStatus();notify('已刪除此瀏覽器的 API Key。');
 }
 function cancelApiSync(){if(apiController&&!apiController.signal.aborted){apiController.abort();notify('已取消同步。');}}
 function sameClass(a,b){return String(a||'').normalize('NFKC').trim().toUpperCase()===String(b||'').normalize('NFKC').trim().toUpperCase();}
 function recordClassName(records){return records&&records.source.kind==='api'&&(records.source.className||records.homework[0]?.apiClassName||records.reminders[0]?.apiClassName||'')||'';}
 function rateStore(){return {read:async()=>{try{return JSON.parse(localStorage.getItem(RATE)||'null');}catch(_){return null;}},write:async x=>{try{localStorage.setItem(RATE,JSON.stringify(x));}catch(_){}}};}
 function startClient(token,controller){
  const currentKey=value=>{if(controller.signal.aborted)return false;if(value===token&&sameApiKey(token))return true;invalidateApiKeyWork();return false;};
  return {currentKey,client:API.create({getToken:async()=>token,rateStore:rateStore(),isTokenCurrent:currentKey})};
 }
 function finishSync(controller){
  if(apiController===controller){apiController=null;activeApiKey='';}busy=false;refreshApiKeyStatus();renderStatus();
  const refresh=queuedRefresh;queuedRefresh=false;const month=queuedQuizMonth;queuedQuizMonth='';
  if(refresh)setTimeout(()=>void apiSync({auto:true}),0);
  else if(month&&tab==='quiz'&&month===viewMonth&&(!state.quiz||state.quiz.month!==month))setTimeout(()=>void syncQuiz(month),0);
 }
 async function apiSync(options={}){
  const auto=options.auto===true;if(busy){if(auto)queuedRefresh=true;return;}
  const from=$('capture-from').value,month=$('capture-month').value,withQuiz=$('api-with-quiz').checked;let token='';
  if(!allowedApiOrigin()){$('api-token').value='';if(!auto)showIssue('api','唯讀 API','此網址未經允許，沒有傳送權杖；請從正式網站開啟。');refreshApiKeyStatus();return;}
  if(storageGuard){showIssue('storage','此裝置儲存','此裝置資料無法讀取，為免覆寫沒有進行自動同步。');return;}
  if(!validDate(from)||(withQuiz&&!validMonth(month))){showIssue('api','唯讀 API','請先選擇有效的起始日期及小測月份。');return;}
  if(!auto&&$('api-token').value&&!saveApiKey())return;
  const saved=readApiKey();token=saved.value;saved.value='';
  if(saved.status!=='saved'){
   if(!auto){const message=saved.status==='unavailable'?'無法讀取此瀏覽器的 Key，請檢查儲存權限。':saved.status==='invalid'?'已儲存的 Key 格式不符，請更換或刪除。':'請先輸入 API Key。';$('api-token').setAttribute('aria-invalid','true');showIssue('api-key','API Key',message);}refreshApiKeyStatus();return;
  }
  const controller=new AbortController();apiController=controller;activeApiKey=token;busy=true;refreshApiKeyStatus();renderStatus();
  let client,currentKey;
  try{
   if(!auto&&state.profile.syncFrom!==from){state.profile.syncFrom=from;if(!await save())throw err('STORAGE','無法保存同步日期，現有資料未變。');}
   const snapshot=await safeSnapshot();if(controller.signal.aborted||!sameApiKey(token)){invalidateApiKeyWork();return;}
   ({client,currentKey}=startClient(token,controller));lastDiagnostics={status:'同步中',來源:'唯讀 API',開始時間:new Date().toISOString()};
   const body=await client.fetchJson('homework',{signal:controller.signal});if(!currentKey(token))return;
   const result=API.homework(body,from),source={kind:'api',from:result.sourceStartDate,to:result.sourceEndDate,firstDay:result.unverifiedFirstDay,stale:false,className:result.apiClassName,notice:'API 與 SMS 網頁帳號是否屬同一班別未能自動確認，請自行核對。'};
   let quiz=null,quizFailed=false;
   if(withQuiz){try{const q=await client.fetchJson('quiz',{signal:controller.signal});if(!sameClass(q.class_name,body.class_name))throw err('CLASS','功課與小測的 API 班別不一致。');quiz=normalizeCalendar(API.quiz(q,month),'quiz');issues.delete('api-quiz');}
    catch(error){if(controller.signal.aborted)throw error;quizFailed=true;issues.set('api-quiz',{label:'API 小測',text:`小測未能載入；保留原有資料。${error.code==='NETWORK'?'代理或學校連線失敗，請稍後再試。':String(error.message||'請稍後再試。')}`,severity:'error'});}}
   if(!currentKey(token))return;
   const draft={kind:'homework',source,homework:normalizeRows(result.homeworkList,'api'),reminders:normalizeRows(result.reminderList,'api'),quiz,quizFailed};
   issues.delete('api');issues.delete('api-key');
   if(auto){const ok=await commitDraft(draft,token,snapshot.records,snapshot.quiz,snapshot.raw!==null,snapshot.marker,()=>!controller.signal.aborted);lastDiagnostics={status:ok?'已同步':'未更新',來源:'唯讀 API',完成時間:new Date().toISOString(),小測:quizFailed?'未更新':quiz?'已讀取':'未要求'};}
   else{previewDraft(draft,token,snapshot);lastDiagnostics={status:'等待確認',來源:'唯讀 API',完成時間:new Date().toISOString(),小測:quizFailed?'未更新':quiz?'已讀取':'未要求'};}
  }catch(error){if(!controller.signal.aborted){lastDiagnostics={status:'同步失敗',來源:'唯讀 API',類型:error.code||'ERROR',時間:new Date().toISOString()};showIssue('api','唯讀 API',error.code==='NETWORK'?'網站代理或學校 API 連線失敗；現有資料未變。請檢查網絡並稍後重試。':`${String(error.message||'未能讀取 API。')} 現有資料未變。`);}}
  finally{token='';finishSync(controller);renderDiagnostics();}
 }
 async function syncQuiz(month){
  if(!validMonth(month))return;if(busy){queuedQuizMonth=month;return;}
  const saved=readApiKey();let token=saved.value;saved.value='';if(saved.status!=='saved'){showIssue('api-quiz','API 小測','請先在設定中儲存 API Key；本網站沒有 SMS 網頁備援。');return;}
  if(storageGuard){showIssue('storage','此裝置儲存','此裝置資料無法讀取，為免覆寫沒有進行同步。');return;}
  const controller=new AbortController();apiController=controller;activeApiKey=token;busy=true;refreshApiKeyStatus();renderStatus();
  try{
   const snapshot=await safeSnapshot();if(controller.signal.aborted||!sameApiKey(token)){invalidateApiKeyWork();return;}
   const {client,currentKey}=startClient(token,controller),body=await client.fetchJson('quiz',{signal:controller.signal});if(!currentKey(token))return;
   const quiz=normalizeCalendar(API.quiz(body,month),'quiz');pendingWrites++;
   let result;try{result=await storage.run(()=>{
    if(storageGuard)throw err('STORAGE','此裝置資料或儲存功能無法確認，已停止更新。');
    if(controller.signal.aborted||!sameApiKey(token))throw err('KEY_CHANGED','Key 已更換或刪除，沒有更新小測。');
    let stored;try{stored=readStored();}catch(_){throw err('CORRUPT','此裝置資料無法讀取，已停止更新。');}
    if(generationChanged(snapshot.marker,stored.marker)||(snapshot.raw!==null&&stored.raw===null))throw err('DATA_CHANGED','另一分頁已清除資料，沒有重新寫回。');const latest=stored.state;if(JSON.stringify(latest.quiz)!==snapshot.quiz)throw err('DATA_CHANGED','另一分頁已更新小測，沒有覆寫。');
    const oldClass=recordClassName(latest.records);if(oldClass&&!sameClass(oldClass,body.class_name))throw err('CLASS','功課與小測的 API 班別不一致。');
    latest.quiz=quiz;if(!sameApiKey(token))throw err('KEY_CHANGED','Key 已變更，沒有更新小測。');return {state:latest,raw:writeStored(latest)};
   });}catch(error){if(!['DATA_CHANGED','KEY_CHANGED','CLASS'].includes(error.code))storageGuard=true;throw error;}finally{pendingWrites--;}
   if(storageGuard){renderStatus();return;}issues.delete('api-quiz');syncStateFromResult(result);render();notify('已更新小測。');lastDiagnostics={status:'小測已同步',來源:'唯讀 API',完成時間:new Date().toISOString()};
  }catch(error){if(['CORRUPT','STORAGE'].includes(error.code))storageGuard=true;if(!controller.signal.aborted){showIssue('api-quiz','API 小測',`${String(error.message||'小測未能載入。')} 請核對現有資料。`);lastDiagnostics={status:'小測同步失敗',來源:'唯讀 API',類型:error.code||'ERROR',時間:new Date().toISOString()};}}
  finally{token='';finishSync(controller);renderDiagnostics();}
 }
 function renderDiagnostics(){const pre=$('dev-diagnostics');if(pre)pre.textContent=JSON.stringify(lastDiagnostics,null,2);}
 function loadDemo(){if(state.records&&!confirm('這會以虛構示範取代目前畫面。現有勾選仍保存在此裝置；繼續嗎？'))return;
  const day=today(),sample=(subject,content,time)=>({date:day,dateISO:day,subject,content,teacher:'示例老師',time});
  previewDraft({kind:'homework',source:{kind:'demo',from:day,to:'',firstDay:false,stale:false,notice:''},homework:[sample('English','閱讀練習（虛構示範）','20 分鐘'),sample('Mathematics','完成練習（虛構示範）','時間未明')],reminders:[sample('Other','帶備用品（虛構示範）','0 分鐘')]});}
 function openSyncDialog(initial=false){
  $('sync-dialog').classList.toggle('initial-setup',initial);openDialog('sync-dialog');
 }
 function updateFilter(value,custom=''){
  if(value==='CUSTOM'&&!validDate(custom)){showIssue('date','日期篩選','請選擇有效的指定日期。');if(datePicker)datePicker.focus($('custom-date'));return;}
  issues.delete('date');state.profile.dateFilter=value;if(custom)state.profile.customDate=custom;
  const range=D.getFilterRange(value,new Date(),state.profile.customDate),source=state.records&&state.records.source;
  let needsRefresh=false;
  if(source&&source.kind==='api'&&range){const start=range.start&&D.toDateKey(range.start),end=range.end&&D.toDateKey(range.end);
   if(start&&start<source.from){state.profile.syncFrom=start;$('capture-from').value=start;needsRefresh=true;}
   if(end&&end>source.to)needsRefresh=true;
  }
  const result=save();render();if(needsRefresh)result.then(ok=>{if(ok&&readApiKey().status==='saved')void apiSync({auto:true});});
 }
 function init(){restore();$('capture-from').value=state.profile.syncFrom||(state.records&&state.records.source.from)||today();$('capture-month').value=viewMonth;
  try{if(globalThis.BetterSMSDatePicker)datePicker=globalThis.BetterSMSDatePicker.create();}catch(_){datePicker=null;}
  try{if(globalThis.BetterSMSSubjectPicker)subjectPicker=globalThis.BetterSMSSubjectPicker.create();}catch(_){subjectPicker=null;}
  try{if(globalThis.BetterSMSGlobalMotion)globalMotion=globalThis.BetterSMSGlobalMotion.create();}catch(_){globalMotion=null;}
  renderMotionControls();
  if(globalThis.BetterSMSGlassNavigation){try{glassNavs.push(globalThis.BetterSMSGlassNavigation.create({tablist:$('list-tabs'),indicator:$('mobile-liquid'),mapImage:$('liquid-map-mobile'),axis:'x',contentRoots:[$('content')],getState:()=>({activeTab:navTab(),...state.profile}),choose:(name,focus)=>setTab(name,focus)}));}catch(_){/* Normal navigation stays usable. */}}
  document.querySelectorAll('dialog').forEach(d=>d.addEventListener('close',()=>{closePickersIn(d);if(d.id==='about-dialog')$('open-about').setAttribute('aria-expanded','false');}));
  document.querySelectorAll('[data-tab]').forEach(b=>{b.addEventListener('click',()=>setTab(b.dataset.tab));b.addEventListener('keydown',event=>{
   if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const buttons=[...document.querySelectorAll('[data-tab]')].filter(x=>!x.hidden),i=buttons.indexOf(b),next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(i+(event.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;setTab(buttons[next].dataset.tab,true);
  });});
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>{
   if(b.dataset.close==='sync-dialog')cancelApiSync();if(b.dataset.close==='preview-dialog'){preview=null;previewApiKey='';}closeDialog(b.dataset.close);
  }));
  $('sync-dialog').addEventListener('cancel',cancelApiSync);$('preview-dialog').addEventListener('cancel',()=>{preview=null;previewApiKey='';});
  window.addEventListener('storage',event=>{
   let local=false;try{local=event.storageArea===localStorage;}catch(_){/* status refresh below handles unavailable storage */}if(!local)return;
   if(event.key===KEY||event.key===PRIOR_KEY||event.key===MIGRATION||event.key===null)refreshExternalState();
   if(event.key===API_KEY||event.key===null){const snapshot=activeApiKey||previewApiKey;if(snapshot&&(event.key===null||event.newValue!==snapshot||!sameApiKey(snapshot)))invalidateApiKeyWork();refreshApiKeyStatus();}
  });
  $('brand-title').addEventListener('click',()=>{const info=$('brand-version-info'),open=info.hidden;info.hidden=!open;$('brand-title').setAttribute('aria-expanded',String(open));});
  $('open-sync').addEventListener('click',()=>{const saved=readApiKey();const has=saved.status==='saved';saved.value='';if(has)void apiSync({auto:true});else openSyncDialog();});
  $('open-about').addEventListener('click',()=>{renderMotionControls();renderDiagnostics();$('open-about').setAttribute('aria-expanded','true');openDialog('about-dialog');});
  $('manage-api').addEventListener('click',()=>{closeDialog('about-dialog');openSyncDialog();});
  $('low-performance').addEventListener('change',event=>{state.profile.lowPerformance=event.target.checked;document.documentElement.dataset.lowPerformance=String(state.profile.lowPerformance);
   if(state.profile.lowPerformance){if(globalMotion)globalMotion.settle();if(M)M.cancelOwnedAnimations();}void save();renderMotionControls();renderStatus();});
  $('motion-style').addEventListener('change',event=>{state.profile.motionStyle=M?M.validStyle(event.target.value):'glass';if(state.profile.motionStyle==='off'){if(globalMotion)globalMotion.settle();if(M)M.cancelOwnedAnimations();}void save();renderMotionControls();previewMotion();});
  const changeSpeed=event=>{const next=SPEEDS[Number(event.target.value)]||'normal';if(next===state.profile.motionSpeed){renderMotionControls();return;}state.profile.motionSpeed=next;void save();renderMotionControls();previewMotion();};
  $('motion-speed').addEventListener('input',changeSpeed);$('motion-speed').addEventListener('change',changeSpeed);$('motion-preview-button').addEventListener('click',previewMotion);
  if(typeof window.matchMedia==='function'){const pref=window.matchMedia('(prefers-reduced-motion: reduce)');if(pref&&typeof pref.addEventListener==='function')pref.addEventListener('change',event=>{if(event.matches&&globalMotion)globalMotion.settle();renderMotionControls();renderStatus();});}
  $('theme-button').addEventListener('click',()=>{state.profile.theme=state.profile.theme==='dark'?'light':'dark';void save();render();});
  document.querySelectorAll('input[name="view-mode"]').forEach(input=>input.addEventListener('change',()=>{if(!input.checked)return;state.profile.viewMode=input.value==='stacked'?'stacked':'tabs';if(state.profile.viewMode==='stacked'&&tab==='reminders')tab='homework';void save();render();}));
  $('profile-dialog').addEventListener('toggle',()=>{if(!$('profile-dialog').open){if(datePicker)datePicker.close(false,true);if(subjectPicker)subjectPicker.close(false,true);}});
  document.querySelectorAll('[data-date-filter]').forEach(button=>button.addEventListener('click',()=>updateFilter(button.dataset.dateFilter)));
  $('apply-custom-date').addEventListener('click',()=>updateFilter('CUSTOM',$('custom-date').value));$('clear-filter').addEventListener('click',()=>updateFilter('ALL'));
  for(const [id,key] of [['math-group','mathGroup'],['profile-x1','x1'],['profile-x2','x2'],['profile-x3','x3']])$(id).addEventListener('change',()=>{state.profile[key]=$(id).value;void save();render();});
  $('api-sync').addEventListener('click',()=>void apiSync());$('api-token').addEventListener('input',()=>$('api-token').removeAttribute('aria-invalid'));
  $('save-api-key').addEventListener('click',saveApiKey);$('delete-api-key').addEventListener('click',deleteApiKey);refreshApiKeyStatus();
  $('confirm-preview').addEventListener('click',()=>void confirmPreview());$('cancel-preview').addEventListener('click',()=>{preview=null;previewApiKey='';});
  $('dev-mode-toggle').addEventListener('change',event=>{state.profile.developerMode=event.target.checked;void save();renderMotionControls();renderDiagnostics();});
  $('dev-copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(JSON.stringify(lastDiagnostics,null,2));$('dev-message').textContent='已複製不含紀錄內容的診斷。';}catch(_){$('dev-message').textContent='未能複製，可直接查看診斷。';}});
  $('export-backup').addEventListener('click',exportBackup);
  $('clear-data').addEventListener('click',async()=>{if(!confirm('清除此網站在這部裝置的資料、勾選及 API Key？此操作不能復原。下載的資料副本亦不能匯入本版。'))return;
   cancelApiSync();queuedRefresh=false;queuedQuizMonth='';preview=null;previewApiKey='';
   try{await saveTail;await storage.run(()=>{
     const marker=`clear:${Date.now()}:${Math.random().toString(36).slice(2)}`;localStorage.setItem(MIGRATION,marker);if(localStorage.getItem(MIGRATION)!==marker)throw Error('未能設定清除標記。');
     localStorage.removeItem(KEY);localStorage.removeItem(PRIOR_KEY);if(allowedApiOrigin())localStorage.removeItem(API_KEY);localStorage.removeItem(RATE);localStorage.removeItem('betterSmsIpadTutorialV1');
     if(localStorage.getItem(KEY)!==null||localStorage.getItem(PRIOR_KEY)!==null||(allowedApiOrigin()&&localStorage.getItem(API_KEY)!==null))throw Error('未能確認全部清除。');
    });
    state=emptyState();baseline=clone(state);lastKnownRaw=null;storageGuard=false;issues.clear();$('api-token').value='';refreshApiKeyStatus();renderMotionControls();render();closeDialog('about-dialog');notify('已清除此裝置上的網站資料和 API Key。');
   }catch(_){storageGuard=true;showIssue('storage','此裝置儲存','未能確認全部清除；部分資料可能已刪除。請檢查瀏覽器儲存權限，先備份再重試。');}
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('status-details').open){$('status-details').open=false;$('status-summary').focus();e.preventDefault();}});
  document.addEventListener('click',e=>{if($('status-details').open&&!$('status-details').contains(e.target))$('status-details').open=false;});
  tutorial=globalThis.BetterSMSWebsiteTutorial.create({beforeOpen:()=>{if($('about-dialog').open)closeDialog('about-dialog');},onDone:({automatic})=>{if(automatic&&readApiKey().status==='none'&&!state.records)openSyncDialog(true);}});
  render();renderDiagnostics();tutorial.start();
  const stored=readApiKey(),hasKey=stored.status==='saved';stored.value='';if(hasKey&&!storageGuard)void apiSync({auto:true});
  setInterval(()=>{if(tab==='analysis'&&AU)AU.updateClock($('content'));},60000);
 }
 init();
})();
