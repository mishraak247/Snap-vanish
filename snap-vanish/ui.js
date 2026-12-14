import {character} from './avatars.js';
import {Studio,defaults} from './engine.js';
const $=s=>document.querySelector(s),el=id=>$('#'+id);
const studio=location.hash==='#practice';
const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
const url=new URL(tab?.url||'about:blank');
const host=url.hostname;
const website=url.protocol==='https:' || (host==='localhost'&&url.protocol==='http:');
const key='enabled:'+host;
const stored=await chrome.storage.local.get(['settings',key]);
const prefs={...defaults,...stored.settings};
let on=studio||!!stored[key],warning='',session,feed=[],localId;
const cmd=(await chrome.commands.getAll()).find(a=>a.name==='snap');
$('kbd').textContent=cmd?.shortcut?.replaceAll('+',' + ')||'';
$('kbd').hidden=!cmd?.shortcut;
const power=el('power');
power.disabled=studio||!website;
power.hidden=studio;

function ghost(canvas,hidden=false){
  const c=canvas.getContext('2d');c.clearRect(0,0,canvas.width,canvas.height);
  c.save();c.scale(2,2);c.translate(0,canvas.id==='mascot'?10:0);
  let seed=174;
  const rand=()=>{seed=seed*16807%2147483647;return seed/2147483647};
  function sparkle(x,y,r,color){
    c.save();c.translate(x,y);c.scale(r,r);c.fillStyle=color;
    c.fill(new Path2D('M0 -1 Q.13 -.1 .82 0 Q.14 .1 0 1 Q-.14 .1 -.82 0 Q-.13 -.1 0 -1'));c.restore();
  }
  const colors=['#bd9aff','#79ffe7','#fff','#8373ea'];
  for(let i=0;i<52;i++){
    c.globalAlpha=.3+rand()*.7;
    sparkle(8+rand()*151,rand()*105,.4+rand()*1.5,colors[i%4]);
  }
  c.globalAlpha=1;
  sparkle(27,30,6,colors[1]);sparkle(108,14,5,colors[0]);sparkle(131,75,6,colors[1]);
  sparkle(41,78,3.4,colors[0]);
  c.save();c.translate(78,51);c.rotate(-.22);
  const g=c.createLinearGradient(-20,-20,20,36);
  g.addColorStop(0,'#fff');g.addColorStop(.38,'#ccfff4');g.addColorStop(.7,'#88e1e2');g.addColorStop(1,'#9085f6');
  c.shadowColor='#4ef8ed77';c.shadowBlur=24;
  c.globalAlpha=hidden?.18:1;c.fillStyle=g;
  c.fill(new Path2D('M-28 29L-28 -3 C-28 -42 26 -42 28 -4 Q28 15 35 20 C45 29 32 34 26 30 Q18 24 14 32 Q6 43 -2 33 Q-8 24 -16 31 Q-30 42 -28 29'));
  c.shadowBlur=0;
  c.fillStyle='#202139';
  for(const x of [-17,1]){c.beginPath();c.ellipse(x,-4,3.1,5,0,0,7);c.fill()}
  c.strokeStyle='#22213c';c.lineWidth=2.2;c.lineCap='round';c.stroke(new Path2D('M-12 3Q-9 8 -5 3'));
  c.fillStyle='#ff9aae';for(const x of [-22,6]){c.beginPath();c.ellipse(x,3.6,3.8,2,0,0,7);c.fill()}
  c.fillStyle=g;c.fill(new Path2D('M-27 7 Q-43 -4 -38 10 Q-36 18 -27 21'));
  c.fillStyle='#effffa';c.fill(new Path2D('M10 13 Q24 2 21 13 Q18 23 11 21'));
  c.restore();
  for(let i=0;i<270;i++){
    const u=rand(),x=94+u*67,y=17+rand()*66-16*u;
    const r=(.6+rand()*3.4)*(1-u*.58);
    c.globalAlpha=.4+rand()*.6;
    c.fillStyle=rand()<.29?'#3e396b':colors[i%4];
    c.fillRect(x,y,r,r);
  }
  c.restore();
}
ghost(el('art'));ghost(el('mascot'));
function svg(path){
  const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
  s.setAttribute('viewBox','0 0 24 24');
  const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',path);s.append(p);return s;
}
function choice(group,value,label){
  const b=document.createElement('button');b.title=label;b.dataset.id=value;b.setAttribute('aria-label',label);
  b.onclick=()=>{prefs[group]=value;save()};
  el(group).append(b);return b;
}
for(const [id,name] of Object.entries({self:'You',fox:'Ember',bot:'Pixel',nova:'Nova'})){
  const b=choice('look',id,name),cv=document.createElement('canvas');
  cv.width=cv.height=112;b.append(cv,name);
  const c=cv.getContext('2d');
  if(id==='self'){
    c.strokeStyle='#89f9d8';c.lineWidth=5;c.lineCap='round';
    c.stroke(new Path2D('M17 37V26Q17 17 26 17H36 M76 17H86Q95 17 95 26V37 M17 75V86Q17 95 26 95H36 M76 95H86Q95 95 95 86V75'));
    c.beginPath();c.arc(56,44,14,0,7);c.stroke();
    c.stroke(new Path2D('M31 81 C34 58 78 58 81 81'));
  }else character(c,id,56,57,95);
}
const icons={none:'M4 4L20 20M4 12a8 8 0 1 0 16 0 8 8 0 1 0-16 0',halo:'M2 12a10 4 0 1 0 20 0 10 4 0 1 0-20 0',shades:'M2 9h20l-2 7h-5l-3-6-3 6H4Z',orbit:'M12 3Q13 11 21 12Q13 13 12 21Q11 13 3 12Q11 11 12 3Z'};
for(const [id,name] of Object.entries({none:'None',halo:'Halo',shades:'Shades',orbit:'Orbit'})){
  choice('extra',id,name).append(svg(icons[id]),name);
}
for(const [id,deg] of Object.entries({left:180,up:270,down:90,right:0})){
  const b=choice('direction',id,'Blow '+id),icon=svg('M4 12H20M13 5L20 12L13 19');
  icon.style.transform='rotate('+deg+'deg)';b.append(icon);
}
for(const id of ['duration','sensitivity']){
  el(id).oninput=e=>{prefs[id]=+e.target.value;save()};
}
function sync(){
  for(const group of ['look','extra','direction']){
    for(const b of el(group).children)b.setAttribute('aria-pressed',b.dataset.id===prefs[group]);
  }
  for(const id of ['duration','sensitivity']){
    const input=el(id);input.value=prefs[id];
    input.style.setProperty('--fill',100*(input.value-input.min)/(input.max-input.min)+'%');
  }
  el('sens').textContent=prefs.sensitivity+'%';el('time').textContent=prefs.duration.toFixed(1)+' s';
  session?.update(prefs);
}
function save(){sync();chrome.storage.local.set({settings:prefs})}
el('reset').onclick=()=>{Object.assign(prefs,defaults);save()};
chrome.storage.onChanged.addListener(changes=>{
  if(changes.settings){Object.assign(prefs,changes.settings.newValue);sync()}
});
sync();
power.onclick=async()=>{
  warning='';power.disabled=true;
  try{
    if(!on){
      const origins=[url.protocol+'//'+host+'/*'];
      if(!await chrome.permissions.request({origins}))throw Error('Allow site access to use the camera effect.');
    }
    const r=await chrome.runtime.sendMessage({type:'configure',host,on:!on,tabId:tab.id});
    if(r!==true)throw Error('Reload the site and try again.');
    on=!on;
  }catch(e){warning=e.message}
  power.disabled=false;refresh();
};
el('open').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('popup.html#practice')});
let faded=false;
function show(s={}){
  const live=on&&s.ready;
  power.setAttribute('aria-checked',on);
  el('host').textContent=studio?'Practice room':website?host:'Local effects';
  el('host').classList.toggle('live',!!live);
  const state=(title,message)=>{el('state').textContent=title;el('detail').textContent=warning||s.error||message};
  if(!on)state('Effects off',website?'Turn on for this site before starting your camera.':'Open a video call site or try the practice room.');
  else if(s.count)state('Step out · '+s.count,'Stay out until the room is saved.');
  else if(s.hidden)state(s.busy?'Vanishing…':'Vanished',s.mic?'Mic silenced. Turning effects off restores live audio.':'No mic detected. Use the button to return.');
  else if(!s.camera)state('Camera idle',studio?'Start the camera to test your effects.':'Start your camera. If already on, reload before joining.');
  else if(!s.ready)state('Warming up…','Loading local vision models.');
  else if(s.busy)state('Returning…','Restoring your live view.');
  else if(!s.audio)state('Manual mode',s.mic?'Click the meeting page to activate mic audio.':'No mic detected. Use Snap now or the shortcut.');
  else state(s.armed?'Fingers ready':s.tracking?'Ready to snap':'Camera ready',s.notice||(s.clean?'Room saved. Snap to vanish.':'Capture your empty room for the best result.'));
  el('snap').disabled=!live||s.busy||!!s.count;
  $('#snap span').textContent=s.hidden?'Bring me back':'Snap now';
  el('capture').disabled=!live||s.busy||s.hidden||!!s.count||!s.camera;
  $('#capture span').textContent=s.count?'Capturing in '+s.count+'s':s.clean?'Retake room':'Capture room';
  if(faded!==!!s.hidden){faded=!!s.hidden;ghost(el('art'),faded)}
  if(studio)el('track').textContent=!feed.length?'Camera and mic off':s.hidden?'Preview hidden · Mic silenced':s.armed?'Fingers ready · Snap now':s.tracking?'Listening for a snap':'Starting hand tracking…';
}
async function refresh(type='status'){
  if(studio){
    if(type!=='status')session?.[type]();
    show(session?.status());return;
  }
  const s=on&&website?await chrome.tabs.sendMessage(tab.id,{type}).catch(()=>null):null;
  show(s||{});
}
el('snap').onclick=()=>refresh('snap');
el('capture').onclick=()=>refresh('capture');
if(studio){
  document.body.classList.add('studio');
  el('stage').hidden=false;el('open').hidden=true;$('.local').hidden=false;
  session=new Studio(prefs);localId=(await chrome.tabs.getCurrent()).id;
  const v=$('video');
  function stop(){
    for(const f of feed)f.stop();
    feed=[];v.srcObject=null;el('intro').hidden=false;
    el('start').textContent='Start camera & mic';refresh();
  }
  window.addEventListener('pagehide',stop);
  el('start').onclick=async()=>{
    if(feed.length){stop();return}
    warning='';el('start').disabled=true;
    let media;
    try{
      media=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:960},height:{ideal:540}},audio:{noiseSuppression:false}});
      for(const track of media.getTracks())feed.push(session.start(track));
      v.srcObject=new MediaStream(feed.map(f=>f.track));
      await v.play();el('intro').hidden=true;el('start').textContent='Stop camera & mic';
    }catch(e){
      media?.getTracks().forEach(t=>t.stop());stop();
      warning='Allow camera and mic access, then try again.';
      console.error(e);
    }
    el('start').disabled=false;refresh();
  };
  chrome.runtime.onMessage.addListener(m=>{if(m.type==='studioSnap'&&localId===m.id)refresh('snap')});
}
refresh();setInterval(()=>refresh(),300);
