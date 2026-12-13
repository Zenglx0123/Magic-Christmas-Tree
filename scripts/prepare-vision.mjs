import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const npmAssets = new URL('../node_modules/@mediapipe/tasks-vision/', import.meta.url);
const publicAssets = new URL('../public/mediapipe/', import.meta.url);

await mkdir(publicAssets, { recursive: true });
await cp(new URL('wasm/', npmAssets), new URL('wasm/', publicAssets), { recursive: true });
await copyFile(new URL('vision_bundle.mjs', npmAssets), new URL('vision_bundle.mjs', publicAssets));

// Content-addressed pieces let slow connections resume without re-downloading the entire model.
const parts = new URL('parts/', publicAssets);
await mkdir(parts, { recursive: true });
const manifest = {};
for (const path of ['../models/hand_landmarker.task', 'wasm/vision_wasm_internal.wasm', 'wasm/vision_wasm_nosimd_internal.wasm']) {
  const data = gzipSync(await readFile(new URL(path, publicAssets)));
  const hashes = [];
  const size = 256 * 1024;
  for (let offset = 0; offset < data.length; offset += size) {
    const chunk = data.subarray(offset, offset + size);
    const hash = createHash('sha256').update(chunk).digest('hex');
    await writeFile(new URL(hash + '.bin', parts), chunk);
    hashes.push(hash);
  }
  manifest[path.split('/').pop()] = hashes;
}
await writeFile(new URL('hand-assets.json', publicAssets), JSON.stringify(manifest));
