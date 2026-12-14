import {Detector} from './gesture.js';
import {Room,Dust,surface} from './paint.js';
import {character,pose} from './avatars.js';

export const defaults={sensitivity:55,duration:1.8,direction:'right',look:'self',extra:'none'};
const clock=()=>performance.now();

class Microphone{
  constructor(owner,source){
    this.owner=owner;this.source=source;
    this.ac=new AudioContext({latencyHint:'interactive',sampleRate:source.getSettings().sampleRate||48000});
    const ac=this.ac;
    const input=ac.createMediaStreamSource(new MediaStream([source]));
    const out=ac.createMediaStreamDestination();
    out.channelCount=source.getSettings().channelCount===1?1:2;
    this.gate=ac.createGain();
    input.connect(this.gate).connect(out);
    this.track=out.stream.getAudioTracks()[0];
    this.mute(owner.hidden);
    const analyser=ac.createAnalyser();
    analyser.fftSize=2048;
    input.connect(analyser);
    const data=new Float32Array(analyser.fftSize);
    this.resume=()=>{if(ac.state==='suspended')ac.resume().catch(()=>{})};
    this.resume();document.addEventListener('pointerdown',this.resume,true);
    this.timer=setInterval(()=>{
      if(!owner.enabled||!owner.cams.size||ac.state!=='running')return;
      analyser.getFloatTimeDomainData(data);
      if(owner.detector.sample(data,clock(),owner.prefs.sensitivity/100))owner.snap();
    },16);
  }
  mute(yes){this.gate.gain.value=yes?0:1}
  stop(){
    clearInterval(this.timer);document.removeEventListener('pointerdown',this.resume,true);
    this.owner.mics.delete(this);if(!this.owner.cams.size&&!this.owner.mics.size)this.owner.clearCamera();this.track.stop();this.source.stop();this.ac.close().catch(()=>{});
  }
}

class Camera{
  constructor(owner,source){
    this.owner=owner;this.source=source;
    const video=this.video=document.createElement('video');
    video.playsInline=true;video.muted=true;video.autoplay=true;
    video.srcObject=new MediaStream([source]);
    this.out=surface(2,2);
    this.preview=surface(384,216);
    this.mask=surface(256,256);
    this.resize();
    this.track=this.out.canvas.captureStream(30).getVideoTracks()[0];
    this.lastHand=this.lastBody=this.lastFace=this.lastPaint=-1000;
    this.face=null;this.hasMask=false;
    const frame=this.processor=document.createElement('iframe');
    frame.hidden=true;frame.setAttribute('aria-hidden','true');
    frame.src=chrome.runtime.getURL('pipeline.html');
    const {port1,port2}=new MessageChannel();
    this.port=port1;
    port1.onmessage=e=>this.accept(e.data);
    frame.addEventListener('load',()=>{
      if(!this.dead)frame.contentWindow.postMessage('snap-vision',chrome.runtime.getURL(''),[port2]);
    },{once:true});
    document.documentElement.appendChild(frame);
    this.timeout=setTimeout(()=>{if(!this.connected&&!this.dead)owner.error='Local vision blocked on this page.'},7000);
    this.load('body');
    if(owner.enabled&&owner.mics.size)this.load('hand');
    video.onresize=()=>this.resize();
    video.play().catch(()=>{if(!this.dead)owner.error='Click inside the call to start video.'});
    this.timer=setInterval(()=>this.tick(),32);
  }
  load(key){
    if(this[key]||this[key+'Loading'])return;
    this[key+'Loading']=true;
    this.port.postMessage({load:key});
  }
  resize(){
    const a=this.source.getSettings();
    const w=this.video.videoWidth||a.width||640,h=this.video.videoHeight||a.height||480;
    const scale=Math.min(1,1280/Math.max(w,h),720/Math.min(w,h));
    const W=Math.max(2,Math.round(w*scale/2)*2),H=Math.max(2,Math.round(h*scale/2)*2);
    if(W===this.w&&H===this.h)return;
    this.w=W;this.h=H;this.out.canvas.width=W;this.out.canvas.height=H;
    this.preview.canvas.height=Math.round(384*H/W);
    this.frame=surface(W,H);this.matte=surface(W,H);
    this.room=new Room(W,H);this.hasMask=false;this.dust=null;
    this.observation=surface(W,H);this.lastFill=0;this.generation=(this.generation||0)+1;
    this.out.fillStyle='#171720';this.out.fillRect(0,0,W,H);
  }
  accept(r){
    if(this.dead)return;
    if(r.ready){this.connected=true;return}
    if(r.error){this.waiting=false;this.owner.error=r.error+' unavailable. Check WebGL and reload.';return}
    if(r.loaded){this[r.loaded]=true;return}
    const {owner,w,h}=this;
    this.waiting=false;
    if(!owner.enabled||this.sentGeneration!==this.generation)return;
    if(r.mask){
      if(this.mask.canvas.width!==r.width||this.mask.canvas.height!==r.height){
        this.mask.canvas.width=r.width;this.mask.canvas.height=r.height;
      }
      const buf=this.mask.createImageData(r.width,r.height);
      for(let i=0;i<r.mask.length;i++)buf.data[4*i+3]=r.mask[i];
      this.mask.putImageData(buf,0,0);this.hasMask=true;
      if(!owner.hidden)this.room.observe(this.observation.canvas,this.mask.canvas);
      if(!this.firstObserved){this.firstObserved=true;this.lastFill=0}
      if(this.captureAt&&r.now>=this.captureAt){
        this.captureAt=0;
        if(this.room.area>.014)owner.notice='Person detected. Step out and retry.';
        else{this.room.lock(this.observation.canvas);owner.notice='Room saved for this camera.'}

      }
    }
    if(r.face){
      const pos=pose(r.face[0],w,h);
      if(pos){this.position=pos;this.seen=r.now}
    }
    if(r.hands&&owner.detector.hands(r.hands,r.now,owner.prefs.sensitivity/100,w/h))owner.snap();
  }
  tick(){
    if(this.dead||this.video.readyState<2)return;
    const owner=this.owner,p=owner.prefs,now=clock();
    const {w,h,out,video,room}=this;
    if(!owner.enabled){out.drawImage(video,0,0,w,h);return}
    const cartoon=p.look!=='self',style=cartoon||p.extra!=='none';
    const hands=owner.mics.size>0 && !this.dust;
    if(hands)this.load('hand');
    if(style)this.load('face');
    const scan=this.hand && hands && now-this.lastHand>40;
    const segment=this.body && (now-this.lastBody>(owner.hidden?300:175) || (this.captureAt && now>=this.captureAt));
    const face=this.face && style && now-this.lastFace>58;
    if(!this.waiting&&(scan||segment||face)){
      this.waiting=true;this.sentGeneration=this.generation;
      if(scan)this.lastHand=now;
      if(segment){
        this.lastBody=now;
        this.observation.drawImage(video,0,0,w,h);
      }
      if(face)this.lastFace=now;
      this.preview.drawImage(segment?this.observation.canvas:video,0,0,384,this.preview.canvas.height);
      createImageBitmap(this.preview.canvas).then(bitmap=>{
        if(this.dead){bitmap.close();return}
        this.port.postMessage({bitmap,scan,segment,face,now},[bitmap]);
      }).catch(()=>{this.waiting=false});
    }
    if(this.dust){
      const progress=Math.min(1,(clock()-this.start)/this.length);
      out.drawImage(room.still.canvas,0,0);
      this.dust.draw(out,owner.hidden?progress:1-progress);
      if(progress>=1)this.dust=null;
    }else if(owner.hidden){
      out.drawImage(room.still.canvas,0,0);
    }else this.render(out,now);
    this.lastPaint=now;
  }
  render(c,now){
    const {w,h,room,video,owner}=this;
    const p=owner.prefs,cartoon=p.look!=='self';
    if(cartoon){
      if(!room.clean&&(!this.lastFill||now-this.lastFill>3000)){
        room.fill();this.lastFill=now;
      }
      c.drawImage(room.still.canvas,0,0);
    }else c.drawImage(video,0,0,w,h);
    if(!cartoon&&p.extra==='none')return;
    const tracked=this.position && now-this.seen<1300;
    if(!tracked&&!cartoon)return;
    const pos=tracked?this.position:{x:w/2,y:h*.51,size:h*.74,roll:0,open:0,blink:now%3600<124,tilt:0};
    const {x,y,size,roll,open,blink,tilt}=pos;
    const scale=cartoon?Math.min(size,h*.83,w*.90):size;
    const cy=cartoon?Math.max(scale*.56,Math.min(y,h-scale*.53)):y;
    character(c,p.look,x,cy+(cartoon?Math.sin(now/550)*scale*.014:0),scale,roll,open,blink,tilt,now,p.extra);
  }
  transition(){
    const {w,h,room,owner,frame,matte}=this,p=owner.prefs;
    if(!room.clean&&owner.hidden){room.fill();this.lastFill=clock()}
    this.render(frame,clock());
    matte.clearRect(0,0,w,h);
    if(p.look==='self')matte.drawImage(this.mask.canvas,0,0,w,h);
    else {
      const pos=this.position||{x:w/2,y:h*.51,size:h*.74};
      const scale=Math.min(pos.size,h*.83,w*.90);
      character(matte,p.look,pos.x,Math.max(scale*.56,Math.min(pos.y,h-scale*.53)),scale,pos.roll,pos.open,pos.blink,pos.tilt,clock(),p.extra);
    }
    this.dust=new Dust(frame.canvas,matte.canvas,p.direction);
    this.start=clock();this.length=p.duration*1000;
  }
  stop(){
    this.dead=true;clearInterval(this.timer);clearTimeout(this.timeout);this.port.close();this.processor.remove();
    this.video.pause();this.video.srcObject=null;this.track.stop();this.source.stop();
    this.owner.cams.delete(this);
    if(!this.owner.cams.size&&(!this.owner.hidden||!this.owner.mics.size))this.owner.clearCamera();
  }
}

export class Studio{
  constructor(settings){
    this.enabled=true;this.hidden=false;
    this.mics=new Set();this.cams=new Set();this.detector=new Detector();
    this.update(settings);
  }
  update(settings){this.prefs={...defaults,...settings}}
  enable(on){
    this.enabled=on;
    if(!on){
      for(const c of this.cams){c.dust=null;c.captureAt=0;c.room=new Room(c.w,c.h)}
      this.clearCamera();
    }
  }
  clearCamera(){
    this.hidden=false;this.detector.reset();this.notice='';this.error='';
    for(const m of this.mics)m.mute(false);
  }
  start(raw){
    if(raw.kind==='audio'){
      const m=new Microphone(this,raw);this.mics.add(m);return m;
    }
    const c=new Camera(this,raw);this.cams.add(c);return c;
  }
  capture(){
    if(!this.enabled||this.hidden)return;
    this.notice='';
    for(const c of this.cams)if(!c.dust)c.captureAt=clock()+4000;
  }
  snap(){
    const s=this.status();
    if(!this.enabled||!s.ready||s.busy||s.count)return false;
    this.hidden=!this.hidden;
    this.notice='';
    for(const m of this.mics)m.mute(this.hidden);
    for(const c of this.cams)c.transition();
    return true;
  }
  status(){
    const list=[...this.cams];
    return {camera:!!list.length,ready:(this.hidden&&!list.length)||!!list.length&&list.every(c=>c.video.readyState>=2&&(c.hasMask||this.hidden)),
      mic:this.mics.size>0,audio:[...this.mics].some(m=>m.ac.state==='running'),
      tracking:list.some(c=>!!c.hand),armed:this.detector.poseUntil>clock(),hidden:this.hidden,
      clean:!!list.length&&list.every(c=>c.room.clean),busy:list.some(c=>!!c.dust),
      count:Math.max(0,...list.map(c=>c.captureAt?Math.max(1,Math.ceil((c.captureAt-clock())/1000)):0)),
      error:this.error,notice:this.notice};
  }
}
