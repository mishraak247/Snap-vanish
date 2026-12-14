const codes = host => ['iso','main'].map(world=>'sv-'+world+'-'+host);
async function configure({on,host,tabId}) {
  const match=(host==='localhost'?'http':'https')+'://'+host+'/*';
  const ids=codes(host);
  if(on){
    const scripts=['ISOLATED','MAIN'].map((world,i)=>({id:ids[i],matches:[match],world,
      js:[i?'camera.js':'connect.js'],runAt:'document_start',allFrames:true}));
    if(!(await chrome.scripting.getRegisteredContentScripts({ids})).length)
      await chrome.scripting.registerContentScripts(scripts);
    for(const script of scripts) await chrome.scripting.executeScript({
      target:{tabId},files:script.js,world:script.world,injectImmediately:true
    });
  } else {
    await chrome.scripting.unregisterContentScripts({ids}).catch(()=>{});
  }
  await chrome.storage.local.set({['enabled:'+host]:on});
  return true;
}
chrome.runtime.onMessage.addListener((m,sender,send)=>{
  if(m.type==='configure' && !sender.tab){
    configure(m).then(send).catch(e=>send({error:e.message}));
    return true;
  }
});
chrome.commands.onCommand.addListener(async (name,tab)=>{
  if(name!=='snap')return;
  tab ||= (await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0];
  if(!tab)return;
  const did=await chrome.tabs.sendMessage(tab.id,{type:'snap'}).catch(()=>null);
  if(!did)chrome.runtime.sendMessage({type:'studioSnap',id:tab.id}).catch(()=>{});
});
