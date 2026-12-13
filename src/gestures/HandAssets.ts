const url = (path: string) => new URL(import.meta.env.BASE_URL + path, document.baseURI).href;

export interface HandAssets {
  fileset: { wasmLoaderPath: string; wasmBinaryPath: string };
  model: Uint8Array;
}

// Retry only the failed piece. A cancelled camera session must not start another request.
async function download(path: string, signal: AbortSignal, hash?: string) {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, hash ? 45_000 : 90_000);
    try {
      const response = await fetch(path, {
        signal: controller.signal,
        cache: attempt ? 'reload' : hash ? 'force-cache' : 'default',
        integrity: hash ? 'sha256-' + hash : undefined,
      });
      if (!response.ok) throw new Error(`Hand assets: HTTP ${response.status}`);
      return await response.arrayBuffer();
    } catch (error) {
      if (signal.aborted || attempt >= 2) throw error;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    }
  }
}

async function inflate(parts: ArrayBuffer[]) {
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

export async function loadHandAssets(signal: AbortSignal, progress: (message: string) => void): Promise<HandAssets> {
  const { FilesetResolver } = await import('@mediapipe/tasks-vision');
  const fileset = await FilesetResolver.forVisionTasks(url('mediapipe/wasm'));
  const modelPath = url('models/hand_landmarker.task');
  let wasm: ArrayBuffer;
  let model: ArrayBuffer;
  if (typeof DecompressionStream === 'undefined') {
    [wasm, model] = await Promise.all([download(fileset.wasmBinaryPath, signal), download(modelPath, signal)]);
  } else {
    const manifest: Record<string, string[]> = JSON.parse(
      new TextDecoder().decode(await download(url('mediapipe/hand-assets.json'), signal)),
    );
    const wasmParts = manifest[fileset.wasmBinaryPath.split('/').pop()!];
    const hashes = wasmParts.concat(manifest['hand_landmarker.task']);
    const buffers: ArrayBuffer[] = [];
    let next = 0;
    let done = 0;
    progress(`Hand model · 0/${hashes.length}`);
    async function loadNext() {
      while (next < hashes.length) {
        const index = next++;
        const hash = hashes[index];
        const digest = btoa(hash.replace(/../g, pair => String.fromCharCode(parseInt(pair, 16))));
        buffers[index] = await download(url(`mediapipe/parts/${hash}.bin`), signal, digest);
        progress(`Hand model · ${++done}/${hashes.length}`);
      }
    }
    await Promise.all(Array.from({ length: 6 }, loadNext));
    [wasm, model] = await Promise.all([inflate(buffers.slice(0, wasmParts.length)), inflate(buffers.slice(wasmParts.length))]);
  }
  signal.throwIfAborted();
  const wasmUrl = URL.createObjectURL(new Blob([wasm], { type: 'application/wasm' }));
  signal.addEventListener('abort', () => URL.revokeObjectURL(wasmUrl), { once: true });
  return { fileset: { ...fileset, wasmBinaryPath: wasmUrl }, model: new Uint8Array(model) };
}
