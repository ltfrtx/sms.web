/* Local website tutorial. The practice checkbox never touches real records. */
(function attachWebsiteTutorial(root) {
 'use strict';
 const KEY='betterSmsIpadTutorialV1';
 const steps=[
  {title:'歡迎使用 Better.SMS',description:'用幾個簡短步驟認識網站。教程會指出現有按鈕，並提供一個獨立的虛構示例。',hint:'可隨時跳過；之後可在右下角「設定」重看。'},
  {title:'同步與資料狀態',description:'已儲存 API Key 時，開啟網站會自動嘗試同步；「刷新」可再試。按同步狀態可查看來源、日期範圍及分類警告。',hint:'網站沒有 SMS 網頁備援；同步失敗時保留上次資料。',target:'.sync-actions'},
  {title:'查看功課與提醒',description:'切換「功課」或「提醒」查看清單，也可勾選完成。試試以下虛構示例：',hint:'這個示例不會更改你的真實紀錄。',target:'#list-tabs',example:true},
  {title:'篩選想看的內容',description:'日期與選科位於同一條篩選列。展開後可選日期、Math Group 和 X1／X2／X3。',hint:'下個上學天只跳過週末，未計算學校及公眾假期。',target:'.quick-filter-row'},
  {title:'時間分析與月曆',description:'「時間分析」查看篩選後未完成的功課；「月曆」可查看 API 小測。',hint:'API 可能不完整；個人留堂請前往 SMS 原頁查看。',target:'#list-tabs'},
  {title:'完成！隨時回來重看',description:'右下角「設定」可管理 Key、外觀、動態及清單顯示方式，也可按「重看新手教程」。',hint:'網站及電腦插件不共用資料。',target:'#open-about'}
 ];
 const $=id=>document.getElementById(id);
 function create(options={}) {
  const layer=$('tutorial-layer'),card=$('tutorial-card'),spot=$('tutorial-spotlight');
  let step=0,returnFocus=null,inertState=[],automatic=false,opened=false;
  function inert(on){
   if(on){inertState=Array.from(document.body.children).filter(node=>node!==layer&&node.id!=='tutorial-notice'&&node.tagName!=='SCRIPT').map(node=>({node,was:node.hasAttribute('inert')}));inertState.forEach(({node})=>node.setAttribute('inert',''));}
   else{inertState.forEach(({node,was})=>{if(!was)node.removeAttribute('inert');});inertState=[];}
  }
  function place(){
   if(layer.hidden)return;const selected=steps[step],target=selected.target&&document.querySelector(selected.target),r=target&&target.getBoundingClientRect(),height=innerHeight;
   const valid=r&&r.width>0&&r.height>0&&r.bottom>0&&r.top<height;
   card.style.maxHeight='calc(100vh - 24px)';let cardHeight=card.getBoundingClientRect().height,top=(height-cardHeight)/2;
   if(valid){const pad=5,left=Math.max(3,r.left-pad),right=Math.min(innerWidth-3,r.right+pad),upper=Math.max(3,r.top-pad),lower=Math.min(height-3,r.bottom+pad);
    Object.assign(spot.style,{left:`${left}px`,top:`${upper}px`,width:`${Math.max(0,right-left)}px`,height:`${Math.max(0,lower-upper)}px`});spot.hidden=false;layer.classList.remove('no-spotlight');
    const below=height-r.bottom-28,above=r.top-28;
    if(cardHeight<=below)top=height-cardHeight-14;else if(cardHeight<=above)top=r.top-16-cardHeight;
    else if(Math.max(below,above)>=130){card.style.maxHeight=`${Math.max(below,above)}px`;cardHeight=card.getBoundingClientRect().height;top=below>=above?r.bottom+16:r.top-16-cardHeight;}
   }else{spot.hidden=true;layer.classList.add('no-spotlight');}
   card.style.top=`${Math.max(12,Math.min(top,height-cardHeight-12))}px`;
  }
  function show(){const s=steps[step];$('tutorial-progress').textContent=`第 ${step+1} 步，共 ${steps.length} 步`;$('tutorial-title').textContent=s.title;$('tutorial-description').textContent=s.description;$('tutorial-hint').textContent=s.hint||'';$('tutorial-hint').hidden=!s.hint;$('tutorial-example').hidden=!s.example;if(s.example)$('tutorial-demo-check').checked=false;
   $('tutorial-previous').disabled=step===0;$('tutorial-next').textContent=step===steps.length-1?'開始使用':'下一步';layer.dataset.guideTarget=s.target||'';card.querySelector('.tutorial-main').scrollTop=0;
   const target=s.target&&document.querySelector(s.target);if(target&&target.scrollIntoView)target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'auto'});place();requestAnimationFrame(place);
  }
  function open(manual=false){if(!layer.hidden)return;opened=true;automatic=!manual;returnFocus=manual?$('open-about'):document.activeElement;if(options.beforeOpen)options.beforeOpen();step=0;inert(true);layer.hidden=false;show();card.focus();}
  function close(){if(layer.hidden)return;layer.hidden=true;inert(false);try{localStorage.setItem(KEY,'done');if(localStorage.getItem(KEY)!=='done')throw Error('write failed');$('tutorial-notice').hidden=true;}
   catch(_){$('tutorial-notice').textContent='未能記住教程選擇，下次開啟時可能會再次顯示。';$('tutorial-notice').hidden=false;}
   const target=returnFocus&&returnFocus.isConnected&&returnFocus.focus?returnFocus:$('open-about');target.focus({preventScroll:true});if(options.onDone)options.onDone({automatic});
  }
  $('tutorial-replay').addEventListener('click',()=>open(true));$('tutorial-skip').addEventListener('click',close);$('tutorial-previous').addEventListener('click',()=>{if(step>0){step--;show();}});$('tutorial-next').addEventListener('click',()=>{if(step<steps.length-1){step++;show();}else close();});
  layer.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();close();return;}if(event.key!=='Tab')return;const controls=Array.from(card.querySelectorAll('button:not(:disabled),input:not(:disabled),[tabindex="0"]')).filter(node=>!node.hidden&&!node.closest('[hidden]'));if(!controls.length){event.preventDefault();card.focus();return;}const first=controls[0],last=controls[controls.length-1];if(event.shiftKey&&(document.activeElement===first||document.activeElement===card)){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}});
  root.addEventListener('resize',place);root.addEventListener('scroll',place,{passive:true});
  return {open,isOpen:()=>!layer.hidden,start(){let done=false;try{done=localStorage.getItem(KEY)==='done';}catch(_){/* show once when persistence is blocked */}if(!done&&!opened)open(false);},reset(){try{localStorage.removeItem(KEY);}catch(_){}}};
 }
 root.BetterSMSWebsiteTutorial={create};
})(globalThis);
