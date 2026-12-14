#!/usr/bin/env node
/**
 * Fetch the default build's MediaPipe assets or use --snap-vanish for the new build.
 *
 * Why: the models/WASM are ~27 MB of binaries (Apache-2.0, Google MediaPipe),
 * so they are not committed to git. This script downloads the exact files
 * from official primary sources and verifies SHA-256 checksums before
 * accepting them. Run once after cloning:
 *
 *   node scripts/fetch-models.mjs
 *   node scripts/fetch-models.mjs --snap-vanish
 *
 * Requires Node 18+ (built-in fetch). No dependencies.
 */
import { createHash } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import snapVanishAssets from './snap-vanish-assets.js';

const snapVanish = process.argv.includes('--snap-vanish');
const folder = snapVanish ? 'snap-vanish/lib' : 'libs';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const libs = join(root, folder);

// MediaPipe Tasks Vision JS/WASM, pinned to the exact version this
// extension was built/tested against (0.10.14). jsDelivr serves the
// official npm package @mediapipe/tasks-vision (Apache-2.0).
const TASKS_VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
// Official Google MediaPipe model storage (Apache-2.0 models).
const MODELS = 'https://storage.googleapis.com/mediapipe-models';

const FILES = snapVanish ? snapVanishAssets : [
  {
    name: 'vision_bundle.mjs',
    url: `${TASKS_VISION}/vision_bundle.mjs`,
    sha256: 'e77f281f9619150d937023c355bae170e9120e3b9e43f1e23a2a7bee07197669',
  },
  {
    name: 'vision_wasm_internal.js',
    url: `${TASKS_VISION}/wasm/vision_wasm_internal.js`,
    sha256: '9440cf0cc0cea21800e31581ec32aeedcc5fbf9df4509796bbc7d3f99e52ab9c',
  },
  {
    name: 'vision_wasm_internal.wasm',
    url: `${TASKS_VISION}/wasm/vision_wasm_internal.wasm`,
    sha256: 'f82a8e6c05e08a44cc9f9e7ec5f845935bcbb1b1500ebe8c2f4812fb4e2917dc',
  },
  {
    name: 'vision_wasm_nosimd_internal.js',
    url: `${TASKS_VISION}/wasm/vision_wasm_nosimd_internal.js`,
    sha256: 'abe9b6fbeaf86fcb53a5edce3926c82ccb0619e18fed4d9d9ce561ee7f55e054',
  },
  {
    name: 'vision_wasm_nosimd_internal.wasm',
    url: `${TASKS_VISION}/wasm/vision_wasm_nosimd_internal.wasm`,
    sha256: '38b61feab2fd7934e05cbe9f68baa308978a5e3b7f85c1913bb8ae89b8ef8b97',
  },
  {
    name: 'hand_landmarker.task',
    url: `${MODELS}/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task`,
    sha256: 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
  },
  {
    name: 'selfie_segmenter.tflite',
    url: `${MODELS}/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite`,
    sha256: '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b',
  },
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

await mkdir(libs, { recursive: true });
let failed = 0;

for (const file of FILES) {
  const dest = join(libs, file.name);
  if (existsSync(dest)) {
    const existing = await readFile(dest);
    if (sha256(existing) === file.sha256) {
      console.log(`ok (cached, checksum verified)  ${folder}/${file.name}`);
      continue;
    }
    console.log(`re-downloading (checksum mismatch)  ${folder}/${file.name}`);
  }
  process.stdout.write(`downloading  ${folder}/${file.name} ... `);
  const res = await fetch(file.url);
  if (!res.ok) {
    console.log(`FAILED (HTTP ${res.status}) ${file.url}`);
    failed++;
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const digest = sha256(buf);
  if (digest !== file.sha256) {
    console.log(`FAILED (SHA-256 mismatch)\n  expected ${file.sha256}\n  got      ${digest}`);
    failed++;
    continue;
  }
  await writeFile(dest, buf);
  console.log(`ok (${(buf.length / 1024 / 1024).toFixed(2)} MB, checksum verified)`);
}

if (failed) {
  console.error(`\n${failed} file(s) failed. Check your connection and re-run.`);
  process.exit(1);
}
console.log('\nVerified all assets. In chrome://extensions, choose Load unpacked and select:');
console.log(snapVanish ? join(root, 'snap-vanish') : root);
