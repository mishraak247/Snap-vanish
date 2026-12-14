// Original vector characters. Unit space is centered on the eyes.
export function character(c,look,x,y,size,roll=0,open=0,blink=false,tilt=0,time=0,extra='none'){
  c.save();c.translate(x,y);c.rotate(roll);c.scale(size/100,size/100);
  c.lineCap=c.lineJoin='round';
  const ink='#17142d',white='#fff9e6',mint='#79ffe5';
  function shape(p,fill,stroke=ink,w=3.5){
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(stroke){c.lineWidth=w;c.strokeStyle=stroke;c.stroke(p)}
  }
  function path(d,...args){shape(new Path2D(d),...args)}
  function dot(x,y,a,b,...args){let p=new Path2D();p.ellipse(x,y,a,b,0,0,7);shape(p,...args)}
  function box(x,y,w,h,r,...args){let p=new Path2D();p.roundRect(x,y,w,h,r);shape(p,...args)}
  const tint=look==='fox'?'#ff8841':look==='bot'?'#8d84ff':'#69e9ad';
  function sides(fn){for(const s of [-1,1]){c.save();c.scale(s,1);fn();c.restore()}}
  if(look!=='self'){
    path('M-43 66 Q-40 31 0 29 Q41 31 44 66 Z',tint);
    dot(0,49,22,17,white,null);
    if(look==='fox'){
      sides(()=>{
        path('M12 -27 Q25 -43 40 -47 Q47 -45 40 -5 Z',tint);
        path('M23 -23 L36 -38 L35 -16Z','#8e3334',null);
      });
      path('M0 -34 Q33 -34 39 -9 L48 5 L41 7 L46 15 Q26 35 0 35 Q-26 35 -46 15 L-41 7 L-48 5 L-39 -9 Q-33 -34 0 -34Z',tint);
      path('M-41 12 Q-19 4 0 16 Q19 4 41 12 Q23 32 0 32 Q-23 32 -41 12Z',white,null);
      path('M-7 -32 L-3 -21 L3 -26 L8 -32Z','#ffcd70',null);
    } else if(look==='bot'){
      path('M0 -25 L0 -43',null,ink,5);dot(0,-43,6,6,mint);
      box(-49,-12,98,30,10,tint);
      box(-41,-33,82,68,24,'#dedfff');
      box(-34,-21,68,45,17,'#282343');
      path('M-27 -10 Q-27 -15 -16 -15',null,'#514c7b',3);
    } else {
      sides(()=>{
        path('M23 -1 Q42 -18 50 -16 Q50 9 27 12Z',tint);
        path('M12 -29 Q16 -39 23 -44',null,ink,4);dot(24,-43,5,5,'#ffe47a');
      });
      dot(0,-2,38,37,tint);
      path('M-13 -30 Q-7 -34 0 -33',null,'#b8ffcf',4);
    }
    c.save();c.translate(tilt*10,0);
    sides(()=>{
      const robot=look==='bot',eye=robot?mint:ink;
      if(blink)path('M10 0 Q16 -5 22 0',null,eye,4);
      else{
        dot(16,-2,look==='nova'?10:5.6,look==='nova'?13:8.6,eye,null);
        if(!robot)dot(14,-6,2.3,2.5,'white',null);
      }
      if(!robot)dot(25,10,5,2.8,'#ff877d',null);
    });
    if(look==='fox')path('M-5 8 Q0 5 5 8 L0 12Z',ink,ink,2);
    const my=look==='fox'?17:11;
    c.translate(0,my);
    if(open>.08){
      dot(0,1,6,2+open*6,look==='bot'?mint:ink,null);
      if(look!=='bot')dot(0,2+open*3,4,1+open,'#fa5e85',null);
    }else path('M-5 0 Q0 6 5 0',null,look==='bot'?mint:ink,2.9);
    c.restore();
  }
  if(extra==='halo'){
    c.save();c.translate(0,-58+Math.sin(time/340)*3);
    c.shadowColor='#ffd760';c.shadowBlur=10;
    dot(0,0,32,6,null,'#ffb62e',5);dot(0,-1,32,6,null,'#ffffb3',2);c.restore();
  }
  if(extra==='shades'){
    c.save();c.translate(tilt*10,look==='self'?-1:-3);
    path('M-35 -5H35',null,ink,4);
    sides(()=>{
      path('M2 -6H31Q29 10 18 10Q6 10 2 -6Z','#37256d',ink,3);
      path('M9 2L14 -3 M15 5L22 -3',null,'#93fff6',2);
    });c.restore();
  }
  if(extra==='orbit'){
    for(let i=0;i<10;i++){
      let a=i*.6283+time/1580, s=1.4+.7*Math.cos(i*923+time/280);
      c.save();c.translate(Math.cos(a)*58,Math.sin(a)*52);c.scale(s,s);
      path('M0 -5 Q1 -1 4 0 Q1 1 0 5 Q-1 1 -4 0 Q-1 -1 0 -5',i%2?mint:'#ffdd76',null);
      c.restore();
    }
  }
  c.restore();
}

export function pose(points,w,h){
  if(!points)return null;
  const X=i=>points[i].x*w,Y=i=>points[i].y*h;
  const dist=(i,j)=>Math.hypot(X(i)-X(j),Y(i)-Y(j));
  const width=dist(234,454),cx=(X(33)+X(263))/2;
  return {x:cx,y:(Y(33)+Y(263))/2,size:width*1.48,
    roll:Math.atan2(Y(263)-Y(33),X(263)-X(33)),
    open:Math.min(1,dist(13,14)/width*6),
    blink:dist(159,145)/dist(33,133)<.13,
    tilt:Math.max(-1,Math.min(1,5*(X(1)-cx)/width))};
}
