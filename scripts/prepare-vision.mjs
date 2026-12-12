import { copyFile, cp, mkdir } from 'node:fs/promises';

const npmAssets = new URL('../node_modules/@mediapipe/tasks-vision/', import.meta.url);
const publicAssets = new URL('../public/mediapipe/', import.meta.url);

await mkdir(publicAssets, { recursive: true });
await cp(new URL('wasm/', npmAssets), new URL('wasm/', publicAssets), { recursive: true });
await copyFile(new URL('vision_bundle.mjs', npmAssets), new URL('vision_bundle.mjs', publicAssets));
