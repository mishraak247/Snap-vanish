// Match the middle finger leaving the thumb and curling toward the palm.
// All distances are relative to palm size, all times in milliseconds.
export class Detector {
  constructor(){this.reset()}
  reset(){
    this.lastClick=-Infinity;this.armed=null;this.pending=-Infinity;
    this.coolUntil=0;this.noise=.001;this.lastPeak=-Infinity;this.poseUntil=0;
  }
  sample(data,now,s){
    let high=0,total=0,peak=0;
    for(let i=1;i<data.length;i++){
      const v=data[i],d=v-data[i-1];total+=v*v;high+=d*d;peak=Math.max(peak,Math.abs(d));
    }
    const rms=Math.sqrt(high/data.length);
    const candidate=rms>Math.max(.0018,this.noise*(5-2.6*s)) &&
      peak>.027-.02*s && high>total*(.028-.018*s) && peak>rms*3.3;
    this.noise=.94*this.noise+.06*Math.max(.0005,rms);
    if(candidate){
      if(now-this.lastPeak>105)this.lastClick=now;
      this.lastPeak=now;
    }
    return this.match(now,s);
  }
  hands(list,now,s,aspect){
    if(now<this.coolUntil)return false;
    if(this.armed && now-this.armed.t>245+105*s)this.armed=null;
    for(const h of list){
      const distance=(a,b)=>Math.hypot((h[a].x-h[b].x)*aspect,h[a].y-h[b].y);
      const palm=Math.max(distance(0,9),distance(5,17));
      if(palm<.066)continue;
      const gap=distance(4,12)/palm, reach=distance(0,12)/palm;
      const x=h[0].x*aspect,y=h[0].y;
      const a=this.armed;
      if(a && Math.hypot(x-a.x,y-a.y)<palm*.85 && Math.abs(palm/a.palm-1)<.43){
        const dt=now-a.t;
        if(dt>8 && gap-a.gap>.29-.14*s && gap>.45-.16*s &&
           a.reach-reach>.19-.105*s && reach<1.34+.2*s &&
           (gap-a.gap)/dt>.0016-.0009*s){
          this.pending=now;this.armed=null;
          break;
        }
      }
      if(gap<.23+.17*s && reach>.85 && distance(8,12)/palm>.19){
        this.armed={t:now,gap,reach,x,y,palm};
        this.poseUntil=now+430;
      }
    }
    return this.match(now,s);
  }
  match(now,s){
    if(now<this.coolUntil || now-this.pending>125+80*s || Math.abs(this.lastClick-this.pending)>160+110*s)return false;
    this.pending=this.lastClick=-Infinity;this.coolUntil=now+1200;
    return true;
  }
}
