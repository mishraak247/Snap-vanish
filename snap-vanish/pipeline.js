// All inference is isolated in the extension origin. No networking.
import {HandLandmarker,FaceLandmarker,ImageSegmenter} from './lib/vision_bundle.mjs';
const factory=self.ModuleFactory;
const models={};
const asset=name=>chrome.runtime.getURL('lib/'+name);
let queue=Promise.resolve();
function load(key){
  if(models[key])return models[key];
  const job=queue.then(async()=>{
    const [type,file,options]={
      body:[ImageSegmenter,'body.tflite',{outputConfidenceMasks:true,outputCategoryMask:false}],
      hand:[HandLandmarker,'hand.task',{numHands:2,minHandDetectionConfidence:.52,minTrackingConfidence:.5}],
      face:[FaceLandmarker,'face.task',{numFaces:1}]
    }[key];
    self.ModuleFactory=factory;
    return type.createFromOptions({wasmBinaryPath:asset('vision_wasm_internal.wasm')},
      {baseOptions:{modelAssetPath:asset(file),delegate:'CPU'},runningMode:'VIDEO',...options});
  });
  queue=job.catch(()=>{});
  return models[key]=job;
}
window.addEventListener('message',event=>{
  if(event.source!==parent||event.data!=='snap-vision'||!event.ports[0])return;
  const port=event.ports[0];
  const input=document.createElement('canvas');
  const ctx=input.getContext('2d');
  const nets={};
  port.onmessage=async ({data:m})=>{
    try{
      if(m.load){
        if(!['body','hand','face'].includes(m.load))return;
        nets[m.load]=await load(m.load);
        port.postMessage({loaded:m.load});return;
      }
      const {bitmap,scan,segment,face,now}=m;
      if(!bitmap)return;
      if(input.width!==bitmap.width||input.height!==bitmap.height){
        input.width=bitmap.width;input.height=bitmap.height;
      }
      ctx.drawImage(bitmap,0,0);bitmap.close();
      const result={now};
      if(scan)result.hands=nets.hand.detectForVideo(input,now).landmarks;
      if(face)result.face=nets.face.detectForVideo(input,now).faceLandmarks;
      if(segment)nets.body.segmentForVideo(input,now,r=>{
        const mask=r.confidenceMasks[0],prob=mask.getAsFloat32Array();
        result.width=mask.width;result.height=mask.height;
        const a=result.mask=new Uint8ClampedArray(prob.length);
        for(let i=0;i<a.length;i++)a[i]=255*prob[i];
      });
      port.postMessage(result,result.mask?[result.mask.buffer]:[]);
    }catch(e){
      console.error('Snap Vanish vision',e);
      port.postMessage({error:m.load||'vision'});
    }
  };
  port.postMessage({ready:true});
});
