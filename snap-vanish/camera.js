// Page-side adapter. Media transfers use a detached element shared at startup.
// Never change screen sharing, peer connections, or the app's mute settings.
(()=>{
  const devices=navigator.mediaDevices;
  if(!devices || devices.getUserMedia.__sv)return;
  const original=devices.getUserMedia;
  const port=document.createElement('span');
  let linked=false;
  const ready=new Promise(resolve=>{
    port.addEventListener('linked',()=>{linked=true;resolve()},{once:true});
  });
  const pair=()=>document.dispatchEvent(new MouseEvent('sv-link',{relatedTarget:port}));
  document.addEventListener('sv-ready',pair);
  pair();

  function own(source,track,exchange){
    const tracks=new Set();
    function wrap(t){
      tracks.add(t);
      const stop=t.stop.bind(t),clone=t.clone.bind(t);
      Object.defineProperties(t,{
        clone:{configurable:true,value:()=>wrap(clone())},
        stop:{configurable:true,value:()=>{
          stop(); tracks.delete(t);
          if(!tracks.size){
            exchange.dispatchEvent(new Event('dispose'));
            source.stop();
          }
        }},
        getSettings:{configurable:true,value:()=>source.getSettings()},
        getConstraints:{configurable:true,value:()=>source.getConstraints()},
        getCapabilities:{configurable:true,value:()=>source.getCapabilities()},
        applyConstraints:{configurable:true,value:async c=>{
          await source.applyConstraints(c);
          exchange.dispatchEvent(new Event('resize'));
        }}
      });
      return t;
    }
    source.addEventListener('ended',()=>{
      for(const t of [...tracks]){t.stop(); t.dispatchEvent(new Event('ended'))}
    },{once:true});
    return wrap(track);
  }
  async function getUserMedia(...args){
    const stream=await Reflect.apply(original,this,args);
    if(!linked)await Promise.race([ready,new Promise(done=>setTimeout(done,1800))]);
    if(!linked)return stream;
    let changed=false;
    for(const raw of stream.getTracks()){
      const el=document.createElement('video');
      el.srcObject=new MediaStream([raw]);
      port.dispatchEvent(new MouseEvent('process',{relatedTarget:el}));
      const result=el.srcObject?.getTracks()[0];
      el.srcObject=null;
      if(!result || result===raw)continue;
      changed=true;stream.removeTrack(raw);
      stream.addTrack(own(raw,result,el));
    }
    if(!changed)return stream;
    // MediaStream.clone can bypass a track's JS clone method.
    Object.defineProperty(stream,'clone',{configurable:true,value:function copy(){
      const s=new MediaStream(this.getTracks().map(t=>t.clone()));
      Object.defineProperty(s,'clone',{value:copy,configurable:true});
      return s;
    }});
    return stream;
  }
  Object.defineProperty(getUserMedia,'__sv',{value:true});
  devices.getUserMedia=getUserMedia;
})();
