export function surface(w,h,reads=false){
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;
  return cv.getContext('2d',{willReadFrequently:reads});
}
const clamp=x=>Math.min(1,Math.max(0,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};

// The segmentation model supplies confident background pixels. Learn a mosaic
// of real room samples over time. For never-visible pixels, use nearby patches.
// A small coordinate network is fitted from scratch for this camera. Its
// smooth RGB estimate supplies the low frequencies between observed patches.
// Train on confidently visible background only, and discard all weights after fill.
function learnLight(nx,ny,bank,rgb){
  const units=18,stride=6;
  const net=new Float32Array(units*stride),a=new Float32Array(units);
  const avg=[0,0,0],out=[0,0,0];
  let seed=7253;
  function random(){seed=seed*16807%2147483647;return seed/2147483647}
  for(const b of bank)for(let k=0;k<3;k++)avg[k]+=rgb[b*4+k]/bank.length;
  for(let i=0;i<net.length;i+=stride){
    const scale=i<36?.75:3;
    for(let j=0;j<3;j++)net[i+j]=(random()*2-1)*scale;
  }
  function forward(x,y){
    out.fill(0);
    for(let i=0,n=0;i<net.length;i+=stride,n++){
      const u=a[n]=Math.tanh(x*net[i]+y*net[i+1]+net[i+2]);
      out[0]+=u*net[i+3];out[1]+=u*net[i+4];out[2]+=u*net[i+5];
    }
  }
  const X=b=>2*(b%nx)/nx-1,Y=b=>2*(b/nx|0)/ny-1;
  const iterations=6800;
  for(let t=0;t<iterations;t++){
    const b=bank[random()*bank.length|0],x=X(b),y=Y(b);
    forward(x,y);
    const rate=.008*(1-t/iterations)+.00014;
    for(let k=0;k<3;k++)out[k]=Math.max(-.4,Math.min(.4,(rgb[b*4+k]-avg[k])/200-out[k]))*rate;
    for(let i=0,n=0;i<net.length;i+=stride,n++){
      const u=a[n],delta=(1-u*u)*(out[0]*net[i+3]+out[1]*net[i+4]+out[2]*net[i+5]);
      net[i]+=x*delta;net[i+1]+=y*delta;net[i+2]+=delta;
      for(let k=0;k<3;k++)net[i+3+k]+=u*out[k];
    }
  }
  return b=>{
    forward(X(b),Y(b));
    for(let k=0;k<3;k++)out[k]=200*out[k]+avg[k];
    return out;
  };
}

export class Room {
  constructor(w,h){
    this.w=w;this.h=h;
    this.still=surface(w,h);this.clean=false;
    this.nx=144;this.ny=Math.max(64,Math.round(144*h/w));
    this.known=new Uint8Array(this.nx*this.ny);
    this.mosaic=surface(w,h);this.map=surface(this.nx,this.ny,true);
    this.area=1;
  }
  observe(v,mask){
    const {nx,ny,w,h,map}=this;
    map.clearRect(0,0,nx,ny);map.drawImage(mask,0,0,nx,ny);
    const a=map.getImageData(0,0,nx,ny).data;
    let area=0;
    for(let i=3;i<a.length;i+=4)area+=a[i]>100;
    this.area=area/(nx*ny);
    if(this.clean||this.area<.008)return;
    const sx=w/nx,sy=h/ny;
    // Dilate the exclusion zone to keep hair, fingertips and soft edges out.
    for(let y=0;y<ny;y++){
      let start=-1;
      for(let x=0;x<=nx;x++){
        const k=y*nx+x;
        let clear=x<nx && !this.known[k];
        if(clear){
          for(let dy=Math.max(0,y-5);dy<=Math.min(ny-1,y+5)&&clear;dy+=2)
            for(let dx=Math.max(0,x-5);dx<=Math.min(nx-1,x+5);dx+=2)
              if(a[(dy*nx+dx)*4+3]>3){clear=false;break}
        }
        if(clear){
          this.known[k]=1;this.observed=(this.observed||0)+1;
          if(start<0)start=x;
        } else if(start>=0){
          const left=Math.floor(start*sx),top=Math.floor(y*sy),bw=Math.ceil(x*sx)-left,bh=Math.ceil((y+1)*sy)-top;
          this.mosaic.drawImage(v,left,top,bw,bh,left,top,bw,bh);start=-1;
        }
      }
    }
  }
  lock(v){this.still.drawImage(v,0,0,this.w,this.h);this.clean=true}
  fill(){
    if(this.clean||this.filled===this.observed&&this.filled)return;
    this.filled=this.observed;
    const {nx,ny,w,h,known,still,mosaic,map}=this;
    // Priority flood from the boundary. Match known neighbors to patches of
    // similar color and texture. Copy each winning patch at camera resolution.
    const q=[],seen=known.slice(),src=new Int32Array(known.length),bank=[];
    const neighbors=[-nx,-1,1,nx];
    map.clearRect(0,0,nx,ny);map.drawImage(mosaic.canvas,0,0,nx,ny);
    const rgb=map.getImageData(0,0,nx,ny).data;
    for(let i=0;i<known.length;i++)if(known[i]){
      q.push(i);bank.push(i);src[i]=i;seen[i]=2;
    }
    still.fillStyle='#242435';still.fillRect(0,0,w,h);
    if(!q.length)return;
    still.drawImage(mosaic.canvas,0,0);
    const sx=w/nx,sy=h/ny;
    const depth=new Uint16Array(known.length);
    let seed=317;
    function random(){seed=seed*16807%2147483647;return seed/2147483647}
    for(let j=0;j<q.length;j++){
      const i=q[j];
      for(const d of neighbors){
        const n=i+d;
        if(seen[n]!==0 || Math.abs(i%nx-n%nx)>1)continue;
        let best=src[i],min=Infinity;
        const x=n%nx,y=n/nx|0;
        for(let t=0;t<22;t++){
          const b=t===0?src[i]:t===1?src[i]-d:bank[random()*bank.length|0];
          if(!known[b])continue;
          let cost=.09*((x-b%nx)**2+(y-(b/nx|0))**2);
          for(const off of neighbors){
            if(seen[n+off]!==2)continue;
            const m=4*src[n+off],r=4*(known[b+off]?b+off:b);
            cost+=(rgb[m]-rgb[r])**2+(rgb[m+1]-rgb[r+1])**2+(rgb[m+2]-rgb[r+2])**2;
          }
          if(cost<min){min=cost;best=b}
        }
        depth[n]=depth[i]+1;src[n]=best;seen[n]=2;q.push(n);
        still.drawImage(mosaic.canvas,best%nx*sx,(best/nx|0)*sy,sx,sy,Math.floor(x*sx),Math.floor(y*sy),Math.ceil(sx)+1,Math.ceil(sy)+1);
      }
    }
    if(bank.length===known.length)return;
    const predict=learnLight(nx,ny,bank,rgb);
    const buffer=map.createImageData(nx,ny),data=buffer.data;
    for(let i=0;i<known.length;i++){
      if(known[i])continue;
      const color=predict(i),j=src[i]*4;
      let diff=0;
      for(let k=0;k<3;k++){
        diff+=Math.abs(color[k]-rgb[j+k]);
        data[i*4+k]=color[k];
      }
      // Suppress seams in smooth regions. Retain higher-contrast details.
      data[i*4+3]=255*smooth(depth[i]/8)*(.26+.64*Math.exp(-diff/110));
    }
    map.putImageData(buffer,0,0);
    still.drawImage(map.canvas,0,0,w,h);
  }
}

// A snapshot and deterministic trajectories make the two directions reversible.
export class Dust {
  constructor(frame,matte,dir){
    const w=frame.width,h=frame.height;
    this.w=w;this.h=h;this.dir=dir;this.image=surface(w,h);
    this.image.drawImage(frame,0,0);this.layer=surface(w,h);
    const nx=this.nx=196,ny=this.ny=Math.round(nx*h/w);
    const small=this.small=surface(nx,ny,true);
    small.drawImage(frame,0,0,nx,ny);
    const pixel=small.getImageData(0,0,nx,ny).data;
    small.clearRect(0,0,nx,ny);small.drawImage(matte,0,0,nx,ny);
    const alpha=small.getImageData(0,0,nx,ny).data;
    this.stencil=small.createImageData(nx,ny);
    this.times=new Float32Array(nx*ny);
    this.p=[];
    let seed=783;
    function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
    const [dx,dy]=this.vector=({right:[1,-.32],up:[.18,-1],left:[-1,-.32],down:[.15,1]})[dir];
    for(let i=0;i<alpha.length;i+=4){
      const u=(i/4%nx)/nx,v=Math.floor(i/4/nx)/ny;
      const edge=dir==='left'?u:dir==='right'?1-u:dir==='up'?v:1-v;
      const at=this.times[i/4]=.47*edge+.19*rand()+.037*Math.sin(u*25+v*16);
      if(alpha[i+3]<70 || rand()<.21)continue;
      const glow=rand()<.095;
      const color=glow?(rand()<.65?'#ffd58e':'#ff935b'):'rgb('+pixel[i]+','+pixel[i+1]+','+pixel[i+2]+')';
      this.p.push({x:u*w,y:v*h,at,color,lifetime:.24+.16*rand(),r:(.2+rand())*w/nx,
        vx:(dx*(.18+rand()*.35)+.25*(rand()-.5))*w,vy:(dy*(.2+.38*rand())+.37*(rand()-.5))*h,
        phase:rand()*6.28,swirl:(rand()-.5)*h*.25});
    }
  }
  draw(out,amount){
    const {stencil,times,small,layer,w,h}=this;
    for(let i=0;i<times.length;i++)stencil.data[4*i+3]=255*clamp(1+(times[i]-amount)*13);
    small.putImageData(stencil,0,0);
    layer.globalCompositeOperation='copy';layer.drawImage(this.image.canvas,0,0);
    layer.globalCompositeOperation='destination-in';layer.drawImage(small.canvas,0,0,w,h);
    out.drawImage(layer.canvas,0,0);
    for(const a of this.p){
      const t=(amount-a.at)/a.lifetime;
      if(t<0||t>=1)continue;
      const k=t*(.42+t*.58),s=a.r*(1-.71*t);
      const curl=Math.sin(t*5+a.phase)*a.swirl*t;
      const x=a.x+k*a.vx+curl,y=a.y+k*a.vy+Math.sin(a.phase+8*t)*t*h*.066;
      out.globalAlpha=1-smooth((t-.47)*1.9);out.fillStyle=a.color;
      out.fillRect(x,y,s,s*(.55+.36*Math.sin(12*t+a.phase)));
    }
    out.globalAlpha=1;
  }
}
