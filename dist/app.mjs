import { district, DISTRICTS, STUDY_HOURS } from './district.mjs';
import { buildStudy, evaluate, sun } from './physics.mjs';
import { optimize, greedy } from './optimizer.mjs';
import { createRenderer } from './renderer.mjs';
import { decorate, icon } from './icons.mjs';
import { hourly, chart, durationLabel, pct, pp, modelCard, scoringCard, guide } from './analysis.mjs';

const $=id=>document.getElementById(id), on=(id,fn)=>$(id).addEventListener('click',fn);
const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));
const MAX=20, FIRST=[10,18,28,40,61,71,81,86];
const compact=()=>window.innerWidth<=820;
const blankCamera=()=>({x:0,z:0,yaw:-.55,pitch:.83,zoom:1});
const state={seed:142,day:172,minutes:900,tool:'orbit',compare:false,challenge:false,playing:false,layer:'sun',walkers:!matchMedia('(prefers-reduced-motion: reduce)').matches,selected:null,
  ids:FIRST.slice(),name:'Starter plan',camera:blankCamera()};
let scene=district(),study,scores,proposal,ai,reference,geometryKey=0,history=[],future=[],drag=null,hover=null,lastKey=-1;
let toastTimer,dirty=false,frame=0,preview=null;
const left=createRenderer($('mapA')),right=createRenderer($('mapB'));
const pointers=new Map();
const closePop=()=>{$('layerMenu').hidden=true;$('layers').setAttribute('aria-expanded','false')};
const closeTip=()=>{$('tip').hidden=true};
function toast(t){
  $('toast').innerText=t;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3300);
}
function tooltip(t,x,y){
  const el=$('tip');el.innerText=t;el.hidden=false;
  el.style.left=clamp(x-el.offsetWidth/2,6,innerWidth-el.offsetWidth-6)+'px';
  el.style.top=Math.max(6,y-el.offsetHeight-15)+'px';
}
function modal(html){
  stop();closePop();closeTip();$('content').innerHTML=html;
  if(!$('dialog').open)$('dialog').showModal();
  $('dialog').scrollTop=0;
}
function readState(){
  return {seed:state.seed,day:state.day,minutes:state.minutes,ids:[...state.ids],name:state.name,challenge:state.challenge,
    buildings:scene.buildings.map(({x,z,h})=>[x,z,h])};
}
function remember(snapshot=readState()){
  history.push(snapshot);if(history.length>80)history.shift();future=[];historyUI();
}
function historyUI(){
  $('undo').disabled=!history.length;$('redo').disabled=!future.length;
}
function restoreState(o){
  stop();
  state.minutes=o.minutes;
  state.seed=o.seed;state.day=o.day;state.ids=[...o.ids];state.name=o.name;state.challenge=o.challenge;
  scene=district(o.seed);scene.buildings.forEach((b,i)=>{[b.x,b.z,b.h]=o.buildings[i]});
  state.selected=null;state.compare=false;state.tool='orbit';lastKey=-1;
  geometryKey++;recalculate();
}
function travel(from,to){
  if(!from.length)return;
  to.push(readState());restoreState(from.pop());
}
function recalculate(){
  study=buildStudy(scene,state.day,STUDY_HOURS);
  proposal=optimize(scene,state.day,study,MAX);
  ai=evaluate(study,proposal.ids);
  reference=greedy(study,MAX);
  refresh();
}
function refresh(){
  scores=evaluate(study,state.ids);$('day').value=state.day;$('district').value=state.seed;
  $('coverage').innerHTML=(scores.coverage*100).toFixed(1)+'<span>%</span>';
  $('gain').textContent=pp(scores.coverage-scores.baseline,1);
  $('base').textContent='Baseline '+pct(scores.baseline)+'  ·  9 AM – 5 PM';
  $('count').innerHTML='<b>'+state.ids.length+'</b> / '+MAX;
  $('segments').innerHTML=Array.from({length:MAX},(_,i)=>'<i class="'+(i<state.ids.length?'used':'')+'"></i>').join('');
  $('planName').textContent=state.challenge?'Challenge · '+(MAX-state.ids.length)+' left':state.name;
  $('clear').disabled=!state.ids.length;
  $('chartKey').innerHTML='<span><i></i>Your plan</span><span><i class="ref"></i>Baseline</span>'+(state.compare?'<span><i class="ai"></i>AI</span>':'');
  const cmp=state.compare;
  $('mapB').hidden=!cmp;$('compareTags').hidden=!cmp;$('tools').hidden=cmp;
  $('design').classList.toggle('on',!cmp);$('compare').classList.toggle('on',cmp);
  $('design').setAttribute('aria-pressed',String(!cmp));$('compare').setAttribute('aria-pressed',String(cmp));
  $('leftTag').textContent='Your plan · '+pct(scores.coverage,2);$('rightTag').textContent='AI plan · '+pct(ai.coverage,2);
  $('alternative').hidden=!cmp;$('budget').hidden=cmp;
  const delta=scores.coverage-ai.coverage;
  if(cmp){
    const result=state.ids.length<MAX?'You used '+state.ids.length+' of 20 trees. Finish planting for an equal-budget comparison.':
      (Math.abs(delta)<1e-9?'You matched the AI.':delta>0?'You beat the AI by '+pp(delta,3).slice(1)+'.':'AI leads by '+pp(-delta,3).slice(1)+'.');
    $('alternative').innerHTML='<div class="row between"><span>AI plan · 20 trees</span><strong>'+pct(ai.coverage,2)+'</strong></div><p>'+result+'</p>';
  }
  $('optimize').innerHTML=icon('spark')+(cmp?'Adopt AI plan':state.challenge?'Check my score':'Optimize with AI');
  $('challenge').innerHTML=icon(cmp?'draft':'trophy')+(cmp?'Back to design':state.challenge?'End challenge':'Challenge AI');
  $('build').disabled=state.challenge;
  for(const id of ['orbit','plant','build']){
    const active=state.tool===id;$(id).classList.toggle('on',active);$(id).setAttribute('aria-pressed',String(active));
  }
  $('instructions').hidden=cmp||state.tool==='orbit'||state.selected!==null;
  $('instructions').innerText=state.tool==='plant'?(state.ids.length===MAX?'Budget full. Select a ringed tree to remove it.':'Select + to plant. Select a ringed tree to remove it.'):'Select a building to change its height or position.';
  $('building').hidden=state.selected===null||cmp;
  if(state.selected!==null){
    const b=scene.buildings[state.selected];$('height').value=b.h;$('heightText').textContent=b.h+' m';$('buildingTitle').textContent='Building '+(state.selected+1);
    for(const btn of document.querySelectorAll('[data-move]'))btn.disabled=!canMove(b,...btn.dataset.move.split(',').map(Number));
  }
  $('scene').style.cursor=state.tool==='orbit'?'grab':'crosshair';
  $('walkers').checked=state.walkers;historyUI();updateTime();closeTip();hover=null;queue();
}
function updateTime(){
  const hour=state.minutes/60,s=sun(state.day,hour);
  $('hour').value=state.minutes;$('hour').style.setProperty('--p',((state.minutes-360)/720*100)+'%');
  $('hour').setAttribute('aria-valuetext',durationLabel(hour)+' solar time');
  $('clock').firstElementChild.textContent=durationLabel(hour);
  $('clock').lastElementChild.innerHTML=icon('sun')+(s.y>0?s.altitude.toFixed(1)+'° alt.':'Sunset');
  $('curve').innerHTML=chart(study,scores,ai,hour,state.compare);
  const layer=state.layer;
  $('legend').hidden=layer==='plain';
  $('legendName').textContent=layer==='sun'?'Sun exposure':'Foot traffic';
  $('instant').textContent=layer==='demand'?'':s.y<=0?'Night':'Now';
  $('legend').querySelector('.ramp').style.background=layer==='sun'?'':'linear-gradient(90deg,#3685c0,#ff6691)';
  $('rampText').innerHTML=layer==='sun'?'<span>Shaded</span><span>Exposed</span>':'<span>Low</span><span>High</span>';
  document.querySelectorAll('[data-layer]').forEach(el=>el.classList.toggle('on',el.dataset.layer===layer));
  queue();
}
function queue(){
  if(!dirty){dirty=true;requestAnimationFrame(paint)}
}
function paint(){
  dirty=false;
  const w=$('scene').clientWidth,h=$('scene').clientHeight,mobile=compact(),cmp=state.compare;
  if(!w||!h)return;
  const side=mobile?0:$('panel').getBoundingClientRect().right+16;
  const viewWidth=w-side,ratio=Math.min(window.devicePixelRatio||1,1.75);
  const opts={scene,geometryKey,camera:state.camera,ratio,ids:state.ids,day:state.day,hour:state.minutes/60,walkers:state.walkers,layer:state.layer,tool:state.tool,selected:state.selected};
  if(cmp){
    const stack=mobile&&w<640;
    const seam=stack?Math.round((h-140)/2+15):Math.round(viewWidth/2+side);
    const sw=stack?w:viewWidth/2,sh=stack?seam:h;
    const scale=Math.max(.6,Math.min(sw/214,(sh-(stack?32:118))/154))*state.camera.zoom;
    const cy=stack?sh*.59:h*.46;
    $('mapA').style.cssText=stack?'bottom:'+(h-seam)+'px':'right:'+(w-seam)+'px';
    $('mapB').style.cssText=stack?'top:'+seam+'px':'left:'+seam+'px';
    const mine=state.ids.filter(i=>!proposal.ids.includes(i)),theirs=proposal.ids.filter(i=>!state.ids.includes(i));
    const swap=mine.length===1&&theirs.length===1;
    left.render({...opts,w:stack?w:seam,h:sh,cx:stack?w/2:side+sw/2,cy,scale,focusSite:swap?mine[0]:null});
    right.render({...opts,w:stack?w:w-seam,h:stack?h-seam:h,cx:sw/2,cy,scale,ids:proposal.ids,selected:null,focusSite:swap?theirs[0]:null});
    document.querySelector('.seam').style.cssText=stack?'top:'+seam+'px;height:1px;width:100%;left:0':'left:'+seam+'px';
    $('leftTag').style.left=(stack?w/2:side+sw/2)+'px';
    $('rightTag').style.left=(stack?w/2:seam+sw/2)+'px';
    $('leftTag').style.top=stack?'14px':'';
    $('rightTag').style.top=stack?seam+9+'px':'';
  }else{
    $('mapA').style.cssText='';
    const scale=Math.max(1.35,Math.min(viewWidth/(mobile?133:207),h/(mobile?156:158)))*state.camera.zoom;
    left.render({...opts,w,h,cx:side+viewWidth*.485,cy:h*(mobile?.41:.477),scale});
  }
  $('needle').style.transform='rotate('+Math.atan2(left.camera.si,left.camera.co*left.camera.pitch)+'rad)';
  const unit=[5,10,20,50,100].find(v=>v*left.camera.scale>52)||100;
  $('scale').style.width=unit*left.camera.scale+'px';$('scale').innerText=unit+' m';
  $('plus').disabled=state.camera.zoom>=3;$('minus').disabled=state.camera.zoom<=.55;
}
function animate(t){
  if(state.playing&&t-frame>=105){
    frame=t;
    if(state.minutes>=1080)stop();
    else {state.minutes+=5;updateTime()}
  }
  if(state.walkers&&!document.hidden&&!$('dialog').open){
    left.traffic(t);if(state.compare)right.traffic(t);
  }
  requestAnimationFrame(animate);
}
function stop(){
  state.playing=false;$('play').innerHTML=icon('play');$('play').setAttribute('aria-label','Play solar time');
}
function setTool(tool){
  if(tool==='build'&&state.challenge)return;
  state.tool=tool;state.selected=null;state.compare=false;lastKey=-1;
  if(compact())$('panel').classList.remove('expanded');
  closePop();refresh();
}
function zoom(delta){
  state.camera.zoom=clamp(state.camera.zoom*delta,.55,3);queue();
}
function reset(){state.camera=blankCamera();queue()}
function toggleSite(id){
  if(id===null||id===undefined)return;
  const has=state.ids.includes(id);
  if(!has&&state.ids.length>=MAX)return toast('20 trees placed. Remove one to free a site.');
  remember();
  state.ids=has?state.ids.filter(i=>i!==id):[...state.ids,id];
  state.name='Custom plan';refresh();
  if(!has&&state.ids.length===MAX&&state.challenge)toast('20 trees planted. Check your score.');
}
function canMove(b,dx,dz){
  const x=b.x+dx,z=b.z+dz,cx=Math.round(b.x/64)*64,cz=Math.round(b.z/64)*64;
  if(Math.abs(x-cx)+b.w/2>21||Math.abs(z-cz)+b.d/2>21)return false;
  const collides=scene.buildings.some(q=>q!==b&&Math.abs(x-q.x)<(b.w+q.w)/2+1&&Math.abs(z-q.z)<(b.d+q.d)/2+1);
  if(collides)return false;
  return !scene.trees.some(t=>Math.abs(t.x-x)<b.w/2+.3&&Math.abs(t.z-z)<b.d/2+.3);
}
function resultView(){
  if(state.compare)return;
  state.compare=true;state.tool='orbit';state.selected=null;closePop();
  if(compact())$('panel').classList.remove('expanded');
  refresh();
  if(state.challenge&&state.ids.length===MAX)toast($('alternative').querySelector('p').textContent);
}
function changeScene(id){
  remember();scene=district(id);state.seed=id;state.name='Custom plan';state.ids=[];state.selected=null;state.compare=false;state.tool='orbit';state.challenge=false;
  geometryKey++;lastKey=-1;reset();recalculate();
}
function showCounterexample(){
  remember();state.seed=315;state.day=355;state.minutes=840;scene=district(315);state.selected=null;geometryKey++;state.tool='orbit';state.compare=true;state.challenge=false;reset();
  recalculate();state.ids=proposal.ids.map(i=>i===7?78:i);state.name='One-tree swap';refresh();
  $('dialog').close();toast('One tree moved. Your plan wins by '+pp(scores.coverage-ai.coverage,3).slice(1)+'. Undo to restore.');
}
function beginChallenge(){
  if(state.challenge){remember();state.challenge=false;setTool('orbit');return}
  modal('<h2>Can you match the AI?</h2><p>You have 20 trees. Plant them where they shade the busiest sidewalks across the full day. The AI gets the same locations and budget. A tie counts as a win.</p><p>Starting clears the starter trees. Buildings stay fixed during the challenge. Undo restores your earlier plan.</p><button id="start" class="primary">Start planting</button>');
  on('start',()=>{remember();state.ids=[];state.challenge=true;state.name='Custom plan';$('dialog').close();setTool('plant')});
}
function editBuilding(id){if(id===null)return;state.selected=id;refresh()}
function bindInputs(){
  for(const tool of ['orbit','plant','build'])on(tool,()=>setTool(tool));
  on('design',()=>setTool('orbit'));on('compare',resultView);on('challenge',beginChallenge);
  on('optimize',()=>{
    if(!state.compare)return resultView();
    remember();state.ids=[...proposal.ids];state.name='AI plan';state.challenge=false;setTool('orbit');toast('AI plan applied · '+pct(ai.coverage,2)+' daily shade');
  });
  on('collapse',()=>$('panel').classList.toggle('expanded'));
  on('clear',()=>{remember();state.ids=[];state.name='Custom plan';setTool('plant')});
  on('undo',()=>travel(history,future));on('redo',()=>travel(future,history));
  on('closeBuilding',()=>{state.selected=null;refresh()});
  $('height').addEventListener('input',()=>{
    const b=scene.buildings[state.selected];if(!b)return;
    if(!preview)preview=readState();b.h=Number($('height').value);recalculate();
  });
  $('height').addEventListener('change',()=>{if(preview){remember(preview);preview=null}});
  for(const btn of document.querySelectorAll('[data-move]')){
    btn.onclick=()=>{
      const [dx,dz]=btn.dataset.move.split(',').map(Number),b=scene.buildings[state.selected];
      if(canMove(b,dx,dz)){remember();b.x+=dx;b.z+=dz;geometryKey++;recalculate()}
    };
  }
  on('restore',()=>{
    const b=scene.buildings[state.selected],q=district(state.seed).buildings[state.selected];
    if(!canMove(b,q.x-b.x,q.z-b.z))return toast('Another object occupies the original footprint. Move it first.');
    remember();Object.assign(b,q);geometryKey++;recalculate();
  });
  $('district').onchange=e=>changeScene(Number(e.target.value));
  $('day').onchange=e=>{remember();state.day=Number(e.target.value);recalculate()};
  $('hour').oninput=e=>{stop();state.minutes=Number(e.target.value);updateTime()};
  on('play',()=>{
    if(state.playing)return stop();state.playing=true;
    if(state.minutes===1080)state.minutes=360;
    $('play').innerHTML=icon('pause');$('play').setAttribute('aria-label','Pause solar time');updateTime();
  });
  on('fit',reset);on('plus',()=>zoom(1.21));on('minus',()=>zoom(1/1.21));
  on('compass',()=>{state.camera.yaw=0;queue()});
  on('top',()=>{state.camera.pitch=state.camera.pitch>1.48?.83:Math.PI/2;queue()});
  on('layers',()=>{$('layerMenu').hidden=!$('layerMenu').hidden;$('layers').setAttribute('aria-expanded',String(!$('layerMenu').hidden))});
  document.querySelectorAll('[data-layer]').forEach(el=>el.onclick=()=>{state.layer=el.dataset.layer;closePop();updateTime()});
  $('walkers').onchange=e=>{state.walkers=e.target.checked;queue()};
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('#layerMenu,#layers'))closePop()});
  on('help',()=>modal(guide));on('scoreInfo',()=>modal(scoringCard(scene,study)));
  on('method',()=>{modal(modelCard(scene,study,proposal,ai,evaluate(study,reference)));on('showFailure',showCounterexample)});
  on('export',exportDialog);
  $('dialog').addEventListener('click',e=>{if(e.target!==$('dialog'))return;const r=$('dialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('dialog').close()});
  const slot=e=>{const b=$('curve').getBoundingClientRect();return clamp(Math.round((e.clientX-b.left)/b.width*16),0,16)};
  $('curve').addEventListener('pointermove',e=>{
    const i=slot(e);tooltip(durationLabel(STUDY_HOURS[i])+' · '+pct(hourly(study,scores.mask)[i])+' shade',e.clientX,e.clientY);
  });
  $('curve').addEventListener('pointerleave',closeTip);
  on('curve',e=>{stop();state.minutes=STUDY_HOURS[slot(e)]*60;updateTime()});
}
function mapInputs(){
  const el=$('scene'),local=e=>[e.clientX,e.clientY-el.getBoundingClientRect().top];
  const span=()=>{const [a,b]=[...pointers.values()];return [Math.hypot(a[0]-b[0],a[1]-b[1]),(a[0]+b[0])/2,(a[1]+b[1])/2]};
  const pan=(dx,dy)=>{
    const p=left.camera,m=p.world(0,0),n=p.world(dx,dy),v=state.camera;
    v.x=clamp(v.x+m.x-n.x,-116,116);v.z=clamp(v.z+m.z-n.z,-116,116);
  };
  function previewSite(id,x,y){
    if(hover===id&&id!==null)return;
    hover=id;left.overlay(id);
    if(id===null){closeTip();return}
    const added=state.ids.includes(id);
    const plan=added?state.ids.filter(i=>i!==id):[...state.ids,id];
    const gain=evaluate(study,plan).coverage-scores.coverage;
    tooltip((added?'Remove':'Plant')+' · Site '+(id+1)+' · '+pp(gain),x,y);
  }
  el.addEventListener('contextmenu',e=>e.preventDefault());
  el.addEventListener('wheel',e=>{e.preventDefault();closeTip();zoom(Math.exp(-e.deltaY*.0012))},{passive:false});
  el.addEventListener('pointerdown',e=>{
    el.setPointerCapture(e.pointerId);const [x,y]=local(e);pointers.set(e.pointerId,[x,y]);
    drag={x,y,startX:x,startY:y,moved:false,pan:e.shiftKey||e.button!==0};closeTip();
    if(pointers.size===2){drag.prev=span();drag.moved=true}
  });
  el.addEventListener('pointermove',e=>{
    const [x,y]=local(e);
    if(!drag){
      if(state.tool==='plant'&&!state.compare&&e.pointerType!=='touch')previewSite(left.pickSite(x,y),e.clientX,e.clientY);
      return;
    }
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,[x,y]);
    if(pointers.size===2){
      const cur=span(),prev=drag.prev||cur;pan(cur[1]-prev[1],cur[2]-prev[2]);zoom(cur[0]/Math.max(prev[0],1));drag.prev=cur;drag.moved=true;return;
    }
    if(!drag.moved&&Math.hypot(x-drag.startX,y-drag.startY)<4)return;
    drag.moved=true;el.classList.add('drag');
    const dx=x-drag.x,dy=y-drag.y;drag.x=x;drag.y=y;
    if(drag.pan)pan(dx,dy);
    else {state.camera.yaw-=dx*.006;state.camera.pitch=clamp(state.camera.pitch+dy*.006,.32,Math.PI/2)}
    queue();
  });
  el.addEventListener('pointerleave',()=>{closeTip();hover=null;if(!drag)left.overlay()});
  function up(e){
    pointers.delete(e.pointerId);el.classList.remove('drag');
    if(!drag)return;
    if(!drag.moved&&!state.compare&&e.type==='pointerup'&&e.button===0){
      const [x,y]=local(e);
      if(state.tool==='plant')toggleSite(left.pickSite(x,y));
      if(state.tool==='build')editBuilding(left.pickBuilding(x,y));
    }
    if(pointers.size===1){
      const [p]=pointers.values();drag={x:p[0],y:p[1],moved:true,pan:true};
    }else drag=null;
  }
  el.onpointerup=up;el.onpointercancel=up;
  window.addEventListener('keydown',e=>{
    if($('dialog').open||e.target.matches('input,select,textarea'))return;
    const k=e.key.toLowerCase(),cmd=e.ctrlKey||e.metaKey;
    if(cmd&&['z','y'].includes(k)){e.preventDefault();if(k==='y'||e.shiftKey)travel(future,history);else travel(history,future);return}
    if(cmd||e.altKey)return;
    if(k==='escape'){closePop();setTool('orbit');return}
    if(k==='r')reset();if(k==='v')setTool('orbit');if(k==='t')setTool('plant');if(k==='b')setTool('build');
    if(e.target!==el)return;
    if(k==='+'||k==='=')zoom(1.2);if(k==='-')zoom(1/1.2);
    if(k.startsWith('arrow')){
      e.preventDefault();const direction=k==='arrowleft'||k==='arrowup'?-1:1;
      if(state.tool==='orbit'){
        if(k==='arrowleft'||k==='arrowright')state.camera.yaw+=direction*.12;
        else state.camera.pitch=clamp(state.camera.pitch-direction*.08,.32,Math.PI/2);
        queue();
      }else{
        const items=state.tool==='plant'?scene.candidates:scene.buildings;
        lastKey=(lastKey+direction+items.length)%items.length;
        const obj=items[lastKey];state.camera.x=obj.x;state.camera.z=obj.z;queue();
        if(state.tool==='plant')requestAnimationFrame(()=>{const {u,v}=left.positions(lastKey);hover=null;previewSite(lastKey,u,v+el.offsetTop+55)});
        else editBuilding(lastKey);
      }
    }
    if(k==='enter'&&lastKey>=0&&state.tool==='plant')toggleSite(lastKey);
  });
}
function save(data,type,ext){
  const url=URL.createObjectURL(new Blob([data],{type}));
  const link=document.createElement('a');link.href=url;link.download='HELIOS-'+state.seed+'-day'+state.day+'.'+ext;
  link.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function exportDialog(){
  const hdr='HELIOS · '+DISTRICTS.find(x=>x.id===state.seed).name+' · '+$('day').selectedOptions[0].text;
  modal(`<h2>Export study</h2><p>${hdr}</p><p>Current plan <strong>${pct(scores.coverage,2)}</strong> with ${state.ids.length} trees. AI proposal <strong>${pct(ai.coverage,2)}</strong> with 20 trees. The files keep both plans.</p>
    <button class="primary" id="png">Save comparison image · PNG</button>
    <button class="secondary" id="csv">Hourly scores · CSV</button>
    <button class="secondary" id="json">Full simulation · JSON</button>
    <button class="secondary" id="load">Open a saved JSON study</button><input type="file" hidden id="file" accept="application/json,.json">
    <p id="loadMessage"></p>`);
  on('json',()=>save(JSON.stringify({version:1,layout:readState(),minutes:state.minutes,scene,study:{latitude:33.64,synthetic:true,time:'Local solar time',hours:STUDY_HOURS,baseline:study.baseline,coverage:scores.coverage,ai:ai.coverage,aiIds:proposal.ids,greedyIds:reference,shortlist:proposal.shortlist,estimatedStandaloneGain:proposal.predictions,siteIndexing:'Zero-based. Display numbers are index + 1.'}},null,2),'application/json','json'));
  on('csv',()=>{
    const series=[study.base,scores.mask,ai.mask,evaluate(study,reference).mask].map(m=>hourly(study,m));
    const rows=STUDY_HOURS.map((t,i)=>[state.seed,state.day,t,...series.map(s=>s[i]===null?'':(s[i]*100).toFixed(6))].join(','));
    save('synthetic_district,day_of_year,solar_hour,baseline_pct,your_plan_pct,ai_pct,greedy_pct\r\n'+rows.join('\r\n'),'text/csv','csv');
  });
  on('png',()=>{
    const img=document.createElement('canvas');img.width=2064;img.height=1132;const c=img.getContext('2d');
    c.fillStyle='#0e1621';c.fillRect(0,0,img.width,img.height);c.fillStyle='#ffc255';c.font='600 37px Segoe UI, sans-serif';c.fillText(hdr,48,64);
    c.font='26px Segoe UI, sans-serif';c.fillStyle='#c8d6e1';c.fillText(durationLabel(state.minutes/60)+' solar time',1760,62);
    for(const [i,ids,coverage] of [[0,state.ids,scores.coverage],[1,proposal.ids,ai.coverage]]){
      const holder=document.createElement('div'),renderer=createRenderer(holder),x=48+i*995;
      renderer.render({scene,geometryKey,camera:{...blankCamera(),yaw:state.camera.yaw,pitch:state.camera.pitch},w:973,h:805,cx:486,cy:405,scale:4.05,ratio:1,day:state.day,hour:state.minutes/60,ids,layer:state.layer,walkers:false,tool:'orbit'});
      for(const canvas of holder.children)c.drawImage(canvas,x,98);
      c.fillStyle=i?'#ffc255':'#65e6bd';c.font='600 32px Segoe UI, sans-serif';c.fillText((i?'AI proposal':'Your plan')+'   /   '+ids.length+' trees   /   '+pct(coverage,2)+' daily shade',x,965);
    }
    c.fillStyle='#c8d6e1';c.font='24px Segoe UI, sans-serif';c.fillText('Simulated district at 33.64° N   ·   Existing shade '+pct(study.baseline,2)+'   ·   Weighted sidewalk samples every 2 m, 09:00–17:00 solar time',48,1035);
    c.fillText('Map layer: '+(state.layer==='sun'?'Sun exposure  /  teal = shade, amber to red = exposed by pedestrian demand':state.layer==='plain'?'Base map':'Foot traffic  /  blue = low, pink = high')+'   ·   Ringed crowns = new trees',48,1080);
    img.toBlob(blob=>{if(blob)save(blob,'image/png','png')});
  });
  on('load',()=>$('file').click());
  $('file').onchange=async e=>{
    try{
      const file=e.target.files[0];if(!file||file.size>5e6)throw Error();
      const raw=JSON.parse(await file.text()),l=raw.layout;
      if(raw.version!==1||!DISTRICTS.some(x=>x.id===l.seed)||!Number.isInteger(l.day)||l.day<1||l.day>365||!Array.isArray(l.ids)||l.ids.length>MAX||new Set(l.ids).size!==l.ids.length)throw Error();
      const original=district(l.seed);
      if(l.ids.some(i=>!Number.isInteger(i)||!original.candidates[i])||!Array.isArray(l.buildings)||l.buildings.length!==original.buildings.length)throw Error();
      for(const [i,line] of l.buildings.entries()){
        const b=original.buildings[i],x0=Math.round(b.x/64)*64,z0=Math.round(b.z/64)*64;
        if(!Array.isArray(line)||line.length!==3||!line.every(Number.isFinite)||Math.abs(line[0]-x0)+b.w/2>21||Math.abs(line[1]-z0)+b.d/2>21||line[2]<3||line[2]>55)throw Error();
      }
      const minutes=Number.isInteger(raw.minutes)&&raw.minutes>=360&&raw.minutes<=1080&&raw.minutes%5===0?raw.minutes:900;
      remember();restoreState({...l,minutes,name:'Imported plan',challenge:false});reset();$('dialog').close();toast('Study loaded and scores recomputed.');
    }catch{$('loadMessage').textContent='Choose a valid HELIOS simulation JSON file.'}
  };
}
decorate();
$('district').innerHTML=DISTRICTS.map(d=>'<option value="'+d.id+'">'+d.name+'</option>').join('');
for(let i=1;i<=365;i++){
  const date=new Date(Date.UTC(2025,0,i));
  if(date.getUTCDate()===1){const group=document.createElement('optgroup');group.label=date.toLocaleString('en-US',{month:'long',timeZone:'UTC'});$('day').appendChild(group)}
  const label=date.toLocaleString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  $('day').lastElementChild.appendChild(new Option(label,String(i)));
}
$('ticks').innerHTML='<i></i>'.repeat(49);
bindInputs();mapInputs();recalculate();
window.addEventListener('resize',queue);
requestAnimationFrame(animate);
