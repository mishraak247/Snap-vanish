(()=>{
  if(globalThis.snapVanish)return;
  const key='enabled:'+location.hostname;
  const state=globalThis.snapVanish={on:true};
  const ports=new WeakSet();
  let engine,settings={};
  const init=import(chrome.runtime.getURL('engine.js')).then(({Studio})=>{
    engine=new Studio(settings);
    engine.enabled=state.on;
  }).catch(err=>{console.error('Snap Vanish',err);state.error='Reload this page to restart effects.'});
  const preferences=chrome.storage.local.get(['settings',key]).then(data=>{
    settings=data.settings||{};
    if(engine)engine.update(settings);
  });
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area!=='local')return;
    if(changes.settings){
      settings=changes.settings.newValue||{};
      engine?.update(settings);
    }
    if(changes[key]){
      state.on=!!changes[key].newValue;
      if(engine)engine.enable(state.on);
    }
  });
  document.addEventListener('sv-link',e=>{
    const port=e.relatedTarget;
    if(!(port instanceof HTMLSpanElement)||ports.has(port))return;
    ports.add(port);
    port.addEventListener('process',event=>{
      const el=event.relatedTarget;
      if(!state.on||!engine||!(el instanceof HTMLVideoElement))return;
      const raw=el.srcObject?.getTracks()[0];
      if(!raw)return;
      try {
        const pipe=engine.start(raw);
        el.srcObject=new MediaStream([pipe.track]);
        el.addEventListener('resize',()=>pipe.resize?.());
        el.addEventListener('dispose',()=>pipe.stop(),{once:true});
      }catch(err){console.error('Snap Vanish',err);state.error='Camera or mic processing failed. Reopen the devices.'}
    });
    Promise.all([init,preferences]).finally(()=>port.dispatchEvent(new Event('linked')));
  });
  document.dispatchEvent(new Event('sv-ready'));
  chrome.runtime.onMessage.addListener((msg,sender,send)=>{
    if(!['snap','capture','status'].includes(msg.type))return;
    if(msg.type==='snap')engine?.snap();
    if(msg.type==='capture')engine?.capture();
    const reply=()=>send({...engine?.status(),error:state.error||engine?.error});
    if(engine?.cams.size||engine?.hidden)reply();
    else if(window===top){setTimeout(reply,65);return true}
  });
})();
