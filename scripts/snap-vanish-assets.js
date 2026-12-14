// Used by both the browser installer and the Node setup script.
const snapVanishAssets = (() => {
  const vision = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
  const models = 'https://storage.googleapis.com/mediapipe-models';
  return [
    {
      name: 'vision_bundle.mjs',
      url: vision + '/vision_bundle.mjs',
      sha256: '40f4123dfcd75cfa58add046919cc6f52fde66f009ff582997c09ba54c6ba27c',
    },
    {
      name: 'vision_wasm_internal.js',
      url: vision + '/wasm/vision_wasm_internal.js',
      sha256: '4a97e2520ba506c680ecd6ba6acfb146888afa0e2746d57f205352bc6ebb82eb',
    },
    {
      name: 'vision_wasm_internal.wasm',
      url: vision + '/wasm/vision_wasm_internal.wasm',
      sha256: 'f00ec4731faa23b3e714d00e88d4d10e2df5c0a427d3a2b4ae6e3526fdd14ef7',
    },
    {
      name: 'hand.task',
      url: models + '/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
      sha256: 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
    },
    {
      name: 'face.task',
      url: models + '/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
      sha256: '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
    },
    {
      name: 'body.tflite',
      url: models + '/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite',
      sha256: '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b',
    },
    {
      name: 'dm.ttf',
      url: 'https://raw.githubusercontent.com/google/fonts/db50662ac42c361aa77afeef89ae2e6e2298e2ab/ofl/dmsans/DMSans%5Bopsz,wght%5D.ttf',
      sha256: '8cd08d97e89c24d0aa92edd2f0f4c8ee6195eee9b7c9f154865a58b02f0c1c0d',
    },
  ];
})();

if (typeof module !== 'undefined') module.exports = snapVanishAssets;
